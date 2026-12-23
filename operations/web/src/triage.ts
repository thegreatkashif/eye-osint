import { distance } from "./analysis.ts";
import { key, type Item, type Frame } from "./types.ts";

export const desks: Record<string, string[]> = {
  Global: [],
  Hazards: ["USGS", "GDACS", "FIRMS"],
  Aviation: ["adsb.lol", "OpenSky"],
  Maritime: ["Baltic AIS", "AISStream", "Coastal"],
  Orbit: ["CelesTrak", "satellite.js"],
  Reports: ["GDELT", "KEV"],
};
export type Review = {
  item: Item;
  draft?: boolean;
  action: "New" | "Flagged" | "Reviewed" | "Reopened";
  note: string;
  status: string;
  mode: string;
  at: number;
  replay: number | null;
};
export const identity = (r: Item, mode: string) =>
  JSON.stringify([mode, key(r), r.observed]);
export function reviewIndex(log: Review[]) {
  const index = new Map<string, Review>();
  for (const entry of log) index.set(identity(entry.item, entry.mode), entry);
  return index;
}
export function triage(
  rows: Item[],
  frames: Record<string, Frame>,
  clock: number,
  order: string,
) {
  function tier(r: Item) {
    const age = clock - r.observed;
    if (age < 0 || age > 86400) return 3;
    if (["STALE", "OFF"].includes(frames[r.source]?.status)) return 2;
    if (r.data.alert || r.rank >= 60) return 0;
    return 1;
  }
  if (order === "Latest")
    return rows.slice().sort((a, b) => b.observed - a.observed);
  const sorted = rows
    .slice()
    .sort(
      (a, b) => tier(a) - tier(b) || b.rank - a.rank || b.observed - a.observed,
    );
  // In a busy period, surface each provider's lead report before its repeats.
  const seen = new Set<string>(),
    lead: Item[] = [],
    rest: Item[] = [];
  for (const r of sorted) {
    if (tier(r) < 2 && !seen.has(r.source)) {
      lead.push(r);
      seen.add(r.source);
    } else if (r.data.alert && tier(r) === 0) lead.push(r);
    else rest.push(r);
  }
  return lead.concat(rest);
}
export function nearby(item: Item, rows: Item[]) {
  const hazard = (r: Item) =>
    desks.Hazards.includes(r.source) && r.lat != null && r.lon != null;
  if (!hazard(item)) return [];
  return rows
    .filter(
      (r) =>
        hazard(r) &&
        r.source !== item.source &&
        Math.abs(item.observed - r.observed) <= 21600,
    )
    .map((r) => ({
      r,
      km: distance(
        { lat: item.lat!, lon: item.lon! },
        { lat: r.lat!, lon: r.lon! },
      ),
    }))
    .filter((x) => x.km <= 100)
    .sort((a, b) => a.km - b.km)
    .slice(0, 4);
}
