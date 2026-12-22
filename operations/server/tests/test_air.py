import asyncio

import httpx

from server.plugins import air
from server.store import Record


def test_squawk(monkeypatch, tmp_path):
    monkeypatch.setenv("OPENSKY_AGREEMENT", "accepted")
    monkeypatch.setattr("server.store.DB", str(tmp_path / "test.sqlite"))
    state = [
        "test",
        "EXAMPLE",
        "",
        444,
        444,
        1,
        2,
        1200,
        False,
        0,
        0,
        0,
        None,
        0,
        "7700",
    ]

    async def run():
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(
                lambda req: httpx.Response(200, json={"time": 445, "states": [state]})
            )
        ) as c:
            return await air.aircraft(c)

    rec = Record(**asyncio.run(run())[0])
    assert rec.rank == 100 and rec.data["trail"][0]["alt"] == 1200
