import asyncio
import re
import threading
import time
import uuid
from collections import Counter
from collections.abc import AsyncIterator
from contextlib import suppress
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.storage.content import HEAD_BYTES, type_of
from app.storage.models import StoredFile
from app.storage.settings import StorageSettings

# Any number no other advisory lock of this database uses.
QUOTA_LOCK = 4711
DAY = 24 * 60 * 60
# What one account may send at once: each upload takes disk space before its limit is checked.
UPLOADS_AT_ONCE = 3
# Seconds. An upload that sends nothing for this long is given up: it holds one of the places above.
IDLE_SECONDS = 30
# The names this service gives its files. Nothing else is ever removed.
KEY = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

_running: Counter[int] = Counter()
_lock = threading.Lock()


def used(session: Session, owner_id: int) -> int:
    query = select(func.coalesce(func.sum(StoredFile.size), 0))
    return int(session.scalar(query.where(StoredFile.owner_id == owner_id)) or 0)


def _full() -> HTTPException:
    return HTTPException(409, "Not enough space left for this file")


async def _arriving(body: AsyncIterator[bytes]) -> AsyncIterator[bytes]:
    """The chunks of the body, each with its own limit: a slow upload goes on, a silent one ends."""
    chunks = aiter(body)
    while True:
        try:
            async with asyncio.timeout(IDLE_SECONDS):
                chunk = await anext(chunks)
        except StopAsyncIteration:
            return
        except TimeoutError:
            # Closing the connection ends the wait for the rest.
            raise HTTPException(400, ["the upload was cut off"], {"Connection": "close"}) from None
        yield chunk


async def _receive(body: AsyncIterator[bytes], path: Path, limit: int) -> tuple[int, bytes]:
    """Writes the body to the disk as it arrives. The size is counted here."""
    size = 0
    head = b""
    with path.open("xb") as file:
        async for chunk in _arriving(body):
            size += len(chunk)
            if size <= limit:
                if len(head) < HEAD_BYTES:
                    head = (head + chunk)[:HEAD_BYTES]
                await run_in_threadpool(file.write, chunk)
            elif size > 2 * limit:
                # Reading on lets the client see the answer; past this point it is not worth it.
                break
    if size > limit:
        # The server would go on reading what the client sends: closing the connection ends that.
        raise HTTPException(413, f"A file may have at most {limit} bytes", {"Connection": "close"})
    return size, head


def _store(
    session: Session, settings: StorageSettings, file: StoredFile, temporary: Path
) -> StoredFile:
    """The file is in place before its row is: a failure in between never leaves a row alone."""
    path = settings.files_dir / file.key
    try:
        # One upload of an account at a time passes this point, so two cannot both fit.
        if session.get_bind().dialect.name == "postgresql":
            lock = text("SELECT pg_advisory_xact_lock(:lock, :owner)")
            session.execute(lock, {"lock": QUOTA_LOCK, "owner": file.owner_id})
        if used(session, file.owner_id) + file.size > settings.files_quota_bytes:
            raise _full()
        temporary.rename(path)
        session.add(file)
        session.commit()
    except BaseException:
        session.rollback()
        path.unlink(missing_ok=True)
        raise
    # Outside of the "try": the row is saved, so from here on the file has to stay.
    session.refresh(file)
    return file


async def upload(
    session: Session,
    settings: StorageSettings,
    owner_id: int,
    name: str,
    body: AsyncIterator[bytes],
) -> StoredFile:
    with _lock:
        if _running[owner_id] >= UPLOADS_AT_ONCE:
            raise HTTPException(429, "Too many uploads at once")
        _running[owner_id] += 1
    temporary = settings.files_dir / "tmp" / str(uuid.uuid4())
    try:
        # An account that is full sends nothing to the disk.
        full = await run_in_threadpool(used, session, owner_id) >= settings.files_quota_bytes
        # The connection goes back to the pool: a slow upload must not hold one all along.
        session.rollback()
        if full:
            raise _full()
        temporary.parent.mkdir(parents=True, exist_ok=True)
        size, head = await _receive(body, temporary, settings.files_max_bytes)
        if not size:
            raise HTTPException(400, ["the file is empty"])
        kind = type_of(head)
        if not kind:
            raise HTTPException(415, "Only PNG, JPEG, WebP and PDF files are accepted")
        key = str(uuid.uuid4())
        file = StoredFile(owner_id=owner_id, key=key, name=name, type=kind, size=size)
        return await run_in_threadpool(_store, session, settings, file, temporary)
    finally:
        temporary.unlink(missing_ok=True)
        with _lock:
            _running[owner_id] -= 1
            if not _running[owner_id]:
                del _running[owner_id]


def find(session: Session, owner_id: int, file_id: int) -> StoredFile:
    """A file of someone else answers like a file that does not exist."""
    query = select(StoredFile).where(StoredFile.id == file_id, StoredFile.owner_id == owner_id)
    file = session.scalar(query)
    if file is None:
        raise HTTPException(404, "No such file")
    return file


def remove(session: Session, settings: StorageSettings, owner_id: int, file_id: int) -> None:
    file = find(session, owner_id, file_id)
    key = file.key
    # The row first: if removing the file fails, "clean" takes it later.
    session.delete(file)
    session.commit()
    (settings.files_dir / key).unlink(missing_ok=True)


def _names(folder: Path) -> list[str]:
    """The files of this service in a folder. A folder that is not there yet has none."""
    with suppress(FileNotFoundError):
        return [p.name for p in folder.iterdir() if KEY.fullmatch(p.name) and p.is_file()]
    return []


def clean(
    session: Session,
    settings: StorageSettings,
    *,
    force: bool = False,
    dry_run: bool = False,
    now: float | None = None,
) -> int:
    """Removes what no row points to and is too old to be an upload on its way. Returns how many.

    When there are files but the database knows none of them, it is most likely the wrong
    database: "force" removes them.
    """
    keys = set(session.scalars(select(StoredFile.key)).all())
    stored = _names(settings.files_dir)
    orphans = [name for name in stored if name not in keys]
    if not force and orphans and len(orphans) == len(stored):
        raise RuntimeError(
            f"The database knows none of the {len(stored)} files in {settings.files_dir}. "
            "Check DATABASE_URL and FILES_DIR, or run again with --force."
        )
    temporary = settings.files_dir / "tmp"
    removed = 0
    for folder, age, names in (
        (settings.files_dir, 7 * DAY, orphans),
        (temporary, DAY, _names(temporary)),
    ):
        for name in names:
            path = folder / name
            if (now or time.time()) - path.stat().st_mtime < age:
                continue
            if not dry_run:
                path.unlink(missing_ok=True)
            removed += 1
    return removed
