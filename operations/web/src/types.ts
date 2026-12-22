export type Pos = { lon: number; lat: number; alt?: number };
export type Item = {
  id: string;
  title: string;
  detail: string;
  source: string;
  url: string;
  observed: number;
  fetched: number;
  rank: number;
  lat: number | null;
  lon: number | null;
  data: Record<string, unknown>;
};
export type Frame = {
  source: string;
  status: string;
  records: Item[];
  fetched: number;
  error: string;
  ttl: number;
};
export const key = (r: Item) => r.source + ":" + r.id;
export const when = (t: number) =>
  new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ") + " UTC";
export const palette: Record<string, string> = {
  USGS: "#ffc45a",
  "satellite.js": "#b99aff",
  CelesTrak: "#b99aff",
  "adsb.lol": "#56eaff",
  "Baltic AIS": "#70ffa9",
  "Road cams": "#91bcff",
  OpenSky: "#56eaff",
  AISStream: "#70ffa9",
  Coastal: "#70ffa9",
  FIRMS: "#ff775e",
  Windy: "#91bcff",
  GDACS: "#fcaf78",
  GDELT: "#d5e6ea",
  KEV: "#fe8e87",
};
export const places: Record<string, Pos> = {
  Tokyo: { lat: 35.68, lon: 139.69 },
  Delhi: { lat: 28.61, lon: 77.21 },
  London: { lat: 51.51, lon: -0.13 },
  Singapore: { lat: 1.35, lon: 103.82 },
  "New York": { lat: 40.71, lon: -74 },
  Sydney: { lat: -33.86, lon: 151.2 },
  "Cape Town": { lat: -33.92, lon: 18.42 },
  Lima: { lat: -12.05, lon: -77.04 },
  Paris: { lat: 48.86, lon: 2.35 },
  Mumbai: { lat: 19.07, lon: 72.88 },
  Dubai: { lat: 25.2, lon: 55.27 },
};
