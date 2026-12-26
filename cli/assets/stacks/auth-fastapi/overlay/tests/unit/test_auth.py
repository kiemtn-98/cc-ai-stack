"""The routes and the guard; tests/e2e/test_auth.py runs the same promises on PostgreSQL."""

import logging
import threading
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth import service
from app.auth.limit import ATTEMPTS, MAX_KEYS, WINDOW_SECONDS, LoginLimit
from app.auth.models import RefreshToken, User
from app.auth.settings import get_auth_settings
from app.auth.tokens import ISSUER, token_hash
from app.config import ConfigError
from app.db import get_session
from app.main import create_app

SECRET = "unit-tests-only-secret-0123456789abcdef"
ACCOUNT = {"email": "a@example.test", "password": "long-enough"}
APP = {"x-auth-mode": "token"}


@pytest.fixture(autouse=True)
def settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("JWT_SECRET", SECRET)
    monkeypatch.setenv("AUTH_REGISTRATION", "")
    get_auth_settings.cache_clear()
    yield
    get_auth_settings.cache_clear()


def database(client: TestClient) -> Session:
    override = client.app.dependency_overrides[get_session]  # type: ignore[attr-defined]
    return next(override())  # type: ignore[no-any-return]


def register(client: TestClient) -> dict[str, str]:
    """Signs up and hands over the cookies, leaving the client without any."""
    assert client.post("/api/auth/register", json=ACCOUNT).status_code == 201
    cookies = dict(client.cookies)
    client.cookies.clear()
    return cookies


def send(client: TestClient, path: str, cookies: dict[str, str], **options: object) -> int:
    client.cookies.clear()
    header = "; ".join(f"{name}={value}" for name, value in cookies.items())
    response = client.post(f"/api/auth/{path}", headers={"cookie": header}, **options)  # type: ignore[arg-type]
    client.cookies.clear()
    return response.status_code


def test_c_api_01_creates_an_account_and_sets_the_two_cookies(anonymous: TestClient) -> None:
    response = anonymous.post("/api/auth/register", json=ACCOUNT)
    assert response.status_code == 201
    assert response.json() == {"id": 1, "email": ACCOUNT["email"]}
    access, refresh = response.headers.get_list("set-cookie")
    assert access.startswith("access_token=")
    for part in ("HttpOnly", "Max-Age=900", "Path=/api;", "SameSite=lax"):
        assert part in access
    assert refresh.startswith("refresh_token=")
    for part in ("HttpOnly", "Path=/api/auth;", "SameSite=strict"):
        assert part in refresh


def test_c_api_20_marks_the_cookies_secure_only_over_https(anonymous: TestClient) -> None:
    plain = anonymous.post("/api/auth/register", json=ACCOUNT)
    assert "Secure" not in "".join(plain.headers.get_list("set-cookie"))
    secure = anonymous.post("/api/auth/login", json=ACCOUNT, headers={"x-forwarded-proto": "https"})
    assert all("Secure" in value for value in secure.headers.get_list("set-cookie"))


def test_c_api_02_keeps_one_account_per_address(anonymous: TestClient) -> None:
    register(anonymous)
    again = {**ACCOUNT, "email": "  A@Example.TEST "}
    assert anonymous.post("/api/auth/register", json=again).status_code == 409


@pytest.mark.parametrize(
    "body",
    [
        {"email": "nonsense", "password": "long-enough"},
        {"email": "a\u0000@example.test", "password": "long-enough"},
        {"email": f"{'a' * 250}@example.test", "password": "long-enough"},
        {"email": ACCOUNT["email"], "password": "short"},
        {"email": ACCOUNT["email"], "password": "x" * 129},
        {"email": ACCOUNT["email"]},
        {**ACCOUNT, "admin": True},
    ],
)
def test_c_api_03_refuses_a_wrong_account(anonymous: TestClient, body: dict[str, object]) -> None:
    assert anonymous.post("/api/auth/register", json=body).status_code == 400
    assert database(anonymous).scalars(select(User)).all() == []


# Half of a surrogate pair is no character: neither UTF-8 nor the database takes it.
@pytest.mark.parametrize(
    "body",
    [
        rb'{"email": "a@example.test", "password": "\ud800abcdefgh"}',
        rb'{"email": "a\udc00@example.test", "password": "long-enough"}',
    ],
)
@pytest.mark.parametrize("path", ["/api/auth/register", "/api/auth/login"])
def test_c_api_03_refuses_half_a_character(anonymous: TestClient, path: str, body: bytes) -> None:
    headers = {"content-type": "application/json"}
    assert anonymous.post(path, content=body, headers=headers).status_code == 400


@pytest.mark.parametrize("path", ["/api/auth/register", "/api/items"])
def test_c_api_03_takes_json_only(anonymous: TestClient, path: str) -> None:
    assert anonymous.post(path, data=ACCOUNT).status_code == 415
    assert database(anonymous).scalars(select(User)).all() == []


def test_c_api_05_does_not_say_which_accounts_exist(anonymous: TestClient) -> None:
    register(anonymous)
    wrong = anonymous.post("/api/auth/login", json={**ACCOUNT, "password": "not-this-one"})
    unknown = anonymous.post("/api/auth/login", json={**ACCOUNT, "email": "b@example.test"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert wrong.json() == {
        "statusCode": 401,
        "message": "Invalid email or password",
        "error": "Unauthorized",
    }


def test_c_api_06_07_lets_only_a_valid_access_token_through(anonymous: TestClient) -> None:
    cookies = register(anonymous)

    def status(token: str) -> int:
        headers = {"cookie": f"access_token={token}"}
        return anonymous.get("/api/items", headers=headers).status_code

    assert status(cookies["access_token"]) == 200
    me = anonymous.get(
        "/api/auth/me", headers={"cookie": f"access_token={cookies['access_token']}"}
    )
    assert me.json() == {"id": 1, "email": ACCOUNT["email"]}
    soon = datetime.now(UTC) + timedelta(minutes=1)
    good = {"sub": "1", "iss": ISSUER, "exp": soon}
    bad = [
        "",
        "nonsense",
        jwt.encode(good, "", algorithm="none"),
        jwt.encode(good, "y" * 32),
        jwt.encode({**good, "exp": datetime.now(UTC) - timedelta(seconds=1)}, SECRET),
        jwt.encode({"sub": "1", "iss": ISSUER}, SECRET),
        jwt.encode({**good, "iss": "other"}, SECRET),
        jwt.encode({**good, "sub": "999"}, SECRET),
        jwt.encode({**good, "sub": "99999999999999999999"}, SECRET),
        jwt.encode({**good, "sub": "x"}, SECRET),
    ]
    for token in bad:
        assert status(token) == 401
    assert anonymous.get("/api/health").status_code == 200


def test_c_api_08_09_a_refresh_token_works_once(anonymous: TestClient) -> None:
    first = register(anonymous)
    anonymous.cookies.clear()
    renewed = anonymous.post(
        "/api/auth/refresh", headers={"cookie": f"refresh_token={first['refresh_token']}"}
    )
    assert renewed.status_code == 204
    second = dict(anonymous.cookies)
    assert second["refresh_token"] != first["refresh_token"]
    assert send(anonymous, "refresh", first) == 401
    # A second use ends the session: the newest token is gone too.
    assert send(anonymous, "refresh", second) == 401


def test_c_api_10_refuses_an_expired_or_unknown_refresh_token(anonymous: TestClient) -> None:
    cookies = register(anonymous)
    with database(anonymous) as session:
        session.execute(update(RefreshToken).values(expires_at=datetime(2000, 1, 1)))
        session.commit()
    assert send(anonymous, "refresh", cookies) == 401
    assert send(anonymous, "refresh", {"refresh_token": "unknown"}) == 401
    assert send(anonymous, "refresh", {}) == 401


def test_c_api_11_ends_the_session_on_logout_also_without_one(anonymous: TestClient) -> None:
    cookies = register(anonymous)
    header = {"cookie": f"refresh_token={cookies['refresh_token']}"}
    response = anonymous.post("/api/auth/logout", headers=header)
    assert response.status_code == 204
    assert all("Max-Age=0" in value for value in response.headers.get_list("set-cookie"))
    assert send(anonymous, "refresh", cookies) == 401
    assert send(anonymous, "logout", {}) == 204
    assert send(anonymous, "logout", {"refresh_token": "unknown"}) == 204


def test_c_api_12_19_limits_the_attempts_of_one_address_on_one_email(
    anonymous: TestClient,
) -> None:
    register(anonymous)

    def guess(address: str, email: str = ACCOUNT["email"]) -> int:
        body = {"email": email, "password": "not-this-one"}
        headers = {"x-forwarded-for": address}
        return anonymous.post("/api/auth/login", json=body, headers=headers).status_code

    # What the caller puts in front of the address of the proxy changes nothing.
    for number in range(ATTEMPTS):
        assert guess(f"10.0.0.{number}, 192.0.2.1") == 401
    assert guess("192.0.2.1") == 429
    assert guess("192.0.2.2") == 401
    assert guess("192.0.2.1", "b@example.test") == 401


def test_c_api_14_21_gives_an_app_its_tokens_and_no_cookie(anonymous: TestClient) -> None:
    registered = anonymous.post("/api/auth/register", json=ACCOUNT, headers=APP)
    assert registered.status_code == 201
    assert registered.headers.get_list("set-cookie") == []
    bearer = {"authorization": f"Bearer {registered.json()['accessToken']}"}
    assert anonymous.get("/api/items", headers=bearer).status_code == 200
    body = {"refreshToken": registered.json()["refreshToken"]}
    renewed = anonymous.post("/api/auth/refresh", json=body, headers=APP)
    assert renewed.status_code == 200
    assert set(renewed.json()) == {"accessToken", "refreshToken"}
    assert renewed.headers.get_list("set-cookie") == []
    latest = {"refreshToken": renewed.json()["refreshToken"]}
    assert anonymous.post("/api/auth/logout", json=latest, headers=APP).status_code == 204
    assert anonymous.post("/api/auth/refresh", json=latest, headers=APP).status_code == 401


def test_c_api_21_never_turns_the_cookie_into_tokens_in_the_body(anonymous: TestClient) -> None:
    cookies = register(anonymous)
    header = {**APP, "cookie": f"refresh_token={cookies['refresh_token']}"}
    assert anonymous.post("/api/auth/refresh", headers=header).status_code == 401


def test_c_api_17_can_refuse_new_accounts(
    anonymous: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AUTH_REGISTRATION", "closed")
    get_auth_settings.cache_clear()
    response = anonymous.post("/api/auth/register", json=ACCOUNT)
    assert response.status_code == 403
    assert database(anonymous).scalars(select(User)).all() == []


def test_c_api_16_stores_neither_the_password_nor_the_token(anonymous: TestClient) -> None:
    cookies = register(anonymous)
    with database(anonymous) as session:
        user = session.scalars(select(User)).one()
        stored = session.scalars(select(RefreshToken)).one()
    assert user.password_hash.startswith("$argon2id$")
    assert ACCOUNT["password"] not in user.password_hash
    assert stored.token_hash == token_hash(cookies["refresh_token"])
    assert cookies["refresh_token"] not in stored.token_hash


def test_c_api_16_22_answers_errors_in_one_shape_and_logs_no_secret(
    anonymous: TestClient, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    caplog.set_level(logging.DEBUG)
    cookies = register(anonymous)
    wrong = {**ACCOUNT, "password": "not-this-one"}
    errors = [anonymous.post("/api/auth/register", json=ACCOUNT)]
    for _ in range(ATTEMPTS):
        anonymous.post("/api/auth/login", json=wrong)
    errors.append(anonymous.post("/api/auth/login", json=ACCOUNT))
    assert send(anonymous, "refresh", cookies) == 204
    header = {"cookie": f"refresh_token={cookies['refresh_token']}"}
    errors.append(anonymous.post("/api/auth/refresh", headers=header))
    monkeypatch.setenv("AUTH_REGISTRATION", "closed")
    get_auth_settings.cache_clear()
    errors.append(anonymous.post("/api/auth/register", json=ACCOUNT))
    assert [response.status_code for response in errors] == [409, 429, 401, 403]
    for response in errors:
        assert set(response.json()) == {"statusCode", "message", "error"}
        assert response.headers["x-request-id"]
    logged = caplog.text + str([record.__dict__.get("fields") for record in caplog.records])
    assert "Sign-in refused" in logged
    for secret in (ACCOUNT["email"], ACCOUNT["password"], "not-this-one", *cookies.values()):
        assert secret not in logged


@pytest.mark.parametrize(
    ("name", "value"),
    [("JWT_SECRET", ""), ("JWT_SECRET", "secret-pass"), ("AUTH_REGISTRATION", "secret-pass")],
)
def test_c_api_15_stops_on_a_wrong_value_without_printing_it(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pytest.TempPathFactory, name: str, value: str
) -> None:
    # Away from the .env file of the repository.
    monkeypatch.chdir(tmp_path)  # type: ignore[arg-type]
    monkeypatch.setenv(name, value)
    get_auth_settings.cache_clear()
    with pytest.raises(ConfigError, match=name) as raised:
        get_auth_settings()
    assert "secret-pass" not in str(raised.value)


def test_the_count_of_attempts_starts_again_after_its_window() -> None:
    limit = LoginLimit()
    for _ in range(ATTEMPTS):
        limit.attempt("a", now=0)
    with pytest.raises(Exception, match="429"):
        limit.attempt("a", now=1)
    limit.attempt("a", now=WINDOW_SECONDS)


def test_the_count_of_attempts_does_not_grow_without_end() -> None:
    limit = LoginLimit()
    for number in range(MAX_KEYS + 50):
        limit.attempt(f"key {number}", now=0 if number < 100 else WINDOW_SECONDS + 1)
    limit.attempt("last", now=WINDOW_SECONDS + 1)
    assert len(limit.entries) <= MAX_KEYS


def test_c_api_15_the_application_does_not_start_without_a_secret(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pytest.TempPathFactory
) -> None:
    monkeypatch.chdir(tmp_path)  # type: ignore[arg-type]
    monkeypatch.setenv("JWT_SECRET", "")
    get_auth_settings.cache_clear()
    with pytest.raises(ConfigError, match="JWT_SECRET"):
        create_app()


def test_hashes_a_few_passwords_at_a_time_with_little_memory() -> None:
    # Every request has a thread, and each hash takes this much memory.
    assert service.hash_password("long-enough").startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    for _ in range(service.HASHES_AT_ONCE):
        service.hashing.acquire()
    done = threading.Event()

    def hash_one() -> None:
        service.hash_password("long-enough")
        done.set()

    waiting = threading.Thread(target=hash_one)
    waiting.start()
    assert not done.wait(0.3)
    for _ in range(service.HASHES_AT_ONCE):
        service.hashing.release()
    assert done.wait(5)
    waiting.join()
