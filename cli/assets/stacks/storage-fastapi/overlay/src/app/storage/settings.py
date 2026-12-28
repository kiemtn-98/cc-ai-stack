# Checked here and not in app/config.py, which "cc-ai-stack add mobile expo" replaces.
from functools import lru_cache
from pathlib import Path

from pydantic import Field, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.config import ConfigError

MEGABYTE = 1024 * 1024
# The largest value of the integer column the size of a file is kept in.
MAX_SIZE = 2**31 - 1


class StorageSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"),
        extra="ignore",
        env_ignore_empty=True,
        hide_input_in_errors=True,
    )

    # In a container FILES_DIR points at the volume; on your machine the files stay next to the app.
    files_dir: Path = Path("data/files")
    files_max_bytes: int = Field(default=10 * MEGABYTE, ge=1, le=MAX_SIZE)
    files_quota_bytes: int = Field(default=500 * MEGABYTE, ge=1)


@lru_cache
def get_storage_settings() -> StorageSettings:
    try:
        return StorageSettings()
    except ValidationError as error:
        problems = "; ".join(
            f"{str(item['loc'][0]).upper()}: {item['msg']}" for item in error.errors()
        )
        raise ConfigError(f"configuration error: {problems} (see .env.example)") from None
