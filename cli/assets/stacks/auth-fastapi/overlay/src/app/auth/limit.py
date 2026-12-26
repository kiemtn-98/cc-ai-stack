import threading
import time

from fastapi import HTTPException

ATTEMPTS = 10
WINDOW_SECONDS = 15 * 60
MAX_KEYS = 10_000


class LoginLimit:
    """Kept in the memory of one process: with more than one instance, each counts on its own."""

    def __init__(self) -> None:
        self.entries: dict[str, tuple[int, float]] = {}
        # The routes run on a pool of threads.
        self.lock = threading.Lock()

    def attempt(self, key: str, now: float | None = None) -> None:
        """Counted before the password is checked, so attempts sent at once are counted too."""
        now = time.monotonic() if now is None else now
        with self.lock:
            count, until = self.entries.get(key, (0, 0.0))
            if until <= now:
                self._prune(now)
                count, until = 0, now + WINDOW_SECONDS
            if count >= ATTEMPTS:
                raise HTTPException(429, "Too many attempts, try again later")
            self.entries[key] = (count + 1, until)

    def reset(self, key: str) -> None:
        with self.lock:
            self.entries.pop(key, None)

    def _prune(self, now: float) -> None:
        """Keeps made-up emails from filling the memory: expired ones go first, then the oldest."""
        if len(self.entries) < MAX_KEYS:
            return
        for key in [key for key, (_, until) in self.entries.items() if until <= now]:
            del self.entries[key]
        while len(self.entries) >= MAX_KEYS:
            del self.entries[next(iter(self.entries))]
