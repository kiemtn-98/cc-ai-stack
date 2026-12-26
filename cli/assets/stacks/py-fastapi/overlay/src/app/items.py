"""Sample resource showing the layers. Replace it with the first real feature."""

import base64
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import Item

router = APIRouter(prefix="/items")
SessionDep = Annotated[Session, Depends(get_session)]
# The largest value of the integer id column.
MAX_ID = 2**31 - 1


def encode_cursor(item_id: int) -> str:
    """Opaque to clients, so what is inside can change without breaking them."""
    return base64.urlsafe_b64encode(str(item_id).encode()).decode().rstrip("=")


def decode_cursor(cursor: str) -> int:
    try:
        item_id = int(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
    except ValueError:
        item_id = 0
    # Encoding it again must give the same text: the decoder skips what it does not understand.
    if not 1 <= item_id <= MAX_ID or encode_cursor(item_id) != cursor:
        raise HTTPException(400, ["cursor is not valid"])
    return item_id


class CreateItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Annotated[
        str,
        StringConstraints(
            strict=True,
            strip_whitespace=True,
            min_length=1,
            max_length=200,
            pattern=r"^[^\x00]*$",
        ),
    ]


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    created_at: datetime = Field(serialization_alias="createdAt")

    @field_validator("created_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        """The column has no time zone and holds UTC."""
        return value.replace(tzinfo=UTC)


class ItemPage(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    items: list[ItemOut]
    next_cursor: str | None = Field(serialization_alias="nextCursor")


@router.get("", response_model=ItemPage)
def list_items(
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    cursor: str | None = None,
) -> dict[str, object]:
    # By id and not by offset: items added meanwhile neither repeat nor hide others.
    query = select(Item).order_by(Item.id.desc()).limit(limit + 1)
    if cursor is not None:
        query = query.where(Item.id < decode_cursor(cursor))
    rows = session.scalars(query).all()
    items = rows[:limit]
    return {
        "items": items,
        "next_cursor": encode_cursor(items[-1].id) if len(rows) > limit else None,
    }


@router.post("", response_model=ItemOut, status_code=201)
def create_item(body: CreateItem, session: SessionDep) -> Item:
    item = Item(title=body.title)
    session.add(item)
    session.commit()
    return item
