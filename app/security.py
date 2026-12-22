"""Fail-closed access control for EYE's private HTTPS gateway."""

import re
from dataclasses import dataclass
from os import environ
from secrets import compare_digest
from typing import Mapping
from urllib.parse import urlsplit

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse


@dataclass(frozen=True)
class PrivateGatewaySettings:
    token: str
    origin: str


def production_settings(env: Mapping[str, str] = environ) -> PrivateGatewaySettings | None:
    mode = env.get("EYE_ENV", "development").strip().lower()
    if mode in {"development", "test"}:
        return None
    if mode != "production":
        raise RuntimeError("EYE_ENV must be development, test, or production.")
    token = env.get("EYE_GATEWAY_TOKEN", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", token):
        raise RuntimeError("Production requires a securely generated EYE_GATEWAY_TOKEN.")
    origin = env.get("EYE_PUBLIC_ORIGIN", "")
    try:
        parsed = urlsplit(origin)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username
                or parsed.password or parsed.path or parsed.query or parsed.fragment
                or parsed.port == 443):
            raise ValueError
        canonical = f"https://{parsed.netloc}"
        if canonical != origin or origin != origin.lower():
            raise ValueError
    except ValueError:
        raise RuntimeError("EYE_PUBLIC_ORIGIN must be the exact lowercase HTTPS origin, without a trailing slash or default port.") from None
    return PrivateGatewaySettings(token, origin)


class PrivateGatewayGuard:
    """Require the internal gateway secret and reject cross-origin browser access."""

    def __init__(self, app, settings: PrivateGatewaySettings):
        self.app = app
        self.settings = settings

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        supplied = headers.get("x-eye-gateway-token", "")
        if not compare_digest(supplied.encode("utf-8"), self.settings.token.encode("utf-8")):
            response = JSONResponse({"detail": "Private gateway authentication required"}, status_code=401, headers={"Cache-Control": "no-store"})
            await response(scope, receive, send)
            return

        origin = headers.get("origin")
        fetch_site = headers.get("sec-fetch-site")
        if (origin is not None and origin != self.settings.origin) or (
            fetch_site is not None and fetch_site not in {"same-origin", "none"}
        ):
            response = JSONResponse({"detail": "Cross-origin requests are not permitted"}, status_code=403, headers={"Cache-Control": "no-store"})
            await response(scope, receive, send)
            return

        async def send_private(message):
            if message["type"] == "http.response.start":
                response_headers = MutableHeaders(scope=message)
                response_headers["Cache-Control"] = "no-store"
                response_headers["X-Content-Type-Options"] = "nosniff"
            await send(message)

        await self.app(scope, receive, send_private)
