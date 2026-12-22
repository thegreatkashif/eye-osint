#!/usr/bin/env bash
# Single-user Linux instance. Never reuse the Windows venv or node_modules.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
data=${XDG_DATA_HOME:-$HOME/.local/share}/eye-osint
build=${XDG_CACHE_HOME:-$HOME/.cache}/eye-osint
mkdir -p "$data" "$build"
exec 9>"$data/instance.lock"
flock -n 9 || { echo "EYE is already running."; exit 1; }
export EYE_ARTIFACT_DIR="$data/evidence"
export DATABASE_URL="postgresql+psycopg:///postgres?host=$data"
export NEXT_PUBLIC_EYE_API_URL=http://127.0.0.1:8000
export NEXT_TELEMETRY_DISABLED=1
if [[ ! -x "$build/env/bin/python" ]]; then
  uv venv --python 3.12 "$build/env"
fi
uv pip install --python "$build/env/bin/python" -r requirements.txt -r operations/requirements.txt
export EYE_DB="$data/operations.sqlite"
export EYE_WEB_DIST="$build/operations/dist"
ops_digest=$(cd operations/web && find src package*.json tsconfig.json vite.config.ts assets.mjs index.html -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum)
if [[ ! -f "$EYE_WEB_DIST/index.html" || ! -f "$build/operations/.digest" || "$(cat "$build/operations/.digest")" != "$ops_digest" ]]; then
  next_ops=$(mktemp -d "$build/operations.XXXXXXXX")
  cp -r operations/web/{src,package*.json,tsconfig.json,vite.config.ts,assets.mjs,index.html} "$next_ops/"
  (cd "$next_ops" && npm ci --no-fund --no-audit && npm run build)
  echo "$ops_digest" > "$next_ops/.digest"
  if [[ -d "$build/operations" ]]; then mv "$build/operations" "$next_ops.previous"; fi
  mv "$next_ops" "$build/operations"
fi
web="$build/frontend"
digest=$(cd frontend && find src public package*.json tsconfig.json next.config.ts -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum)
if [[ ! -f "$web/.next/BUILD_ID" || ! -f "$web/.digest" || "$(cat "$web/.digest")" != "$digest" ]]; then
  stage=$(mktemp -d "$build/web.XXXXXXXX")
  cp -r frontend/{src,public,package*.json,tsconfig.json,next.config.ts} "$stage/"
  (cd "$stage" && npm ci --no-audit --no-fund && npm run build)
  echo "$digest" > "$stage/.digest"
  if [[ -d "$web" ]]; then mv "$web" "$stage.previous"; fi
  mv "$stage" "$web"
fi
if [[ ! -f "$data/db/PG_VERSION" ]]; then
  initdb -D "$data/db" --auth-local=peer --auth-host=reject -E UTF8
fi
pg_ctl -D "$data/db" -l "$data/postgres.log" -o "-c listen_addresses='' -k '$data'" -w start 9>&-
cleanup() {
  trap - EXIT INT TERM
  for pid in ${ops:-} ${api:-} ${ui:-}; do kill "$pid" 2>/dev/null || true; done
  wait || true
  pg_ctl -D "$data/db" -m fast -w stop || true
}
trap cleanup EXIT
trap 'exit 0' INT TERM
"$build/env/bin/python" -m alembic upgrade head
"$build/env/bin/python" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 &
api=$!
(cd "$web" && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000) &
ui=$!
(cd operations && exec "$build/env/bin/python" -m uvicorn server.main:app --host 127.0.0.1 --port 8765 --no-access-log) &
ops=$!
wait -n "$api" "$ui" "$ops"
