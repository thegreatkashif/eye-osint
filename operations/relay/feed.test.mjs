import { test } from "node:test";
import assert from "node:assert/strict";
import handler, { feeds } from "./netlify/functions/feed.mjs";
import { zipSync, strToU8 } from "fflate";
const run = (source, method = "GET") =>
  handler(new Request("https://localhost/feeds/" + source, { method }));
test("Fixed feed routing rejects arbitrary input", async () => {
  for (const source of [
    "other",
    "constructor",
    "__proto__",
    "KEV?target=other",
  ])
    assert.equal((await run(source)).status, 404);
  assert.equal((await run("KEV", "POST")).status, 404);
});
test("ADS-B excludes ground and old observations, converts feet and checks squawks", () => {
  const a = {
    hex: "abc",
    lat: 10,
    lon: 25,
    alt_baro: 100,
    seen_pos: 30,
    squawk: "7700",
  };
  const rows = feeds["adsb.lol"][1](
    JSON.stringify({
      now: 1700000000000,
      ac: [a, { ...a, seen_pos: 200 }, { ...a, alt_baro: "ground" }],
    }),
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].observed, 1699999970);
  assert.equal(rows[0].data.trail[0].alt, 30.48);
  assert.ok(rows[0].data.alert);
});
test("GDACS only accepts the provider's report links", () => {
  const item = (url) =>
    "<item><link>" +
    url +
    "</link><title>Bulletin</title><geo:Point><geo:lat>0</geo:lat><geo:long>-20</geo:long></geo:Point><pubDate>Wed, 01 Jan 2025 00:00:00 GMT</pubDate></item>";
  const rows = feeds.GDACS[1](
    "<rss><channel>" +
      item("http://www.gdacs.org/report") +
      item("https://example.org") +
      "</channel></rss>",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lat, 0);
  assert.equal(rows[0].url, "https://www.gdacs.org/report");
});
test("FIRMS normalizes UTC acquisition times and confidence", () => {
  const [row] = feeds.FIRMS[1](
    "latitude,longitude,a,b,c,acq_date,acq_time,satellite,confidence,version\n1,2,,,,2025-01-01,0041,N20,high,2",
  );
  assert.equal(row.observed, Date.parse("2025-01-01T00:41Z") / 1000);
  assert.equal(row.rank, 65);
});
test("KEV, orbit and GKG normalize observation times and constrain batch URL", async (t) => {
  const epoch = Date.parse("2025-01-01") / 1000;
  assert.equal(
    feeds.KEV[1]('{"vulnerabilities":[{"dateAdded":"2025-01-01"}]}')[0]
      .observed,
    epoch,
  );
  assert.equal(
    feeds.CelesTrak[1](
      '[{"NORAD_CAT_ID":1,"MEAN_MOTION":12,"EPOCH":"2025-01-01T00:00:00"}]',
    )[0].observed,
    epoch,
  );
  const file = "20250101000000.gkg.csv";
  const line = Array(27).fill("");
  Object.assign(line, {
    2: "1",
    4: "https://example.org/",
    26: "<PAGE_TITLE>Earthquake &amp; storm</PAGE_TITLE>",
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "https://data.gdeltproject.org/gdeltv2/" + file + ".zip");
    return new Response(zipSync({ [file]: strToU8(line.join("\t")) }));
  });
  const [r] = await feeds.GDELT[1]("https://example.org/" + file + ".zip");
  assert.equal(r.observed, epoch);
  assert.equal(r.title, "Earthquake & storm");
});
