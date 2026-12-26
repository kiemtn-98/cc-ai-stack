import re
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.auth.cookies import ACCESS_COOKIE, bearer
from app.auth.models import User
from app.auth.tokens import user_id_of
from app.db import get_session

READS = ("GET", "HEAD", "OPTIONS")
JSON_TYPE = re.compile(r"application/([\w.-]+\+)?json\s*(;|$)", re.IGNORECASE)


def require_json(request: Request) -> None:
    """Against forged requests, next to "SameSite": a form on another site cannot send JSON."""
    content_type = request.headers.get("content-type")
    if request.method not in READS and content_type and not JSON_TYPE.match(content_type):
        raise HTTPException(415, "Send application/json")


def require_user(request: Request, session: Annotated[Session, Depends(get_session)]) -> User:
    """The account a request is signed in as; nobody once the account is gone."""
    token = bearer(request) or request.cookies.get(ACCESS_COOKIE)
    user_id = user_id_of(token) if token else None
    user = session.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(401, "Sign in first")
    return user
