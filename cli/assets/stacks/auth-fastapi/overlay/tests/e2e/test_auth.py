"""The promises of sign-in that need PostgreSQL: its locks and its unique index."""

import threading
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import service
from app.auth.models import RefreshToken, User
from app.db import get_engine
from app.main import create_app

PASSWORD = "e2e-password-1234"


def account() -> dict[str, str]:
    return {"email": f"auth-{uuid.uuid4()}@example.test", "password": PASSWORD}


def new_client() -> TestClient:
    # FastAPI and pydantic are not safe to build an app with from two threads at once.
    assert threading.current_thread() is threading.main_thread()
    return TestClient(create_app())


def post(path: str, cookie: str = "", body: object = None) -> Callable[[], int]:
    """A request that is ready to be sent from another thread, and returns its status."""
    # A client of its own, so requests sent at once share no cookie jar.
    client = new_client()
    headers = {"cookie": cookie} if cookie else {}
    return lambda: client.post(f"/api/auth/{path}", headers=headers, json=body).status_code


def refresh_cookie(path: str, **options: object) -> str:
    client = new_client()
    response = client.post(f"/api/auth/{path}", **options)  # type: ignore[arg-type]
    assert response.status_code in (201, 204)
    return f"refresh_token={response.cookies['refresh_token']}"


def alive(email: str) -> list[RefreshToken]:
    with Session(get_engine()) as session:
        query = select(RefreshToken).join(User, User.id == RefreshToken.user_id)
        return list(
            session.scalars(query.where(User.email == email, RefreshToken.revoked_at.is_(None)))
        )


def test_needs_a_sign_in_for_the_items_and_not_for_the_health_check(client: TestClient) -> None:
    anonymous = TestClient(create_app())
    assert anonymous.get("/api/items").status_code == 401
    assert anonymous.post("/api/items", json={"title": "anonymous"}).status_code == 401
    assert anonymous.get("/api/health").status_code == 200


def test_creates_one_account_for_two_requests_at_once(client: TestClient) -> None:
    created = account()
    requests = [post("register", body=created) for _ in range(2)]
    with ThreadPoolExecutor(2) as pool:
        statuses = list(pool.map(lambda send: send(), requests))
    assert sorted(statuses) == [201, 409]
    assert len(alive(created["email"])) == 1


def test_c_api_18_one_of_two_refreshes_at_once_wins(client: TestClient) -> None:
    created = account()
    cookie = refresh_cookie("register", json=created)
    requests = [post("refresh", cookie) for _ in range(2)]
    with ThreadPoolExecutor(2) as pool:
        statuses = list(pool.map(lambda send: send(), requests))
    assert sorted(statuses) == [204, 401]
    assert alive(created["email"]) == []


# The session ends while a refresh of it has revoked the old token and not yet stored the new one.
@pytest.mark.parametrize("how", ["a logout", "a used token"])
def test_c_api_09_11_ending_a_session_during_a_refresh_leaves_no_token(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, how: str
) -> None:
    created = account()
    first = refresh_cookie("register", json=created)
    second = refresh_cookie("refresh", headers={"cookie": first})
    reached = Event()
    issue: Callable[[Session, int, str], tuple[str, str]] = service.issue

    def slow(session: Session, user_id: int, family_id: str) -> tuple[str, str]:
        reached.set()
        time.sleep(0.5)
        return issue(session, user_id, family_id)

    monkeypatch.setattr(service, "issue", slow)
    with ThreadPoolExecutor(2) as pool:
        refreshing = pool.submit(post("refresh", second))
        assert reached.wait(5)
        end = ("logout", second) if how == "a logout" else ("refresh", first)
        ending = pool.submit(post(*end))
        refreshing.result()
        ending.result()
    assert alive(created["email"]) == []
