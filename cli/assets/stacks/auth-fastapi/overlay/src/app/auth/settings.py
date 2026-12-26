# Checked here and not in app/config.py, which "cc-ai-stack add mobile expo" replaces.
from functools import lru_cache
from typing import Literal

from pydantic import SecretStr, ValidationError, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.config import ConfigError


class AuthSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"),
        extra="ignore",
        env_ignore_empty=True,
        hide_input_in_errors=True,
    )

    jwt_secret: SecretStr
    auth_registration: Literal["", "open", "closed"] = ""

    @field_validator("jwt_secret")
    @classmethod
    def long_enough(cls, value: SecretStr) -> SecretStr:
        if len(value.get_secret_value().encode()) < 32:
            raise ValueError("must be at least 32 bytes")
        return value


@lru_cache
def get_auth_settings() -> AuthSettings:
    try:
        return AuthSettings()  # type: ignore[call-arg]
    except ValidationError as error:
        problems = "; ".join(
            f"{str(item['loc'][0]).upper()}: {item['msg']}" for item in error.errors()
        )
        raise ConfigError(f"configuration error: {problems} (see .env.example)") from None
