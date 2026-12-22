# Private production installation (single operator)

EYE is a private research workspace, not a public SaaS or identity surveillance platform. This deployment mode protects the entire frontend, API and evidence downloads behind a TLS-enabled Caddy gateway and a separate API gateway secret. PostgreSQL, the API and the frontend have no published host ports. Keep it on your own computer or an explicitly restricted private VPN interface. Do not open it to the public internet; multi-user sessions, per-case access, MFA and independent security review are not implemented.

## Requirements

- Linux host with Docker Engine and Compose v2, enough disk for database, evidence, backups and builds.
- A private hostname resolving to the chosen interface (the default is localhost).
- A strong unique operator password. Store it in a password manager. Do not reuse another account's password.
- A backup destination on a private encrypted disk and a second encrypted backup location.
- Verify the current container images and host updates before installation. The supplied images use maintained major/minor tags.

## Configure and launch

Run in the repository root. Use Caddy's interactive command so the real password is not written to shell history:

```sh
docker run --rm -it caddy:2.11-alpine caddy hash-password
python3 scripts/configure_private.py
```

Paste the generated bcrypt hash into the configuration script's hidden prompt. It creates a new restricted `.env.production` file and independently generates the API gateway and database secrets. It refuses to overwrite an existing file. The token is never embedded in the frontend bundle, sent to the browser, or printed. The example file documents the format but is not a deployable credential file. Do not upload `.env.production` to GitHub.

Default address: `https://localhost:8443`. For a private VPN, supply a controlled hostname and specific private address with `--domain`, `--bind` and `--port`. Set private DNS and restrict that port to your own authorized clients at the firewall. Do not use a wildcard bind address. Keep the exact HTTPS origin consistent with the hostname and external port.

```sh
docker compose --env-file .env.production -f compose.production.yml -p eye-private config --quiet
docker compose --env-file .env.production -f compose.production.yml -p eye-private up -d --build --wait
docker compose --env-file .env.production -f compose.production.yml -p eye-private ps
```

Caddy uses a private CA (no public certificate issuance or public DNS required). Export the public root certificate after startup:

```sh
docker compose --env-file .env.production -f compose.production.yml -p eye-private cp gateway:/data/caddy/pki/authorities/local/root.crt ./eye-private-root.crt
```

Install **only the public root certificate** as a trusted CA in your OS/browser using its normal certificate-management interface after verifying it came from your own gateway. Never disable TLS verification or copy the CA private key to a client. Protect the Caddy data volume because it holds that key.

Open the exact configured HTTPS origin and enter the operator username and password from your own configuration. Your browser supplies HTTP Basic credentials to the private gateway; it strips them before forwarding requests. Core API routes independently require the generated gateway token, reject foreign browser origins and disable caching. Basic authentication has no conventional sign-out button; clear the site's stored credentials/close the private browser session and rotate the password if access must be revoked. Restrict brute-force exposure at the private network boundary.

## Verify before storing real research

With the exported CA, unauthenticated access should return 401. A command with `-u operator` prompts for the password.

```sh
curl --cacert eye-private-root.crt -i https://localhost:8443/api/v1/cases
curl --cacert eye-private-root.crt -u operator https://localhost:8443/health/ready
```

Run the synthetic CI smoke procedure using `bash tests/production_smoke.sh` on a disposable Docker host only. The script creates and deletes its own named containers and volumes. Never use real credentials or data in tests.

From the production dashboard, create a test-only case, save a synthetic note, check workspace search and report downloads, and test the artifact integrity check. Verify that the database and API ports are not reachable from outside the container networks. Review the latest CI outcomes before trusting a new build.

## Backup and recovery

Back up database metadata and artifact bytes together during a maintenance window. Stop all writers first; the helper deliberately refuses to run while the gateway/frontend/API are active. Use an absolute path to a new directory on private encrypted storage.

```sh
docker compose --env-file .env.production -f compose.production.yml -p eye-private stop gateway frontend api
bash scripts/backup_private.sh /private/path/eye-backup-YYYYMMDD
docker compose --env-file .env.production -f compose.production.yml -p eye-private up -d --wait
```

The backup includes the PostgreSQL dump, archived artifacts, SHA-256 manifest and COMPLETE/INCOMPLETE marker. Keep the backup private, encrypted, and in a second location; hashes detect accidental changes but are not encryption. Independently secure the operator secrets and Caddy CA state. Do not rely on a backup until a restore has been tested.

For a recovery drill create a separate Compose project (e.g. `eye-restore`) with a distinct env file, free loopback port, fresh password and fresh secrets. Verify a trusted backup's checksums and COMPLETE status. Start **only** the empty restore database, use `pg_restore --exit-on-error -U eye -d eye --no-owner` via its container with the dump on standard input, and restore the private artifact archive into the empty artifact volume via the API image's tar command. Start the remaining services and check a known test case, an artifact digest and a download. Do not restore into the live database or adopt unknown archives. Arrange a reviewed data cutover only after the isolated restore succeeds.

## Operating boundaries

- Restrict the host firewall/VPN, keep the OS and dependencies patched, and review private backups for deletion/retention obligations.
- The gateway uses HTTPS and authentication; do not bypass it, bind raw API ports, or run the development compose configuration on untrusted networks.
- Maintain a single operator password and rotate it by updating the bcrypt hash and recreating the gateway. Rotate the independent token only by changing both containers together.
- Preserve the previous Git revision, validated database and artifact backup before updating. An image or CI pass is not a production hosting confirmation.
- Use EYE only for authorized research; it does not identify individuals from photos, track people or aggregate private identity dossiers.
