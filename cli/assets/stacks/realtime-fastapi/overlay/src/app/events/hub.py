"""One "LISTEN" connection for this copy of the API; what arrives goes to the open streams."""

import asyncio
import contextvars
import logging
import signal
import threading
from types import FrameType

import psycopg
from fastapi import HTTPException

from app.config import get_settings

CHANNEL = "app_events"
# Under the 30 and 60 seconds after which proxies and load balancers close a silent connection.
HEARTBEAT_SECONDS = 25.0
RETRY_SECONDS = 2.0
ANSWER_SECONDS = 5.0
# A client that does not read is closed instead of being queued for without end.
MAX_WAITING = 100

log = logging.getLogger("events")


class Stream:
    def __init__(self, account: str) -> None:
        self.account = account
        # None ends the stream.
        self.queue: asyncio.Queue[str | None] = asyncio.Queue(MAX_WAITING)


class Hub:
    def __init__(self) -> None:
        self.streams: set[Stream] = set()
        self.stopped = False
        self._task: asyncio.Task[None] | None = None
        self._watching = False

    def open(self, account: str, limit: int) -> Stream:
        if self.stopped:
            raise HTTPException(503, "The server is stopping")
        if sum(stream.account == account for stream in self.streams) >= limit:
            raise HTTPException(429, "Too many open streams")
        self._start()
        stream = Stream(account)
        self.streams.add(stream)
        return stream

    def close(self, stream: Stream) -> None:
        self.streams.discard(stream)

    def publish(self, topic: str) -> None:
        for stream in list(self.streams):
            try:
                stream.queue.put_nowait(topic)
            except asyncio.QueueFull:
                self._end(stream)

    def stop(self) -> None:
        self.stopped = True
        for stream in list(self.streams):
            self._end(stream)
        if self._task:
            self._task.cancel()

    def _end(self, stream: Stream) -> None:
        self.close(stream)
        while not stream.queue.empty():
            stream.queue.get_nowait()
        stream.queue.put_nowait(None)

    def _start(self) -> None:
        """With the first stream, so that nothing connects in a process nobody listens to."""
        loop = asyncio.get_running_loop()
        task = self._task
        if task is None or task.done() or task.get_loop() is not loop:
            # A context of its own: its log lines must not carry the id of the first visitor.
            self._task = loop.create_task(self._listen(), context=contextvars.Context())

    def watch_signals(self) -> None:
        """The server waits for open requests before it stops, and a stream never ends by itself:
        they are ended as soon as the signal arrives, before the server's own handler runs."""
        if self._watching or threading.current_thread() is not threading.main_thread():
            return
        loop = asyncio.get_running_loop()
        for number in (signal.SIGINT, signal.SIGTERM):
            previous = signal.getsignal(number)
            # Without a handler of the server the signal ends the process by itself.
            if not callable(previous):
                continue

            def handle(received: int, frame: FrameType | None, previous=previous) -> None:  # type: ignore[no-untyped-def]
                if not loop.is_closed():
                    loop.call_soon_threadsafe(self.stop)
                previous(received, frame)

            signal.signal(number, handle)
            self._watching = True

    async def _listen(self) -> None:
        while True:
            try:
                await self._hear()
            except (psycopg.Error, OSError, TimeoutError) as error:
                log.warning("Lost the connection that hears changes, trying again: %s", error)
                await asyncio.sleep(RETRY_SECONDS)

    async def _hear(self) -> None:
        url = get_settings().database_url
        async with await psycopg.AsyncConnection.connect(
            url, autocommit=True, connect_timeout=3
        ) as connection:
            await asyncio.wait_for(connection.execute(f"LISTEN {CHANNEL}"), ANSWER_SECONDS)
            # What changed while nothing was heard is unknown: every list is read again.
            self.publish("*")
            while True:
                async for message in connection.notifies(timeout=HEARTBEAT_SECONDS):
                    self.publish(message.payload)
                # A connection that only listens would not notice that the other end is gone.
                await asyncio.wait_for(connection.execute("SELECT 1"), ANSWER_SECONDS)


hub = Hub()
