"""Against the real database: the lock of the limit is one of PostgreSQL."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.storage.settings import get_storage_settings

BYTES = {"content-type": "application/octet-stream"}


@pytest.fixture
def limits(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FILES_DIR", str(tmp_path))
    monkeypatch.setenv("FILES_QUOTA_BYTES", "1500")
    get_storage_settings.cache_clear()
    yield
    get_storage_settings.cache_clear()


def pdf(length: int) -> bytes:
    return b"%PDF-1.7".ljust(length, b".")


def test_st_01_06_stores_and_keeps_the_limit(client: TestClient, limits: None) -> None:
    account = {"email": f"files-{uuid.uuid4()}@example.test", "password": "e2e-password-1234"}
    assert client.post("/api/auth/register", json=account).status_code == 201

    def send() -> int:
        return client.post("/api/files?name=a.pdf", content=pdf(900), headers=BYTES).status_code

    with ThreadPoolExecutor(2) as pool:
        statuses = sorted(pool.map(lambda _: send(), range(2)))
    assert statuses == [201, 409]
    [file] = client.get("/api/files").json()["items"]
    assert client.get(f"/api/files/{file['id']}/content").content == pdf(900)
    assert client.delete(f"/api/files/{file['id']}").status_code == 204
