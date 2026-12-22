"""Single user-initiated lookups. No account linkage or automatic photo uploads."""

import asyncio
import base64
import json
import os
import time
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from .store import get

router = APIRouter(prefix="/api")
cache = {}
last = {}
UA = "EyePublicResearch/0.6 (https://github.com/thegreatkashif/eye-osint)"


def limit(group, interval):
    now = time.monotonic()
    if now - last.get(group, -1000) < interval:
        raise HTTPException(429, "Please wait before repeating this search")
    last[group] = now


def safe(url):
    try:
        p = urlsplit(url)
        return (
            p.scheme in ("http", "https")
            and bool(p.hostname)
            and not p.username
            and not p.password
        )
    except ValueError:
        return False


class Query(BaseModel):
    handle: str = Field(pattern=r"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,38}$")


def targets(h):
    return {
        "GitHub": ("https://api.github.com/users/" + h, {}, "login", "html_url"),
        "GitLab": (
            "https://gitlab.com/api/v4/users",
            {"username": h},
            "username",
            "web_url",
        ),
        "Mastodon.social": (
            "https://mastodon.social/api/v1/accounts/lookup",
            {"acct": h},
            "acct",
            "url",
        ),
        "Bluesky": (
            "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile",
            {"actor": h if "." in h else h + ".bsky.social"},
            "handle",
            "",
        ),
    }


async def lookup(client, platform, spec, h):
    url, params, name_field, link = spec
    expected = params.get("actor", h)
    now = int(time.time())
    record = dict(
        source=platform,
        url=str(httpx.URL(url, params=params)),
        observed=now,
        fetched=now,
        handle=expected,
        status="LIVE",
        result="Unavailable",
    )
    try:
        user = json.loads(await get(client, url, params=params))
        if platform == "GitLab":
            if not user:
                return dict(record, result="No public match")
            user = user[0]
        value = user[name_field]
        profile = user[link] if link else "https://bsky.app/profile/" + expected
        if value.lower() == expected.lower() and safe(profile):
            return dict(record, result="Public match", url=profile)
    except httpx.HTTPStatusError as e:
        if platform == "Bluesky" and e.response.status_code == 400:
            return dict(record, result="Profile not resolved")
        if e.response.status_code == 404:
            return dict(record, result="No public match")
    except (httpx.HTTPError, ValueError, AttributeError, LookupError, TypeError):
        pass
    return dict(record, status="OFF")


@router.post("/handles")
async def handles(query: Query):
    h = query.handle.lower()
    now = time.time()
    for k in list(cache):
        if now - cache[k][0] > 300:
            del cache[k]
    if h in cache:
        return [
            dict(r, status="CACHED") if r["status"] == "LIVE" else r
            for r in cache[h][1]
        ]
    limit("handles", 60)
    async with httpx.AsyncClient(timeout=7, headers={"User-Agent": UA}) as c:
        rows = await asyncio.gather(
            *(lookup(c, platform, spec, h) for platform, spec in targets(h).items())
        )
    cache[h] = (now, rows)
    return rows


class Digest(BaseModel):
    sha1: str = Field(pattern="^[0-9a-f]{40}$")


@router.post("/commons")
async def commons(payload: Digest):
    limit("commons", 3)
    async with httpx.AsyncClient(timeout=10, headers={"User-Agent": UA}) as c:
        try:
            raw = await get(
                c,
                "https://commons.wikimedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "allimages",
                    "aisha1": payload.sha1,
                    "aiprop": "url",
                    "format": "json",
                    "ailimit": 10,
                },
            )
            data = json.loads(raw)["query"]["allimages"]
            return matches("Commons", "Exact file", [i["descriptionurl"] for i in data])
        except (httpx.HTTPError, KeyError, ValueError, TypeError):
            raise HTTPException(502, "Wikimedia Commons unavailable") from None


def matches(source, label, links):
    now = int(time.time())
    return [
        dict(
            source=source,
            title=label,
            observed=now,
            fetched=now,
            status="LIVE",
            url=url,
        )
        for url in dict.fromkeys(links)
        if safe(url)
    ][:12]


@router.post("/web-image")
async def web_image(request: Request):
    key = os.getenv("VISION_KEY")
    if not key:
        raise HTTPException(503, "Google Cloud Vision key required")
    if (
        request.headers.get("content-type") != "image/jpeg"
        or request.headers.get("x-eye-consent") != "web-match"
    ):
        raise HTTPException(400, "Confirm image sharing")
    limit("vision", 30)
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > 3_000_000:
            raise HTTPException(413, "Image too large")
    if not body.startswith(b"\xff\xd8\xff"):
        raise HTTPException(400, "JPEG required")
    payload = {
        "requests": [
            {
                "image": {"content": base64.b64encode(body).decode()},
                "features": [{"type": "WEB_DETECTION", "maxResults": 12}],
            }
        ]
    }
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            response = await c.post(
                "https://vision.googleapis.com/v1/images:annotate",
                headers={"x-goog-api-key": key},
                json=payload,
            )
            response.raise_for_status()
            results = response.json()["responses"][0]["webDetection"]
            return [
                m
                for field, label in [
                    ("pagesWithMatchingImages", "Page with matching image"),
                    ("fullMatchingImages", "Full match"),
                    ("partialMatchingImages", "Partial match"),
                ]
                for m in matches(
                    "Google Vision",
                    label,
                    [row["url"] for row in results.get(field, [])],
                )
            ]
    except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError):
        raise HTTPException(
            502, "Web Detection unavailable. Check key, quota and billing."
        ) from None
