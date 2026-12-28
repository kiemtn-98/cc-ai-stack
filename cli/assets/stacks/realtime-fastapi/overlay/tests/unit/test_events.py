import asyncio
import signal
from collections.abc import AsyncIterator, Iterator
from types import SimpleNamespace

import psycopg
import pytest
from fastapi import HTTPException

from app.events import hub as hubs
from app.events import routes
from app.logs import request_id


@pytest.fixture
def hub(monkeypatch: pytest.MonkeyPatch) -> Iterator[hubs.Hub]:
    async def nothing(self: hubs.Hub) -> None:
        await asyncio.Event().wait()

    monkeypatch.setattr(hubs.Hub, "_listen", nothing)
    fresh = hubs.Hub()
    monkeypatch.setattr(hubs, "hub", fresh)
    before = {number: signal.getsignal(number) for number in (signal.SIGINT, signal.SIGTERM)}
    yield fresh
    for number, handler in before.items():
        signal.signal(number, handler)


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
    """Stands for PostgreSQL: it announces once, then ignores the statement "silent"."""

    def __init__(self, silent: str) -> None:
        self.statements: list[str] = []
        self.silent = silent

    async def __aenter__(self) -> "Connection":
        return self

    async def __aexit__(self, *error: object) -> None:
        return None

    async def execute(self, statement: str) -> None:
        self.statements.append(statement)
        if statement == self.silent:
            await asyncio.Event().wait()

    async def notifies(self, timeout: float) -> AsyncIterator[SimpleNamespace]:
        yield SimpleNamespace(payload="items")


@pytest.mark.parametrize(
    ("silent", "heard"),
    [("SELECT 1", ["*", "items", "*", "items"]), ("LISTEN app_events", [])],
)
def test_rt15_listens_again_when_the_database_stops_answering(
    monkeypatch: pytest.MonkeyPatch, silent: str, heard: list[str]
) -> None:
    connections: list[Connection] = []

    async def connect(*args: object, **options: object) -> Connection:
        connections.append(Connection(silent))
        return connections[-1]

    monkeypatch.setattr(psycopg.AsyncConnection, "connect", connect)
    monkeypatch.setattr(hubs, "RETRY_SECONDS", 0.01)
    monkeypatch.setattr(hubs, "ANSWER_SECONDS", 0.01)
    hub = hubs.Hub()

    async def check() -> None:
        stream = hub.open("1", 5)
        for _ in range(100):
            if len(connections) > 1:
                break
            await asyncio.sleep(0.01)
        assert len(connections) > 1
        assert [stream.queue.get_nowait() for _ in heard] == heard
        assert connections[0].statements[0] == "LISTEN app_events"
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
            hub.watch_signals()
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


def test_rt17_refuses_a_first_stream_after_the_signal(hub: hubs.Hub) -> None:
    before = signal.getsignal(signal.SIGTERM)
    signal.signal(signal.SIGTERM, lambda number, frame: None)
    try:

        async def check() -> None:
            async with routes.lifespan(None):
                signal.raise_signal(signal.SIGTERM)
                await asyncio.sleep(0)
                with pytest.raises(HTTPException) as refused:
                    hub.open("1", 5)
                assert refused.value.status_code == 503

        asyncio.run(check())
    finally:
        signal.signal(signal.SIGTERM, before)


def test_the_logs_of_the_listener_carry_no_request_of_a_visitor(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[object] = []

    async def listen(self: hubs.Hub) -> None:
        seen.append(request_id.get(None))

    monkeypatch.setattr(hubs.Hub, "_listen", listen)

    async def check() -> None:
        token = request_id.set("a-visitor")
        hub = hubs.Hub()
        hub.open("1", 5)
        await asyncio.sleep(0)
        request_id.reset(token)
        hub.stop()

    asyncio.run(check())
    assert seen and seen[0] != "a-visitor"
