"""What sign-in reads from a request and writes to a response. Caddy or the load balancer stands
in front of the API.
"""

import re
from typing import Literal

from fastapi import Request, Response

from app.auth.tokens import ACCESS_SECONDS, REFRESH_SECONDS

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"


def _last_hop(request: Request, name: str) -> str:
    """The last hop is the one the proxy wrote; anything before it comes from the caller."""
    return ",".join(request.headers.getlist(name)).split(",")[-1].strip()


def client_address(request: Request) -> str:
    direct = request.client.host if request.client else ""
    return _last_hop(request, "x-forwarded-for") or direct


def over_https(request: Request) -> bool:
    """A server without a domain serves plain HTTP, where a "Secure" cookie never comes back."""
    return request.url.scheme == "https" or _last_hop(request, "x-forwarded-proto") == "https"


def bearer(request: Request) -> str | None:
    found = re.fullmatch(r"Bearer +(\S+)", request.headers.get("authorization", ""), re.IGNORECASE)
    return found[1] if found else None


def wants_tokens(request: Request) -> bool:
    """For apps without cookies: the tokens go in the body, and no cookie is read or written."""
    return request.headers.get("x-auth-mode") == "token"


def _cookie(
    request: Request,
    response: Response,
    name: str,
    value: str,
    max_age: int,
    same_site: Literal["lax", "strict"],
    path: str,
) -> None:
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path=path,
        httponly=True,
        secure=over_https(request),
        samesite=same_site,
    )


def set_session_cookies(request: Request, response: Response, access: str, refresh: str) -> None:
    # "lax" lets a link to the app arrive signed in. The refresh token only goes to the auth routes.
    _cookie(request, response, ACCESS_COOKIE, access, ACCESS_SECONDS, "lax", "/api")
    _cookie(request, response, REFRESH_COOKIE, refresh, REFRESH_SECONDS, "strict", "/api/auth")


def clear_session_cookies(request: Request, response: Response) -> None:
    _cookie(request, response, ACCESS_COOKIE, "", 0, "lax", "/api")
    _cookie(request, response, REFRESH_COOKIE, "", 0, "strict", "/api/auth")
