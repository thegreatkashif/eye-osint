"""Secure, bounded capture of publicly accessible HTTP resources."""

from __future__ import annotations

import http.client
import ipaddress
import os
import socket
import ssl
import tempfile
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from app.integrity import calculate_sha256


MAX_RESPONSE_BYTES = 5 * 1024 * 1024
MAX_REDIRECTS = 3
TOTAL_TIMEOUT_SECONDS = 15
CHUNK_SIZE = 64 * 1024
REDIRECT_STATUSES = {301, 302, 303, 307, 308}


class CaptureRejected(ValueError):
    """Raised when a capture request violates security policy."""


class CaptureFailed(RuntimeError):
    """Raised when a remote resource cannot be captured safely."""


@dataclass(frozen=True)
class CaptureResult:
    requested_url: str
    final_url: str
    artifact_path: str
    content_type: str
    status_code: int
    size_bytes: int
    sha256: str
    captured_at: float


def _resolve_public_addresses(hostname: str, port: int) -> list[str]:
    """Resolve a hostname and reject the entire result if any IP is unsafe."""
    try:
        literal = ipaddress.ip_address(hostname)
        addresses = [literal]
    except ValueError:
        try:
            records = socket.getaddrinfo(
                hostname,
                port,
                type=socket.SOCK_STREAM,
                proto=socket.IPPROTO_TCP,
            )
        except socket.gaierror as exc:
            raise CaptureRejected("Hostname could not be resolved.") from exc

        addresses = []
        for record in records:
            try:
                addresses.append(ipaddress.ip_address(record[4][0]))
            except ValueError as exc:
                raise CaptureRejected("DNS returned an invalid address.") from exc

    unique = list(dict.fromkeys(addresses))
    if not unique:
        raise CaptureRejected("Hostname did not resolve to an address.")

    if any(
        not address.is_global
        or address.is_multicast
        or address.is_unspecified
        or address.is_loopback
        or address.is_link_local
        or address.is_private
        or address.is_reserved
    for address in unique):
        raise CaptureRejected(
            "URL resolves to a non-public or reserved IP address."
        )

    return [str(address) for address in unique]


def _parse_and_validate_url(url: str) -> tuple[str, str, int, str]:
    """Validate URL syntax and return scheme, hostname, port, and request target."""
    if not isinstance(url, str) or not url or len(url) > 4096:
        raise CaptureRejected("URL is empty or exceeds the allowed length.")

    try:
        parsed = urlsplit(url)
        scheme = parsed.scheme.lower()

        if scheme not in {"http", "https"}:
            raise CaptureRejected("Only HTTP and HTTPS URLs are allowed.")

        if not parsed.hostname:
            raise CaptureRejected("URL must include a hostname.")

        if parsed.username is not None or parsed.password is not None:
            raise CaptureRejected("URLs containing credentials are not allowed.")

        hostname = parsed.hostname.rstrip(".")
        if not hostname or "%" in hostname:
            raise CaptureRejected("Invalid hostname.")

        if hostname.lower() == "localhost" or hostname.lower().endswith(".localhost"):
            raise CaptureRejected("Local hostnames are not allowed.")

        # Restrict ports to standard web ports. This prevents using the
        # capture service to probe arbitrary services on public IP addresses.
        port = parsed.port or (443 if scheme == "https" else 80)
        if port != (443 if scheme == "https" else 80):
            raise CaptureRejected("Only standard HTTP and HTTPS ports are allowed.")

        if parsed.fragment:
            # Fragments are client-side and are not sent to the server.
            url = url.split("#", 1)[0]

        target = parsed.path or "/"
        if parsed.query:
            target += "?" + parsed.query

        return scheme, hostname, port, target

    except CaptureRejected:
        raise
    except (ValueError, UnicodeError) as exc:
        raise CaptureRejected("Malformed URL.") from exc


def validate_public_url(url: str) -> str:
    """Validate the URL and all resolved destination addresses."""
    _, hostname, port, _ = _parse_and_validate_url(url)
    _resolve_public_addresses(hostname, port)
    return url


class _PinnedHTTPConnection(http.client.HTTPConnection):
    """HTTP connection pinned to an IP resolved and checked before connecting."""

    def __init__(self, hostname: str, port: int, ip: str, timeout: float):
        super().__init__(hostname, port=port, timeout=timeout)
        self._pinned_ip = ip

    def connect(self):
        raw_socket = socket.create_connection(
            (self._pinned_ip, self.port),
            timeout=self.timeout,
        )
        self.sock = raw_socket


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    """HTTPS connection pinned to an IP while retaining TLS hostname checks."""

    def __init__(
        self,
        hostname: str,
        port: int,
        ip: str,
        timeout: float,
    ):
        super().__init__(
            hostname,
            port=port,
            timeout=timeout,
            context=ssl.create_default_context(),
        )
        self._pinned_ip = ip

    def connect(self):
        raw_socket = socket.create_connection(
            (self._pinned_ip, self.port),
            timeout=self.timeout,
        )
        try:
            # The URL hostname remains the TLS SNI and certificate hostname.
            self.sock = self._context.wrap_socket(
                raw_socket,
                server_hostname=self.host,
            )
        except Exception:
            raw_socket.close()
            raise


def _request_once(
    url: str,
    deadline: float,
) -> tuple[int, str | None, str | None, http.client.HTTPResponse]:
    scheme, hostname, port, target = _parse_and_validate_url(url)
    addresses = _resolve_public_addresses(hostname, port)

    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise CaptureFailed("Capture exceeded its time limit.")

    # Every candidate address was validated. The connection is pinned to one
    # of those addresses, so the HTTP stack cannot perform a fresh DNS lookup.
    connection_type = (
        _PinnedHTTPSConnection if scheme == "https" else _PinnedHTTPConnection
    )
    connection = connection_type(hostname, port, addresses[0], remaining)

    try:
        connection.request(
            "GET",
            target,
            headers={
                "Host": hostname if port in (80, 443) else f"{hostname}:{port}",
                "User-Agent": "EYE-OSINT-Evidence-Capture/1.0",
                "Accept": "*/*",
                "Accept-Encoding": "identity",
                "Connection": "close",
            },
        )
        response = connection.getresponse()
        location = response.getheader("Location")
        content_type = response.getheader("Content-Type")
        return response.status, location, content_type, response
    except Exception:
        connection.close()
        raise


def capture_public_url(
    url: str,
    artifact_root: str | Path | None = None,
) -> CaptureResult:
    """Capture a public URL to a private artifact directory and hash saved bytes."""
    requested_url = url
    root = Path(
        artifact_root
        or os.getenv("EYE_ARTIFACT_DIR", "var/evidence")
    ).resolve()
    root.mkdir(parents=True, exist_ok=True)

    # Avoid following symlinks to an unexpected storage target.
    if root.is_symlink() or not root.is_dir():
        raise CaptureFailed("Artifact storage directory is not safe.")

    deadline = time.monotonic() + TOTAL_TIMEOUT_SECONDS
    current_url = url
    response = None
    status_code = 0
    content_type = "application/octet-stream"
    temp_path: Path | None = None

    try:
        for redirect_number in range(MAX_REDIRECTS + 1):
            status_code, location, returned_type, response = _request_once(
                current_url,
                deadline,
            )

            if status_code in REDIRECT_STATUSES:
                response.close()
                response = None

                if not location:
                    raise CaptureFailed("Redirect response has no Location header.")

                if redirect_number >= MAX_REDIRECTS:
                    raise CaptureFailed("Maximum redirect count exceeded.")

                # The next request independently validates URL and DNS again.
                current_url = urljoin(current_url, location)
                continue

            if not 200 <= status_code < 300:
                response.close()
                response = None
                raise CaptureFailed(f"Remote server returned HTTP {status_code}.")

            content_type = (returned_type or "application/octet-stream").split(
                ";", 1
            )[0].strip().lower()

            content_length = response.getheader("Content-Length")
            if content_length:
                try:
                    if int(content_length) > MAX_RESPONSE_BYTES:
                        raise CaptureFailed("Remote response exceeds the size limit.")
                except ValueError as exc:
                    raise CaptureFailed("Remote server returned invalid Content-Length.") from exc

            artifact_name = f"{uuid.uuid4().hex}.bin"
            final_path = root / artifact_name

            with tempfile.NamedTemporaryFile(
                mode="wb",
                prefix=".capture-",
                suffix=".tmp",
                dir=root,
                delete=False,
            ) as output:
                temp_path = Path(output.name)
                total_bytes = 0

                while True:
                    if time.monotonic() > deadline:
                        raise CaptureFailed("Capture exceeded its time limit.")

                    chunk = response.read(min(CHUNK_SIZE, MAX_RESPONSE_BYTES + 1 - total_bytes))
                    if not chunk:
                        break

                    total_bytes += len(chunk)
                    if total_bytes > MAX_RESPONSE_BYTES:
                        raise CaptureFailed("Remote response exceeds the size limit.")

                    output.write(chunk)

            response.close()
            response = None

            # Atomic rename ensures incomplete captures are never presented
            # as completed artifacts.
            os.replace(temp_path, final_path)
            temp_path = None

            saved_bytes = final_path.read_bytes()
            digest = calculate_sha256(saved_bytes)

            return CaptureResult(
                requested_url=requested_url,
                final_url=current_url,
                artifact_path=str(final_path),
                content_type=content_type,
                status_code=status_code,
                size_bytes=len(saved_bytes),
                sha256=digest,
                captured_at=time.time(),
            )

        raise CaptureFailed("Redirect processing failed.")

    except (CaptureRejected, CaptureFailed):
        raise
    except (OSError, socket.timeout, TimeoutError, ssl.SSLError, http.client.HTTPException) as exc:
        raise CaptureFailed("Remote capture failed or timed out.") from exc
    finally:
        if response is not None:
            response.close()
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
