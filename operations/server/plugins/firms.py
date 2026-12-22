import csv
import io
import os
from datetime import datetime, timezone

from ..store import get, plugin


@plugin("FIRMS", 1800, cap=300)
async def fires(client):
    key = os.getenv("FIRMS_MAP_KEY")
    body = await get(
        client,
        f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/VIIRS_NOAA20_NRT/world/1"
        if key
        else "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv",
    )
    if "latitude," not in body[:300]:
        raise ValueError
    rows = []
    for r in csv.DictReader(io.StringIO(body)):
        stamp = int(
            datetime.strptime(
                r["acq_date"] + " " + r["acq_time"].zfill(4), "%Y-%m-%d %H%M"
            )
            .replace(tzinfo=timezone.utc)
            .timestamp()
        )
        lat, lon = r["latitude"], r["longitude"]
        rows.append(
            dict(
                id=f"{stamp}/{lat}/{lon}",
                title=f"VIIRS thermal anomaly · {lat}, {lon}",
                lat=lat,
                lon=lon,
                observed=stamp,
                rank=65 if r["confidence"] in ("h", "high") else 35,
                detail="NOAA-20 · confidence "
                + r["confidence"]
                + " · detection does not establish a fire",
                url=f"https://firms.modaps.eosdis.nasa.gov/map/#d:24hrs;@{lon},{lat},8z",
            )
        )
    return sorted(rows, key=lambda r: -r["observed"])
