import { test } from "node:test";
import assert from "node:assert/strict";
import { daily, alerts, density, distance } from "../src/analysis.ts";
test("antimeridian and natural hazard fence", () => {
  const center = { lat: 0, lon: 179.9, radius: 25 },
    r = { lat: 0, lon: -179.9, source: "USGS", data: {} };
  assert.ok(distance(r, center) < 23);
  assert.equal(alerts([r, { ...r, source: "OpenSky" }], center).length, 1);
  assert.equal(alerts([r], { ...center, radius: 10 }).length, 0);
});
test("reject future and older records; balance sources", () => {
  const r = { source: "USGS", observed: 99000, rank: 20 };
  assert.equal(
    daily(
      [
        r,
        r,
        r,
        r,
        { ...r, observed: 110000, source: "a" },
        { ...r, source: "b", observed: 1 },
      ],
      100000,
    ).length,
    3,
  );
});
test("ship counts exclude other layers", () => {
  const r = { source: "Coastal", lon: 4, lat: 9 };
  assert.equal(density([r, r, { ...r, source: "USGS" }])[0].count, 2);
});
