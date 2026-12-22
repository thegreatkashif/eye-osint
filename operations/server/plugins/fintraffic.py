"""Filtered Fintraffic observations under CC BY 4.0."""

import json
from datetime import datetime

from ..store import get, plugin

AIS = "https://meri.digitraffic.fi/api/ais/v1/locations"
CAM = "https://tie.digitraffic.fi/api/weathercam/v1/stations"
HEADERS = {"Digitraffic-User": "eye-osint/public", "Accept-Encoding": "gzip"}
CREDIT = "Fintraffic / digitraffic.fi · CC BY 4.0 · filtered"


@plugin("Baltic AIS", 300, cap=180)
async def ships(client):
    rows = []
    for feature in json.loads(await get(client, AIS, headers=HEADERS))["features"]:
        props = feature["properties"]
        lon, lat = feature["geometry"]["coordinates"][:2]
        if not props.get("timestampExternal") or not 0 < (props.get("sog") or 0) < 100:
            continue
        rows.append(
            dict(
                id=str(feature["mmsi"]),
                title=f"AIS {feature['mmsi']} · {props['sog']} kn",
                lat=lat,
                lon=lon,
                url=AIS,
                observed=props["timestampExternal"] // 1000,
                detail="Moving vessels · " + CREDIT,
            )
        )
    return sorted(rows, key=lambda r: -r["observed"])


@plugin("Road cams", 600, cap=90)
async def cameras(client):
    sites = json.loads(await get(client, CAM, headers=HEADERS))["features"]
    frames = json.loads(await get(client, CAM + "/data", headers=HEADERS))["stations"]
    times = {
        p["id"]: p["measuredTime"]
        for s in frames
        for p in s["presets"]
        if p.get("measuredTime")
    }
    rows = []
    for site in sites:
        props = site["properties"]
        if props.get("collectionStatus") != "GATHERING":
            continue
        lon, lat = site["geometry"]["coordinates"][:2]
        for p in props["presets"]:
            pid = p["id"]
            if p.get("inCollection") and pid in times and pid.isalnum():
                rows.append(
                    dict(
                        id=pid,
                        title=props["name"].replace("_", " "),
                        observed=int(datetime.fromisoformat(times[pid]).timestamp()),
                        url=f"https://weathercam.digitraffic.fi/{pid}.jpg",
                        lat=lat,
                        lon=lon,
                        detail="Latest road image · " + CREDIT,
                    )
                )
                break
    return sorted(rows, key=lambda r: -r["observed"])
