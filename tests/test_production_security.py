import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.security import production_settings


# Synthetic test configuration; never use these values for a deployment.
TOKEN = "test-only-" + "A" * 48
ORIGIN = "https://eye.example.test:8443"


@pytest.mark.parametrize("env", [
    {"EYE_ENV": "production"},
    {"EYE_ENV": "production", "EYE_GATEWAY_TOKEN": "weak", "EYE_PUBLIC_ORIGIN": ORIGIN},
    {"EYE_ENV": "production", "EYE_GATEWAY_TOKEN": TOKEN, "EYE_PUBLIC_ORIGIN": "http://example.test"},
    {"EYE_ENV": "production", "EYE_GATEWAY_TOKEN": TOKEN, "EYE_PUBLIC_ORIGIN": ORIGIN + "/"},
    {"EYE_ENV": "production", "EYE_GATEWAY_TOKEN": TOKEN, "EYE_PUBLIC_ORIGIN": "https://user:pass@example.test"},
    {"EYE_ENV": "prod"},
])
def test_production_misconfiguration_fails_closed(env):
    with pytest.raises(RuntimeError):
        production_settings(env)


@pytest.fixture
def private_client(monkeypatch):
    monkeypatch.setenv("EYE_ENV", "production")
    monkeypatch.setenv("EYE_GATEWAY_TOKEN", TOKEN)
    monkeypatch.setenv("EYE_PUBLIC_ORIGIN", ORIGIN)
    with TestClient(create_app()) as client:
        yield client


@pytest.mark.parametrize("path", [
    "/", "/health/live", "/health/ready", "/api/v1/cases",
    "/api/v1/evidence/1/artifact", "/docs", "/openapi.json",
])
def test_private_gateway_requires_token_for_all_routes(private_client, path):
    assert private_client.get(path).status_code == 401
    assert private_client.get(path, headers={"X-Eye-Gateway-Token": "wrong"}).status_code == 401


def test_private_gateway_blocks_cross_origin_and_prevents_caching(private_client):
    valid = {"X-Eye-Gateway-Token": TOKEN}
    response = private_client.get("/health/live", headers={**valid, "Origin": ORIGIN, "Sec-Fetch-Site": "same-origin"})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert private_client.get("/health/live", headers={**valid, "Origin": "https://untrusted.example"}).status_code == 403
    assert private_client.post("/api/v1/cases", headers={**valid, "Origin": "https://untrusted.example"}, json={"title": "Synthetic"}).status_code == 403
    assert private_client.post("/api/v1/cases", headers={**valid, "Sec-Fetch-Site": "cross-site"}, json={"title": "Synthetic"}).status_code == 403
    assert private_client.get("/docs", headers=valid).status_code == 404
    assert private_client.get("/openapi.json", headers=valid).status_code == 404


def test_development_and_test_settings_preserve_local_workflow():
    assert production_settings({"EYE_ENV": "development"}) is None
    assert production_settings({"EYE_ENV": "test"}) is None
