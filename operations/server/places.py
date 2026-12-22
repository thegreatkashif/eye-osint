"""Offline GeoNames search. No search terms leave the laptop."""

import gzip
import json
from functools import lru_cache

from fastapi import APIRouter, Query

from .store import ROOT

router = APIRouter()


@lru_cache(maxsize=1)
def cities():
    with gzip.open(ROOT / "demo/cities.json.gz", "rt") as f:
        return json.load(f)


@router.get("/api/places")
def places(q: str = Query(min_length=2, max_length=90)):
    term = q.casefold().strip()
    if len(term) < 2:
        return []
    matches = []
    for name, alias, country, lat, lon, identifier in cities():
        names = (name.casefold(), alias.casefold())
        if any(s.startswith(term) for s in names):
            matches.append(
                (
                    term not in names,
                    dict(name=name, country=country, lat=lat, lon=lon, id=identifier),
                )
            )
    return [m[1] for m in sorted(matches, key=lambda m: m[0])[:12]]
