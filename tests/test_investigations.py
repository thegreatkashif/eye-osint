import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app import models  # noqa: F401 - registers tables for test creation


@pytest.fixture
def client():
    test_engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(
        bind=test_engine,
        autoflush=False,
        expire_on_commit=False,
    )
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


def test_create_list_and_get_case(client):
    created = client.post(
        "/api/v1/cases",
        json={
            "title": "  Example investigation  ",
            "description": "Testing case persistence",
        },
    )
    assert created.status_code == 201
    case = created.json()
    assert case["title"] == "Example investigation"
    assert case["status"] == "open"

    listed = client.get("/api/v1/cases")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["id"] == case["id"]

    fetched = client.get(f"/api/v1/cases/{case['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["title"] == "Example investigation"


def test_update_case_status(client):
    created = client.post(
        "/api/v1/cases",
        json={"title": "Status test"},
    )
    case_id = created.json()["id"]

    updated = client.patch(
        f"/api/v1/cases/{case_id}",
        json={"status": "paused"},
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "paused"


def test_missing_case_returns_404(client):
    response = client.get("/api/v1/cases/99999")
    assert response.status_code == 404


def test_create_and_list_evidence(client):
    case = client.post(
        "/api/v1/cases",
        json={"title": "Evidence test"},
    ).json()

    response = client.post(
        f"/api/v1/cases/{case['id']}/evidence",
        json={
            "title": "Public report",
            "source_type": "url",
            "source_url": "https://example.org/report",
            "collector": "analyst",
            "summary": "A test record, not a claim of verified facts.",
            "content_sha256": "a" * 64,
        },
    )
    assert response.status_code == 201
    evidence = response.json()
    assert evidence["case_id"] == case["id"]
    assert evidence["source_url"] == "https://example.org/report"
    assert evidence["content_sha256"] == "a" * 64

    listed = client.get(f"/api/v1/cases/{case['id']}/evidence")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["title"] == "Public report"


def test_invalid_sha256_is_rejected(client):
    case = client.post(
        "/api/v1/cases",
        json={"title": "Validation test"},
    ).json()

    response = client.post(
        f"/api/v1/cases/{case['id']}/evidence",
        json={
            "title": "Invalid hash",
            "source_type": "manual",
            "content_sha256": "not-a-sha256",
        },
    )
    assert response.status_code == 422


def test_evidence_for_missing_case_returns_404(client):
    response = client.post(
        "/api/v1/cases/99999/evidence",
        json={"title": "Orphan", "source_type": "manual"},
    )
    assert response.status_code == 404

def test_capture_api_download_and_verify(client, tmp_path, monkeypatch):
    import hashlib
    from app.capture import CaptureResult

    monkeypatch.setenv("EYE_ARTIFACT_DIR", str(tmp_path))
    content = b"Public report fixture"
    artifact = tmp_path / "public.bin"
    artifact.write_bytes(content)
    url = "https://example.org/report"
    digest = hashlib.sha256(content).hexdigest()
    monkeypatch.setattr("app.api.capture_public_url", lambda source: CaptureResult(
        source, source, str(artifact), "text/plain", 200, len(content), digest, 1.0
    ))
    case_id = client.post("/api/v1/cases", json={"title": "Capture"}).json()["id"]
    path = f"/api/v1/cases/{case_id}/evidence/capture"
    response = client.post(path, json={"source_url": url, "collector": "Tester"})
    assert response.status_code == 201
    saved = response.json()
    assert saved["source_url"] == url and saved["collector"] == "Tester"
    prefix = f"/api/v1/evidence/{saved['id']}"
    assert client.get(prefix + "/artifact").content == content
    assert client.get(prefix + "/verify").json()["verified"]
    artifact.unlink()
    assert client.get(prefix + "/verify").status_code == 404
    assert client.get(prefix + "/artifact").status_code == 404


def test_workspace_search_local_case_and_evidence(client):
    case = client.post("/api/v1/cases", json={
        "title": "Harbour research", "description": "Synthetic project",
    }).json()
    record = client.post(f"/api/v1/cases/{case['id']}/evidence", json={
        "title": "Public report", "source_type": "manual",
        "summary": "Harbour findings", "collector": "fixture",
    }).json()
    client.post("/api/v1/cases", json={"title": "Unrelated study"})
    response = client.post("/api/v1/workspace/search", json={"query": " HARBOUR "})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    result = response.json()
    assert [row["id"] for row in result["cases"]] == [case["id"]]
    assert [row["id"] for row in result["evidence"]] == [record["id"]]
    assert result["evidence"][0]["case_title"] == case["title"]
    assert "summary" not in result["evidence"][0]
    assert "collector" not in result["evidence"][0]


def test_workspace_search_filters_and_paginates_literal_matches(client):
    for title in ["Report 100%_final", "Report 100%_draft", "Report 100X final"]:
        client.post("/api/v1/cases", json={"title": title})
    args = {"query": "%_", "scope": "cases", "limit": 1}
    first = client.post("/api/v1/workspace/search", json=args).json()
    second = client.post("/api/v1/workspace/search", json={**args, "offset": 1}).json()
    assert first["has_more"] is True
    assert second["has_more"] is False
    assert first["cases"][0]["title"] == "Report 100%_draft"
    assert second["cases"][0]["title"] == "Report 100%_final"
    assert first["evidence"] == second["evidence"] == []
    empty = client.post("/api/v1/workspace/search", json={
        "query": "Report", "scope": "evidence",
    }).json()
    assert empty == {"cases": [], "evidence": [], "has_more": False}


@pytest.mark.parametrize("payload", [
    {"query": "  "}, {"query": "a"}, {"query": "x" * 121},
    {"query": "test", "limit": 51}, {"query": "test", "offset": -1},
    {"query": "test", "scope": "web"},
])
def test_workspace_search_validates_bounded_inputs(client, payload):
    assert client.post("/api/v1/workspace/search", json=payload).status_code == 422
