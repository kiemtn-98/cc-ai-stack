"""The uploaded files: each account has its own."""

from fastapi import APIRouter

from app.storage.routes import router
from app.storage.settings import get_storage_settings


def register(api: APIRouter) -> None:
    """Adds the routes of the uploaded files."""
    # Read now, so that a wrong variable stops the start-up instead of the first upload.
    get_storage_settings()
    api.include_router(router)
