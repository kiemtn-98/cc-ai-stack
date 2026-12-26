"""Browsers get the tokens as cookies scripts cannot read; apps send "X-Auth-Mode: token" and get
them in the body.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy.orm import Session

from app.auth import service
from app.auth.cookies import (
    REFRESH_COOKIE,
    clear_session_cookies,
    client_address,
    set_session_cookies,
    wants_tokens,
)
from app.auth.guard import require_user
from app.auth.limit import LoginLimit
from app.auth.models import User
from app.db import get_session

SessionDep = Annotated[Session, Depends(get_session)]


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # One account per address, however it is typed.
    email: Annotated[
        str,
        StringConstraints(
            strict=True,
            strip_whitespace=True,
            to_lower=True,
            max_length=254,
            pattern=r"^[^@\s\x00]+@[^@\s\x00]+\.[^@\s\x00]+$",
        ),
    ]
    password: Annotated[str, StringConstraints(strict=True, min_length=8, max_length=128)]


class RefreshBody(BaseModel):
    """Only read from apps without cookies; a browser sends the cookie."""

    model_config = ConfigDict(extra="forbid")

    refreshToken: Annotated[str, StringConstraints(strict=True, max_length=200)] | None = None


def _refresh_token(request: Request, body: RefreshBody | None) -> str | None:
    """The token of the body for an app, of the cookie for a browser: never one for the other."""
    if wants_tokens(request):
        return body.refreshToken if body else None
    return request.cookies.get(REFRESH_COOKIE)


def _account(user: User) -> dict[str, object]:
    return {"id": user.id, "email": user.email}


def _signed_in(request: Request, user: User, tokens: tuple[str, str], status: int) -> JSONResponse:
    access, refresh = tokens
    if wants_tokens(request):
        body = {**_account(user), "accessToken": access, "refreshToken": refresh}
        return JSONResponse(body, status_code=status)
    response = JSONResponse(_account(user), status_code=status)
    set_session_cookies(request, response, access, refresh)
    return response


def build_router(limit: LoginLimit) -> APIRouter:
    router = APIRouter(prefix="/auth")

    @router.post("/register", status_code=201)
    def register(body: Credentials, request: Request, session: SessionDep) -> JSONResponse:
        user, tokens = service.register(session, body.email, body.password)
        return _signed_in(request, user, tokens, 201)

    @router.post("/login")
    def login(body: Credentials, request: Request, session: SessionDep) -> JSONResponse:
        address = client_address(request)
        user, tokens = service.login(session, limit, body.email, body.password, address)
        return _signed_in(request, user, tokens, 200)

    @router.post("/refresh", status_code=204)
    def refresh(request: Request, session: SessionDep, body: RefreshBody | None = None) -> Response:
        access, token = service.refresh(session, _refresh_token(request, body))
        if wants_tokens(request):
            return JSONResponse({"accessToken": access, "refreshToken": token})
        response = Response(status_code=204)
        set_session_cookies(request, response, access, token)
        return response

    @router.post("/logout", status_code=204)
    def logout(request: Request, session: SessionDep, body: RefreshBody | None = None) -> Response:
        service.logout(session, _refresh_token(request, body))
        response = Response(status_code=204)
        if not wants_tokens(request):
            clear_session_cookies(request, response)
        return response

    @router.get("/me")
    def me(user: Annotated[User, Depends(require_user)]) -> dict[str, object]:
        return _account(user)

    return router
