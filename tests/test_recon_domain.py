import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models  # noqa: F401
from app.api import get_dns_lookup
from app.database import Base, get_db
from app.main import app
from app.recon.domain import normalize_domain


def fake_lookup(domain: str) -> dict:
    return {
        "domain": domain,
        "exists": True,
        "queried_at": "2026-10-25T00:00:00+00:00",
        "records": {"A": ["93.184.216.34"], "MX": [], "NS": ["a.iana-servers.net."]},
        "errors": {},
    }


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("EYE_ARTIFACT_DIR", str(tmp_path))
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    def override_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_dns_lookup] = lambda: fake_lookup
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def test_domain_recon_creates_verifiable_evidence(client):
    case = client.post("/api/v1/cases", json={"title": "Recon"}).json()
    response = client.post(
        f"/api/v1/cases/{case['id']}/recon/domain",
        json={"domain": "  HTTPS-less.Example.COM. "},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["collector"] == "eye-dns"
    assert body["title"] == "DNS records: https-less.example.com"
    assert "A x1" in body["summary"]
    assert body["content_type"] == "application/json"
    assert body["artifact_path"].startswith("dns-")

    check = client.get(f"/api/v1/evidence/{body['id']}/verify").json()
    assert check["verified"] is True
    assert check["actual_sha256"] == body["content_sha256"]


def test_tampered_dns_artifact_fails_verification(client, tmp_path):
    case = client.post("/api/v1/cases", json={"title": "Recon"}).json()
    body = client.post(
        f"/api/v1/cases/{case['id']}/recon/domain", json={"domain": "example.com"}
    ).json()
    (tmp_path / body["artifact_path"]).write_bytes(b"tampered")

    check = client.get(f"/api/v1/evidence/{body['id']}/verify").json()
    assert check["verified"] is False


def test_domain_recon_missing_case(client):
    response = client.post("/api/v1/cases/999/recon/domain", json={"domain": "example.com"})
    assert response.status_code == 404


@pytest.mark.parametrize(
    "bad",
    ["localhost", "intranet.local", "http://example.com/path", "8.8.8.8", "a b.com", "-bad.com", "x"],
)
def test_domain_recon_rejects_bad_input(client, bad):
    case = client.post("/api/v1/cases", json={"title": "Recon"}).json()
    response = client.post(f"/api/v1/cases/{case['id']}/recon/domain", json={"domain": bad})
    assert response.status_code == 422


def test_normalize_domain_idna():
    assert normalize_domain("Bücher.example") == "xn--bcher-kva.example"


def test_download_saved_dns_bytes(client):
    import hashlib
    import json

    case_id = client.post("/api/v1/cases", json={"title": "Download"}).json()["id"]
    domain = ".".join(["a" * 62] * 4)
    evidence = client.post(f"/api/v1/cases/{case_id}/recon/domain", json={"domain": domain}).json()
    assert len(evidence["title"]) == 200
    response = client.get(f"/api/v1/evidence/{evidence['id']}/artifact")
    assert response.status_code == 200
    assert response.headers["content-disposition"].startswith("attachment")
    assert hashlib.sha256(response.content).hexdigest() == evidence["content_sha256"]
    assert json.loads(response.content)["domain"] == domain


def test_download_metadata_only_and_missing_evidence(client):
    case_id = client.post("/api/v1/cases", json={"title": "Manual"}).json()["id"]
    record = client.post(f"/api/v1/cases/{case_id}/evidence", json={"title": "Note", "source_type": "manual"}).json()
    assert client.get(f"/api/v1/evidence/{record['id']}/artifact").status_code == 409
    assert client.get("/api/v1/evidence/9999/artifact").status_code == 404
