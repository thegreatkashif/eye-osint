import {
  json2satrec,
  propagate,
  gstime,
  eciToGeodetic,
  degreesLat,
  degreesLong,
  eciToEcf,
  ecfToLookAngles,
  degreesToRadians,
  radiansToDegrees,
  type OMMJsonObject,
} from "satellite.js";
import type { Pos } from "./types.ts";
function computeOrbit(data: Record<string, unknown>, stamp: number) {
  const sat = json2satrec(data as unknown as OMMJsonObject);
  function position(t: number) {
    const date = new Date(t * 1000),
      state = propagate(sat, date);
    if (!state) return;
    const geo = eciToGeodetic(state.position, gstime(date));
    if (!Number.isFinite(geo.height)) return;
    return {
      lat: degreesLat(geo.latitude),
      lon: degreesLong(geo.longitude),
      alt: geo.height * 1000,
    };
  }
  const center = position(stamp);
  if (!center) return;
  const path: Pos[] = [];
  for (let i = -45; i <= 45; i++) {
    const p = position(stamp + i * 60);
    if (p) path.push(p);
  }
  return { ...center, path };
}
function computePasses(
  data: Record<string, unknown>,
  start: number,
  site: Pos,
) {
  const sat = json2satrec(data as unknown as OMMJsonObject);
  const observer = {
    latitude: degreesToRadians(site.lat),
    longitude: degreesToRadians(site.lon),
    height: 0,
  };
  const slots: { start: number; end: number; peak: number }[] = [];
  let inside = false;
  for (let t = start; t <= start + 86400; t += 30) {
    const date = new Date(t * 1000),
      state = propagate(sat, date);
    if (!state) break;
    const el = radiansToDegrees(
      ecfToLookAngles(observer, eciToEcf(state.position, gstime(date)))
        .elevation,
    );
    if (el >= 10) {
      if (!inside) slots.push({ start: t, end: t, peak: el });
      const last = slots[slots.length - 1];
      last.end = t;
      last.peak = Math.max(last.peak, el);
    }
    inside = el >= 10;
  }
  return slots;
}

// Isolate corrupt or decayed elements from the rest of the scene.
export function orbit(data: Record<string, unknown>, stamp: number) {
  try {
    return computeOrbit(data, stamp);
  } catch {
    return undefined;
  }
}
export function passes(
  data: Record<string, unknown>,
  start: number,
  site: Pos,
) {
  try {
    return computePasses(data, start, site);
  } catch {
    return [];
  }
}
