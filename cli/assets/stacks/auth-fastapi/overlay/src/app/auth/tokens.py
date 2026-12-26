import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import jwt

from app.auth.settings import get_auth_settings

ACCESS_SECONDS = 15 * 60
REFRESH_SECONDS = 14 * 24 * 60 * 60
ISSUER = "__PROJECT_NAME__"
MAX_ID = 2**31 - 1


def _secret() -> str:
    return get_auth_settings().jwt_secret.get_secret_value()


def sign_access(user_id: int) -> str:
    expires = datetime.now(UTC) + timedelta(seconds=ACCESS_SECONDS)
    claims = {"sub": str(user_id), "iss": ISSUER, "exp": expires}
    return jwt.encode(claims, _secret(), algorithm="HS256")


def user_id_of(token: str) -> int | None:
    """The user id of a valid access token. The algorithm is fixed, so a token cannot choose it."""
    try:
        claims = jwt.decode(
            token,
            _secret(),
            algorithms=["HS256"],
            issuer=ISSUER,
            options={"require": ["exp", "iss", "sub"]},
        )
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        return None
    return user_id if 0 < user_id <= MAX_ID else None


def new_refresh_token() -> str:
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    """What the database holds: a random token of this length needs no slow hash."""
    return hashlib.sha256(token.encode(errors="replace")).hexdigest()
