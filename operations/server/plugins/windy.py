import json
import os
from datetime import datetime

from ..store import get, plugin


@plugin("Windy", 1800, "WINDY_KEY")
async def cameras(client):
    body = await get(
        client,
        "https://api.windy.com/webcams/api/v3/webcams",
        params={"include": "location,urls", "limit": 10},
        headers={"x-windy-api-key": os.environ["WINDY_KEY"]},
    )
    rows = []
    for r in json.loads(body)["webcams"]:
        if r["status"] != "active" or not r.get("lastUpdatedOn"):
            continue
        loc = r["location"]
        rows.append(
            dict(
                id=str(r["webcamId"]),
                title=r["title"],
                lat=loc["latitude"],
                lon=loc["longitude"],
                url=r["urls"]["detail"],
                observed=int(datetime.fromisoformat(r["lastUpdatedOn"]).timestamp()),
                detail="Windy public webcam · last update · open the provider for the current view",
            )
        )
    return rows
