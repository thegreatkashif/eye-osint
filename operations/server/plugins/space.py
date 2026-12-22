import json
from datetime import datetime, timezone

from ..store import get, plugin

URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=JSON"


@plugin("CelesTrak", 7500, cap=30)
async def stations(client):
    items = json.loads(await get(client, URL))
    return [
        dict(
            id=str(r["NORAD_CAT_ID"]),
            title=r["OBJECT_NAME"],
            url=URL,
            observed=int(
                datetime.fromisoformat(r["EPOCH"].rstrip("Z"))
                .replace(tzinfo=timezone.utc)
                .timestamp()
            ),
            detail="Orbital epoch · SGP4 estimates, not telemetry",
            data=r,
        )
        for r in items
    ]
