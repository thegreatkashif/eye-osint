import { useState } from "react";
import { type Item, when } from "./types";
import { publicTime } from "./public";

const directory =
  document.querySelector<HTMLTemplateElement>("#windy-directory");
export const publicCams: Item[] = Array.from(
  directory?.content.querySelectorAll("a") ?? [],
  (a) => {
    const { id, observed, fetched, lat, lon, ...data } = a.dataset;
    return {
      id: id!,
      title: a.textContent || "Webcam",
      source: "Windy",
      url: a.href,
      lat: Number(lat),
      lon: Number(lon),
      observed: Number(observed),
      fetched: Number(fetched),
      rank: 0,
      detail: "Windy",
      data,
    };
  },
);
export function Credit() {
  return (
    <div className="camCredit">
      Webcams provided by{" "}
      <a href="https://www.windy.com/" target="_blank" rel="noreferrer">
        windy.com
      </a>{" "}
      –{" "}
      <a
        href="https://www.windy.com/webcams/add"
        target="_blank"
        rel="noreferrer"
      >
        add new webcam
      </a>
    </div>
  );
}
export function matchesCam(c: Item, term: string) {
  return [c.title, c.data.region, c.data.country, c.data.city, c.id]
    .join(" ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .includes(
      term.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
    );
}
const modes = [
  ["live", "Live stream"],
  ["day", "Day"],
  ["month", "Month"],
  ["year", "Year"],
];
function Watch({ cam }: { cam: Item }) {
  const available = modes.filter(([k]) => typeof cam.data[k] === "string");
  const [mode, setMode] = useState(available[0]?.[0]);
  const [attempt, refresh] = useState(0);
  return (
    <>
      <h3>{cam.title}</h3>
      <p>
        {[cam.data.city, cam.data.country, cam.data.region]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {mode && (
        <>
          <div className="camModes">
            {available.map(([k, label]) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => setMode(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <p>
            {mode === "live"
              ? "Windy live player · press play to open the stream. Availability depends on the operator."
              : "Windy timelapse · recorded images"}
          </p>
          {mode !== "live" &&
            Math.abs(publicTime() - Date.now() / 1000) > 300 && (
              <p role="alert" style={{ color: "var(--amber)" }}>
                Your device clock differs from the server. Sync your clock and
                reload if playback stalls.
              </p>
            )}
          <iframe
            key={mode + attempt}
            className="camFrame"
            title="Windy webcam player"
            src={String(cam.data[mode])}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </>
      )}
      <div className="camActions">
        <a href={cam.url} target="_blank" rel="noreferrer">
          Open on Windy ↗
        </a>
        {mode && (
          <button onClick={() => refresh(attempt + 1)}>Reload player</button>
        )}
      </div>
      <p>
        Last reported image {when(cam.observed)}
        <br />
        {publicTime() - cam.fetched > 43200 ? "STALE" : "CACHED"} · directory
        fetched {when(cam.fetched)}
      </p>
    </>
  );
}
export function Webcams({
  cams,
  initial,
  locate,
}: {
  cams: Item[];
  initial: string;
  locate: (cam: Item) => void;
}) {
  const [region, select] = useState("");
  const [term, search] = useState("");
  const [live, toggle] = useState(false);
  const [id, pick] = useState(initial);
  const regions = Array.from(
    new Set(cams.map((c) => String(c.data.region))),
  ).sort();
  const shown = cams.filter(
    (c) =>
      (!region || region === c.data.region) &&
      (!live || c.data.live) &&
      matchesCam(c, term),
  );
  const current = shown.find((c) => c.id === id);
  const countries = new Set(shown.map((c) => c.data.country).filter(Boolean));
  return (
    <div className="cams">
      <Credit />
      {current ? (
        <div>
          <div className="camActions">
            <button onClick={() => pick("")}>← All cameras</button>
            <button onClick={() => locate(current)}>Show on globe</button>
          </div>
          <Watch key={current.id} cam={current} />
        </div>
      ) : (
        <>
          <p>
            Explore a selection of public cameras. Select a camera to load its
            Windy player.
          </p>
          <input
            aria-label="Search webcams"
            placeholder="Search city, country or camera"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          <div className="camActions">
            <select
              aria-label="Continent"
              value={region}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">All continents</option>
              {regions.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={live}
                onChange={(e) => toggle(e.target.checked)}
              />{" "}
              Live streams only
            </label>
          </div>
          <p role="status">
            {shown.length} cameras · {countries.size} countries and territories
          </p>
          {!shown.length && (
            <p>
              No cameras match. Try another region or turn off the live filter.
            </p>
          )}
          <div className="camList">
            {shown.map((c) => (
              <button className="event" key={c.id} onClick={() => pick(c.id)}>
                <span>
                  {String(c.data.country || c.data.region)}
                  <small>
                    {c.data.live
                      ? "LIVE PLAYER"
                      : c.data.day
                        ? "TIMELAPSE"
                        : "WINDY ↗"}
                  </small>
                </span>
                <b>{c.title}</b>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
