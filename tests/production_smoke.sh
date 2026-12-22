#!/usr/bin/env bash
# Disposable CI deployment: synthetic data and secrets only.
set -euo pipefail
umask 077
d=$(mktemp -d)
project=eye-prod-ci
port=18443
origin="https://localhost:$port"
password=synthetic-ci-only-password
gateway_token=$(python -c 'import secrets; print(secrets.token_urlsafe(48))')
db_pw=$(python -c 'import secrets; print(secrets.token_urlsafe(48))')
hash=$(docker run --rm caddy:2.11-alpine caddy hash-password --plaintext "$password")
cat > "$d/env" <<CONFIG
EYE_DOMAIN=localhost
EYE_BIND_ADDRESS=127.0.0.1
EYE_HTTPS_PORT=$port
EYE_PUBLIC_ORIGIN=$origin
EYE_USERNAME=ci
EYE_PASSWORD_HASH='$hash'
EYE_GATEWAY_TOKEN=$gateway_token
EYE_DB_PASSWORD=$db_pw
CONFIG
compose=(docker compose --env-file "$d/env" -f compose.production.yml -p "$project")
cleanup() {
  code=$?
  if (( code != 0 )); then "${compose[@]}" ps || true; "${compose[@]}" logs --tail=60 api frontend gateway || true; fi
  "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$d"
  exit "$code"
}
trap cleanup EXIT
"${compose[@]}" config --quiet
"${compose[@]}" up -d --build --wait --wait-timeout 240
for i in {1..30}; do
  if "${compose[@]}" cp gateway:/data/caddy/pki/authorities/local/root.crt "$d/ca.crt" >/dev/null 2>&1 &&
      curl -4 -sSf --cacert "$d/ca.crt" -u "ci:$password" "$origin/health/ready" >/dev/null; then
    break
  fi
  sleep 2
done
curl_base=(curl -4 -sS --cacert "$d/ca.crt" --max-time 10)
status() { "${curl_base[@]}" -o /dev/null -w '%{http_code}' "$@"; }
[ "$(status "$origin/")" = 401 ]
[ "$(status "$origin/api/v1/cases")" = 401 ]
[ "$(status -u "ci:incorrect" "$origin/api/v1/cases")" = 401 ]
[ "$(status -u "ci:$password" "$origin/")" = 200 ]
[ "$(status -u "ci:$password" "$origin/health/ready")" = 200 ]
[ "$(status -u "ci:$password" -H 'Origin: https://untrusted.example' -H 'Content-Type: application/json' -d '{"title":"Synthetic"}' "$origin/api/v1/cases")" = 403 ]
[ "$(status -u "ci:$password" -H "Origin: $origin" -H 'Content-Type: application/json' -d '{"title":"Synthetic production check"}' "$origin/api/v1/cases")" = 201 ]
"${curl_base[@]}" -f -u "ci:$password" "$origin/api/v1/cases" | python -c 'import json,sys; assert any(x["title"]=="Synthetic production check" for x in json.load(sys.stdin))'
# The backend independently denies direct requests inside the private network without the gateway token.
"${compose[@]}" exec -T api python -c 'import urllib.request, urllib.error
try:
    urllib.request.urlopen("http://127.0.0.1:8000/api/v1/cases")
except urllib.error.HTTPError as exc:
    assert exc.code == 401
else:
    raise AssertionError("API allowed unauthenticated access")'
# Only the HTTPS gateway is published.
for service in api db frontend; do
  container=$("${compose[@]}" ps -q "$service")
  test -n "$container"
  docker inspect --format '{{json .HostConfig.PortBindings}}' "$container" | python -c 'import json,sys; bindings=json.load(sys.stdin) or {}; assert not any(bindings.values()), "Unexpected published host port"'
done
echo "Verified no API, database or frontend host port bindings."
# Verify an isolated archive and restore the database into a distinct test database.
"${compose[@]}" exec -T api python -c 'from pathlib import Path; Path("/app/var/evidence/ci-fixture.txt").write_text("synthetic artifact")'
"${compose[@]}" stop gateway frontend api
EYE_ENV_FILE="$d/env" EYE_COMPOSE_PROJECT="$project" bash scripts/backup_private.sh "$d/backup"
(cd "$d/backup" && sha256sum --check SHA256SUMS)
test "$(tar -xOzf "$d/backup/artifacts.tar.gz" ./ci-fixture.txt)" = "synthetic artifact"
"${compose[@]}" exec -T db createdb -U eye eye_restore
"${compose[@]}" exec -T db pg_restore --exit-on-error --no-owner -U eye -d eye_restore < "$d/backup/database.dump"
test "$("${compose[@]}" exec -T db psql -U eye -d eye_restore -tAc "SELECT count(*) FROM cases WHERE title = 'Synthetic production check'")" = 1
echo "Production gateway smoke passed: HTTPS trust, authentication, isolated ports, CSRF rejection, database write/read, backup and isolated database restore."
