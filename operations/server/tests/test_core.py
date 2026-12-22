import asyncio

from fastapi.testclient import TestClient

from server import store
from server.main import app


def test_failure_isolated(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB", str(tmp_path / "cache.db"))
    calls = []

    async def fail(client):
        calls.append(1)
        raise ValueError("private")

    monkeypatch.setitem(store.feeds, "bad", (fail, 120, "", 3))
    store.persist("bad", [], 1)
    for _ in range(2):
        frame = asyncio.run(store.read("bad", "live"))
        assert frame["status"] == "STALE" and frame["error"] == "ValueError"
    assert len(calls) == 1
    assert store.load("bad", 0) == (0, [])
    assert store.history() == [1]


def test_default_demo():
    client = TestClient(app)
    assert client.get("/api/feed/USGS").json()["status"] == "DEMO"
    assert client.get("/api/feed/invalid").status_code == 404


def test_places():
    r = TestClient(app).get("/api/places?q=tokyo").json()
    assert any(p["country"] == "JP" and 35 < p["lat"] < 36 for p in r)


def test_no_cross_site_requests():
    assert (
        TestClient(app)
        .get("/api/feed/USGS", headers={"Sec-Fetch-Site": "cross-site"})
        .status_code
        == 403
    )


def test_history_never_uses_later_data(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DB", str(tmp_path / "replay.sqlite"))
    store.persist("USGS", [{"id": "before"}], 101)
    store.persist("USGS", [{"id": "after"}], 130)
    c = TestClient(app)
    assert c.get("/api/feed/USGS?mode=live&at=120").json()["records"] == [
        {"id": "before"}
    ]
    assert c.get("/api/feed/USGS?mode=live&at=99").json()["records"] == []
