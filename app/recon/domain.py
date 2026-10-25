"""Domain reconnaissance: public DNS lookups.

Only DNS queries are made. The module never connects to the target itself.
"""

import re
from collections.abc import Callable
from datetime import datetime, timezone

import dns.exception
import dns.resolver

RECORD_TYPES = ("A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA")

_LABEL = re.compile(r"^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")
_BLOCKED_SUFFIXES = (
    ".local",
    ".localhost",
    ".internal",
    ".lan",
    ".home",
    ".corp",
    ".intranet",
    ".home.arpa",
)

LookupFunc = Callable[[str], dict]


def normalize_domain(value: str) -> str:
    """Return a clean ASCII domain name or raise ValueError."""
    domain = value.strip().lower().rstrip(".")
    if not domain:
        raise ValueError("Domain is required")

    try:
        domain = domain.encode("idna").decode("ascii")
    except UnicodeError:
        raise ValueError("Domain contains invalid characters") from None

    if len(domain) > 253:
        raise ValueError("Domain is too long")

    labels = domain.split(".")
    if len(labels) < 2:
        raise ValueError("Enter a full domain such as example.com")
    if any(not _LABEL.match(label) for label in labels):
        raise ValueError("Enter a plain domain name without paths or symbols")
    if labels[-1].isdigit():
        raise ValueError("IP addresses are not domains; use IP intelligence")
    if domain.endswith(_BLOCKED_SUFFIXES):
        raise ValueError("Private or internal domain names are not allowed")

    return domain


def _format_rdata(record_type: str, rdata) -> str:
    text = rdata.to_text()
    if record_type == "TXT":
        return text.replace('" "', "").strip('"')
    return text


def lookup_domain(domain: str) -> dict:
    """Query public DNS for common record types."""
    resolver = dns.resolver.Resolver()
    resolver.lifetime = 3.0
    resolver.timeout = 3.0

    records: dict[str, list[str]] = {}
    errors: dict[str, str] = {}
    exists = True

    for record_type in RECORD_TYPES:
        try:
            answer = resolver.resolve(domain, record_type)
            records[record_type] = sorted(
                _format_rdata(record_type, item) for item in answer
            )
        except dns.resolver.NXDOMAIN:
            exists = False
            errors[record_type] = "NXDOMAIN"
            break
        except dns.resolver.NoAnswer:
            records[record_type] = []
        except dns.exception.Timeout:
            errors[record_type] = "timeout"
        except dns.exception.DNSException as exc:
            errors[record_type] = exc.__class__.__name__

    return {
        "domain": domain,
        "exists": exists,
        "queried_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "records": records,
        "errors": errors,
    }


def summarize(result: dict) -> str:
    """One-line human summary of a lookup result."""
    if not result["exists"]:
        return f"{result['domain']} does not exist (NXDOMAIN)."
    parts = [
        f"{rtype} x{len(values)}"
        for rtype, values in result["records"].items()
        if values
    ]
    found = ", ".join(parts) if parts else "no records"
    suffix = f" Errors: {', '.join(result['errors'])}." if result["errors"] else ""
    return f"DNS for {result['domain']}: {found}.{suffix}"
