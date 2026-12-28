"""Removes files nothing points to (an upload cut off, a deletion that failed).

In apps/api:  PYTHONPATH=src uv run python -m app.storage.clean [--dry-run] [--force]
In a container:  python -m app.storage.clean [--dry-run] [--force]
"""

import sys

from sqlalchemy.orm import Session

from app.db import get_engine
from app.storage.service import clean
from app.storage.settings import get_storage_settings


def main(arguments: list[str]) -> int:
    dry_run = "--dry-run" in arguments
    try:
        with Session(get_engine()) as session:
            removed = clean(
                session, get_storage_settings(), force="--force" in arguments, dry_run=dry_run
            )
    except RuntimeError as error:
        print(error, file=sys.stderr)
        return 1
    print(f"{'Would remove' if dry_run else 'Removed'} {removed} files.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
