import asyncio

import httpx

from server.plugins.firms import fires


def fetch(fn, text):
    async def run():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(lambda r: httpx.Response(200, text=text))
        ) as client:
            return await fn(client)

    return asyncio.run(run())


def test_firms(monkeypatch):
    monkeypatch.setenv("FIRMS_MAP_KEY", "secret")
    rows = fetch(
        fires, "latitude,longitude,acq_time,acq_date,confidence\n1,2,0300,2026-01-01,h"
    )
    assert rows[0]["rank"] == 65 and "secret" not in str(rows)


def test_windy(monkeypatch):
    from server.plugins.windy import cameras

    monkeypatch.setenv("WINDY_KEY", "secret")
    rows = fetch(
        cameras,
        '{"webcams":[{"status":"active","webcamId":5,"title":"test","location":{"latitude":4,"longitude":3},"urls":{"detail":"https://www.windy.com/"},"lastUpdatedOn":"2026-05-25T00:04:00Z"}]}',
    )
    assert rows[0]["lat"] == 4


def test_news():
    from server.plugins.news import news

    assert (
        fetch(
            news,
            '{"articles":[{"url":"https://example.com","domain":"example.com","title":"Example","seendate":"20260823T091200Z"}]}',
        )[0]["title"]
        == "Example"
    )
