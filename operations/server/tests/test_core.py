import asyncio
from server import store
from server.main import app
from fastapi.testclient import TestClient

def test_failure_isolated(tmp_path,monkeypatch):
    monkeypatch.setattr(store,'DB',str(tmp_path/'cache.db'))
    calls=[]
    async def fail(client):
        calls.append(1)
        raise ValueError("private")
    monkeypatch.setitem(store.feeds,"bad",(fail,120,"",3))
    store.persist("bad",[],1)
    for _ in range(2):
        frame=asyncio.run(store.read("bad","live"))
        assert frame["status"]=="STALE" and frame["error"]=="ValueError"
    assert len(calls)==1
    assert store.load("bad",0)==(0,[])
    assert store.history()==[1]

def test_default_demo():
    client=TestClient(app)
    assert client.get('/api/feed/USGS').json()['status']=='DEMO'
    assert client.get('/api/feed/invalid').status_code==404
