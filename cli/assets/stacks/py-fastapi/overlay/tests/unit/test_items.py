import base64

import pytest
from fastapi.testclient import TestClient
from httpx2 import Response


def titles(response: Response) -> list[str]:
    return [item["title"] for item in response.json()["items"]]


def add(client: TestClient, count: int) -> None:
    for number in range(1, count + 1):
        client.post("/api/items", json={"title": str(number)})


def cursor_of(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")


@pytest.mark.parametrize("count", [0, 1, 2])
def test_pg_01_answers_the_last_page_without_a_cursor(client: TestClient, count: int) -> None:
    add(client, count)
    page = client.get("/api/items", params={"limit": 2})
    assert titles(page) == [str(number) for number in range(count, 0, -1)]
    assert page.json()["nextCursor"] is None


def test_pg_01_leaves_the_extra_item_to_the_next_page(client: TestClient) -> None:
    add(client, 3)
    first = client.get("/api/items", params={"limit": 2})
    assert titles(first) == ["3", "2"]
    rest = client.get("/api/items", params={"limit": 2, "cursor": first.json()["nextCursor"]})
    assert titles(rest) == ["1"]
    assert rest.json()["nextCursor"] is None


def test_answers_20_items_by_default_and_100_at_most(client: TestClient) -> None:
    add(client, 21)
    assert len(titles(client.get("/api/items"))) == 20
    assert len(titles(client.get("/api/items", params={"limit": 100}))) == 21


@pytest.mark.parametrize(
    "query",
    [
        {"limit": "0"},
        {"limit": "-1"},
        {"limit": "101"},
        {"limit": "ten"},
        {"limit": ""},
        {"cursor": ""},
        {"cursor": "nonsense"},
        {"cursor": "7"},
        {"cursor": "é"},
        {"cursor": cursor_of("0")},
        {"cursor": cursor_of("7") + "!"},
        {"cursor": cursor_of("9" * 30)},
    ],
)
def test_pg_03_rejects_a_wrong_query_with_400(client: TestClient, query: dict[str, str]) -> None:
    response = client.get("/api/items", params=query)
    assert response.status_code == 400
    assert response.json()["error"] == "Bad Request"


def test_creates_trimmed_items_and_lists_newest_first(client: TestClient) -> None:
    created = client.post("/api/items", json={"title": "  first  "})
    assert created.status_code == 201
    assert created.json()["title"] == "first"
    # UTC with an offset, or a browser would read it as local time.
    assert created.json()["createdAt"].endswith("Z")
    client.post("/api/items", json={"title": "x" * 200})
    assert titles(client.get("/api/items")) == ["x" * 200, "first"]


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"title": ""},
        {"title": "   "},
        {"title": 7},
        {"title": None},
        {"title": "x" * 201},
        # PostgreSQL cannot store NUL, so it must be refused before the insert.
        {"title": "a\x00b"},
        {"title": "ok", "extra": 1},
    ],
)
def test_rejects_invalid_input_with_400(client: TestClient, body: dict[str, object]) -> None:
    response = client.post("/api/items", json=body)
    assert response.status_code == 400
    assert response.json()["error"] == "Bad Request"
    assert client.get("/api/items").json() == {"items": [], "nextCursor": None}


def test_rejects_a_body_that_is_not_json(client: TestClient) -> None:
    response = client.post("/api/items", content="{", headers={"content-type": "application/json"})
    assert response.status_code == 400


def test_documents_the_api(client: TestClient) -> None:
    spec = client.get("/api/openapi.json").json()
    # Invalid input answers 400, so the schema must not promise FastAPI's default 422.
    responses = spec["paths"]["/api/items"]["post"]["responses"]
    assert sorted(responses) == ["201", "400"]
    assert "HTTPValidationError" not in spec["components"]["schemas"]
    assert client.get("/api/docs").status_code == 200
