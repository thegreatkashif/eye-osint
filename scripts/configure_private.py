#!/usr/bin/env python3
"""Create a new private deployment config without printing secrets."""

import argparse
import getpass
import ipaddress
import os
import re
import secrets
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domain", default="localhost", help="private DNS name")
    parser.add_argument("--bind", default="127.0.0.1", help="loopback or VPN/private interface")
    parser.add_argument("--port", default=8443, type=int)
    parser.add_argument("--username", default="operator")
    args = parser.parse_args()
    domain = args.domain.lower()
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?", domain) or ".." in domain:
        parser.error("Use a DNS hostname only, without a scheme or path.")
    ip = ipaddress.ip_address(args.bind)
    # Keep the default installation private, never all interfaces.
    if ip.version != 4 or ip.is_unspecified or not (ip.is_loopback or ip.is_private):
        parser.error("Use a specific loopback or private IPv4 interface.")
    if not 1 <= args.port <= 65535 or not re.fullmatch(r"[A-Za-z0-9_.-]{1,32}", args.username):
        parser.error("Invalid port or operator username.")
    output = Path(".env.production")
    if output.exists():
        parser.error(".env.production already exists; preserve it and edit it deliberately.")
    print("Generate a bcrypt hash using Caddy's interactive hash-password command.")
    password_hash = getpass.getpass("Paste the bcrypt hash (hidden input): ").strip()
    if not re.fullmatch(r"\$2[aby]\$(?:1[2-6])\$[./A-Za-z0-9]{53}", password_hash):
        parser.error("Expected a Caddy bcrypt hash with cost 12–16.")
    origin = "https://" + domain + (f":{args.port}" if args.port != 443 else "")
    values = [
        f"EYE_DOMAIN={domain}", f"EYE_BIND_ADDRESS={ip}", f"EYE_HTTPS_PORT={args.port}",
        f"EYE_PUBLIC_ORIGIN={origin}", f"EYE_USERNAME={args.username}",
        "EYE_PASSWORD_HASH='" + password_hash + "'",
        "EYE_GATEWAY_TOKEN=" + secrets.token_urlsafe(48),
        "EYE_DB_PASSWORD=" + secrets.token_urlsafe(48),
    ]
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write("\n".join(values) + "\n")
    print("Created .env.production (secret, mode 0600). Origin:", origin)


if __name__ == "__main__":
    main()
