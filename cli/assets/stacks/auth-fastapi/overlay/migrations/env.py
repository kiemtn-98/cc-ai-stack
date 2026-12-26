from alembic import context
from sqlalchemy import create_engine

from app.auth import models as auth_models  # noqa: F401  (adds its tables to Base)
from app.config import get_settings
from app.db import sqlalchemy_url
from app.models import Base

engine = create_engine(sqlalchemy_url(get_settings().database_url))
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
