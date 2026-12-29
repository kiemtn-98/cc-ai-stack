"""Gives every request an id, logs one line when it ends and answers 500 for unexpected errors."""

import logging
import re
import time
import uuid

from starlette.datastructures import Headers, MutableHeaders
from starlette.requests import ClientDisconnect
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app import observability
from app.errors import error_response
from app.logs import request_id

# An id of the caller is kept only in this form, so that it cannot forge log lines.
REQUEST_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")

log = logging.getLogger("http")


class RequestLogMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        sent = Headers(scope=scope).get("x-request-id", "")
        current = sent if REQUEST_ID.fullmatch(sent) else uuid.uuid4().hex
        token = request_id.set(current)
        observability.tag(current)
        started = time.perf_counter()
        status = 500
        answered = False

        async def send_with_id(message: Message) -> None:
            nonlocal status, answered
            if message["type"] == "http.response.start":
                status, answered = message["status"], True
                MutableHeaders(scope=message)["X-Request-Id"] = current
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except ClientDisconnect:
            # The client left while its body was arriving: nothing failed, and nobody is left to
            # answer. 499, as nginx has it.
            status = status if answered else 499
        except Exception as error:
            observability.report(error, current)
            log.error("%s", error, exc_info=error)
            if answered:
                raise
            await error_response(500)(scope, receive, send_with_id)
        finally:
            path = scope["path"]
            # The health check is called all the time: only its failures are worth a line.
            if path != "/api/health" or status >= 400:
                # No query string, body or header: they carry personal data and secrets.
                fields = {
                    "method": scope["method"],
                    "path": path,
                    "status": status,
                    "ms": round((time.perf_counter() - started) * 1000),
                }
                log.info("request", extra={"fields": fields})
            request_id.reset(token)
