"""What a file may be, decided by its first bytes: the client's name and type are only claims."""

import unicodedata
from urllib.parse import quote

# How many bytes "type_of" looks at.
HEAD_BYTES = 12

# The characters that make a name read backwards ("gnp.exe").
DIRECTION_MARKS = frozenset("\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")


def type_of(head: bytes) -> str | None:
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "image/webp"
    if head.startswith(b"%PDF-"):
        return "application/pdf"
    return None


def clean_name(value: str | None) -> str | None:
    """The name to show and to offer at download. It is never used as a path."""
    if value is None:
        return None
    shown = (c for c in value if unicodedata.category(c) not in ("Cc", "Cs"))
    name = "".join(c for c in shown if c not in DIRECTION_MARKS)
    name = name.replace("/", "_").replace("\\", "_").strip()
    return name if name not in ("", ".", "..") and len(name) <= 255 else None


def attachment(name: str) -> str:
    """ "attachment" with the name in both forms of RFC 6266."""
    plain = "".join(c if " " <= c <= "~" and c not in '"\\%' else "_" for c in name)
    return f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}"
