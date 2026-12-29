import asyncio
import json
import logging
import socket
import threading
import time
from collections.abc import Callable, Iterator

import httpx2
import pytest
import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from app import observability
from app.config import get_settings
from app.db import get_session
from app.main import create_app

Lines = list[dict[str, object]]


@pytest.fixture
def app(monkeypatch: pytest.MonkeyPatch) -> Iterator[FastAPI]:
    monkeypatch.setenv("LOG_FORMAT", "json")
    get_settings.cache_clear()
    app = create_app()

    @app.get("/api/probe")
    async def probe() -> str:
        # Long enough for another request to start in between.
        await asyncio.sleep(0.02)
        logging.getLogger("probe").info("working")
        return "ok"

    # Not async: FastAPI runs it on another thread.
    @app.get("/api/probe/thread")
    def thread() -> str:
        logging.getLogger("probe").info("working")
        return "ok"

    @app.get("/api/probe/boom")
    def boom() -> None:
        raise RuntimeError('relation "item" does not exist')

    @app.get("/api/probe/server-error")
    def server_error() -> None:
        raise HTTPException(500, "the password is wrong")

    @app.get("/api/probe/conflict")
    def conflict() -> None:
        raise HTTPException(409, "already there")

    @app.post("/api/probe/stream")
    async def stream(request: Request) -> None:
        async for _ in request.stream():
            pass

    @app.post("/api/probe/late-failure")
    async def late_failure(request: Request) -> None:
        try:
            async for _ in request.stream():
                pass
        except Exception as error:
            raise RuntimeError("the disk is full") from error

    yield app
    monkeypatch.undo()
    get_settings.cache_clear()


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as test_client:
        yield test_client


def lines(capsys: pytest.CaptureFixture[str]) -> Lines:
    return [json.loads(line) for line in capsys.readouterr().out.splitlines()]


@pytest.mark.parametrize(
    ("method", "path", "status", "message", "error"),
    [
        ("GET", "/api/nothing", 404, "Cannot GET /api/nothing", "Not Found"),
        ("DELETE", "/api/health", 405, "Method Not Allowed", "Method Not Allowed"),
        ("GET", "/api/probe/conflict", 409, "already there", "Conflict"),
    ],
)
def test_er_01_answers_in_the_common_format(
    client: TestClient, method: str, path: str, status: int, message: str, error: str
) -> None:
    response = client.request(method, path)
    assert response.status_code == status
    assert response.json() == {"statusCode": status, "message": message, "error": error}
    assert response.headers["x-request-id"]
    if status == 405:
        assert response.headers["allow"] == "GET"


def test_lg_06_tags_the_events_of_a_request_with_its_id(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    tagged: list[str] = []
    monkeypatch.setattr(observability, "tag", tagged.append)
    client.get("/api/probe/server-error", headers={"x-request-id": "trace-tag"})
    assert tagged == ["trace-tag"]


def test_answers_a_status_without_a_standard_name(app: FastAPI) -> None:
    @app.get("/api/probe/unusual")
    def unusual() -> None:
        raise HTTPException(499, "client went away")

    response = TestClient(app).get("/api/probe/unusual")
    assert response.status_code == 499
    assert response.json() == {"statusCode": 499, "message": "client went away", "error": "Error"}


@pytest.mark.parametrize("path", ["boom", "server-error"])
def test_er_02_hides_the_cause_of_a_500(client: TestClient, path: str) -> None:
    response = client.get(f"/api/probe/{path}")
    assert response.status_code == 500
    assert response.json() == {
        "statusCode": 500,
        "message": "Internal server error",
        "error": "Internal Server Error",
    }


def test_lg_06_logs_a_500_once_with_the_request_id_and_the_stack(
    client: TestClient, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    reported: list[str] = []
    monkeypatch.setattr(observability, "report", lambda _, request_id: reported.append(request_id))
    response = client.get("/api/probe/boom", headers={"x-request-id": "trace-500"})
    assert response.headers["x-request-id"] == "trace-500"
    errors = [line for line in lines(capsys) if line["level"] == "error"]
    assert len(errors) == 1
    assert errors[0]["requestId"] == "trace-500"
    assert "does not exist" in str(errors[0]["msg"])
    assert "in boom" in str(errors[0]["stack"])
    assert reported == ["trace-500"]


@pytest.mark.parametrize("path", ["/api/probe", "/api/probe/thread"])
def test_lg_01_puts_the_request_id_in_the_header_and_in_every_line(
    client: TestClient, capsys: pytest.CaptureFixture[str], path: str
) -> None:
    request_id = client.get(path).headers["x-request-id"]
    assert request_id
    working, request = lines(capsys)
    assert working["requestId"] == request["requestId"] == request_id
    assert working["msg"] == "working"
    assert request["level"] == "info"
    assert (request["msg"], request["method"], request["path"], request["status"]) == (
        "request",
        "GET",
        path,
        200,
    )
    assert str(request["time"]).endswith("Z")
    assert isinstance(request["ms"], int)


def test_lg_02_keeps_a_well_formed_id_of_the_caller(client: TestClient) -> None:
    response = client.get("/api/probe", headers={"x-request-id": "Abc_123-z"})
    assert response.headers["x-request-id"] == "Abc_123-z"


@pytest.mark.parametrize("sent", ["", "x" * 65, "a b", '{"level":"error"}'])
def test_lg_02_replaces_any_other_id(client: TestClient, sent: str) -> None:
    received = client.get("/api/probe", headers={"x-request-id": sent}).headers["x-request-id"]
    assert received != sent
    assert 0 < len(received) <= 64


def test_lg_03_does_not_mix_up_the_ids_of_requests_that_run_together(
    app: FastAPI, capsys: pytest.CaptureFixture[str]
) -> None:
    ids = ["one", "two", "three"]

    async def together() -> None:
        transport = httpx2.ASGITransport(app=app)
        async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
            await asyncio.gather(
                *(client.get("/api/probe", headers={"x-request-id": i}) for i in ids)
            )

    asyncio.run(together())
    logged = lines(capsys)
    for msg in ("working", "request"):
        assert sorted(str(x["requestId"]) for x in logged if x["msg"] == msg) == sorted(ids)


def test_lg_04_never_logs_the_query_the_body_cookies_or_the_authorization(
    client: TestClient, capsys: pytest.CaptureFixture[str]
) -> None:
    client.post(
        "/api/items?token=private-query",
        headers={"cookie": "session=private-cookie", "authorization": "Bearer private-token"},
        json={"title": "private-body", "extra": "private-extra"},
    )
    output = capsys.readouterr().out
    assert '"path": "/api/items"' in output
    assert "private-" not in output


def test_logs_the_health_check_only_when_it_fails(
    app: FastAPI, capsys: pytest.CaptureFixture[str]
) -> None:
    # A factory: a parameter of the dependency itself would be read from the request.
    def sessions(engine: Engine) -> Callable[[], Iterator[Session]]:
        def session() -> Iterator[Session]:
            with Session(engine) as current:
                yield current

        return session

    for url, status in (("sqlite://", 200), ("sqlite:////no/such/directory/app.db", 503)):
        engine = create_engine(url, connect_args={"check_same_thread": False})
        app.dependency_overrides[get_session] = sessions(engine)
        assert TestClient(app).get("/api/health").status_code == status
        engine.dispose()
    assert [(x["path"], x["status"]) for x in lines(capsys)] == [("/api/health", 503)]


def test_writes_readable_lines_on_a_developer_machine(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("LOG_FORMAT", "")
    get_settings.cache_clear()
    with TestClient(create_app()) as client:
        client.get("/api/nothing", headers={"x-request-id": "trace-dev"})
    get_settings.cache_clear()
    output = capsys.readouterr().out
    assert "[trace-dev]" in output
    assert "GET /api/nothing 404" in output


def leave(app: FastAPI, capsys: pytest.CaptureFixture[str], path: str) -> Lines:
    """Leaves a real server halfway through a body. Returns the lines logged."""
    listener = socket.create_server(("127.0.0.1", 0))
    config = uvicorn.Config(app, lifespan="off", log_config=None, timeout_graceful_shutdown=1)
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
    thread.start()
    head = f"POST {path} HTTP/1.1\r\nHost: api\r\nContent-Length: 100\r\n\r\nabc"
    logged: Lines = []
    try:
        with socket.create_connection(("127.0.0.1", listener.getsockname()[1])) as client:
            client.sendall(head.encode())
            time.sleep(0.2)
        deadline = time.monotonic() + 2
        while not any(x["msg"] == "request" for x in logged) and time.monotonic() < deadline:
            time.sleep(0.01)
            logged += lines(capsys)
    finally:
        server.should_exit = True
        thread.join(5)
        listener.close()
    return logged


@pytest.mark.parametrize(
    ("path", "status", "errors"),
    [("/api/probe/stream", 499, []), ("/api/probe/late-failure", 500, ["the disk is full"])],
)
def test_a_client_that_leaves_is_not_an_error_but_a_failure_after_it_is(
    app: FastAPI,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
    path: str,
    status: int,
    errors: list[str],
) -> None:
    reported: list[str] = []
    monkeypatch.setattr(observability, "report", lambda error, _: reported.append(str(error)))
    logged = leave(app, capsys, path)
    assert [x["status"] for x in logged if x["msg"] == "request"] == [status]
    assert [x["msg"] for x in logged if x["level"] == "error"] == errors
    assert reported == errors
