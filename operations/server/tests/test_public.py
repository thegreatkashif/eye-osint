import asyncio
import io
import zipfile

import httpx

from server.plugins import air, fintraffic, news
from server.publish import PUBLIC


def run(fn, handler):
    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await fn(client)

    return asyncio.run(collect())


def test_allowlist():
    assert set(PUBLIC).isdisjoint({"Windy", "Coastal", "AISStream", "OpenSky"})


def test_archive_on_rate_limit():
    name = "20261222150000.gkg.csv"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        line = [
            "",
            "20261222150000",
            "1",
            "example.org",
            "https://example.org/test",
        ] + [""] * 21
        z.writestr(
            name, "\t".join(line + ["<PAGE_TITLE>Flood &amp; storm</PAGE_TITLE>"])
        )

    def handler(req):
        if req.url.host == "api.gdeltproject.org":
            return httpx.Response(429)
        assert req.url.host == "data.gdeltproject.org"
        if req.url.path.endswith("lastupdate.txt"):
            return httpx.Response(
                200, text="200 x http://example.org/20261222151500.gkg.csv.zip"
            )
        if "151500" in req.url.path:
            return httpx.Response(404)
        assert req.url.path.endswith(name + ".zip")
        return httpx.Response(200, content=buf.getvalue())

    rows = run(news.news, handler)
    assert rows[0]["title"] == "Flood & storm" and rows[0]["rank"] == 32


def test_aircraft(monkeypatch):
    monkeypatch.setattr(air, "load", lambda *args: (0, []))
    rows = run(
        air.regional,
        lambda req: httpx.Response(
            200,
            json={
                "now": 1797951395500,
                "ac": [
                    {
                        "hex": "abc",
                        "alt_baro": 1000,
                        "squawk": "7700",
                        "seen_pos": 1,
                        "lat": 51,
                        "lon": 0,
                    },
                    {"hex": "ground", "alt_baro": "ground"},
                ],
            },
        ),
    )
    assert len(rows) == 1 and rows[0]["observed"] == 1797951394
    assert rows[0]["data"]["alert"] and rows[0]["data"]["trail"][0]["alt"] == 304.8


def test_marine():
    rows = run(
        fintraffic.ships,
        lambda req: httpx.Response(
            200,
            json={
                "features": [
                    {
                        "geometry": {"coordinates": [23, 60]},
                        "mmsi": 12,
                        "properties": {"sog": 3.5, "timestampExternal": 1797951395500},
                    }
                ]
            },
        ),
    )
    assert rows[0]["lat"] == 60 and rows[0]["observed"] == 1797951395


def test_road_camera():
    def handler(req):
        if req.url.path.endswith("/data"):
            return httpx.Response(
                200,
                json={
                    "stations": [
                        {
                            "presets": [
                                {"id": "C1", "measuredTime": "2026-12-22T14:00:00Z"}
                            ]
                        }
                    ]
                },
            )
        return httpx.Response(
            200,
            json={
                "features": [
                    {
                        "geometry": {"coordinates": [22, 60]},
                        "properties": {
                            "collectionStatus": "GATHERING",
                            "name": "Test",
                            "presets": [{"id": "C1", "inCollection": True}],
                        },
                    }
                ]
            },
        )

    assert (
        run(fintraffic.cameras, handler)[0]["url"]
        == "https://weathercam.digitraffic.fi/C1.jpg"
    )
