#!/usr/bin/env bash
# Create a consistent maintenance-window backup. Never stop a service implicitly.
set -euo pipefail
umask 077
if [ "$#" -ne 1 ]; then echo "Usage: bash scripts/backup_private.sh /private/path/new-backup-dir" >&2; exit 2; fi
cd "$(dirname "$0")/.."
out="$1"
if [[ "$out" != /* ]]; then echo "Use an absolute backup destination." >&2; exit 2; fi
compose=(docker compose --env-file "${EYE_ENV_FILE:-.env.production}" -f compose.production.yml -p "${EYE_COMPOSE_PROJECT:-eye-private}")
running="$("${compose[@]}" ps --status running --services)"
if ! grep -qx db <<<"$running"; then echo "Start only the private database before backup." >&2; exit 1; fi
if grep -Eq '^(api|frontend|gateway)$' <<<"$running"; then
  echo "Stop gateway, frontend and API first to obtain a consistent snapshot." >&2; exit 1
fi
mkdir -m 700 "$out"
printf '%s\n' "INCOMPLETE" > "$out/STATUS"
"${compose[@]}" exec -T db pg_dump -U eye -d eye --format=custom --no-owner --no-privileges > "$out/database.dump"
"${compose[@]}" run --rm --no-deps -T --entrypoint tar api -C /app/var/evidence -czf - . > "$out/artifacts.tar.gz"
"${compose[@]}" exec -T db pg_restore --list < "$out/database.dump" >/dev/null
tar -tzf "$out/artifacts.tar.gz" >/dev/null
(cd "$out" && sha256sum database.dump artifacts.tar.gz > SHA256SUMS)
printf '%s\n' "COMPLETE" > "$out/STATUS"
echo "Private backup created at $out. Store it encrypted & test restore separately."
