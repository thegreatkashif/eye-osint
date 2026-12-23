import { XMLParser } from "fast-xml-parser";
import { unzipSync } from "fflate";
import { createHash } from "node:crypto";
import * as he from "he";

const catalog =
  "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
const base = "https://data.gdeltproject.org/gdeltv2/";
const sec = (s) => Math.floor(Date.parse(s) / 1000);
async function read(url, signal, max = 16000000) {
  const response = await fetch(url, {
    signal,
    redirect: "error",
    headers: {
      "User-Agent":
        "EyeOSINT/1.0 (+https://github.com/thegreatkashif/eye-osint)",
    },
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  let size = 0,
    parts = [];
  for await (const part of response.body) {
    if ((size += part.length) > max) throw Error("Size limit");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}
function kev(body) {
  return JSON.parse(body)
    .vulnerabilities.map((v) => ({
      id: v.cveID,
      title: v.cveID + " · " + v.vendorProject + " " + v.product,
      url:
        "https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=" +
        v.cveID,
      observed: sec(v.dateAdded),
      rank: 48,
      detail: "Catalog addition date (UTC day) · " + v.requiredAction,
    }))
    .sort((a, b) => b.observed - a.observed);
}
function stations(body, url) {
  return JSON.parse(body)
    .filter((r) => r.MEAN_MOTION > 0 && r.NORAD_CAT_ID)
    .map((data) => ({
      id: String(data.NORAD_CAT_ID),
      title: data.OBJECT_NAME,
      url,
      observed: sec(data.EPOCH.replace(/Z$/, "") + "Z"),
      detail: "Orbital epoch · SGP4 estimates, not telemetry",
      data,
    }));
}
function fires(body) {
  const [head, ...lines] = body.trim().split(/\r?\n/);
  if (
    !head.startsWith("latitude,longitude,") ||
    !head.includes(",acq_date,acq_time,satellite,confidence,")
  )
    throw Error("CSV schema");
  return lines
    .map((line) => {
      const [y, x, , , , day, tm, , confidence] = line.split(",");
      const t = tm.padStart(4, "0");
      const observed = sec(
        day + "T" + t.slice(0, 2) + ":" + t.slice(2) + ":00Z",
      );
      return {
        id: [observed, y, x].join("/"),
        title: "VIIRS thermal anomaly · " + y + ", " + x,
        lat: +y,
        lon: +x,
        observed,
        rank: ["high", "h"].includes(confidence) ? 65 : 35,
        detail:
          "NOAA-20 · confidence " +
          confidence +
          " · detection does not establish a fire",
        url:
          "https://firms.modaps.eosdis.nasa.gov/map/#d:24hrs;@" +
          x +
          "," +
          y +
          ",8z",
      };
    })
    .sort((a, b) => b.observed - a.observed);
}
function disasters(body) {
  if (/<!DOCTYPE/i.test(body)) throw Error("Invalid XML");
  const xml = new XMLParser({
    removeNSPrefix: true,
    parseTagValue: false,
  }).parse(body);
  return [xml.rss.channel.item]
    .flat()
    .filter((r) => r?.Point && /^https?:\/\/www\.gdacs\.org\//.test(r.link))
    .map((r) => {
      const url = r.link.replace(/^http:/, "https:");
      return {
        id: url,
        url,
        title: r.title,
        observed: sec(r.pubDate),
        lat: +r.Point.lat,
        lon: +r.Point.long,
        rank: r.alertlevel === "Red" ? 96 : r.alertlevel === "Orange" ? 80 : 42,
        detail: "GDACS · bulletin publication time · " + r.alertlevel,
      };
    });
}
function aviation(body, url) {
  const { ac, now } = JSON.parse(body);
  return ac
    .filter(
      (a) =>
        Number.isFinite(a.alt_baro) &&
        a.seen_pos >= 0 &&
        a.seen_pos <= 90 &&
        a.lat != null &&
        a.lon != null,
    )
    .map((a) => {
      const alert = ["7500", "7600", "7700"].includes(a.squawk);
      return {
        id: a.hex,
        title:
          (a.flight?.trim() || a.hex) + (alert ? " · squawk " + a.squawk : ""),
        observed: Math.floor((now > 1e11 ? now / 1000 : now) - a.seen_pos),
        lat: a.lat,
        lon: a.lon,
        url,
        rank: alert ? 100 : 20,
        data: {
          alert,
          trail: [{ lat: a.lat, lon: a.lon, alt: a.alt_baro * 0.3048 }],
        },
        detail:
          a.alt_baro +
          " ft · squawk " +
          (a.squawk || "unknown") +
          " · unconfirmed · adsb.lol ODbL 1.0",
      };
    })
    .sort((a, b) => b.rank - a.rank);
}
async function news(body, url, signal) {
  const stamp = body.match(/\/(\d{14})\.gkg\.csv\.zip\s*$/m)?.[1];
  if (!stamp) throw Error("Manifest");
  const observed = sec(
    stamp.replace(/(....)(..)(..)(..)(..)(..)/, "$1-$2-$3T$4:$5:$6Z"),
  );
  const name = stamp + ".gkg.csv";
  const r = await fetch(base + name + ".zip", { signal, redirect: "error" });
  if (!r.ok) throw Error("GKG " + r.status);
  const chunks = [];
  let n = 0;
  for await (const part of r.body) {
    if ((n += part.length) > 32000000) throw Error("Archive size");
    chunks.push(part);
  }
  const bytes = unzipSync(Buffer.concat(chunks), {
    filter: (f) => f.name === name && f.originalSize < 110000000,
  })[name];
  if (!bytes) throw Error("Archive");
  const rows = [];
  for (const line of new TextDecoder().decode(bytes).split("\n")) {
    const f = line.split("\t");
    if (f.length !== 27 || f[2] !== "1" || !/^https?:\/\//.test(f[4])) continue;
    const raw = f[26].match(/<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/)?.[1];
    if (!raw) continue;
    const title = he.decode(raw).trim().slice(0, 260);
    rows.push({
      title,
      url: f[4],
      id: createHash("sha256").update(f[4]).digest("hex").slice(0, 20),
      observed,
      rank: /wildfire|flood|earthquake|cyclone|storm|tsunami/i.test(title)
        ? 32
        : 15,
      detail: "GDELT GKG · global headlines · batch time · " + f[3],
    });
  }
  return rows.sort((a, b) => b.rank - a.rank);
}
export const feeds = {
  KEV: [catalog, kev, 21600, 60],
  CelesTrak: [
    "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=JSON",
    stations,
    7500,
    30,
  ],
  GDACS: ["https://www.gdacs.org/xml/rss_24h.xml", disasters, 900, 80],
  FIRMS: [
    "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv",
    fires,
    1800,
    300,
  ],
  "adsb.lol": [
    "https://api.adsb.lol/v2/point/51.47/-0.45/40",
    aviation,
    60,
    180,
  ],
  GDELT: [base + "lastupdate.txt", news, 900, 40],
};
export async function collect(source) {
  const [url, parse, ttl, limit] = feeds[source];
  const signal = AbortSignal.timeout(22000);
  const data = await parse(await read(url, signal), url, signal);
  const fetched = Math.floor(Date.now() / 1000);
  const rows = new Map();
  for (const item of data) {
    if (
      !item.id ||
      !item.title ||
      !Number.isFinite(item.observed) ||
      !(item.observed > 0) ||
      !/^https?:\/\//.test(item.url)
    )
      continue;
    if (
      item.lat != null &&
      !(Math.abs(item.lat) <= 90 && Math.abs(item.lon) <= 180)
    )
      continue;
    if (!rows.has(item.id))
      rows.set(item.id, {
        lat: null,
        lon: null,
        rank: 10,
        data: {},
        ...item,
        source,
        fetched,
      });
    if (rows.size === limit) break;
  }
  if (!rows.size) throw Error("No observations");
  return { source, fetched, ttl, records: [...rows.values()] };
}
export default async function handler(req) {
  const source = new URL(req.url).pathname.split("/").pop();
  const headers = {
    "Access-Control-Allow-Origin": "https://thegreatkashif.github.io",
    "Cache-Control": "no-store",
  };
  if (
    req.method !== "GET" ||
    !Object.hasOwn(feeds, source) ||
    new URL(req.url).search
  )
    return new Response(null, { status: 404, headers });
  try {
    const frame = await collect(source);
    headers["Netlify-CDN-Cache-Control"] =
      "public, durable, s-maxage=" + frame.ttl;
    return Response.json(frame, { headers });
  } catch (e) {
    console.warn(source, e.message);
    headers["Netlify-CDN-Cache-Control"] = "public, durable, s-maxage=45";
    return Response.json(
      { source, error: "Provider unavailable" },
      { status: 503, headers },
    );
  }
}
export const config = { path: "/feeds/:source" };
