"""Render a directory inside the app. No image downloads, API dumps or replay."""

import asyncio
import os
import time
from html import escape
from pathlib import Path

import httpx
from .plugins.windy import INTERVAL, REGIONS, regional
from .store import ROOT, Record


def link(row, stamp):
    rec = Record.model_validate(row)
    attrs = dict(
        id=rec.id,
        lat=rec.lat,
        lon=rec.lon,
        observed=rec.observed,
        fetched=stamp,
        **rec.data,
    )
    fields = " ".join(
        f'data-{k}="{escape(str(v), quote=True)}"' for k, v in attrs.items()
    )
    return f'<a href="{escape(rec.url, quote=True)}" {fields}>{escape(rec.title)}</a>'


async def render(dest, cache):
    key = os.environ.get("WINDY_KEY")
    if not key:
        print("Windy not configured")
        return
    cache.mkdir(parents=True, exist_ok=True)
    parts = []
    stamp = int(time.time())
    pause = False
    async with httpx.AsyncClient(timeout=12) as client:
        for code in REGIONS:
            path = cache / (code + ".html")
            if not pause and (
                not path.exists() or stamp - path.stat().st_mtime >= INTERVAL
            ):
                try:
                    rows = await regional(client, code)
                    page = "\n".join(link(r, stamp) for r in rows)
                    if page and key not in page:
                        path.write_text(page)
                except httpx.HTTPStatusError as exc:
                    print("Windy", code, "HTTP", exc.response.status_code)
                    pause = exc.response.status_code in (401, 403, 429)
                except (httpx.RequestError, KeyError, TypeError, ValueError) as exc:
                    print("Windy", code, type(exc).__name__)
                await asyncio.sleep(0.5)
            if path.exists() and stamp - path.stat().st_mtime < 48 * 3600:
                part = path.read_text()
                parts.append(part)
                print(
                    "Windy",
                    code,
                    part.count("<a "),
                    "players",
                    part.count("data-day="),
                    "live",
                    part.count("data-live="),
                )
    if not parts:
        print("Windy unavailable, continuing other feeds")
        return
    html = dest.read_text().replace(
        "</body>",
        '<template id="windy-directory">' + "\n".join(parts) + "</template></body>",
    )
    if key in html:
        raise RuntimeError("Credential rejected by publication check")
    dest.write_text(html)


if __name__ == "__main__":
    asyncio.run(
        render(
            ROOT / "web/dist/index.html", Path(os.environ["EYE_DB"]).parent / "windy"
        )
    )
