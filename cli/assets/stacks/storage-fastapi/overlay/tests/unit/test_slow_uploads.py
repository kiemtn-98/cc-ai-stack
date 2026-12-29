"""An upload that stops arriving. A real server and socket: the test client sends a body at once."""

import socket
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
import uvicorn
from fastapi.testclient import TestClient

from app.storage import service
from app.storage.settings import get_storage_settings

WAIT = 0.3


def pdf(length: int = 20) -> bytes:
    return b"%PDF-1.7".ljust(length, b".")


@pytest.fixture(autouse=True)
def folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FILES_DIR", str(tmp_path))
    monkeypatch.setattr(service, "IDLE_SECONDS", WAIT)
    get_storage_settings.cache_clear()
    yield tmp_path
    get_storage_settings.cache_clear()


@pytest.fixture
def port(client: TestClient) -> Iterator[int]:
    listener = socket.create_server(("127.0.0.1", 0))
    config = uvicorn.Config(
        client.app, lifespan="off", log_config=None, timeout_graceful_shutdown=1
    )
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
    thread.start()
    yield listener.getsockname()[1]
    server.should_exit = True
    thread.join(5)
    listener.close()


@pytest.fixture
def upload(client: TestClient, port: int) -> Iterator[Callable[[int, bytes], "Upload"]]:
    opened: list[Upload] = []

    def begin(length: int, part: bytes) -> Upload:
        opened.append(Upload(client, port, length, part))
        return opened[-1]

    yield begin
    for one in opened:
        one.socket.close()


class Upload:
    """The headers of an upload of the signed-in account, and the first part of its body."""

    def __init__(self, client: TestClient, port: int, length: int, part: bytes) -> None:
        self.socket = socket.create_connection(("127.0.0.1", port), timeout=10 * WAIT)
        cookie = "; ".join(f"{name}={value}" for name, value in client.cookies.items())
        head = (
            "POST /api/files?name=a.pdf HTTP/1.1\r\nHost: api\r\n"
            f"Cookie: {cookie}\r\nContent-Type: application/octet-stream\r\n"
            f"Content-Length: {length}\r\n\r\n"
        )
        self.socket.sendall(head.encode() + part)

    def status(self) -> int:
        answer = self.socket.recv(65536)
        return int(answer.split()[1])


def test_an_upload_that_stops_arriving_is_cut_off(
    client: TestClient, upload: Callable, folder: Path
) -> None:
    hung = upload(100, pdf())
    assert hung.status() == 400
    deadline = time.monotonic() + 1
    while list((folder / "tmp").glob("*")) and time.monotonic() < deadline:
        time.sleep(0.01)
    assert [p for p in folder.rglob("*") if p.is_file()] == []
    assert client.get("/api/files").json()["items"] == []


def test_a_client_that_leaves_during_its_upload_leaves_nothing(
    client: TestClient, upload: Callable, folder: Path
) -> None:
    def temporary() -> int:
        return len(list((folder / "tmp").glob("*")))

    gone = upload(100, pdf())
    deadline = time.monotonic() + WAIT
    while not temporary() and time.monotonic() < deadline:
        time.sleep(0.005)
    gone.socket.close()
    deadline = time.monotonic() + 1
    while temporary() and time.monotonic() < deadline:
        time.sleep(0.01)
    assert [p for p in folder.rglob("*") if p.is_file()] == []
    assert client.get("/api/files").json()["items"] == []
    assert upload(20, pdf()).status() == 201


def test_hung_uploads_give_their_places_back(upload: Callable, folder: Path) -> None:
    hung = []
    for count in range(1, service.UPLOADS_AT_ONCE + 1):
        hung.append(upload(100, pdf()))
        # The unit database has one connection: wait until this one is past its queries.
        deadline = time.monotonic() + WAIT
        while len(list((folder / "tmp").glob("*"))) < count and time.monotonic() < deadline:
            time.sleep(0.005)
    assert [one.status() for one in hung] == [400] * service.UPLOADS_AT_ONCE
    assert upload(20, pdf()).status() == 201


def test_a_slow_upload_that_keeps_arriving_is_taken(upload: Callable) -> None:
    content = pdf(48)
    slow = upload(len(content), content[:8])
    # Eight pauses of a third of the limit: together far longer than it.
    for start in range(8, len(content), 5):
        time.sleep(WAIT / 3)
        slow.socket.sendall(content[start : start + 5])
    assert slow.status() == 201


def test_a_refusal_arrives_while_the_body_is_not_sent(client: TestClient, upload: Callable) -> None:
    owner = client.get("/api/auth/me").json()["id"]
    service._running[owner] = service.UPLOADS_AT_ONCE
    try:
        assert upload(100, pdf()).status() == 429
    finally:
        del service._running[owner]
