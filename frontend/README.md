# EYE OSINT v1.0

From the repository root use `docker compose up` or `bash run-local.sh`. Open http://127.0.0.1:3000.

For separate development start both FastAPI services on loopback ports 8000 (cases) and 8765 (Operations). In this directory run `npm ci` and `npm run dev`. The frontend routes /console to Operations. See [setup](../README.md) and [provider details](../operations/README.md).

Use `npm test`, `npm run lint` and `npm run build` for local verification.
