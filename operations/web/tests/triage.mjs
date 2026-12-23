import test from "node:test";
import assert from "node:assert/strict";
import { nearby, identity, triage, reviewIndex } from "../src/triage.ts";
const a = {
  id: "a",
  source: "USGS",
  observed: 100000,
  rank: 67,
  data: {},
  lat: 1,
  lon: 179.9,
};
const b = { ...a, source: "GDACS", lon: -179.9, rank: 75 };
test("stale and historical records cannot crowd out current observations", () => {
  const old = { ...a, observed: 1, rank: 99 };
  const stale = { ...a, source: "FIRMS", rank: 80 };
  const repeat = { ...b, rank: 74 };
  assert.deepEqual(
    triage(
      [old, b, repeat, a, stale],
      { FIRMS: { status: "STALE" } },
      100010,
      "Priority",
    ),
    [b, a, repeat, stale, old],
  );
});
test("nearby hazards use independent feeds and cross the date line", () => {
  assert.deepEqual(
    nearby(a, [
      a,
      b,
      { ...b, observed: 1 },
      { ...b, source: "OpenSky" },
      { ...b, lon: 0 },
      { ...b, lat: null },
    ]).map((x) => x.r),
    [b],
  );
});
test("changing observations and demo records do not inherit decisions", () => {
  const entry = { item: a, mode: "live", action: "Flagged" };
  const index = reviewIndex([entry, { ...entry, action: "Reviewed" }]);
  assert.equal(index.get(identity(a, "live")).action, "Reviewed");
  assert.ok(!index.has(identity(a, "demo")));
  assert.ok(!index.has(identity({ ...a, observed: 100001 }, "live")));
});
