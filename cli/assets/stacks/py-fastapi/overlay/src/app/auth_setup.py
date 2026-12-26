"""Sign-in plugs in here. Empty until the project has it (auth)."""

from fastapi import APIRouter
from fastapi.params import Depends


def register(api: APIRouter) -> None:
    """Adds the routes of sign-in."""


def protected() -> list[Depends]:
    """What a resource asks of a request before answering it."""
    return []
