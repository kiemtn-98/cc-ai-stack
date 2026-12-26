import logging
import threading
import uuid
from datetime import UTC, datetime, timedelta
from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.limit import LoginLimit
from app.auth.models import RefreshToken, User
from app.auth.settings import get_auth_settings
from app.auth.tokens import REFRESH_SECONDS, new_refresh_token, sign_access, token_hash

log = logging.getLogger("auth")
# The parameters OWASP gives for Argon2id: 19 MiB, two passes, one thread.
hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)
HASHES_AT_ONCE = 4
# A request waits here rather than let a burst of sign-ins take all the memory.
hashing = threading.BoundedSemaphore(HASHES_AT_ONCE)


def hash_password(password: str) -> str:
    with hashing:
        return hasher.hash(password)


@lru_cache
def _dummy_hash() -> str:
    """Compared against for an unknown email, so that it takes as long as a wrong password."""
    return hash_password(uuid.uuid4().hex)


def _now() -> datetime:
    """The columns have no time zone and hold UTC."""
    return datetime.now(UTC).replace(tzinfo=None)


def _refused() -> HTTPException:
    # The same answer for an unknown email and a wrong password: neither tells which accounts exist.
    return HTTPException(401, "Invalid email or password")


def _expired() -> HTTPException:
    return HTTPException(401, "Sign in again")


def _lock_user(session: Session, user_id: int) -> None:
    """Held until the transaction ends, so that a session is not ended while a refresh of it is
    storing its new token: that token would not be seen, and would stay usable.
    FOR NO KEY UPDATE lets a sign-in of the same user go on.
    """
    session.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))


def issue(session: Session, user_id: int, family_id: str) -> tuple[str, str]:
    """An access and a refresh token; the caller commits."""
    refresh_token = new_refresh_token()
    session.add(
        RefreshToken(
            user_id=user_id,
            family_id=family_id,
            token_hash=token_hash(refresh_token),
            expires_at=_now() + timedelta(seconds=REFRESH_SECONDS),
        )
    )
    session.flush()
    return sign_access(user_id), refresh_token


def register(session: Session, email: str, password: str) -> tuple[User, tuple[str, str]]:
    if get_auth_settings().auth_registration == "closed":
        raise HTTPException(403, "Creating accounts is turned off")
    user = User(email=email, password_hash=hash_password(password))
    session.add(user)
    try:
        # The unique index decides, so two requests at once cannot both create the account.
        session.flush()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "This email already has an account") from None
    tokens = issue(session, user.id, str(uuid.uuid4()))
    session.commit()
    return user, tokens


def login(
    session: Session, limit: LoginLimit, email: str, password: str, address: str
) -> tuple[User, tuple[str, str]]:
    key = f"{address} {email}"
    limit.attempt(key)
    user = session.scalars(select(User).where(User.email == email)).first()
    try:
        with hashing:
            hasher.verify(user.password_hash if user else _dummy_hash(), password)
    except VerifyMismatchError:
        user = None
    if user is None:
        # Neither the email nor the password is logged.
        log.warning("Sign-in refused")
        raise _refused()
    limit.reset(key)
    tokens = issue(session, user.id, str(uuid.uuid4()))
    session.commit()
    return user, tokens


def _find(session: Session, token: str | None) -> RefreshToken | None:
    if not token:
        return None
    query = select(RefreshToken).where(RefreshToken.token_hash == token_hash(token))
    return session.scalars(query).first()


def refresh(session: Session, token: str | None) -> tuple[str, str]:
    """Exchanges a refresh token for new tokens. Each one works once."""
    found = _find(session, token)
    if found is None:
        raise _expired()
    user_id, family_id, expires_at = found.user_id, found.family_id, found.expires_at
    _lock_user(session, user_id)
    # Only one of two requests with the same token changes the row.
    changed = session.execute(
        update(RefreshToken)
        .where(
            RefreshToken.id == found.id,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > _now(),
        )
        .values(revoked_at=_now())
        .returning(RefreshToken.id)
    ).first()
    if changed:
        tokens = issue(session, user_id, family_id)
        session.commit()
        return tokens
    session.rollback()
    if expires_at > _now():
        # Used before: someone else holds a copy, so the whole session ends.
        log.warning(
            "A used refresh token was sent again; the session of user %s is revoked", user_id
        )
        _revoke(session, user_id, family_id)
    raise _expired()


def logout(session: Session, token: str | None) -> None:
    found = _find(session, token)
    if found:
        _revoke(session, found.user_id, found.family_id)


def _revoke(session: Session, user_id: int, family_id: str) -> None:
    _lock_user(session, user_id)
    session.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    session.commit()
