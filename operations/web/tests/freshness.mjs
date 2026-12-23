import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshot, publicTime } from "../src/public.ts";
import { direct } from "../src/live.ts";
test("Pages cache age cannot expire a current aircraft collection", async (t) => {
  const stamp = 1797997010;
  const frame = {
    source: "adsb.lol",
    fetched: stamp - 30,
    ttl: 60,
    records: [],
    status: "CACHED",
  };
  const item = {
    source: frame.source,
    id: "test",
    title: "test",
    rank: 20,
    data: {},
    observed: stamp - 35,
    fetched: frame.fetched,
    url: "https://api.adsb.lol/",
  };
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url === "./timeline.json")
      return Response.json([stamp], {
        headers: { date: new Date(stamp * 1000).toUTCString(), age: "590" },
      });
    if (url.startsWith("./frame-")) return Response.json([frame]);
    reads++;
    return Response.json({ ...frame, records: [item] });
  });
  const signal = new AbortController().signal;
  await snapshot("live", undefined, signal);
  assert.ok(Math.abs(publicTime() - stamp) < 3);
  assert.equal((await direct(frame, signal)).status, "LIVE");
  assert.equal((await direct(frame, signal)).fetched, stamp - 30);
  assert.equal(reads, 1);
});
test("Expired relay replies never promote fallback to live", async (t) => {
  const f = {
    source: "KEV",
    fetched: publicTime() - 30,
    ttl: 21600,
    records: [{ observed: 1 }],
    status: "CACHED",
  };
  const fetched = publicTime() - 21601;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      ...f,
      fetched,
      records: [
        {
          id: "e",
          title: "e",
          url: "https://www.cisa.gov/",
          data: {},
          source: f.source,
          fetched,
          observed: 2,
          rank: 48,
        },
      ],
    }),
  );
  const result = await direct(f, new AbortController().signal);
  assert.equal(result.status, "CACHED");
  assert.equal(result.fetched, f.fetched);
});
