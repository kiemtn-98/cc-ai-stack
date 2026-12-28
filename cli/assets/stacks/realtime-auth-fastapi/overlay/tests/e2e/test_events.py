"""Two copies of the API, started as the container starts them, on one database."""

import os
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from uuid import uuid4

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db import get_engine


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def start() -> tuple[subprocess.Popen[bytes], str]:
    port = free_port()
    server = subprocess.Popen(
        [sys.executable, "src/serve.py"], env={**os.environ, "PORT": str(port)}
    )
    url = f"http://127.0.0.1:{port}"
    for _ in range(100):
        try:
            httpx2.get(f"{url}/api/health", timeout=1)
            return server, url
        except httpx2.HTTPError:
            time.sleep(0.1)
    server.kill()
    raise RuntimeError("the API did not start")


@pytest.fixture(scope="module")
def servers(client: TestClient) -> Iterator[list[str]]:
    running = [start(), start()]
    yield [url for _, url in running]
    for server, _ in running:
        server.kill()
        server.wait()


@pytest.fixture(scope="module")
def browser(servers: list[str]) -> Iterator[httpx2.Client]:
    with httpx2.Client(timeout=10) as current:
        account = {"email": f"events-{uuid4().hex}@example.test", "password": "e2e-password-1234"}
        assert current.post(f"{servers[0]}/api/auth/register", json=account).status_code == 201
        # A copy starts to listen with its first stream: each one gets it now, so that the tests
        # below know that what they write is heard.
        for url in servers:
            with current.stream("GET", f"{url}/api/events") as stream:
                until(stream.iter_lines(), "data: *")
        yield current


def until(lines: Iterator[str], expected: str) -> list[str]:
    """What arrived up to and with "expected"."""
    seen = []
    for line in lines:
        seen.append(line)
        if line == expected:
            return seen
    raise AssertionError(f"the stream ended without {expected}: {seen}")


def add(browser: httpx2.Client, url: str) -> None:
    assert browser.post(f"{url}/api/items", json={"title": "live"}).status_code == 201


def test_rt13_refuses_a_stream_without_a_sign_in(servers: list[str]) -> None:
    assert httpx2.get(f"{servers[0]}/api/events").status_code == 401


def test_rt18_refuses_the_sixth_stream_of_an_account(
    servers: list[str], browser: httpx2.Client
) -> None:
    # The streams of the tests before may still be closing.
    time.sleep(0.5)
    open_streams = [browser.stream("GET", f"{servers[0]}/api/events") for _ in range(5)]
    responses = [stream.__enter__() for stream in open_streams]
    try:
        assert [response.status_code for response in responses] == [200] * 5
        assert browser.get(f"{servers[0]}/api/events").status_code == 429
        # None of them holds a connection to the database: the API still answers.
        assert browser.get(f"{servers[0]}/api/items").status_code == 200
    finally:
        for stream in open_streams:
            stream.__exit__(None, None, None)


def test_rt11_announces_what_one_copy_stored_to_the_clients_of_another(
    servers: list[str], browser: httpx2.Client
) -> None:
    with browser.stream("GET", f"{servers[1]}/api/events") as stream:
        lines = stream.iter_lines()
        until(lines, ": connected")
        add(browser, servers[0])
        until(lines, "data: items")


def test_rt12_announces_nothing_for_a_transaction_that_is_undone(
    servers: list[str], browser: httpx2.Client
) -> None:
    with browser.stream("GET", f"{servers[0]}/api/events") as stream:
        lines = stream.iter_lines()
        until(lines, ": connected")
        with get_engine().connect() as connection:
            connection.execute(text("INSERT INTO \"Item\" (title) VALUES ('undone')"))
            connection.rollback()
        # Sent after the one that was undone: it arrives first only if the other was never sent.
        with get_engine().begin() as connection:
            connection.execute(text("SELECT pg_notify('app_events', 'marker')"))
        assert "data: items" not in until(lines, "data: marker")


def test_rt15_listens_again_after_the_database_drops_the_connection(
    servers: list[str], browser: httpx2.Client
) -> None:
    with browser.stream("GET", f"{servers[0]}/api/events") as stream:
        lines = stream.iter_lines()
        until(lines, ": connected")
        with get_engine().begin() as connection:
            connection.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = current_database() AND query LIKE 'LISTEN %'"
                )
            )
        until(lines, "data: *")
        add(browser, servers[1])
        until(lines, "data: items")


def test_rt17_stops_while_a_stream_is_open(client: TestClient, browser: httpx2.Client) -> None:
    server, url = start()
    try:
        with browser.stream("GET", f"{url}/api/events") as stream:
            lines = stream.iter_lines()
            until(lines, ": connected")
            asked = time.monotonic()
            server.terminate()
            list(lines)
            # Well before the 8 seconds after which the server gives up on open requests.
            assert time.monotonic() - asked < 4
        assert server.wait(timeout=5) is not None
    finally:
        server.kill()
        server.wait()
