import type { Frame } from "./types";

export const hosted = import.meta.env?.VITE_PUBLIC_SITE === "yes";

async function data(path: string, signal?: AbortSignal) {
  const r = await fetch(path, {
    signal,
    cache: "no-cache",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("Data unavailable");
  return r.json();
}

let offset = 0;
export function publicTime() {
  return Math.floor((Date.now() + offset) / 1000);
}
export async function snapshot(
  mode: string,
  at: number | undefined,
  signal: AbortSignal,
) {
  const demo = mode === "demo";
  let history: number[] = [];
  if (!demo) {
    const response = await fetch("./timeline.json", {
      cache: "no-cache",
      signal,
    });
    if (!response.ok) throw Error("Snapshot index unavailable");
    const date = Date.parse(response.headers.get("date") || "");
    // Pages sends the edge clock in Date. Age measures the cached file, not clock drift.
    if (date) offset = date - Date.now();
    history = await response.json();
  }
  const stamp = at || history.at(-1);
  const frames: Frame[] = await data(
    demo ? "./demo.json" : "./frame-" + stamp + ".json",
    signal,
  );
  for (const f of frames) {
    if (
      !demo &&
      f.fetched &&
      (at || publicTime()) - f.fetched > Math.max(2100, f.ttl * 2)
    )
      f.status = "STALE";
  }
  return {
    history,
    frames: Object.fromEntries(frames.map((f) => [f.source, f])),
  };
}

type CityRow = [string, string, string, number, number, number];
let cities: CityRow[] | undefined;
export async function cityMatches(query: string, signal: AbortSignal) {
  if (!hosted)
    return data("./api/places?q=" + encodeURIComponent(query.trim()), signal);
  cities ??= await data("./cities.json", signal);
  const term = query.trim().toLowerCase();
  const score = (r: CityRow) =>
    +!r.slice(0, 2).some((n) => String(n).toLowerCase() === term);
  return cities!
    .filter(([name, alias]) =>
      [name, alias].some((n) => n.toLowerCase().startsWith(term)),
    )
    .sort((a, b) => score(a) - score(b))
    .slice(0, 12)
    .map(([name, , country, lat, lon, id]) => ({
      name,
      country,
      lat,
      lon,
      id,
    }));
}

let nextQuery = 0,
  nextImage = 0;
export async function research(
  route: string,
  body: { handle?: string; sha1?: string },
) {
  const observed = Math.floor(Date.now() / 1000);
  if (route === "commons" && body.sha1 && /^[a-f0-9]{40}$/.test(body.sha1)) {
    if (observed < nextImage)
      throw Error("Wait three seconds between searches");
    nextImage = observed + 3;
    const response = await data(
      "https://commons.wikimedia.org/w/api.php?origin=*&action=query&list=allimages&aiprop=url&format=json&ailimit=10&aisha1=" +
        body.sha1,
      AbortSignal.timeout(14000),
    );
    return response.query.allimages
      .filter((a: { descriptionurl: string }) =>
        a.descriptionurl.startsWith("https://commons.wikimedia.org/"),
      )
      .map((a: { descriptionurl: string }) => ({
        source: "Commons",
        title: "Exact file",
        url: a.descriptionurl,
        status: "LIVE",
        observed,
      }));
  }
  const h = body.handle?.toLowerCase();
  if (route !== "handles" || !h || !/^[a-z0-9_][a-z0-9_.-]{0,38}$/.test(h))
    throw Error("Enter a valid public handle");
  if (observed < nextQuery) throw Error("Wait one minute between checks");
  nextQuery = observed + 60;
  const actor = h.includes(".") ? h : h + ".bsky.social";
  return Promise.all(
    [
      [
        "GitHub",
        "https://api.github.com/users/" + h,
        "login",
        h,
        "https://github.com/",
      ],
      [
        "GitLab",
        "https://gitlab.com/api/v4/users?username=" + h,
        "username",
        h,
        "https://gitlab.com/",
      ],
      [
        "Mastodon.social",
        "https://mastodon.social/api/v1/accounts/lookup?acct=" + h,
        "acct",
        h,
        "https://mastodon.social/@",
      ],
      [
        "Bluesky",
        "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=" +
          actor,
        "handle",
        actor,
        "https://bsky.app/profile/",
      ],
    ].map(async ([source, endpoint, field, handle, base]) => {
      const row = {
        source,
        observed,
        handle,
        url: base + handle,
        status: "LIVE",
      };
      try {
        const r = await fetch(endpoint, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(10000),
        });
        if (source === "Bluesky" && r.status === 400)
          return { ...row, result: "Profile not resolved" };
        if (r.status === 404) return { ...row, result: "No public match" };
        if (r.ok) {
          const json = await r.json();
          const user = Array.isArray(json) ? json[0] : json;
          if (Array.isArray(json) && !json.length)
            return { ...row, result: "No public match" };
          if (user?.[field]?.toLowerCase() === handle)
            return { ...row, result: "Public match" };
        }
      } catch {
        /* Provider rejected or timed out */
      }
      return { ...row, status: "OFF", result: "Unavailable" };
    }),
  );
}
