"""Build a public bundle exclusively from keyless providers. No case DB access."""
import asyncio
import gzip
import json
import time

from . import plugins  # noqa: F401
from .store import ROOT, read, history

PUBLIC = ("USGS", "KEV", "CelesTrak", "FIRMS", "adsb.lol", "Baltic AIS", "Road cams", "GDACS", "GDELT")
DIST = ROOT / "web/dist"


async def build():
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
    stamps = list(reversed(times[:11])) + [stamp]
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
