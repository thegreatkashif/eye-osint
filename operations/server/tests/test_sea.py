import asyncio

from server.plugins.sea import coastal, sample


def test_sample(tmp_path, monkeypatch):
    frame = {
        "Message": {"PositionReport": {"UserID": 1, "Latitude": 1, "Longitude": 103}}
    }
    assert sample(frame, 5)["observed"] == 5
    assert sample({}, 5) is None
    p = tmp_path / "ship.csv"
    p.write_text("id,title,observed,lat,lon,url\n1,Test,123,1,100,https://example.org/")
    monkeypatch.setenv("AIS_CSV", str(p))
    assert asyncio.run(coastal(None))[0]["lon"] == 100
