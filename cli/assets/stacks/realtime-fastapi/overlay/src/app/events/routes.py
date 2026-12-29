import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.events import hub as hubs
from app.events.access import Subscriber, subscriber


@asynccontextmanager
async def lifespan(app: object) -> AsyncIterator[None]:
    # At start-up, not with the first stream: a signal can arrive before anyone listens.
    hubs.hub.watch_signals()
    yield


router = APIRouter(lifespan=lifespan)


async def read(stream: hubs.Stream, valid: Callable[[], bool]) -> AsyncIterator[str]:
    try:
        yield ": connected\n\n"
        # An expired sign-in ends the stream; the client renews it and connects again.
        while valid():
            try:
                topic = await asyncio.wait_for(stream.queue.get(), hubs.HEARTBEAT_SECONDS)
            except TimeoutError:
                yield ":\n\n"
                continue
            if topic is None:
                return
            yield f"data: {topic}\n\n"
    finally:
        hubs.hub.close(stream)


# Server-sent events: "data: <list that changed>". Not part of the REST description.
@router.get("/events", include_in_schema=False)
async def events(who: Annotated[Subscriber, Depends(subscriber)]) -> StreamingResponse:
    stream = hubs.hub.open(who.account, who.limit)
    return StreamingResponse(
        read(stream, who.valid),
        media_type="text/event-stream",
        # "X-Accel-Buffering" is for nginx, which would otherwise hold the events back.
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )
