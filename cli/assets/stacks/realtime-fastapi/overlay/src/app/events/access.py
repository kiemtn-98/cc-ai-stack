"""Who holds a stream, how many they may hold, and whether they may keep it."""

from collections.abc import Callable
from dataclasses import dataclass


@dataclass
class Subscriber:
    account: str
    limit: int
    valid: Callable[[], bool]


def subscriber() -> Subscriber:
    # Without sign-in every caller counts as one, so this limits the streams of the whole server.
    return Subscriber("", 100, lambda: True)
