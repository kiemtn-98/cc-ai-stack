import os

# The application checks DATABASE_URL when it is imported. Unit tests never connect to it, and a
# project generated before that check has nothing else to set it.
os.environ.setdefault("DATABASE_URL", "postgresql://unit:unit@localhost:5432/unit")
