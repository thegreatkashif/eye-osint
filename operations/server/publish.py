"""Build a public bundle exclusively from keyless providers. No case DB access."""

import asyncio
import gzip
import json
import time

from . import plugins  # noqa: F401
from .store import ROOT, read, history, connect, feeds

PUBLIC = (
    "USGS",
    "KEV",
    "CelesTrak",
    "FIRMS",
    "adsb.lol",
    "Baltic AIS",
    "Road cams",
    "GDACS",
    "GDELT",
)
DIST = ROOT / "web/dist"


async def build():
    # Hosted collectors share outbound IPs. Use the published GKG instead of
    # issuing repeated DOC requests from those addresses.
    feeds["GDELT"] = (plugins.news.archive, 900, "", 40)
    with connect() as db:
        db.execute("CREATE TABLE IF NOT EXISTS public_runs (stamp INTEGER PRIMARY KEY)")
        db.execute(
            "DELETE FROM attempts WHERE source='GDELT' AND error='HTTP 429' AND NOT EXISTS (SELECT 1 FROM public_runs)"
        )
    latest = await asyncio.gather(*(read(n, "live") for n in PUBLIC))
    for frame in latest:
        print(frame["source"], frame["status"], len(frame["records"]), frame["error"])
        if frame["status"] == "LIVE":
            frame["status"] = "CACHED"
    if not any(f["records"] for f in latest):
        raise RuntimeError("No data to publish")
    stamp = int(time.time())
    # One representative frame per previous collection, bounded to a dozen.
    times = []
    for t in reversed(history()):
        if (times[-1] if times else stamp) - t > 240:
            times.append(t)
    with connect() as db:
        previous = [
            r[0]
            for r in db.execute(
                "SELECT stamp FROM public_runs ORDER BY stamp DESC LIMIT 11"
            )
        ]
        stamps = list(reversed(previous or times[:11])) + [stamp]
        db.execute("INSERT OR IGNORE INTO public_runs VALUES(?)", (stamp,))
        db.execute("DELETE FROM public_runs WHERE stamp < ?", (stamps[0],))
        db.execute(
            "DELETE FROM frames WHERE fetched<? AND fetched NOT IN (SELECT MAX(fetched) FROM frames WHERE fetched<=? GROUP BY source)",
            (stamps[0], stamps[0]),
        )
    for t in stamps:
        frames = latest if t == stamp else [await read(n, "live", t) for n in PUBLIC]
        (DIST / f"frame-{t}.json").write_text(json.dumps(frames, separators=(",", ":")))
    demo = [await read(n, "demo") for n in ("USGS", "KEV", "CelesTrak")]
    (DIST / "demo.json").write_text(json.dumps(demo))
    (DIST / "timeline.json").write_text(json.dumps(stamps))
    with gzip.open(ROOT / "demo/cities.json.gz") as src:
        (DIST / "cities.json").write_bytes(src.read())


if __name__ == "__main__":
    asyncio.run(build())
