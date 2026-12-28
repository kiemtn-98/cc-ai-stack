"""Who holds a stream, how many they may hold, and whether they may keep it."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.auth.cookies import ACCESS_COOKIE, bearer
from app.auth.guard import require_user
from app.auth.models import User
from app.auth.tokens import user_id_of
from app.db import get_session


@dataclass
class Subscriber:
    account: str
    limit: int
    valid: Callable[[], bool]


def subscriber(
    request: Request,
    user: Annotated[User, Depends(require_user)],
    session: Annotated[Session, Depends(get_session)],
) -> Subscriber:
    token = bearer(request) or request.cookies.get(ACCESS_COOKIE)
    account = str(user.id)
    # A stream lasts for minutes: it must not keep a connection of the pool.
    session.close()
    # The stream ends when the token it was opened with does.
    return Subscriber(account, 5, lambda: token is not None and user_id_of(token) is not None)
