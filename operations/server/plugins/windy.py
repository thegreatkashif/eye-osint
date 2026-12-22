"""A small regional directory using only provider detail links and hosted players."""

import asyncio
import json
import os
from datetime import datetime
from urllib.parse import urlsplit

import httpx
from ..store import get, plugin

API = "https://api.windy.com/webcams/api/v3/webcams"
REGIONS = {
    "AF": "Africa",
    "AN": "Antarctica",
    "AS": "Asia",
    "EU": "Europe",
    "NA": "North America",
    "OC": "Oceania",
    "SA": "South America",
}
INTERVAL = 6 * 3600


def safe(url):
    if not isinstance(url, str):
        return False
    p = urlsplit(url)
    return p.scheme == "https" and p.netloc in {
        "www.windy.com",
        "webcams.windy.com",
        "windy.com",
    }


def parse(r, region):
    if r.get("status") != "active" or not r.get("lastUpdatedOn"):
        return None
    loc = r["location"]
    url = r["urls"]["detail"]
    if not safe(url):
        return None
    player = r.get("player") or {}
    return dict(
        id=str(int(r["webcamId"])),
        title=r["title"],
        lat=loc["latitude"],
        lon=loc["longitude"],
        url=url,
        observed=int(datetime.fromisoformat(r["lastUpdatedOn"]).timestamp()),
        detail="Windy public webcam · last reported update",
        data=dict(
            region=REGIONS[region],
            country=loc.get("country") or "",
            city=loc.get("city") or "",
            **{
                k: player[k]
                for k in ("live", "day", "month", "year")
                if safe(player.get(k))
            },
        ),
    )


async def regional(client, code):
    raw = await get(
        client,
        API,
        params={
            "include": "location,urls,player",
            "continents": code,
            "limit": 50,
            "sortKey": "popularity",
            "sortDirection": "desc",
        },
        headers={"x-windy-api-key": os.environ["WINDY_KEY"]},
    )
    rows = {}
    for cam in json.loads(raw)["webcams"]:
        try:
            row = parse(cam, code)
            if row:
                rows[row["id"]] = row
        except (KeyError, TypeError, ValueError, OverflowError):
            continue
    return list(rows.values())


@plugin("Windy", INTERVAL, "WINDY_KEY", cap=350)
async def cameras(client):
    rows = {}
    for code in REGIONS:
        try:
            for row in await regional(client, code):
                rows[row["id"]] = row
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code in (401, 403, 429):
                if not rows:
                    raise
                break
        except (httpx.RequestError, ValueError, KeyError):
            continue
        await asyncio.sleep(0.35)
    if not rows:
        raise ValueError("No active cameras")
    return list(rows.values())
