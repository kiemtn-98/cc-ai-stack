import asyncio
import signal
from collections.abc import AsyncIterator
from types import SimpleNamespace

import psycopg
import pytest
from fastapi import HTTPException

from app.events import hub as hubs
from app.events import routes


@pytest.fixture
def hub(monkeypatch: pytest.MonkeyPatch) -> hubs.Hub:
    async def nothing(self: hubs.Hub) -> None:
        await asyncio.Event().wait()

    monkeypatch.setattr(hubs.Hub, "_listen", nothing)
    fresh = hubs.Hub()
    monkeypatch.setattr(hubs, "hub", fresh)
    return fresh


def test_rt18_limits_the_streams_of_an_account(hub: hubs.Hub) -> None:
    async def check() -> None:
        first = hub.open("1", 2)
        hub.open("1", 2)
        with pytest.raises(HTTPException) as refused:
            hub.open("1", 2)
        assert refused.value.status_code == 429
        hub.open("2", 2)
        hub.close(first)
        hub.open("1", 2)
        hub.stop()

    asyncio.run(check())


def test_rt20_sends_changes_heartbeats_and_ends_with_the_sign_in(
    hub: hubs.Hub, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(hubs, "HEARTBEAT_SECONDS", 0.01)

    async def check() -> None:
        signed_in = True
        stream = hub.open("1", 5)
        reader = routes.read(stream, lambda: signed_in)
        assert await anext(reader) == ": connected\n\n"
        hub.publish("items")
        assert await anext(reader) == "data: items\n\n"
        assert await anext(reader) == ":\n\n"
        signed_in = False
        with pytest.raises(StopAsyncIteration):
            await anext(reader)
        assert not hub.streams
        hub.stop()

    asyncio.run(check())


def test_rt17_ends_every_stream_when_stopped_and_refuses_new_ones(hub: hubs.Hub) -> None:
    async def check() -> None:
        reader = routes.read(hub.open("1", 5), lambda: True)
        await anext(reader)
        hub.stop()
        assert [part async for part in reader] == []
        with pytest.raises(HTTPException) as refused:
            hub.open("1", 5)
        assert refused.value.status_code == 503

    asyncio.run(check())


def test_closes_a_client_that_does_not_read(hub: hubs.Hub, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(hubs, "MAX_WAITING", 2)

    async def check() -> None:
        stream = hub.open("1", 5)
        for _ in range(3):
            hub.publish("items")
        assert stream.queue.get_nowait() is None
        assert not hub.streams
        hub.stop()

    asyncio.run(check())


def test_answers_with_an_event_stream(hub: hubs.Hub) -> None:
    async def check() -> None:
        response = await routes.events(SimpleNamespace(account="1", limit=5, valid=lambda: True))  # type: ignore[arg-type]
        assert response.media_type == "text/event-stream"
        assert response.headers["cache-control"] == "no-cache, no-transform"
        hub.stop()

    asyncio.run(check())


class Connection:
    """Stands for PostgreSQL: it announces once, then stops answering."""

    opened = 0

    def __init__(self) -> None:
        self.statements: list[str] = []
        self.announced = False

    async def __aenter__(self) -> "Connection":
        return self

    async def __aexit__(self, *error: object) -> None:
        return None

    async def execute(self, statement: str) -> None:
        self.statements.append(statement)
        if statement == "SELECT 1":
            raise psycopg.OperationalError("gone")

    async def notifies(self, timeout: float) -> AsyncIterator[SimpleNamespace]:
        yield SimpleNamespace(payload="items")


def test_rt15_listens_again_after_the_connection_is_lost(monkeypatch: pytest.MonkeyPatch) -> None:
    connections: list[Connection] = []

    async def connect(*args: object, **options: object) -> Connection:
        connections.append(Connection())
        return connections[-1]

    monkeypatch.setattr(psycopg.AsyncConnection, "connect", connect)
    monkeypatch.setattr(hubs, "RETRY_SECONDS", 0.01)
    hub = hubs.Hub()

    async def check() -> None:
        stream = hub.open("1", 5)
        heard = [await stream.queue.get() for _ in range(4)]
        assert heard == ["*", "items", "*", "items"]
        assert connections[0].statements == ["LISTEN app_events", "SELECT 1"]
        hub.stop()

    asyncio.run(check())


def test_ends_the_streams_on_the_signal_before_the_server_handles_it(
    hub: hubs.Hub,
) -> None:
    handled: list[int] = []
    before = signal.getsignal(signal.SIGTERM), signal.getsignal(signal.SIGINT)
    signal.signal(signal.SIGTERM, lambda number, frame: handled.append(number))
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    try:

        async def check() -> None:
            reader = routes.read(hub.open("1", 5), lambda: True)
            await anext(reader)
            signal.raise_signal(signal.SIGTERM)
            assert [part async for part in reader] == []

        asyncio.run(check())
        assert handled == [signal.SIGTERM]
        assert signal.getsignal(signal.SIGINT) == signal.SIG_DFL
    finally:
        signal.signal(signal.SIGTERM, before[0])
        signal.signal(signal.SIGINT, before[1])
