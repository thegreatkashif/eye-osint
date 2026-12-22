import os
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import plugins  # noqa: F401
from .brief import router as brief_router
from .places import router as places_router
from .research import router
from .store import ROOT, feeds, history, read

app = FastAPI(title="EYE Operations", docs_url=None, redoc_url=None)
app.include_router(router)
app.include_router(places_router)
app.include_router(brief_router)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost", "testserver","operations", "[::1]"],
)


@app.middleware("http")
async def protect_local_console(request: Request, call_next):
    if request.url.path.startswith("/api/") and request.headers.get(
        "sec-fetch-site"
    ) in {"cross-site", "same-site"}:
        return JSONResponse({"detail": "Use the local console"}, 403)
    response = await call_next(request)
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/index")
def index():
    return dict(
        sources=list(feeds), history=history(), vision=bool(os.getenv("VISION_KEY"))
    )


@app.get("/api/feed/{name}")
async def feed(
    name: str, mode: Literal["demo", "live"] = "demo", at: int | None = None
):
    if name not in feeds:
        raise HTTPException(404)
    return await read(name, mode, at)


DIST = Path(os.getenv("EYE_WEB_DIST", ROOT / "web/dist"))
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True))
