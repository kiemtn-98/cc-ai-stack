import re
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.guard import require_json, require_user
from app.auth.models import User
from app.db import get_session
from app.items import decode_cursor, encode_cursor
from app.storage import service
from app.storage.content import attachment, clean_name
from app.storage.models import StoredFile
from app.storage.settings import StorageSettings, get_storage_settings

BINARY_TYPE = re.compile(r"application/octet-stream\s*(;|$)", re.IGNORECASE)
# The largest value of the integer id column.
MAX_ID = 2**31 - 1

router = APIRouter(prefix="/files")
SessionDep = Annotated[Session, Depends(get_session)]
UserDep = Annotated[User, Depends(require_user)]
SettingsDep = Annotated[StorageSettings, Depends(get_storage_settings)]


def require_bytes(request: Request) -> None:
    """A file route insists on the header: another site can send bytes without any, and no
    preflight would ask.
    """
    if not BINARY_TYPE.match(request.headers.get("content-type", "")):
        raise HTTPException(415, "Send application/octet-stream")


def file_id(value: str) -> int:
    number = int(value) if re.fullmatch(r"\d{1,10}", value) else 0
    if not 1 <= number <= MAX_ID:
        raise HTTPException(404, "No such file")
    return number


class FileOut(BaseModel):
    """What the clients see: the key of the file on the disk stays here."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    type: str
    size: int
    created_at: datetime = Field(serialization_alias="createdAt")

    @field_validator("created_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=UTC)


class FilePage(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    items: list[FileOut]
    next_cursor: str | None = Field(serialization_alias="nextCursor")


@router.post(
    "",
    response_model=FileOut,
    status_code=201,
    dependencies=[Depends(require_bytes)],
    openapi_extra={
        "requestBody": {
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            }
        }
    },
)
async def upload(
    request: Request,
    user: UserDep,
    session: SessionDep,
    settings: SettingsDep,
    name: str | None = None,
) -> StoredFile:
    """The body of the request is the file itself."""
    clean = clean_name(name)
    if clean is None:
        raise HTTPException(400, ["name must be the name of the file, at most 255 characters"])
    return await service.upload(session, settings, user.id, clean, request.stream())


@router.get("", response_model=FilePage)
def list_files(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
) -> dict[str, object]:
    query = select(StoredFile).where(StoredFile.owner_id == user.id)
    if cursor is not None:
        query = query.where(StoredFile.id < decode_cursor(cursor))
    rows = session.scalars(query.order_by(StoredFile.id.desc()).limit(limit + 1)).all()
    items = rows[:limit]
    return {
        "items": items,
        "next_cursor": encode_cursor(items[-1].id) if len(rows) > limit else None,
    }


@router.get("/{value}/content")
def content(value: str, user: UserDep, session: SessionDep, settings: SettingsDep) -> FileResponse:
    file = service.find(session, user.id, file_id(value))
    # The connection goes back to the pool before the file is sent, however slowly it is read.
    session.close()
    # Always saved, never shown: a browser must not run what somebody uploaded.
    return FileResponse(
        settings.files_dir / file.key,
        media_type=file.type,
        headers={
            "Content-Disposition": attachment(file.name),
            "X-Content-Type-Options": "nosniff",
            # Without this a browser may keep it, and show it after sign-out or deletion.
            "Cache-Control": "private, no-store",
        },
    )


@router.delete("/{value}", status_code=204, dependencies=[Depends(require_json)])
def delete(value: str, user: UserDep, session: SessionDep, settings: SettingsDep) -> Response:
    service.remove(session, settings, user.id, file_id(value))
    return Response(status_code=204)
