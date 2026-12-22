from fastapi import FastAPI,HTTPException
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from typing import Literal
from .store import ROOT,feeds,read,history
from . import plugins

app=FastAPI(title="EYE Operations",docs_url=None,redoc_url=None)
from .research import router
app.include_router(router)
from .brief import router as brief_router
app.include_router(brief_router)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=["127.0.0.1","localhost","testserver","[::1]"])
@app.get("/api/index")
def index():
    return dict(sources=list(feeds),history=history(),vision=bool(__import__("os").getenv("VISION_KEY")))

@app.get("/api/feed/{name}")
async def feed(name:str,mode:Literal["demo","live"]="demo",at:int|None=None):
    if name not in feeds: raise HTTPException(404)
    return await read(name,mode,at)

if (ROOT/"web/dist").is_dir():
    app.mount("/",StaticFiles(directory=ROOT/"web/dist",html=True))
