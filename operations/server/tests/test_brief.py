from fastapi.testclient import TestClient

from server.main import app


def test_optional_local_only(monkeypatch):
    monkeypatch.delenv("OLLAMA_MODEL", raising=False)
    assert (
        TestClient(app).post("/api/prioritize", json={"titles": ["Test"]}).status_code
        == 503
    )


def test_provenance():
    c = TestClient(app)
    for name in ("USGS", "CelesTrak", "KEV"):
        f = c.get("/api/feed/" + name).json()
        assert f["status"] == "DEMO" and f["records"]
        for r in f["records"]:
            assert r["source"] == f["source"] and r["url"].startswith("https://")
            assert r["observed"] > 0 and r["fetched"] > 0
