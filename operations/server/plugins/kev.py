import json
from datetime import datetime, timezone

from ..store import get, plugin

URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"


@plugin("KEV", 21600, cap=60)
async def catalog(client):
    items = json.loads(await get(client, URL))["vulnerabilities"]
    return [
        dict(
            id=v["cveID"],
            title=v["cveID"] + " · " + v["vendorProject"] + " " + v["product"],
            url="https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext="
            + v["cveID"],
            observed=int(
                datetime.fromisoformat(v["dateAdded"])
                .replace(tzinfo=timezone.utc)
                .timestamp()
            ),
            rank=48,
            detail="Catalog addition date (UTC day) · " + v["requiredAction"],
        )
        for v in sorted(items, key=lambda v: v["dateAdded"], reverse=True)
    ]
