import os
import time
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.config import ConfigError
from app.models import Base
from app.storage import clean as command
from app.storage import service
from app.storage.content import attachment, clean_name, type_of
from app.storage.models import StoredFile
from app.storage.settings import StorageSettings, get_storage_settings

BYTES = {"content-type": "application/octet-stream"}


def pdf(length: int = 20) -> bytes:
    return b"%PDF-1.7".ljust(length, b".")


@pytest.fixture(autouse=True)
def folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FILES_DIR", str(tmp_path))
    monkeypatch.setenv("FILES_MAX_BYTES", "100")
    monkeypatch.setenv("FILES_QUOTA_BYTES", "150")
    get_storage_settings.cache_clear()
    yield tmp_path
    get_storage_settings.cache_clear()


def stored(folder: Path) -> list[str]:
    return sorted(p.name for p in folder.iterdir() if p.is_file())


def temporary(folder: Path) -> list[str]:
    return sorted(p.name for p in (folder / "tmp").glob("*"))


def send(client: TestClient, content: bytes, name: str = "a.pdf", headers: dict = BYTES):
    return client.post("/api/files", params={"name": name}, content=content, headers=headers)


def test_st_01_uploads_lists_downloads_and_deletes(client: TestClient, folder: Path) -> None:
    created = send(client, pdf(60), "hóa đơn.pdf")
    assert created.status_code == 201
    body = created.json()
    assert body == {**body, "name": "hóa đơn.pdf", "type": "application/pdf", "size": 60}
    assert "key" not in body and body["createdAt"].endswith("Z")
    assert client.get("/api/files").json() == {"items": [body], "nextCursor": None}
    download = client.get(f"/api/files/{body['id']}/content")
    assert download.content == pdf(60)
    assert download.headers["content-type"] == "application/pdf"
    assert download.headers["x-content-type-options"] == "nosniff"
    assert download.headers["content-disposition"].startswith("attachment; ")
    assert client.delete(f"/api/files/{body['id']}").status_code == 204
    assert client.get(f"/api/files/{body['id']}/content").status_code == 404
    assert stored(folder) == []


def test_pages_the_list(client: TestClient) -> None:
    for name in ("1.pdf", "2.pdf", "3.pdf"):
        send(client, pdf(20), name)
    first = client.get("/api/files", params={"limit": 2}).json()
    assert [item["name"] for item in first["items"]] == ["3.pdf", "2.pdf"]
    second = client.get("/api/files", params={"limit": 2, "cursor": first["nextCursor"]}).json()
    assert [item["name"] for item in second["items"]] == ["1.pdf"]


def test_st_02_hides_the_files_of_others(client: TestClient, folder: Path) -> None:
    file_id = send(client, pdf()).json()["id"]
    client.cookies.clear()
    assert client.get("/api/files").status_code == 401
    assert send(client, pdf()).status_code == 401
    other = {"email": "other@example.test", "password": "unit-password-1234"}
    assert client.post("/api/auth/register", json=other).status_code == 201
    assert client.get(f"/api/files/{file_id}/content").status_code == 404
    assert client.delete(f"/api/files/{file_id}").status_code == 404
    assert client.get("/api/files").json()["items"] == []
    assert len(stored(folder)) == 1


@pytest.mark.parametrize(
    ("content", "status"),
    [(pdf(101), 413), (pdf(500), 413), (b"<html></html>", 415), (b"", 400)],
)
def test_st_03_04_refuses_and_keeps_nothing(
    client: TestClient, folder: Path, content: bytes, status: int
) -> None:
    assert send(client, content, "a.png").status_code == status
    assert stored(folder) == [] and temporary(folder) == []


def test_holds_no_connection_while_a_file_arrives(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[bool] = []
    receive = service._receive

    async def watch(body, path, limit):
        seen.append(session.in_transaction())
        return await receive(body, path, limit)

    upload = service.upload

    async def keep(current, *arguments):
        nonlocal session
        session = current
        return await upload(current, *arguments)

    session: Session
    monkeypatch.setattr(service, "_receive", watch)
    monkeypatch.setattr(service, "upload", keep)
    assert send(client, pdf()).status_code == 201
    assert seen == [False]


def test_st_06_stops_at_the_limit_of_the_account(client: TestClient, folder: Path) -> None:
    assert send(client, pdf(100)).status_code == 201
    assert send(client, pdf(51)).status_code == 409
    assert send(client, pdf(50)).status_code == 201
    # A full account is refused before anything is written.
    assert send(client, pdf(10)).status_code == 409
    assert len(stored(folder)) == 2


def test_st_07_takes_raw_bytes_on_the_upload_route_only(client: TestClient) -> None:
    assert send(client, pdf(), headers={"content-type": "text/plain"}).status_code == 415
    assert client.post("/api/files?name=a.pdf").status_code == 415
    assert client.post("/api/items", content=pdf(), headers=BYTES).status_code == 415
    assert client.post("/api/files", content=pdf(), headers=BYTES).status_code == 400
    for wrong in ("abc", "0", "99999999999"):
        assert client.delete(f"/api/files/{wrong}").status_code == 404


def test_refuses_a_fourth_upload_at_once(client: TestClient) -> None:
    owner = client.get("/api/auth/me").json()["id"]
    service._running[owner] = service.UPLOADS_AT_ONCE
    try:
        assert send(client, pdf()).status_code == 429
    finally:
        del service._running[owner]


def test_leaves_nothing_when_the_database_fails(
    client: TestClient, folder: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(_: Session) -> None:
        raise OSError("database gone")

    monkeypatch.setattr(Session, "commit", fail)
    assert send(client, pdf()).status_code == 500
    assert stored(folder) == [] and temporary(folder) == []


@pytest.mark.parametrize(
    ("head", "kind"),
    [
        (b"\x89PNG\r\n\x1a\n", "image/png"),
        (b"\xff\xd8\xff\xe0", "image/jpeg"),
        (b"RIFF0000WEBP", "image/webp"),
        (b"%PDF-1.7", "application/pdf"),
        (b"RIFF0000WAVE", None),
        (b"<svg", None),
    ],
)
def test_st_04_knows_a_file_by_its_first_bytes(head: bytes, kind: str | None) -> None:
    assert type_of(head) == kind


@pytest.mark.parametrize(
    ("name", "clean"),
    [
        ("../../etc/passwd", ".._.._etc_passwd"),
        ("a\\b.png", "a_b.png"),
        ("line\r\nbreak.png", "linebreak.png"),
        ("txt.\u202egnp.exe", "txt.gnp.exe"),
        ("  hóa đơn.pdf  ", "hóa đơn.pdf"),
        (None, None),
        ("..", None),
        ("x" * 256, None),
    ],
)
def test_st_05_cleans_the_name(name: str | None, clean: str | None) -> None:
    assert clean_name(name) == clean


def test_keeps_any_name_inside_the_header() -> None:
    assert attachment('hóa "1".pdf') == (
        "attachment; filename=\"h_a _1_.pdf\"; filename*=UTF-8''h%C3%B3a%20%221%22.pdf"
    )


@pytest.mark.parametrize("name", ["FILES_MAX_BYTES", "FILES_QUOTA_BYTES"])
def test_names_a_wrong_variable(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    monkeypatch.setenv(name, "10MB")
    get_storage_settings.cache_clear()
    with pytest.raises(ConfigError, match=name):
        get_storage_settings()


@pytest.fixture
def session() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    with Session(engine) as current:
        yield current
    engine.dispose()


def key(last: int) -> str:
    return f"00000000-0000-0000-0000-00000000000{last}"


def put(folder: Path, name: str, days: float = 0) -> None:
    path = folder / name
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(b"x")
    then = time.time() - days * service.DAY
    os.utime(path, (then, then))


def test_st_13_cleans_only_old_files_without_a_row(folder: Path, session: Session) -> None:
    session.add(StoredFile(owner_id=1, key=key(0), name="a", type="application/pdf", size=1))
    session.commit()
    put(folder, key(0), 8)
    put(folder, key(1), 8)
    put(folder, key(2))
    put(folder, f"tmp/{key(3)}", 2)
    put(folder, f"tmp/{key(4)}")
    put(folder, "photo.jpg", 30)
    settings = StorageSettings()
    assert service.clean(session, settings, dry_run=True) == 2
    assert service.clean(session, settings) == 2
    assert stored(folder) == sorted([key(0), key(2), "photo.jpg"])
    assert temporary(folder) == [key(4)]


def test_st_13_stops_when_the_database_knows_no_file(folder: Path, session: Session) -> None:
    assert service.clean(session, StorageSettings()) == 0
    put(folder, key(1), 8)
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        service.clean(session, StorageSettings())
    assert service.clean(session, StorageSettings(), force=True) == 1


def test_runs_as_a_command(
    folder: Path,
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    engine = session.get_bind()
    monkeypatch.setattr(command, "get_engine", lambda: engine)
    put(folder, key(1), 8)
    assert command.main([]) == 1
    assert command.main(["--force", "--dry-run"]) == 0
    assert "Would remove 1 files." in capsys.readouterr().out
