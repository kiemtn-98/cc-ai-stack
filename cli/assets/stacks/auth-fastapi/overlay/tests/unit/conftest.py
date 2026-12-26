"""Unit tests run against an in-memory database, so they need no server."""

import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

# The application checks its variables when it is imported; no server is needed behind this one.
os.environ.setdefault("DATABASE_URL", "postgresql://unit:unit@localhost:5432/unit")
os.environ.setdefault("JWT_SECRET", "unit-tests-only-secret-0123456789abcdef")

from app.db import get_session  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import Base  # noqa: E402


@pytest.fixture
def anonymous() -> Iterator[TestClient]:
    """A client that has not signed in."""
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)

    def session() -> Iterator[Session]:
        with Session(engine, expire_on_commit=False) as current:
            yield current

    app = create_app()
    app.dependency_overrides[get_session] = session
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()


@pytest.fixture
def client(anonymous: TestClient) -> TestClient:
    """Signed in: every resource asks for it. tests/unit/test_auth.py covers who is not."""
    account = {"email": "tests@example.test", "password": "unit-password-1234"}
    assert anonymous.post("/api/auth/register", json=account).status_code == 201
    return anonymous
