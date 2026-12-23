# EYE OSINT · Public-source investigations

[Open the public dashboard](https://thegreatkashif.github.io/eye-osint/) · [World webcams](https://thegreatkashif.github.io/eye-osint/#webcams) · [Coverage and update schedule](operations/README.md#public-edition)

[![Operations](https://github.com/thegreatkashif/eye-osint/actions/workflows/operations.yml/badge.svg)](https://github.com/thegreatkashif/eye-osint/actions/workflows/operations.yml) [![EYE CI](https://github.com/thegreatkashif/eye-osint/actions/workflows/ci.yml/badge.svg)](https://github.com/thegreatkashif/eye-osint/actions/workflows/ci.yml)

**Stable release · v1.1.0** by [thegreatkashif](https://github.com/thegreatkashif) · Next.js, React, TypeScript, Vite, CesiumJS, FastAPI, PostgreSQL and SQLite

Search public catalogs, inspect events on a 3D globe and save a source to a case without leaving EYE OSINT. The original Discover dashboard, cases, evidence verification and research briefs are all part of the same workspace.

### Access notes and cases on another device

On the [public dashboard](https://thegreatkashif.github.io/eye-osint/) choose **Sign in → Create new vault**. Save the generated key in a password manager before continuing. Anyone with the key can open the vault. **There is no key reset.** Use the same key on your other devices. Wait for **Synced** before closing the page. [Read about storage, imports and backups](operations/README.md#encrypted-cloud-vault).

![EYE OSINT Discover dashboard](docs/workspace.png)

![Operations console showing an offline archive, earthquake markers and a historical orbital path](docs/operations.png)

## Start EYE OSINT

```sh
git clone https://github.com/thegreatkashif/eye-osint.git
cd eye-osint
docker compose up
```

Open [EYE OSINT](http://127.0.0.1:3000) and select **Operations**. The first build downloads dependencies. The demo uses real archived USGS and CISA records and a historical satellite.js orbital example. No API keys required.

- Start with **Operations → select a quake → Save to case → Save reference**. Open the saved evidence to see the original URL, coordinates, demo or feed status and both timestamps. This records a citation, not a downloaded artifact.
- In Operations, press **Ctrl+K** and try a city, satellite or catalog ID. Click a record to inspect its timestamp and original source.
- Use **Connect** to load available feeds. **Sources** shows freshness, failures and configuration requirements. Some feeds require keys or licensing.
- **Reverse image** supports local visual comparison, exact Commons search and optional Google Web Detection. **Username** checks four public services independently.
- **Briefing**, **Geofence** and **Link graph** operate on loaded records. The graph also accepts local inventory exports.

Read the [operator guide](operations/README.md) for native installation, keys, coverage, privacy, credits, tests and limitations. The console is for trusted local use. It has no login. Keep it off public networks.

## Project structure

| Path | Purpose |
| --- | --- |
| `operations/web/src` | Cesium scene, search, orbit propagation, source health, analysis and research tools |
| `operations/server/plugins` | Public feed adapters and local maritime import |
| `operations/server/store.py` | Normalization, rate limits, SQLite snapshots and replay |
| `operations/demo` | Attributed offline samples and compressed GeoNames city index |
| `app` and `frontend` | PostgreSQL case and evidence workspace |

---

## EYE · Case and evidence workspace

Operations opens inside EYE OSINT on port 3000. SQLite holds temporary feed history. PostgreSQL stores cases and the references you choose to save. Switching from demo to connected mode never promotes an archived citation to a live observation.

Search four public catalogs, compare original records, and save selected references to a case. Export a chronological brief with source links and check the integrity of stored artifacts.

![EYE showing four catalogs and public records for Ada Lovelace](docs/discovery.png)

## Try it in a minute

1. Choose **Ada Lovelace** and select **Search**. Each catalog appears as it responds. The interactive desktop globe fills in a country name for a new search.
2. Compare the descriptions of the mathematician and the GPU architecture. A shared name alone cannot establish identity. Open a source to review it.
3. Select **+ Save** to create a case or choose an existing destination. Open the case to review the reference and download a TXT brief or JSON report. Saving a reference records the excerpt, link, query and time. It does not archive the linked page.

| Tool | Coverage and data flow |
| --- | --- |
| Public sources | Queries go to Wikipedia, Wikidata, Crossref and Open Library. Ten language options apply to Wikimedia. Each catalog returns up to six records. A timeout is shown as unavailable. |
| Instagram | Formats a username into an unverified profile link locally. Opening the link contacts Instagram. No scraping or ownership inference. |
| Photo | Reads dimensions, camera model when present, and SHA-256 locally. Only an optional workspace search sends the digest to your EYE server. No face matching or image upload. |
| Workspace search | Searches saved cases, notes, URLs and digests in your database. No external search calls. |

## Linux quick start

Install Node.js 22.23+ with npm, uv, flock and PostgreSQL server tools on your PATH. Run as an ordinary user.

```sh
git clone https://github.com/thegreatkashif/eye-osint.git
cd eye-osint
bash run-local.sh
```

Open [EYE](http://127.0.0.1:3000). Stop with Ctrl+C. The first launch installs dependencies and migrates a separate PostgreSQL cluster. The launch script uses a private Unix socket, loopback ports 3000, 8000 and 8765, and its own database and evidence paths. It stores data under `~/.local/share/eye-osint` and builds under `~/.cache/eye-osint` unless XDG paths are set. Existing installations remain separate.

Use local mode on a trusted single-user machine. It has no login. The separate private deployment profile covers the case workspace only. For authenticated HTTPS on a restricted network, follow the [private deployment and recovery guide](docs/private-production.md). Keep sensitive queries out of public catalogs.

## Table of Contents

- [Project Overview](#project-overview)
- [Current Features](#current-features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started on Windows](#getting-started-on-windows)
- [Database Configuration](#database-configuration)
- [Developing on Fedora or another Linux desktop](#developing-on-fedora-or-another-linux-desktop)
- [Running EYE](#running-eye)
- [API Reference](#api-reference)
- [Testing](#testing)
- [Legacy Docker Deployment](#legacy-docker-deployment)
- [Security and Responsible Use](#security-and-responsible-use)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Project Overview

EYE is being developed as a modular OSINT platform where investigations can be organized into cases and supporting evidence can be recorded with source information and timestamps.

The long-term vision includes public-source intelligence collection, domain and IP intelligence, username research, geospatial visualization, relationship analysis, and investigation reporting.

These are development goals, not claims that every planned module is already operational.

## Current Features

### Investigation management
- Create and list investigation cases.
- Retrieve individual cases.
- Update case titles, descriptions, and statuses.
- Organize cases using `open`, `paused`, and `closed` statuses.

### Evidence management
- Attach evidence records to investigations.
- Record evidence titles, source types, source URLs, collectors, and summaries.
- Store collection timestamps and SHA-256 digest metadata.
- Retrieve individual evidence records and list evidence associated with a case.
- Validate request data and reject malformed SHA-256 digest strings.

### Research workspace
- Search saved case titles/descriptions and evidence titles, notes and source references together without sending search terms to a third party.
- Limit results to cases or evidence, paginate bounded results, and jump to the original evidence record.
- Filter a case by keyword or source category; order by collection time (recording time if missing).
- Review recorded source categories, artifacts and SHA-256 metadata separately from live verification results.
- Export a chronological research brief as plain text or the existing complete JSON metadata report.

Workspace search queries are literal case-insensitive matches over the local database. They are not internet search, identity matching, or an assertion that a source is correct. Query terms are in a POST body rather than a URL. Search results are limited to the fields needed for navigation.

### Integrity utilities
- Calculate SHA-256 hashes from exact byte sequences.
- Verify whether content matches a supplied SHA-256 digest.
- Test known digest values, malformed hashes, and modified content.

### Collection and reports
- Run a public DNS lookup and save the returned records as a JSON artifact.
- Capture a public HTTP or HTTPS resource and store its bytes with a SHA-256 digest.
- Download an artifact and compare its current hash with the stored digest.
- Add manual notes with source and collector details. Download a case report with case details and all evidence metadata as JSON.

### Application foundation
- Next.js and React frontend.
- FastAPI backend with versioned REST endpoints.
- PostgreSQL persistence using SQLAlchemy.
- Alembic database migrations.
- API health and readiness endpoints.
- Automated tests using pytest and FastAPI's test client.
- GitHub Actions continuous integration foundation.
- Docker Compose configuration for the backend and database.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Backend | Python, FastAPI |
| API validation | Pydantic |
| Database | PostgreSQL |
| ORM | SQLAlchemy |
| Migrations | Alembic |
| Integrity utilities | Python `hashlib` and SHA-256 |
| Testing | pytest, HTTPX |
| Containerization | Docker, Docker Compose |
| Version control | Git and GitHub Actions |

## Architecture

```text
┌───────────────────────────────┐
│       EYE Web Interface       │
│      Next.js / React          │
└──────────────┬────────────────┘
               │ HTTP / REST
               ▼
┌───────────────────────────────┐
│       FastAPI Backend         │
│                               │
│  Cases · Evidence · Health    │
│  Validation · Integrity       │
└──────────────┬────────────────┘
               │ SQLAlchemy
               ▼
┌───────────────────────────────┐
│          PostgreSQL           │
│       Cases and Evidence      │
└───────────────────────────────┘
```

The diagram represents the current application foundation. Future intelligence integrations and analysis services will be added as their implementations become available.

## Project Structure

```text
eye-osint/
├── .github/
│   └── workflows/
│       └── ci.yml
├── alembic/
│   └── versions/
├── app/
│   ├── __init__.py
│   ├── api.py
│   ├── database.py
│   ├── integrity.py
│   ├── main.py
│   ├── models.py
│   └── schemas.py
├── frontend/
│   ├── src/
│   ├── package.json
│   └── ...
├── tests/
│   ├── test_health.py
│   ├── test_integrity.py
│   └── test_investigations.py
├── .env.example
├── .gitignore
├── alembic.ini
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
├── LICENSE
├── README.md
└── SECURITY.md
```

## Getting Started on Windows

The primary development workflow uses Windows, a Python virtual environment, a local PostgreSQL installation, and the Next.js development server.

### Prerequisites

Install the following:

- Git
- Python 3.13 or another supported Python version
- Node.js and npm
- PostgreSQL
- Visual Studio Code or another code editor

Docker is not required for the local development workflow.

### 1. Clone the repository

Open PowerShell:

```powershell
git clone https://github.com/thegreatkashif/eye-osint.git
Set-Location eye-osint
```

### 2. Create the Python environment

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
```

If Python 3.13 is not registered with the Windows Python launcher, use the installed Python version that satisfies the project's dependencies.

### 3. Install frontend dependencies

```powershell
Set-Location .\frontend
npm install
Set-Location ..
```

### 4. Configure the environment

Create a local `.env` file in the project root. Do not commit this file.

```powershell
@'
DATABASE_URL=postgresql+psycopg://eye:REPLACE_WITH_YOUR_PASSWORD@127.0.0.1:5432/eye
EYE_ENV=development
'@ | Set-Content -Path .\.env -Encoding ascii
```

Replace `REPLACE_WITH_YOUR_PASSWORD` with the password for your local PostgreSQL `eye` role. Use a URL-safe password or percent-encode special characters in the connection URL.

### 5. Configure PostgreSQL

Create a dedicated development role and database using `psql` or pgAdmin. If you use `psql` as a PostgreSQL administrator, run:

```sql
CREATE ROLE eye WITH LOGIN PASSWORD 'YOUR_URL_SAFE_PASSWORD';
CREATE DATABASE eye OWNER eye;
```

Use the same password in `.env`.

If the `eye` role and database already exist, do not create them again. Keep EYE's development database separate from databases used by other applications.

### 6. Apply database migrations

From the project root, with the virtual environment activated:

```powershell
python -m alembic upgrade head
```

To inspect the current migration revision:

```powershell
python -m alembic current
```

## Developing on Fedora or another Linux desktop

The same dependency files work in a POSIX shell; the GitHub Actions workflow uses Python 3.12 and Node.js 24. Use those versions when reproducing CI. Install Git, a compatible Python with venv support, Node.js/npm, and a Chromium-based browser for the browser smoke test. A PostgreSQL server is required for persistent development data, but not for the isolated automated tests below.

From a fresh clone:

```bash
git clone https://github.com/thegreatkashif/eye-osint.git
cd eye-osint
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
npm --prefix frontend ci
```

To run only the tests, continue here without creating a PostgreSQL database:

```bash
python -m pytest -q
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
```

For the browser smoke test, identify your installed Chrome or Chromium executable (for example, with `command -v google-chrome` or `command -v chromium`). Stop any development process occupying loopback ports 8000, 13852 or 19267 before starting the test.

```bash
export EYE_TEST_BROWSER=/absolute/path/to/chrome-or-chromium
python -m tests.browser_smoke
```

Replace the placeholder with the actual executable path. The smoke test starts and stops its own local API, frontend and browser processes, uses a disposable SQLite database and deterministic local source fixtures, and expects the production frontend build from the earlier command.

To run the normal application with persistent data, use a dedicated local PostgreSQL development database and role as described in [Configure PostgreSQL](#5-configure-postgresql). Copy `.env.example` to `.env` if it does not already exist, edit the connection URL privately and run `python -m alembic upgrade head`. In separate terminals:

```bash
source .venv/bin/activate
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

```bash
npm --prefix frontend run dev -- --hostname 127.0.0.1
```

Open http://127.0.0.1:3000. Check `/health/live` and `/health/ready` at port 8000 if the frontend reports the API offline. Never paste a database connection URL containing credentials into a public issue.

## Running EYE

Start the backend and frontend in separate PowerShell terminals.

### Terminal 1: FastAPI backend

From the project root:

```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Useful backend URLs:

- API health: `http://127.0.0.1:8000/health/live`
- Database readiness: `http://127.0.0.1:8000/health/ready`
- Interactive API documentation: `http://127.0.0.1:8000/docs`

### Terminal 2: Next.js frontend

From the project root:

```powershell
Set-Location .\frontend
npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000` in your browser.

The frontend uses the local FastAPI service for investigation operations. Keep both development servers running while using the application.

## API Reference

The current API is versioned under `/api/v1`.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/v1/cases` | Create a case |
| `GET` | `/api/v1/cases` | List cases |
| `GET` | `/api/v1/cases/{case_id}` | Retrieve a case |
| `PATCH` | `/api/v1/cases/{case_id}` | Update a case |
| `POST` | `/api/v1/cases/{case_id}/evidence` | Create an evidence record |
| `GET` | `/api/v1/cases/{case_id}/evidence` | List case evidence |
| `GET` | `/api/v1/evidence/{evidence_id}` | Retrieve an evidence record |
| `POST` | `/api/v1/cases/{case_id}/evidence/capture` | Capture a public URL |
| `POST` | `/api/v1/cases/{case_id}/recon/domain` | Save public DNS records |
| `GET` | `/api/v1/evidence/{evidence_id}/artifact` | Download artifact bytes |
| `GET` | `/api/v1/evidence/{evidence_id}/verify` | Recalculate and compare the digest |
| `POST` | `/api/v1/discover` | Search public catalogs with query, optional language and source |
| `POST` | `/api/v1/workspace/search` | Search stored case and evidence metadata |

Both list endpoints accept `limit` (1–100) and `offset`.

### Example: Create an investigation

```powershell
$body = @{
    title = "Example investigation"
    description = "Development test case"
    status = "open"
} | ConvertTo-Json

Invoke-RestMethod `
    -Uri "http://127.0.0.1:8000/api/v1/cases" `
    -Method Post `
    -ContentType "application/json" `
    -Body $body
```

### Example: Attach evidence

```powershell
$body = @{
    title = "Public report"
    source_type = "url"
    source_url = "https://example.org/report"
    collector = "local-development"
    summary = "Example record for API testing."
} | ConvertTo-Json

Invoke-RestMethod `
    -Uri "http://127.0.0.1:8000/api/v1/cases/1/evidence" `
    -Method Post `
    -ContentType "application/json" `
    -Body $body
```

This example records evidence metadata. It does not automatically download or archive the referenced page.

Supported source types currently include `manual`, `url`, `public_record`, `api`, `file`, and `other`.

## Demonstrate the research workflow

Use fictional or publicly licensed project data, not actual people's records. Open a synthetic case, attach a note with a known source, then use **Workspace search** to find a keyword in the note and open the evidence. Filter the case's evidence by type, switch the chronology to oldest first, verify a saved artifact if present, and download the plain-text research brief. The brief distinguishes recorded hash metadata from integrity checks; it does not validate claims or identify subjects.

Example local API request (with the API running):

```bash
curl -s -X POST http://127.0.0.1:8000/api/v1/workspace/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"public report","scope":"all","limit":20,"offset":0}'
```

The response contains two bounded arrays, `cases` and `evidence`, and `has_more`. Increase `offset` by `limit` for subsequent pages. Scope can be `all`, `cases` or `evidence`.

## Testing

Run the automated test suite from the project root:

```powershell
python -m pytest -q
```

For frontend checks, use Node.js 24 and run the following in `frontend`.

```powershell
npm ci
npm test
npm run lint
npm run build
```

The browser smoke test uses a disposable database, local source fixtures and a Chromium browser. Build the frontend using the default API address, leave port 8000 free, and run from the repository root.

```powershell
$env:EYE_TEST_BROWSER = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
python -m tests.browser_smoke
```

Check formatting errors in staged Git changes before committing:

```powershell
git diff --cached --check
```

The test suite covers core API behavior, request validation, and SHA-256 utilities. Passing tests do not imply that unimplemented integrations or production security controls have been verified.

## Legacy Docker Deployment

For private production, use [compose.production.yml and the deployment runbook](docs/private-production.md). The development configuration below must not be exposed to untrusted networks.

The repository includes a Docker Compose configuration for the API and PostgreSQL database. The Compose configuration expects `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `DATABASE_URL` environment variables.

For a containerized deployment, configure these values in a private `.env` file:

```dotenv
POSTGRES_DB=eye
POSTGRES_USER=eye
POSTGRES_PASSWORD=REPLACE_WITH_A_STRONG_URL_SAFE_SECRET
DATABASE_URL=postgresql+psycopg://eye:REPLACE_WITH_A_STRONG_URL_SAFE_SECRET@db:5432/eye
EYE_ENV=development
```

Replace the placeholder secret in both locations with the same value. This container configuration uses `db` as the database hostname; it is different from the `127.0.0.1` URL used for local Windows development.

Then start the configured services:

```powershell
docker compose -f docker-compose.yml up -d --build
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs -f api
```

The API is published on `127.0.0.1:8787` by the current Compose configuration. Check:

- `http://127.0.0.1:8787/health/live`
- `http://127.0.0.1:8787/health/ready`

Set `NEXT_PUBLIC_EYE_API_URL=http://127.0.0.1:8787` in `frontend/.env.local` before starting the frontend. The legacy docker-compose.yml runs only the backend and database. Run the frontend separately using the local development instructions unless and until a frontend container is configured.

Do not use the example credentials in a real deployment. This is a development configuration. The private production compose stack uses authentication and HTTPS; it is not authorized for untrusted public multi-user access.

## Security and Responsible Use

EYE is intended for lawful investigations using public information and data sources for which the operator has authorization.

- Never commit credentials, access tokens, private keys, or `.env` files.
- Do not store private investigation evidence in the public Git repository.
- Restrict database access and protect stored investigation data.
- Keep the API bound to localhost until authentication and authorization are implemented and reviewed.
- Treat intelligence matches, inferred relationships, and automated analysis as unverified until independently corroborated.
- Respect privacy, applicable law, source terms, and data-retention requirements.
- Do not use EYE to gain unauthorized access to devices, accounts, private cameras, or restricted systems. Do not use it to identify someone from an image, track a person, or compile private-person dossiers.

Review [SECURITY.md](SECURITY.md) for the project's security reporting guidance.

## Roadmap

Planned areas of development include:

- [x] Automated evidence capture and artifact storage.
- [x] End-to-end evidence integrity verification.
- [x] Safe public-URL collection with SSRF protections.
- [ ] Domain, IP, DNS, and infrastructure intelligence.
- [x] Local workspace search and evidence chronology.
- [x] Plain-text research briefs with source references and hash metadata.
- [ ] Authorized organization and public-document research integrations.
- [ ] Mapping non-personal public geographic datasets.
- [ ] Source relationship visualization for authorized research records.
- [x] Exportable investigation reports with provenance.
- [x] Private single-operator TLS gateway and fail-closed API access.
- [ ] Multi-user sessions, case-level authorization and independent security review.
- [ ] Optional local AI-assisted analysis.

Roadmap items are goals, not currently guaranteed features. Their availability will depend on implementation, testing, and security review.

## Contributing

Contributions, bug reports, and practical suggestions are welcome.

1. Fork the repository.
2. Create a focused branch for your change.
3. Add or update tests.
4. Run `python -m pytest -q`.
5. Submit a pull request describing the change and its security implications.

Keep changes modular, document configuration requirements, and never include real investigation data or secrets in test fixtures.

## Map attribution

Country boundaries use Natural Earth data distributed with the world-atlas package. The globe is a query selector and displays no live locations.

## License

EYE is distributed under the license included in the repository. See [LICENSE](LICENSE) for the applicable terms.

---

<p align="center">
  <strong>EYE OSINT</strong><br>
  Open Intelligence & Geospatial Analysis Platform<br>
  Developed by <a href="https://github.com/thegreatkashif">thegreatkashif</a>
</p>