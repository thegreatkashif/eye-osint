"""Bounded AISStream samples or operator-supplied civilian vessel observations."""

import asyncio
import csv
import json
import os
import time
from datetime import datetime
from pathlib import Path

from websockets.asyncio.client import connect

from ..store import plugin


def sample(frame, now):
    if "error" in frame:
        raise PermissionError
    p = frame.get("Message", {}).get("PositionReport")
    if not p:
        return None
    meta = frame.get("MetaData", {})
    stamp = meta.get("time_utc", "")
    observed = (
        int(datetime.fromisoformat(stamp[:19] + "+00:00").timestamp()) if stamp else now
    )
    return dict(
        id=str(p["UserID"]),
        title=meta.get("ShipName", "").strip() or str(p["UserID"]),
        observed=observed,
        url="https://aisstream.io/",
        lat=p["Latitude"],
        lon=p["Longitude"],
        detail=f"AIS position · {p['UserID']} · "
        + ("receiver timestamp" if stamp else "local receipt time"),
    )


@plugin("AISStream", 90, "AISSTREAM_KEY")
async def vessels(client):
    if time.time() >= 1798761600:
        raise RuntimeError("Retired")
    rows = {}
    async with connect(
        "wss://stream.aisstream.io/v0/stream", open_timeout=4, close_timeout=1
    ) as ws:
        await ws.send(
            json.dumps(
                dict(
                    APIKey=os.environ["AISSTREAM_KEY"],
                    BoundingBoxes=[[[0, 102], [3, 105]]],
                    FilterMessageTypes=["PositionReport"],
                )
            )
        )
        try:
            async with asyncio.timeout(8):
                async for msg in ws:
                    row = sample(json.loads(msg), int(time.time()))
                    if row:
                        rows[row["id"]] = row
                    if len(rows) >= 180:
                        break
        except TimeoutError:
            pass
    if not rows:
        raise TimeoutError
    return list(rows.values())


@plugin("Coastal", 60, "AIS_CSV")
async def coastal(client):
    path = Path(os.environ["AIS_CSV"])
    if path.stat().st_size > 4_000_000:
        raise ValueError
    with path.open() as f:
        return [
            dict(
                id=r["id"],
                title=r["title"],
                observed=int(r["observed"]),
                lat=float(r["lat"]),
                lon=float(r["lon"]),
                url=r["url"],
                detail="Operator-supplied AIS sample",
            )
            for r in csv.DictReader(f)
        ]
