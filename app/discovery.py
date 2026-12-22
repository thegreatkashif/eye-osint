"""Public catalogs only. No arbitrary destinations, redirects or retained search history."""
import asyncio
import json
import re
from html import unescape
from typing import Literal
from urllib.parse import quote

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter(prefix="/api/v1", tags=["Discovery"])
USER_AGENT = "EyePublicResearch/0.5 (https://github.com/thegreatkashif/eye-osint)"


class Search(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    query: str = Field(min_length=2, max_length=120)
    source: Literal["Wikipedia", "Wikidata", "Crossref", "Open Library"] | None = None
    language: Literal["en", "hi", "es", "fr", "de", "ja", "ar", "pt", "zh", "ru"] = "en"


def catalogs(search):
    q, lang = search.query, search.language
    return {
        "Wikipedia": (f"https://{lang}.wikipedia.org/w/api.php", {
            "action": "query", "list": "search", "srsearch": q,
            "srlimit": 6, "format": "json"
        }),
        "Wikidata": ("https://www.wikidata.org/w/api.php", {
            "action": "wbsearchentities", "search": q, "language": lang,
            "uselang": lang, "limit": 6, "format": "json"
        }),
        "Crossref": ("https://api.crossref.org/works", {
            "query.bibliographic": q, "rows": 6, "select": "title,DOI,container-title,published"
        }),
        "Open Library": ("https://openlibrary.org/search.json", {
            "q": q, "limit": 6, "fields": "key,title,author_name,first_publish_year"
        }),
    }


def plain(value):
    return unescape(re.sub(r"<[^>]*>", "", str(value))).strip()[:450]


def normalize(name, data, lang):
    if name == "Wikipedia":
        for row in data["query"]["search"]:
            yield row["title"], row.get("snippet", ""), f"https://{lang}.wikipedia.org/?curid={int(row['pageid'])}"
    elif name == "Wikidata":
        for row in data["search"]:
            if re.fullmatch(r"Q[0-9]+", row["id"]):
                yield row.get("label", row["id"]), row.get("description", ""), "https://www.wikidata.org/wiki/" + row["id"]
    elif name == "Crossref":
        for row in data["message"]["items"]:
            if row.get("title") and row.get("DOI"):
                year = row.get("published", {}).get("date-parts", [[""]])[0][0]
                journal = " ".join(row.get("container-title", []))
                yield row["title"][0], f"{journal} {year}", "https://doi.org/" + quote(row["DOI"])
    else:
        for row in data["docs"]:
            if re.fullmatch(r"/works/OL[0-9]+W", row["key"]):
                byline = ", ".join(row.get("author_name", [])[:3])
                yield row["title"], f"{byline} {row.get('first_publish_year', '')}", "https://openlibrary.org" + row["key"]


async def lookup(client, name, endpoint, lang):
    url, params = endpoint
    try:
        async with asyncio.timeout(6):
            async with client.stream("GET", url, params=params) as response:
                response.raise_for_status()
                body = bytearray()
                async for part in response.aiter_bytes():
                    body.extend(part)
                    if len(body) > 750_000:
                        raise ValueError("Response too large")
            rows = normalize(name, json.loads(body), lang)
            hits = {}
            for title, summary, link in rows:
                hits[link] = dict(title=plain(title)[:190], summary=plain(summary), url=link)
            return dict(name=name, available=True, hits=list(hits.values())[:6])
    except (TimeoutError, httpx.HTTPError, ValueError, TypeError, LookupError, AttributeError):
        return dict(name=name, available=False, hits=[])


@router.post("/discover")
async def discover(search: Search):
    if any(ord(c) < 32 for c in search.query):
        raise HTTPException(422, "Enter a single line of text.")
    async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=5.8) as client:
        return await asyncio.gather(*(
            lookup(client, name, endpoint, search.language)
            for name, endpoint in catalogs(search).items()
            if search.source is None or search.source == name
        ))
