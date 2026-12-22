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


@plugin("GDACS", 900, cap=80)
async def bulletins(client):
    from email.utils import parsedate_to_datetime
    from xml.etree import ElementTree

    import httpx
    async with httpx.AsyncClient(timeout=15) as rss:
        raw = await get(rss, "https://www.gdacs.org/xml/rss_24h.xml")
    if "<!DOCTYPE" in raw or "<rss" not in raw:
        raise ValueError
    rows = {}
    for item in ElementTree.fromstring(raw).findall("./channel/item"):
        url = item.findtext("link", "").replace("http://www.gdacs.org/", "https://www.gdacs.org/")
        level = item.findtext("{http://www.gdacs.org}alertlevel", "Green")
        if not url.startswith("https://www.gdacs.org/") or url in rows:
            continue
        rows[url] = dict(id=url, title=item.findtext("title"), url=url,
                         observed=int(parsedate_to_datetime(item.findtext("pubDate")).timestamp()),
                         lat=item.findtext(".//{*}lat"), lon=item.findtext(".//{*}long"),
                         rank={"Red": 96, "Orange": 80}.get(level, 42),
                         detail="GDACS · bulletin publication time · " + level)
    return list(rows.values())
