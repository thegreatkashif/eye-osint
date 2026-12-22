import asyncio
import httpx
from server import windy_page
from server.plugins import windy


def camera():
    return {
        "status": "active",
        "webcamId": 11,
        "title": "Harbour <test>",
        "lastUpdatedOn": "2026-12-22T14:15:00Z",
        "location": {"latitude": 1, "longitude": 2, "country": "A & B"},
        "urls": {"detail": "https://www.windy.com/webcams/11"},
        "player": {
            "day": "https://webcams.windy.com/webcams/public/embed/player/11/day",
            "live": "https://example.org/player",
        },
    }


def test_render_escapes_and_filters():
    row = windy.parse(camera(), "EU")
    entry = windy_page.link(row, 123)
    assert "data-day=" in entry and "data-live=" not in entry
    assert "&lt;test&gt;" in entry and "A &amp; B" in entry
    assert windy.parse({**camera(), "status": "inactive"}, "EU") is None
    assert (
        windy.parse({**camera(), "urls": {"detail": "javascript:alert()"}}, "EU")
        is None
    )


def test_public_directory_cache(tmp_path, monkeypatch):
    monkeypatch.setenv("WINDY_KEY", "private-test-token")
    monkeypatch.setattr(windy_page, "REGIONS", ["AF", "EU", "AN"])
    dest = tmp_path / "index.html"
    cache = tmp_path / "windy"
    calls = []

    async def fake(client, code):
        calls.append(code)
        if code == "EU":
            raise httpx.ReadTimeout("timeout")
        return [windy.parse(camera(), code)]

    async def delay(*args):
        pass

    monkeypatch.setattr(windy_page, "regional", fake)
    monkeypatch.setattr(windy_page.asyncio, "sleep", delay)
    for _ in range(2):
        dest.write_text("<body></body>")
        asyncio.run(windy_page.render(dest, cache))
        content = dest.read_text()
        assert "private-test-token" not in content
        assert "Antarctica" in content and "Africa" in content
    assert calls == ["AF", "EU", "AN", "EU"]


def test_secret_only_in_header(monkeypatch):
    monkeypatch.setenv("WINDY_KEY", "private-test-token")

    def handle(req):
        assert req.headers["x-windy-api-key"] == "private-test-token"
        assert "private-test-token" not in str(req.url)
        assert req.url.params["continents"] == "AS"
        return httpx.Response(200, json={"webcams": [camera(), camera()]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as c:
            return await windy.regional(c, "AS")

    assert len(asyncio.run(run())) == 1
