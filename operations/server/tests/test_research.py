import asyncio,httpx
from server.research import lookup,targets,matches
from server.main import app
from fastapi.testclient import TestClient

def test_handles():
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req:httpx.Response(200,json={"login":"NASA","html_url":"https://github.com/nasa"}))) as client:
            for name in ("nasa","other"):
                row=await lookup(client,"GitHub",targets(name)["GitHub"],name)
                assert (row["result"]=="Public match")== (name=="nasa")
    asyncio.run(run())
    assert TestClient(app).post("/api/handles",json={"handle":"../"}).status_code==422

def test_images(monkeypatch):
    assert not matches("Commons","url",["javascript:1"])
    monkeypatch.setenv("VISION_KEY","test")
    assert TestClient(app).post("/api/web-image").status_code==400
