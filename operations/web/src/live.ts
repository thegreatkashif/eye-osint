import type { Frame, Item } from "./types.ts";
import { publicTime } from "./public.ts";

const origin = "https://meri.digitraffic.fi/api/ais/v1/locations";
const camera = "https://tie.digitraffic.fi/api/weathercam/v1/stations/data";
const quakes =
  "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson";
type Feature = {
  geometry: { coordinates: number[] };
  properties: Record<string, unknown>;
  id: string;
  mmsi: number;
};
const providers: Record<string, string> = {
  "Baltic AIS": origin,
  "Road cams": camera,
  USGS: quakes,
};
const relayed = new Set([
  "adsb.lol",
  "FIRMS",
  "GDACS",
  "GDELT",
  "KEV",
  "CelesTrak",
]);
const relay = "https://eye-osint-feeds-k19.netlify.app/feeds/";
const cache = new Map<string, { next: number; frame: Frame }>();

export function fallback(snapshot: Frame, prior?: Frame) {
  const f =
    prior?.records.length && prior.fetched > snapshot.fetched
      ? prior
      : snapshot;
  const status = !f.records.length
    ? "OFF"
    : publicTime() - f.fetched > f.ttl * 2 || f.status === "STALE"
      ? "STALE"
      : "CACHED";
  return {
    ...f,
    status,
    error:
      "Live check failed · " +
      (f.records.length ? "last collection" : "no observations"),
  };
}

function latest(items: Item[]) {
  return Math.max(0, ...items.map((r) => r.observed));
}
function verify(frame: Frame, update: Frame) {
  const { records, source, ttl, fetched } = update;
  if (
    source !== frame.source ||
    !Number.isInteger(ttl) ||
    ttl < 30 ||
    ttl > 21600 ||
    !Number.isInteger(fetched) ||
    publicTime() - fetched > ttl ||
    fetched > publicTime() + 60 ||
    !Array.isArray(records) ||
    !records.length ||
    records.length > 300 ||
    !records.every(
      (r) =>
        r.source === source &&
        r.fetched === fetched &&
        Number.isFinite(r.observed) &&
        r.observed > 0 &&
        typeof r.title === "string" &&
        typeof r.id === "string" &&
        r.data &&
        Number.isFinite(r.rank) &&
        /^https?:\/\//.test(r.url),
    )
  )
    throw Error("Invalid feed");
  if (
    latest(records) < latest(frame.records) &&
    source !== "adsb.lol" &&
    source !== "Baltic AIS"
  )
    throw Error("Older observations");
  if (source === "adsb.lol") {
    for (const r of records) {
      const p = frame.records.find((x) => x.id === r.id);
      if (
        p &&
        r.observed > p.observed &&
        r.observed - p.observed < 900 &&
        Array.isArray(p.data.trail) &&
        Array.isArray(r.data.trail)
      )
        r.data.trail = [...p.data.trail.slice(-9), ...r.data.trail];
    }
  }
  return { ...update, status: "LIVE", error: "" };
}

export async function direct(
  frame: Frame,
  signal: AbortSignal,
): Promise<Frame> {
  const { source } = frame;
  const old = cache.get(source);
  if (old && publicTime() < old.next)
    return old.frame.status === "LIVE" ? old.frame : fallback(frame, old.frame);
  const previous =
    old?.frame && old.frame.fetched >= frame.fetched ? old.frame : frame;
  try {
    const update = verify(previous, await retrieve(previous, signal));
    if (!signal.aborted)
      cache.set(source, { frame: update, next: update.fetched + update.ttl });
    return update;
  } catch {
    const result = fallback(frame, previous);
    if (!signal.aborted)
      cache.set(source, { frame: result, next: publicTime() + 60 });
    return result;
  }
}

async function retrieve(frame: Frame, signal: AbortSignal): Promise<Frame> {
  const { source } = frame;
  if (relayed.has(source)) {
    const response = await fetch(relay + source, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([signal, AbortSignal.timeout(27000)]),
    });
    if (!response.ok) throw Error("Relay offline");
    return response.json();
  }
  const url = providers;
  if (!Object.hasOwn(providers, source)) throw Error("Unknown provider");
  const r = await fetch(url[source], {
    headers:
      source === "USGS" ? {} : { "Digitraffic-User": "eye-osint/public" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error();
  const payload = await r.json();
  const fetched = Math.floor(
    (Date.parse(r.headers.get("date") || "") || publicTime() * 1000) / 1000,
  );
  let records: Item[] = [];
  if (source === "Road cams") {
    const times = new Map<string, number>();
    for (const site of payload.stations)
      for (const p of site.presets)
        times.set(p.id, Date.parse(p.measuredTime) / 1000);
    for (const item of frame.records) {
      const observed = times.get(item.id);
      if (observed && observed >= item.observed)
        records.push({ ...item, observed, fetched });
    }
  } else {
    for (const f of payload.features as Feature[]) {
      const [lon, lat, depth] = f.geometry.coordinates;
      if (
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      )
        continue;
      const p = f.properties;
      const common = { lon, lat, data: {}, source, fetched };
      if (source === "USGS") {
        if (
          typeof p.title !== "string" ||
          typeof p.url !== "string" ||
          !p.url.startsWith("https://earthquake.usgs.gov/") ||
          typeof p.mag !== "number" ||
          typeof p.time !== "number"
        )
          continue;
        records.push({
          ...common,
          id: f.id,
          title: p.title,
          url: p.url,
          observed: Math.floor(p.time / 1000),
          rank: Math.min(99, Math.max(0, Math.round(p.mag * 13))),
          detail: "Depth " + depth + " km · " + p.status,
        });
      } else if (
        typeof p.sog === "number" &&
        p.sog > 0 &&
        p.sog < 100 &&
        typeof p.timestampExternal === "number"
      ) {
        records.push({
          ...common,
          id: String(f.mmsi),
          title: "AIS " + f.mmsi + " · " + p.sog + " kn",
          url: origin,
          observed: Math.floor(p.timestampExternal / 1000),
          rank: 10,
          detail:
            "Moving vessels · Fintraffic / digitraffic.fi · CC BY 4.0 · filtered",
        });
      }
    }
    records = records
      .sort((a, b) => b.observed - a.observed)
      .slice(0, source === "USGS" ? 200 : 180);
  }
  return { ...frame, records, fetched };
}
