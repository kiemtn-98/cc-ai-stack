import re
from functools import lru_cache
from typing import Literal

from pydantic import Field, ValidationError, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class ConfigError(RuntimeError):
    """A variable is missing or wrong. The message names it and never shows its value."""


class Settings(BaseSettings):
    """Reads the repository's .env for local runs. Real environment variables take precedence."""

    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"),
        extra="ignore",
        env_ignore_empty=True,
        hide_input_in_errors=True,
    )

    database_url: str
    database_url_test: str | None = None
    cors_origins: str = ""
    port: int = Field(3001, ge=1, le=65535)
    log_format: Literal["", "json", "text"] = ""

    @field_validator("database_url")
    @classmethod
    def a_postgresql_url(cls, value: str) -> str:
        if not re.match(r"postgres(ql)?://.", value):
            raise ValueError("must be a postgresql:// URL")
        return value

    @property
    def allowed_origins(self) -> list[str]:
        """Off unless CORS_ORIGINS names origins. "*" is ignored: every origin has to be listed."""
        entries = (entry.strip().rstrip("/") for entry in self.cors_origins.split(","))
        origins = [entry for entry in entries if entry and entry != "*"]
        for origin in origins:
            scheme, _, host = origin.partition("://")
            if scheme not in ("http", "https") or not host or set("/?#@ ") & set(host):
                # The value is not shown, like for the other variables.
                raise RuntimeError(
                    "configuration error: CORS_ORIGINS must list origins such as https://example.com"
                )
        return origins


def load_settings() -> Settings:
    try:
        return Settings()  # type: ignore[call-arg]
    except ValidationError as error:
        problems = "; ".join(
            f"{str(item['loc'][0]).upper()}: {item['msg']}" for item in error.errors()
        )
        # Without the cause: the traceback of the validation error is of no use to the reader.
        raise ConfigError(f"configuration error: {problems} (see .env.example)") from None


@lru_cache
def get_settings() -> Settings:
    return load_settings()
