import json

from ..store import get, plugin

URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson"


@plugin("USGS", 120)
async def quakes(client):
    rows = []
    for f in json.loads(await get(client, URL))["features"]:
        p = f["properties"]
        lon, lat, depth = f["geometry"]["coordinates"]
        if p["mag"] is None:
            continue
        rows.append(
            dict(
                id=f["id"],
                title=p["title"],
                url=p["url"],
                observed=p["time"] // 1000,
                lat=lat,
                lon=lon,
                rank=min(99, max(0, round(p["mag"] * 13))),
                detail=f"Depth {depth:.1f} km · {p['status']}",
            )
        )
    return rows
