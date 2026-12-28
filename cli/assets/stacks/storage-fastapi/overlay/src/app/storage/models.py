"""The uploaded files; their content is on the disk under "key". migrations/env.py imports this."""

from datetime import datetime

from sqlalchemy import Index, Text, func
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class StoredFile(Base):
    __tablename__ = "files"
    __table_args__ = (Index("ix_files_owner_id_id", "owner_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    # The account the file belongs to (users.id).
    owner_id: Mapped[int] = mapped_column()
    key: Mapped[str] = mapped_column(Text, unique=True)
    name: Mapped[str] = mapped_column(Text)
    type: Mapped[str] = mapped_column(Text)
    size: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(
        postgresql.TIMESTAMP(precision=3), server_default=func.now()
    )
