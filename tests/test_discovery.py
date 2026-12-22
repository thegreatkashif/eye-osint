import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from app.discovery import lookup, normalize
from app.main import app


@pytest.mark.parametrize("payload", [
    {"query": " "}, {"query": "ab", "language": "invalid"},
    {"query": "ab", "source": "https://example.org"},
    {"query": "ab", "url": "https://example.org"}, {"query": "a\nb"},
])
def test_reject_invalid_search(payload):
    assert TestClient(app).post("/api/v1/discover", json=payload).status_code == 422


def test_catalog_selection(monkeypatch):
    async def mock(client, name, endpoint, lang):
        assert name == "Wikipedia" and lang == "hi"
        assert endpoint[0] == "https://hi.wikipedia.org/w/api.php"
        assert endpoint[1]["srsearch"] == "भारत"
        return dict(name=name, hits=[], available=True)

    monkeypatch.setattr("app.discovery.lookup", mock)
    response = TestClient(app).post("/api/v1/discover", json={
        "query": "भारत", "language": "hi", "source": "Wikipedia"
    })
    assert response.json() == [dict(name="Wikipedia", hits=[], available=True)]


@pytest.mark.parametrize("status,body", [
    (429, b""), (302, b""), (200, b"{"), (200, b"x" * 750001),
])
def test_unavailable_catalog(status, body):
    async def run():
        transport = httpx.MockTransport(lambda req: httpx.Response(status, content=body))
        async with httpx.AsyncClient(transport=transport) as client:
            return await lookup(client, "Wikipedia", ("https://example.org", {}), "en")
    assert asyncio.run(run()) == dict(name="Wikipedia", available=False, hits=[])


def test_defensive_normalization():
    data = {"search": [{"id": "Q22", "label": "Scotland"}, {"id": "../redirect"}]}
    assert list(normalize("Wikidata", data, "en")) == [
        ("Scotland", "", "https://www.wikidata.org/wiki/Q22")
    ]
    assert list(normalize("Open Library", {"docs": [{"key": "//example.org"}]}, "en")) == []
    article = {"title": ["Research"], "DOI": "10.1/example?x"}
    assert list(normalize("Crossref", {"message": {"items": [article]}}, "en"))[0][2] == "https://doi.org/10.1/example%3Fx"
