"""File uploads plug in here: empty until the project has them (data.storage)."""

from fastapi import APIRouter


def register(api: APIRouter) -> None:
    """Adds the routes of the uploaded files."""
