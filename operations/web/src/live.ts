import type { Frame, Item } from "./types";
import { publicTime } from "./public";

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
const cache = new Map<string, { next: number; frame?: Frame }>();

// Query only providers with public browser access. Retain the server snapshot on errors.
export async function direct(
  frame: Frame,
  signal: AbortSignal,
): Promise<Frame> {
  const { source, ttl } = frame;
  const url: Record<string, string> = {
    "Baltic AIS": origin,
    "Road cams": camera,
    USGS: quakes,
  };
  if (!url[source]) return frame;
  const old = cache.get(source);
  if (old && performance.now() < old.next)
    return old.frame && old.frame.fetched >= frame.fetched
      ? { ...old.frame, status: "CACHED" }
      : frame;
  try {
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
    if (
      !records.length ||
      (frame.records.length &&
        Math.max(...records.map((x) => x.observed)) <
          Math.max(...frame.records.map((x) => x.observed)))
    )
      throw Error();
    const updated = { ...frame, records, fetched, status: "LIVE", error: "" };
    cache.set(source, { frame: updated, next: performance.now() + ttl * 1000 });
    return updated;
  } catch {
    if (!signal.aborted)
      cache.set(source, { next: performance.now() + ttl * 1000 });
    return frame;
  }
}
