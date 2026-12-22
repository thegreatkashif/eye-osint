"""EYE OSINT Platform API."""

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app import __version__
from app.api import router as investigations_router
from app.database import engine
from app.discovery import router as discovery_router
from app.security import PrivateGatewayGuard, production_settings

logger = logging.getLogger("eye.health")


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    engine.dispose()


system_router = APIRouter()


@system_router.get("/", tags=["System"])
def root():
    return {
        "name": "EYE",
        "version": __version__,
        "maintainer": "thegreatkashif",
        "status": "running",
    }


@system_router.get("/health/live", tags=["Health"])
def liveness():
    return {"status": "ok", "service": "eye-api"}


@system_router.get("/health/ready", tags=["Health"])
def readiness():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        # Keep details in server logs; never send connection strings to clients.
        logger.error("Database readiness check failed")
        raise HTTPException(
            status_code=503,
            detail="Database unavailable",
        ) from None

    return {"status": "ready", "database": "connected"}



def create_app() -> FastAPI:
    settings = production_settings()
    application = FastAPI(
        title="EYE OSINT Platform API",
        description="Local public-source research platform by thegreatkashif",
        version=__version__,
        lifespan=lifespan,
        docs_url=None if settings else "/docs",
        redoc_url=None if settings else "/redoc",
        openapi_url=None if settings else "/openapi.json",
    )
    if settings:
        application.add_middleware(PrivateGatewayGuard, settings=settings)
    else:
        # Development only. CORS is not authentication.
        application.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
            allow_credentials=False,
            allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
            allow_headers=["Content-Type"],
        )
    application.include_router(investigations_router)
    application.include_router(discovery_router)
    application.include_router(system_router)
    return application


app = create_app()
