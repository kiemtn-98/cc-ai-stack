"""Error reporting. An empty SENTRY_DSN leaves it off."""

from typing import Any

import sentry_sdk
from pydantic_settings import BaseSettings

from app.config import Settings


class SentrySettings(BaseSettings):
    model_config = Settings.model_config

    sentry_dsn: str = ""


def init(dsn: str | None = None, **options: Any) -> bool:
    """Starts Sentry and says whether it did. Sent: the error with its message and the stack."""
    dsn = SentrySettings().sentry_dsn if dsn is None else dsn
    if not dsn:
        return False
    privacy: dict[str, Any] = {
        # Breadcrumbs would carry queries, URLs and the like.
        "max_breadcrumbs": 0,
        "data_collection": {
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}, "response": {"mode": "off"}},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "stack_frame_variables": False,
            "database_query_data": False,
        },
    }
    sentry_sdk.init(dsn=dsn, **privacy, **options)
    return True


def tag(request_id: str) -> None:
    """Marks the events of the current request, including those Sentry's integrations make."""
    sentry_sdk.get_isolation_scope().set_tag("requestId", request_id)


def report(error: Exception, request_id: str) -> None:
    """The request id is a tag, so an event can be matched with its log lines."""
    with sentry_sdk.new_scope() as scope:
        scope.set_tag("requestId", request_id)
        sentry_sdk.capture_exception(error)
