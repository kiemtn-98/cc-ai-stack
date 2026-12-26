import pytest

from app.config import ConfigError, Settings, load_settings

# CORS_ORIGINS exists in a project that has a mobile app.
HAS_CORS = "cors_origins" in Settings.model_fields

VALID = "postgresql://app:secret-pass@localhost:5432/app"


@pytest.fixture(autouse=True)
def environment(monkeypatch: pytest.MonkeyPatch, tmp_path: pytest.TempPathFactory) -> None:
    # Away from the repository's .env, so only the variables below count.
    monkeypatch.chdir(str(tmp_path))
    for name in ("DATABASE_URL", "PORT", "CORS_ORIGINS", "LOG_FORMAT"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("DATABASE_URL", VALID)


def test_ev_02_accepts_the_defaults_and_empty_values(monkeypatch: pytest.MonkeyPatch) -> None:
    assert load_settings().port == 3001
    for name in ("PORT", "CORS_ORIGINS", "LOG_FORMAT"):
        monkeypatch.setenv(name, "")
    assert load_settings().port == 3001
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:8081/, *, ")
    if HAS_CORS:
        assert load_settings().allowed_origins == ["http://localhost:8081"]  # type: ignore[attr-defined]
    monkeypatch.setenv("LOG_FORMAT", "json")
    assert load_settings().log_format == "json"


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("DATABASE_URL", ""),
        ("DATABASE_URL", "mysql://app:secret-pass@localhost/app"),
        ("DATABASE_URL", "secret-pass"),
        ("PORT", "secret-pass"),
        ("PORT", "0"),
        ("PORT", "70000"),
        ("LOG_FORMAT", "secret-pass"),
    ],
)
def test_ev_01_stops_on_a_wrong_value_without_printing_it(
    monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(ConfigError) as raised:
        load_settings()
    assert name in str(raised.value)
    assert "secret-pass" not in str(raised.value)
    assert raised.value.__suppress_context__


@pytest.mark.skipif(not HAS_CORS, reason="this project allows no origins")
@pytest.mark.parametrize("value", ["secret-pass", "http://localhost:8081/secret-pass"])
def test_ev_01_stops_on_a_wrong_origin_without_printing_it(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("CORS_ORIGINS", value)
    with pytest.raises(RuntimeError) as raised:
        _ = load_settings().allowed_origins  # type: ignore[attr-defined]
    assert "CORS_ORIGINS" in str(raised.value)
    assert "secret-pass" not in str(raised.value)
