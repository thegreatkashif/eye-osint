"""One worker, source-level rate limits, UTC seconds, bounded frame cache."""

import asyncio
import json
import os
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, ConfigDict, Field, field_validator

ROOT = Path(__file__).resolve().parents[1]
DB = os.getenv("EYE_DB", str(ROOT / "eye.sqlite"))
feeds = {}
locks = {}


class Record(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    id: str
    title: str
    url: str
    observed: int = Field(gt=0)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    rank: int = Field(ge=0, le=100, default=10)
    detail: str = ""
    data: dict = {}

    @field_validator("url")
    @classmethod
    def public_link(cls, url):
        p = urlsplit(url)
        if (
            p.scheme not in {"http", "https"}
            or not p.hostname
            or p.username
            or p.password
        ):
            raise ValueError("Invalid source URL")
        return url


def plugin(name, ttl, gate="", cap=200):
    def register(fn):
        feeds[name] = (fn, ttl, gate, cap)
        return fn

    return register


@contextmanager
def connect():
    db = sqlite3.connect(DB, timeout=5)
    try:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS frames(source TEXT, fetched INTEGER, payload TEXT, PRIMARY KEY(source,fetched));
        CREATE TABLE IF NOT EXISTS attempts(source TEXT PRIMARY KEY, stamp INTEGER,error TEXT);
        """)
        with db:
            yield db
    finally:
        db.close()


def persist(name, rows, stamp):
    with connect() as db:
        db.execute(
            "INSERT OR REPLACE INTO frames VALUES(?,?,?)",
            (name, stamp, json.dumps(rows, allow_nan=False)),
        )
        db.execute("DELETE FROM frames WHERE fetched<?", (stamp - 7 * 86400,))
        db.execute(
            "DELETE FROM frames WHERE source=? AND fetched NOT IN (SELECT fetched FROM frames WHERE source=? ORDER BY fetched DESC LIMIT 144)",
            (name, name),
        )


def load(name, at):
    with connect() as db:
        row = db.execute(
            "SELECT fetched,payload FROM frames WHERE source=? AND fetched<=? ORDER BY fetched DESC LIMIT 1",
            (name, at),
        ).fetchone()
        return (row[0], json.loads(row[1])) if row else (0, [])


def history():
    with connect() as db:
        return [
            r[0]
            for r in db.execute("SELECT DISTINCT fetched FROM frames ORDER BY fetched")
        ]


def attempt(name, stamp=None, error=""):
    with connect() as db:
        if stamp:
            db.execute(
                "INSERT OR REPLACE INTO attempts VALUES(?,?,?)", (name, stamp, error)
            )
        return db.execute(
            "SELECT stamp,error FROM attempts WHERE source=?", (name,)
        ).fetchone() or (0, "")


async def get(client, url, **kwargs):
    async with client.stream("GET", url, **kwargs) as response:
        response.raise_for_status()
        body = bytearray()
        async for part in response.aiter_bytes():
            body.extend(part)
            if len(body) > 20_000_000:
                raise ValueError("Oversize response")
        return body.decode("utf-8-sig")


async def read(name, mode="demo", at=None):
    fn, ttl, gate, cap = feeds[name]

    def result(status, rows, stamp=0, error=""):
        return dict(
            source=name,
            status=status,
            records=rows,
            fetched=stamp,
            error=error,
            ttl=ttl,
        )

    if mode == "demo":
        path = ROOT / "demo" / (name + ".json")
        if not path.exists():
            return result("OFF", [], error="No bundled snapshot")
        rows = json.loads(path.read_text())
        return {**result("DEMO", rows, rows[0]["fetched"]), "source": rows[0]["source"]}
    if at is not None:
        stamp, rows = load(name, at)
        return result(
            ("STALE" if at - stamp > ttl * 2 else "CACHED") if stamp else "OFF",
            rows,
            stamp,
        )
    if gate and not os.environ.get(gate):
        return result("OFF", [], error=gate + " required")
    async with locks.setdefault(name, asyncio.Lock()):
        now = int(time.time())
        stamp, rows = load(name, now)
        last, error = attempt(name)
        if now - last >= ttl:
            attempt(name, now, "Fetch interrupted")
            try:
                async with (
                    asyncio.timeout(20),
                    httpx.AsyncClient(
                        timeout=14,
                        headers={
                            "User-Agent": "EYE-Operations/0.6 (+https://github.com/thegreatkashif/eye-osint)"
                        },
                    ) as client,
                ):
                    raw = await fn(client)
                    fresh = []
                    fetched = int(time.time())
                    for item in raw:
                        try:
                            rec = Record.model_validate(item).model_dump()
                            fresh.append(dict(rec, source=name, fetched=fetched))
                        except ValueError:
                            continue
                        if len(fresh) >= cap:
                            break
                    if raw and not fresh:
                        raise ValueError("No valid records")
                    persist(name, fresh, fetched)
                    attempt(name, fetched)
                    return result("LIVE", fresh, fetched)
            except Exception as exc:
                error = (
                    f"HTTP {exc.response.status_code}"
                    if isinstance(exc, httpx.HTTPStatusError)
                    else type(exc).__name__
                )
                attempt(name, now, error)
        return result(
            ("STALE" if error or now - stamp > ttl * 2 else "CACHED")
            if stamp
            else "OFF",
            rows,
            stamp,
            error,
        )
