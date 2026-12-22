import type { Pos, Item } from "./types.ts";
export type Fence = Pos & { radius: number };
export function distance(a: Pos, b: Pos) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function alerts(items: Item[], fence?: Fence) {
  return items.filter(
    (r) =>
      r.data.alert ||
      (fence &&
        ["USGS", "FIRMS", "GDACS"].includes(r.source) &&
        r.lat != null &&
        r.lon != null &&
        distance({ lat: r.lat, lon: r.lon }, fence) <= fence.radius),
  );
}
export function daily(rows: Item[], clock: number) {
  const seen = new Map<string, number>();
  return rows
    .filter(
      (r) =>
        r.observed <= clock &&
        clock - r.observed < 86400 &&
        r.source !== "satellite.js",
    )
    .sort((a, b) => b.rank - a.rank || b.observed - a.observed)
    .filter((r) => {
      const n = seen.get(r.source) || 0;
      seen.set(r.source, n + 1);
      return n < 3;
    })
    .slice(0, 12);
}
export function density(rows: Item[]) {
  const bins = new Map<string, { lat: number; lon: number; count: number }>();
  for (const r of rows) {
    if (
      !["AISStream", "Coastal", "Baltic AIS"].includes(r.source) ||
      r.lon == null ||
      r.lat == null
    )
      continue;
    const lat = Math.floor(r.lat * 5) / 5 + 0.1,
      lon = Math.floor(r.lon * 5) / 5 + 0.1,
      id = lat + "/" + lon;
    const cell = bins.get(id) || { lat, lon, count: 0 };
    cell.count++;
    bins.set(id, cell);
  }
  return Array.from(bins.values());
}
