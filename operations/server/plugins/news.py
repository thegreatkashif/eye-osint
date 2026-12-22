import hashlib
import json
from datetime import datetime, timezone

from ..store import get, plugin

URL = "https://api.gdeltproject.org/api/v2/doc/doc"


@plugin("GDELT", 900, cap=40)
async def news(client):
    data = json.loads(
        await get(
            client,
            URL,
            params={
                "query": "(earthquake OR wildfire OR flooding OR cyclone)",
                "mode": "ArtList",
                "maxrecords": 40,
                "format": "json",
                "timespan": "24h",
                "sort": "DateDesc",
            },
        )
    )
    return [
        dict(
            id=hashlib.sha256(a["url"].encode()).hexdigest()[:20],
            title=a["title"],
            url=a["url"],
            observed=int(
                datetime.strptime(a["seendate"], "%Y%m%dT%H%M%SZ")
                .replace(tzinfo=timezone.utc)
                .timestamp()
            ),
            rank=32,
            detail="GDELT first seen · reported headline · " + a["domain"],
        )
        for a in data["articles"]
    ]
