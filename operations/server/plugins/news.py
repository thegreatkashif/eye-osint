import hashlib
import json
from datetime import datetime, timezone

from ..store import get, plugin

URL = "https://api.gdeltproject.org/api/v2/doc/doc"


@plugin("GDELT", 900, cap=40)
async def news(client):
    import httpx

    try:
        return await articles(client)
    except (httpx.HTTPError, KeyError, ValueError):
        return await archive(client)


async def articles(client):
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
        url = item.findtext("link", "").replace(
            "http://www.gdacs.org/", "https://www.gdacs.org/"
        )
        level = item.findtext("{http://www.gdacs.org}alertlevel", "Green")
        if not url.startswith("https://www.gdacs.org/") or url in rows:
            continue
        rows[url] = dict(
            id=url,
            title=item.findtext("title"),
            url=url,
            observed=int(parsedate_to_datetime(item.findtext("pubDate")).timestamp()),
            lat=item.findtext(".//{*}lat"),
            lon=item.findtext(".//{*}long"),
            rank={"Red": 96, "Orange": 80}.get(level, 42),
            detail="GDACS · bulletin publication time · " + level,
        )
    return list(rows.values())


async def archive(client):
    """Read the latest available 15-minute GKG batch. Never follow manifest URLs."""
    import html
    import io
    import re
    import zipfile

    base = "https://data.gdeltproject.org/gdeltv2/"
    manifest = await get(client, base + "lastupdate.txt")
    match = re.search(r"/(\d{14}\.gkg\.csv)\.zip\s*$", manifest, re.M)
    if not match:
        raise ValueError("Missing GKG entry")
    import httpx
    from datetime import timedelta

    stamp = datetime.strptime(match[1][:14], "%Y%m%d%H%M%S")
    for lag in (0, 15, 30):
        name = (stamp - timedelta(minutes=lag)).strftime("%Y%m%d%H%M%S.gkg.csv")
        try:
            raw = await download_batch(client, base + name + ".zip")
            break
        except httpx.HTTPStatusError as exc:
            # Some mirrors list a batch before the zip is available.
            if exc.response.status_code != 404 or lag == 30:
                raise
    rows = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        if z.getinfo(name).file_size > 110_000_000:
            raise ValueError("Oversize extract")
        with z.open(name) as stream:
            for line in stream:
                f = line.decode("utf8", "replace").split("\t")
                if (
                    len(f) != 27
                    or f[2] != "1"
                    or not f[4].startswith(("https://", "http://"))
                ):
                    continue
                title = re.search(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>", f[-1])
                if not title or not re.fullmatch(r"\d{14}", f[1]):
                    continue
                headline = html.unescape(title[1]).strip()[:260]
                if not headline:
                    continue
                priority = bool(
                    re.search(
                        r"wildfire|flood|earthquake|cyclone|storm|tsunami",
                        headline,
                        re.I,
                    )
                )
                rows[f[4]] = dict(
                    id=hashlib.sha256(f[4].encode()).hexdigest()[:20],
                    title=headline,
                    url=f[4],
                    observed=int(
                        datetime.strptime(f[1], "%Y%m%d%H%M%S")
                        .replace(tzinfo=timezone.utc)
                        .timestamp()
                    ),
                    rank=32 if priority else 15,
                    detail="GDELT GKG · global headlines · batch time · " + f[3],
                )
    if not rows:
        raise ValueError("Empty GKG batch")
    return sorted(rows.values(), key=lambda r: -r["rank"])[:40]


async def download_batch(client, url):
    raw = bytearray()
    async with client.stream("GET", url) as response:
        response.raise_for_status()
        async for chunk in response.aiter_bytes():
            raw.extend(chunk)
            if len(raw) > 32_000_000:
                raise ValueError("Oversize archive")
    return raw
