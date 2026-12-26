"""Sign-in plugs in here: its routes, and what a resource asks of a request."""

from fastapi import APIRouter, Depends, params

from app.auth.guard import require_json, require_user
from app.auth.limit import LoginLimit
from app.auth.routes import build_router
from app.auth.settings import get_auth_settings


def register(api: APIRouter) -> None:
    """Adds the routes of sign-in."""
    # Read now, so a missing secret stops the start-up instead of the first sign-in.
    get_auth_settings()
    api.include_router(build_router(LoginLimit()), dependencies=[Depends(require_json)])


def protected() -> list[params.Depends]:
    """What a resource asks of a request before answering it."""
    return [Depends(require_json), Depends(require_user)]
