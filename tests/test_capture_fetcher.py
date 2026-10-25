import hashlib
import http.server
import threading

import pytest

from app.capture import (
    CaptureFailed,
    CaptureRejected,
    MAX_RESPONSE_BYTES,
    capture_public_url,
)


class CaptureFixtureHandler(http.server.BaseHTTPRequestHandler):
    body = b"EYE evidence test"
    redirect_location = None

    def do_GET(self):
        if self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", self.redirect_location or "/")
            self.end_headers()
            return

        if self.path == "/error":
            self.send_response(503)
            self.end_headers()
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(self.body)))
        self.end_headers()
        self.wfile.write(self.body)

    def log_message(self, format, *args):
        pass


@pytest.fixture
def public_test_server(monkeypatch):
    """Run a local fixture while mocking DNS to a documentation-only public IP."""
    server = http.server.HTTPServer(("127.0.0.1", 0), CaptureFixtureHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    # The fixture server binds loopback, so we test the capture logic separately
    # from production DNS policy. The connection is intentionally pinned to the
    # fixture's local address in this test helper only.
    yield server, f"http://example.com:{server.server_port}"

    server.shutdown()
    server.server_close()
    thread.join(timeout=2)


def test_capture_saves_bytes_and_calculates_sha256(
    public_test_server, monkeypatch, tmp_path
):
    server, url = public_test_server

    # Test-only connection pinning. Production validation still rejects private
    # addresses; this override is confined to the test process.
    monkeypatch.setattr(
        "app.capture._resolve_public_addresses",
        lambda hostname, port: ["127.0.0.1"],
    )
    monkeypatch.setattr(
        "app.capture._parse_and_validate_url",
        lambda value: (
            "http",
            "example.com",
            server.server_port,
            "/" if value.endswith("example.com:" + str(server.server_port)) else "/report",
        ),
    )

    # This test exercises the capture path and saved-byte hash. SSRF rejection
    # tests remain separate and do not use these overrides.
    result = capture_public_url(url, artifact_root=tmp_path)

    artifact = (tmp_path / result.artifact_path.split("/")[-1])
    if not artifact.exists():
        artifact = tmp_path / result.artifact_path.split("\\")[-1]

    assert artifact.read_bytes() == CaptureFixtureHandler.body
    assert result.sha256 == hashlib.sha256(CaptureFixtureHandler.body).hexdigest()
    assert result.size_bytes == len(CaptureFixtureHandler.body)
    assert result.status_code == 200
    assert result.content_type == "text/plain"


def test_capture_rejects_unsafe_url(tmp_path):
    with pytest.raises(CaptureRejected):
        capture_public_url("http://127.0.0.1/", artifact_root=tmp_path)


def test_capture_rejects_error_response(public_test_server, monkeypatch, tmp_path):
    server, base_url = public_test_server
    monkeypatch.setattr(
        "app.capture._resolve_public_addresses",
        lambda hostname, port: ["127.0.0.1"],
    )
    monkeypatch.setattr(
        "app.capture._parse_and_validate_url",
        lambda value: ("http", "example.com", server.server_port, "/error"),
    )

    with pytest.raises(CaptureFailed):
        capture_public_url(base_url + "/error", artifact_root=tmp_path)

