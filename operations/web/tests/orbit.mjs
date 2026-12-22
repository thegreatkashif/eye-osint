import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { orbit, passes } from "../src/orbit.ts";
const [r] = JSON.parse(readFileSync("../demo/CelesTrak.json"));
test("orbit at epoch and pass window", () => {
  const o = orbit(r.data, r.observed);
  assert.ok(o.alt > 500000 && o.alt < 900000);
  assert.equal(o.path.length, 91);
  assert.ok(passes(r.data, r.observed, o)[0].peak > 85);
});
test("broken elements cannot break other globe layers", () => {
  assert.equal(orbit({}, r.observed), undefined);
  assert.deepEqual(passes({}, r.observed, { lat: 45, lon: 10 }), []);
});
