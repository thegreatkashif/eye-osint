# EYE OSINT · Operations guide

This is a single-user public-data console. It runs without an account on one laptop and has no login or tenant isolation. Keep it on loopback. Do not use its observations or predictions for navigation, dispatch, evacuation or any other safety decision.

## Operations workflow

- Choose a view above the globe to reset layer visibility and narrow the stream. Aviation and Maritime focus on the sample regions for the public feeds. Global restores all layers. Feed health always covers every loaded provider. Select it for source details.
- **Priority** promotes current alerts and the leading report from each current provider. It places stale feeds and observations outside the preceding 24 hours lower in the queue. **Latest** sorts by observation time alone. Text and review filters affect the stream. They leave map layers and alert rules unchanged.
- Select a report to inspect its source. For USGS, GDACS and FIRMS, up to four reports from other providers within 100 km and six hours appear by distance. Two feeds may share an upstream source. Proximity alone cannot establish a connection.
- Add an optional note, then **Flag**, **Mark reviewed** or **Reopen**. Reopened reports return to New. Decisions apply to one source, record ID, observation time and mode. **Shift log** exports the action history, including source records, status and replay context, as JSON. In guest mode, notes autosave as you type, including drafts without an action. Check for **Saved on this device**. IndexedDB stores the log in this browser profile and origin across restarts. The public site and laptop edition have separate logs. Other users of the same profile and pages on the same origin can read them. Avoid sensitive material. Clearing site data, private browsing and storage eviction can remove your log. **Clear saved log** deletes this browser’s entries after confirmation. Export a plain-text JSON backup for long-term retention, especially if storage is unavailable. Sign in on the public site for optional encrypted cloud sync.

## Launch

From the repository root with Docker Compose v2 installed, run `docker compose up --build`. Open [EYE OSINT](http://127.0.0.1:3000) and select **Operations**. Select a marker or list entry, then **Save to case** to review its provenance before saving. The standalone service on port 8765 omits the case bridge. No keys are required. The first build needs internet access to install packages. The demo itself uses bundled assets. Use `docker compose down` to stop it. SQLite history lives in the named volume, separate from the legacy PostgreSQL workspace.

**Without Docker**, run `bash run-local.sh` from the repository root on Linux for both services. For the Operations service alone, use Python 3.12 and Node 24. In the repository root on Linux or macOS, run the following.

```sh
cd operations
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
(cd web && npm ci && npm run build)
python -m uvicorn server.main:app --host 127.0.0.1 --port 8765 --no-access-log
```

Use a current WebGL 2 browser with graphics acceleration. The list and detail views work independently of the 3D map. Vite development mode uses `npm run dev` in `operations/web` with the API running on 8765. Use one API worker so source locks and in-memory lookup throttles are shared.

## Explore

1. Drag to rotate and scroll to zoom. Toggle a layer to filter the globe and stream. Select a point or a record for source, observation time, retrieval time and details. The reset icon returns to the initial view.
2. **Ctrl+K** or **⌘K** searches the offline city index, loaded call signs, station names, article hosts, advisories and imported domains. Choose a result to fly to it or inspect the source. Esc closes panels.
3. Search for HELIOS to explore a historical satellite.js orbit at its example epoch. Choose an observer city for the next 24 hours of estimated passes above 10° elevation. A 30-second sampling interval can miss brief passes. No visibility or illumination guarantee is implied.
4. Move the demo slider to step through USGS observation times. The demo filters by event time, independent of when each file was downloaded. Choose **Connect** to start network retrieval. Live replay selects the last frame fetched at or before each selected timestamp. **Latest** resumes polling.
5. **Geofence** highlights earthquakes and thermal detections within a radius in kilometers. Emergency squawk reports appear separately from the area filter. These are reports, not confirmed emergencies. The speaker enables a test tone and new-match alerts while live mode is open. FX toggles the boot effect, scanlines, sweep and camera animation.
6. **Briefing** ranks the visible records from the trailing 24 hours, capped at three per source and twelve overall. The default is a transparent rule ordering by priority and recency. Priority is an interface choice, not a probability or an official severity rating. Download the text with source URLs and UTC timestamps. Optional local Ollama can reorder these items only. Invalid results fall back to the default ordering.
7. **Link graph** connects source domains to records. Import a local inventory for additional edges. **Cyber desk** lists CISA catalog entries and their required remediation. An entry does not mean a system you use is affected.

## Provenance and freshness

The React and TypeScript UI renders local CesiumJS assets. FastAPI registers plugins in `server/plugins`. Each plugin sets an interval and result cap. The shared store validates coordinates and links, applies a per-source lock, handles failure and stores complete snapshots in SQLite. A browser in live mode checks for changes every 30 seconds. Collection pauses when there are no clients. History retains up to 144 frames per feed and prunes entries older than seven days on writes.

| Display | Meaning |
| --- | --- |
| DEMO | Bundled public archive or identified orbital example. No live observations are inferred. |
| LIVE | A successful network fetch or fresh local file read. Check the separate observation date for age. |
| CACHED | A saved response inside the refresh interval or an available replay frame. |
| STALE | Last successful response after an error, or a frame older than twice its interval. |
| OFF | No records available, no credentials, no bundled snapshot or unavailable provider. |

For the catalog, the observed timestamp is the UTC start of the date added. For articles it is GDELT's first-seen time. For orbital records it is the orbital element epoch. AIS messages without a provider timestamp use receipt time. Search timestamps represent the lookup, not account creation. News locations are never guessed from a publisher's country. Feed URLs may change as the source refreshes. Archive source material separately if you need an immutable record.

## Sources and keys

Export the following environment variables before starting Compose or put them in the untracked repository-root `.env`. Recreate the service after changing settings. Never commit credentials or place them in frontend code. API terms, coverage, quotas and prices can change.

| Source and documentation | Coverage and access |
| --- | --- |
| [USGS GeoJSON](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) · [credits](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) | M2.5+ day feed, up to 200 records, 120 seconds. Demo includes an archived subset. |
| [CelesTrak GP](https://celestrak.org/NORAD/documentation/gp-data-formats.php) · [usage policy](https://celestrak.org/usage-policy.php) | Stations group, up to 30 OMMs, 7,500 seconds. Positions and orbit arcs are SGP4 estimates computed by [satellite.js](https://github.com/shashwatak/satellite-js). The demo uses the project's historical example, with [MIT notice](demo/satellite-license.md). |
| [OpenSky REST](https://openskynetwork.github.io/opensky-api/rest.html) · [terms](https://opensky-network.org/about/terms-of-use) | Operational use requires prior written agreement. Set `OPENSKY_AGREEMENT=accepted` only with that agreement. Anonymous regional query every 300 seconds, up to 180 airborne positions. `AIR_CENTER=51.47,-0.45` defaults to an area around London, ±2° per axis. Trails reflect consecutive samples. [FAA transponder codes](https://www.faa.gov/air_traffic/publications/atpubs/atc_html/chap5_section_2.html) 7500, 7600 and 7700 raise flags. |
| [AISStream](https://aisstream.io/) · [archive](https://github.com/aisstream/aisstream) | Existing `AISSTREAM_KEY` only. The provider announced closure on December 31, 2026. The adapter stops January 1 UTC. Samples up to eight seconds every 90 seconds in the Singapore region. The density layer counts sampled positions per 0.2° grid cell. It does not infer routes or long-term shipping volumes. |
| [NASA FIRMS area API](https://firms.modaps.eosdis.nasa.gov/api/area/) · [NASA Earthdata](https://www.earthdata.nasa.gov/data/tools/firms) | [Public 24-hour CSV](https://firms.modaps.eosdis.nasa.gov/active_fire/) by default, optional `FIRMS_MAP_KEY` for area API. NASA LANCE FIRMS NOAA-20 VIIRS near-real-time thermal detections, latest 300 in the world/day result, 30 minutes. Heat sources are not necessarily fires. |
| [GDELT DOC](https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/) · [use](https://www.gdeltproject.org/about.html) | Up to 40 recent disaster-query headlines every 15 minutes. Incidental mentions may surface. Original publications retain their rights. |
| [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) · [CC0](https://github.com/CISAGov/kev-data) | 60 latest additions, six-hour refresh. An archive is included. |
| [Windy Webcams](https://api.windy.com/webcams/version-transfer) · [terms](https://api.windy.com/webcams/terms) | `WINDY_KEY`. Up to 50 listings per continent every six hours. Launch official players in World webcams. No video is stored. Webcams provided by [Windy.com](https://www.windy.com/) · [add a webcam](https://www.windy.com/webcams/add). |
| [GeoNames](https://www.geonames.org/export/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Offline subset of cities15000, December 22, 2026. Fields selected, sorted by population and compressed. Geographic features and names may be incomplete. |
| [CesiumJS](https://cesium.com/platform/cesiumjs/) · [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) | Apache 2.0 library with bundled Natural Earth II base imagery. Lighting uses the scene clock. No ion subscription or cloud imagery is required. |

OpenSky, AISStream and the keyed FIRMS endpoint were tested with fixtures, without authenticated provider sessions. AISStream's full historical terms and redistribution permission could not be confirmed. Confirm your rights and provider access before enabling restricted feeds. Only use authorized source material. A working API does not imply permission to republish its data.

### Continuing maritime coverage

For your own authorized AIS export, place a CSV in `operations/input` and set `AIS_CSV=/input/ships.csv` for Compose. In native mode give the absolute host path. Columns are `id,title,observed,lat,lon,url`. Use UTC Unix seconds and a public provenance URL. The Coastal layer reads the first 200 rows of a file up to 4 MB once per minute. Supply current positions first and replace the file atomically. This is a file adapter, not another hosted feed.

### Authorized inventory

In Link graph, select a JSON array up to 1.5 MB and 2,000 entries. Each entry needs a domain, kind (IP, Certificate or RDAP), value, source, HTTPS provenance URL, and observed and fetched times in Unix seconds. The following is a schema illustration only.

```json
[{"domain":"example.org","kind":"IP","value":"192.0.2.1","source":"Inventory example","url":"https://example.org/","observed":1704067200,"fetched":1704067210}]
```

Records stay in browser memory. The graph uses supplied relationships. It does not scan targets or perform live WHOIS, RDAP or certificate transparency enumeration.

## Image and account research

These buttons can make external requests even when the globe is in demo mode. Use only authorized files and queries. No photo-based identification or account ownership inference is performed.

- **Local reverse image search** compares one file against up to 100 selected images using a 64-bit gradient fingerprint. The difference count is a sorting aid. Unrelated pictures can look alike to this method. Matching digests indicate file reuse candidates.
- **Search Commons** sends the original SHA-1 digest to the [MediaWiki allimages API](https://www.mediawiki.org/wiki/API:Allimages) under the [API policy](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines). It matches identical file content in Wikimedia Commons, not arbitrary transformations.
- **Web Detection** is optional. Supply `VISION_KEY` for the [Cloud Vision API](https://docs.cloud.google.com/vision/docs/detecting-web). Confirm before sending a JPEG re-encoded in the browser at up to 1,400 pixels on the longest edge. The app requests matching web pages and full or partial image matches. No key was used in the live check. Review [pricing](https://cloud.google.com/vision/pricing), [data use](https://cloud.google.com/vision/docs/data-usage) and [terms](https://cloud.google.com/terms/service-terms). Billing may be required. Restrict your key and set quotas.
- **Username** sends one public handle to [GitHub](https://docs.github.com/en/rest/users/users), [GitLab](https://docs.gitlab.com/api/users/), [mastodon.social](https://docs.joinmastodon.org/methods/accounts/) and [Bluesky](https://atproto.com/guides/reading-data). One new query per minute, five-minute memory cache. Only verified exact handle responses receive a public match label. Platforms can reject anonymous requests. A matching handle provides no identity proof. No Instagram scraper or bulk profile search is included. Review [GitHub terms](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service), [GitLab terms](https://about.gitlab.com/terms/), [Mastodon terms](https://mastodon.social/terms) and [Bluesky terms](https://bsky.social/about/support/tos). The complete Mastodon instance terms were not independently verified.
- **Optional local ranking** works in native mode with a running [Ollama server](https://docs.ollama.com/api/generate) on loopback port 11434 and `OLLAMA_MODEL` set to an installed local model. Review its model license. Only the ordered indexes of existing records are accepted. No model is bundled. The standard Compose container does not connect to a host model.

## Verification

```sh
# From operations with the virtual environment active
python -m pip install pytest
python -m pytest -q server/tests
cd web
npm test
npm run build
# With the console running and Chrome available
EYE_TEST_BROWSER=/usr/bin/google-chrome node tests/browser.cjs
```

CI runs unit tests, starts Compose in a fresh runner and checks the demo in Chrome. Source outages should remain visible under Sources. The local console has no availability guarantee.

## Public edition

[Open EYE OSINT](https://thegreatkashif.github.io/eye-osint/) on GitHub Pages. The public build starts with real observations. The workflow requests a replay snapshot every 15 minutes. The live view independently polls nine feeds. GitHub scheduling and upstream reporting can lag. Check both timestamps. The rolling cache supports up to twelve replay times, and resets if evicted. LIVE means a successful browser or relay collection within its polling interval, including responses shared at the relay. CACHED means a saved fallback or replay. STALE marks old or degraded data. OFF indicates unavailable data. Only the separate demo view contains example records.

The collector publishes an allowlist of keyless feeds. No private cases, API secrets, local inventory, photo files or account searches are included in builds. Public handle checks go directly from the browser to providers. Browser policies and rate limits may block them. Exact image checks send only a digest to Commons. Use the laptop edition for the original Discover catalogs, private case database, optional Vision, local model and licensed integrations.

- [adsb.lol](https://www.adsb.lol/docs/open-data/api) supplies aircraft around London Heathrow within 40 nautical miles, up to 180 airborne reports. Filtered aircraft data and associated database rights remain available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The original source is linked on every aircraft. Positions and transponder flags may be delayed or erroneous.
- Fintraffic / digitraffic.fi [marine](https://www.digitraffic.fi/en/marine-traffic/) and [road](https://www.digitraffic.fi/en/road-traffic/) data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selected, sorted and normalized up to 180 moving vessels and 90 Finnish camera stations. Images stay on the source site. [Attribution and disclaimers](https://www.digitraffic.fi/en/terms-of-service/).
- [GDACS bulletins](https://www.gdacs.org/feed_reference.aspx) use publication time and the public-domain 24-hour RSS feed. GDELT news is independent and may report HTTP 429.
- This is a research display. Do not use it for navigation or safety decisions.

To reproduce the hosted build in a clean checkout, run the following from operations with the Python requirements installed. Use an empty dedicated cache.

```sh
(cd web && npm ci && VITE_PUBLIC_SITE=yes npm run build)
EYE_DB="$(mktemp)" python -m server.publish
python -m http.server 9188 --bind 127.0.0.1 -d web/dist
```

With Chrome installed, run `EYE_PUBLIC_URL=http://127.0.0.1:9188/ node web/tests/browser.cjs`. The public smoke test queries an example public handle. Use `EYE_TEST_BROWSER` to set the Chromium executable.

The guest case notebook holds references in memory until the page reloads. Download the JSON case file to retain them. The live view checks USGS, Fintraffic AIS and road camera timestamps directly. Six additional feeds come through the fixed public Netlify relay. A failed check falls back to the latest available collection with a warning. The shift log is independent from the case notebook. Replay uses the scheduled observations. On Pages, or if local GDELT DOC fails, EYE reads the [GDELT 2.1 GKG batch](https://www.gdeltproject.org/data.html), labels its batch time and prioritizes disaster headlines among general news.


### Encrypted cloud vault

1. On the public dashboard, select **Sign in → Create new vault**. Save the generated key in a password manager. You can opt into copying this device’s guest notes and open cases. Keep guest copies private. Cloud changes do not erase local guest copies.
2. Choose **Case notebook** to create a named case or select an existing one. **Save to case** adds a source reference to the current case. The shift log, drafts and review actions also sync. Select the header sync button for controls, importing guest data and plaintext backup export. Import copies guest cases, so avoid repeated imports.
3. Wait for **Synced**. Sign out when done. Closing or refreshing signs you out and can discard pending edits. On a second device, choose **Sign in**, enter the same key and select **Unlock vault**. The open page checks for remote changes every minute while visible and on focus. **Sync now** checks immediately.
4. If two devices edit the same version, the second save stops. Download the unsynced copy before loading the newer version and manually reapplying your edits. Offline changes are held in tab memory. Sync retries when connectivity returns. Keep the tab open until it succeeds.

**Trust and storage.** This is key-based access without email accounts. The browser generates a 256-bit random vault key. Web Crypto HKDF derives separate access and non-exportable AES-256-GCM encryption keys. Each save uses a random 96-bit IV. A derived bearer credential travels over HTTPS to the Netlify function. The server uses its SHA-256 digest as the file address. The original key stays on the client. The server stores an encrypted file in a site-wide Netlify Blobs store with strong reads and conditional writes. It can observe request metadata and file sizes. The page code, device and browser extensions must be trusted. This implementation has no independent security audit.

**Limits.** Anyone with the original key can read and change the file. Lost keys cannot be recovered. There is no email reset, key rotation or version history. Use a new vault if a key is exposed. The file is limited to 1 MiB after encryption. Free plan availability and retention are subject to host limits. Keep private backups outside the service. Export files contain plaintext. The vault covers public dashboard notes, reviews, named cases and their references. Local PostgreSQL cases, evidence attachments, webcam activity and account searches are separate. No local server is exposed.

**Deployment.** Deploy the included operations/relay directory with Netlify Functions and Blobs enabled. Set the allowed origin in both functions and the service URLs in web/src/live.ts and web/src/vault.ts when forking. Do not enable untrusted preview code against production stores. Run `npm ci && node --test *.test.mjs` in relay and `npm ci && npm test` in web. The opt-in command `node tests/cloud.cjs` in web exercises the published service with two disposable browser profiles. It creates an isolated test vault and clears its sample entries. It never needs a personal key.

### Live feed relay

The browser checks for due feeds every 30 seconds while the page runs. Provider timestamps can be much older than collection time. For example, CISA publishes calendar dates and orbital data represents element epochs. The relay uses the public feeds above without credentials, including the [NASA FIRMS 24-hour download](https://firms.modaps.eosdis.nasa.gov/content/active_fire/). No personal notes, arbitrary URLs, API keys or search requests are sent to the relay.

| Feed | Minimum refresh | Data |
| --- | --- | --- |
| adsb.lol | 60 seconds | London-area airborne positions |
| GDACS | 15 minutes | Disaster bulletins |
| GDELT | 15 minutes | Latest GKG news batch |
| FIRMS | 30 minutes | 300 most recent NOAA-20 detections |
| CelesTrak | 125 minutes | Station elements |
| CISA KEV | 6 hours | Latest 60 catalog additions |

Netlify shares results across clients for the interval above to limit provider traffic. Inspect **Sources** for retrieval times. An upstream outage, free-tier limits or a region with no active aircraft may prevent live results. If the provider returns no usable records, the dashboard keeps the last available collection with a fallback label.

Run `npm ci && node --test feed.test.mjs` in `operations/relay`. Deploy that directory separately as a Netlify project with its included configuration. Only production is public. For a fork, set the allowed browser origin in `netlify/functions/feed.mjs` and the corresponding relay URL in `web/src/live.ts`. The default relay allows the published GitHub Pages origin. Local Docker deployments use FastAPI instead. Run `node tests/live.cjs` in `operations/web` to test the public site in a temporary Chrome profile. This network test requires nine responsive feeds, verifies draft recovery across a browser restart and simulates a relay failure.

### World webcams

[Browse public cameras](https://thegreatkashif.github.io/eye-osint/#webcams) or use **World webcams** at the top of the sidebar. Search by place or camera name, choose a continent and filter for available live players. **Show on globe** flies to the camera. Select **View webcam** to return. The live listing means Windy advertises a stream. Operators can go offline, require a click or restrict viewing. Day, month and year are timelapses. The timestamp describes the last image reported when the directory was built.

The public workflow requests one popularity-sorted page per continent on the [Windy free tier](https://api.windy.com/webcams/pricing). Coverage is a selection, up to 350 listings worldwide. The app loads a provider player only after a viewer selects a camera. No camera frames are copied into replay or case exports on Pages. The directory is cached for six hours, marked stale after twelve hours and omitted on builds after 48 hours without a successful update. No credentials are needed by viewers.

For your own deployment, register the project URL at [Windy Keys](https://api.windy.com/keys) and set the repository Actions secret `WINDY_KEY` for the main branch collector. For local use provide a key registered for your application to the Operations server and select Connect. Keep the key out of Vite variables. The local shortcut opens the hosted directory when the local connector is inactive. Review the [Webcams API terms](https://account.windy.com/agreements/windy-webcams-api-terms-of-use), including restrictions on redistribution, automated scanning and identifying individuals. Webcams provided by [windy.com](https://www.windy.com/) – [add new webcam](https://www.windy.com/webcams/add).

From `operations/web`, run `EYE_PUBLIC_URL=https://thegreatkashif.github.io/eye-osint/ node tests/webcams.cjs` for a browser check of region filters, search, sample player loading, map navigation and mobile width. Set `EYE_TEST_BROWSER` for a custom Chrome executable.

The external player check requires an active operator video and a working daily timelapse. A device clock far ahead of UTC can cause Windy to treat fresh imagery as expired. Synchronize your clock before testing. To isolate a skewed test environment, set `EYE_TEST_SYNC_CLOCK=yes` to use the Pages HTTP date in the test browser only. This never changes the host clock.
