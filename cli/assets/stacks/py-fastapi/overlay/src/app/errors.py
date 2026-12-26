"""Every error answers { statusCode, message, error }. Invalid input answers 400."""

import logging
from collections.abc import Mapping
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

log = logging.getLogger("errors")


def error_response(
    status: int, message: object = None, headers: Mapping[str, str] | None = None
) -> JSONResponse:
    """The cause of a 500 is logged, never sent."""
    # An application may answer a code that has no standard name.
    phrase = HTTPStatus(status).phrase if status in set(HTTPStatus) else "Error"
    if status == 500:
        message = "Internal server error"
    elif message is None:
        message = phrase
    return JSONResponse(
        {"statusCode": status, "message": message, "error": phrase},
        status_code=status,
        headers=headers,
    )


async def http_error(request: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, HTTPException)
    if error.status_code == 500:
        log.error("%s", error.detail, exc_info=error)
    message: object = error.detail
    if error.status_code == 404 and error.detail == "Not Found":
        message = f"Cannot {request.method} {request.url.path}"
    return error_response(error.status_code, message, error.headers)


async def invalid_request(_: Request, error: Exception) -> JSONResponse:
    assert isinstance(error, RequestValidationError)
    messages = [
        f"{'.'.join(str(part) for part in item['loc'][1:]) or 'body'}: {item['msg']}"
        for item in error.errors()
    ]
    return error_response(400, messages)


def document_400(app: FastAPI) -> None:
    """FastAPI adds a 422 response to the schema; this API answers 400 instead."""
    generate = app.openapi

    def openapi() -> dict[str, Any]:
        spec = generate()
        for path in spec["paths"].values():
            for operation in path.values():
                if operation["responses"].pop("422", None):
                    operation["responses"]["400"] = {"description": "Bad Request"}
        for name in ("HTTPValidationError", "ValidationError"):
            spec.get("components", {}).get("schemas", {}).pop(name, None)
        return spec

    app.openapi = openapi  # type: ignore[method-assign]


def register_error_handlers(app: FastAPI) -> None:
    """The error format, the request id and the access log, set up here rather than in main.py,
    which "cc-ai-stack add mobile expo" replaces.
    """
    # Imported here: the middleware answers its 500 with error_response().
    from app.config import get_settings
    from app.logs import setup_logging
    from app.request_log import RequestLogMiddleware

    # A missing or wrong variable stops the application here, before it serves anything.
    setup_logging(get_settings().log_format)
    # The CORS middleware is added later, so it stays outside: it also covers the 500 made here.
    app.add_middleware(RequestLogMiddleware)
    app.add_exception_handler(HTTPException, http_error)
    app.add_exception_handler(RequestValidationError, invalid_request)
    document_400(app)
