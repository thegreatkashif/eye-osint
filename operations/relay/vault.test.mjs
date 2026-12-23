import { test } from "node:test";
import assert from "node:assert/strict";
import { serve } from "./netlify/functions/vault.mjs";
function request(
  method,
  token = "a".repeat(64),
  version = "",
  origin = "https://thegreatkashif.github.io",
  size = 30,
) {
  return new Request("https://example.org/vault", {
    method,
    headers: {
      origin,
      authorization: "Bearer " + token,
      "content-type": "application/octet-stream",
      "x-vault-version": version,
    },
    body: method === "GET" ? undefined : new Uint8Array(size),
  });
}
test("Access, size and version constraints", async () => {
  const storage = () => ({ getWithMetadata: async () => null });
  for (const [r, status] of [
    [request("GET", ""), 401],
    [request("GET"), 401],
    [request("POST", undefined, "", "https://example.org"), 403],
    [request("PUT"), 428],
    [request("PUT", undefined, "*"), 428],
    [request("POST", undefined, "", undefined, 1048577), 413],
  ])
    assert.equal((await serve(r, storage)).status, status);
});
test("File isolation and stale write rejection", async () => {
  const files = new Map();
  const storage = () => ({
    getWithMetadata: async (k) => files.get(k),
    set: async (k, data, opts) => {
      const prev = files.get(k);
      if (opts.onlyIfNew ? prev : opts.onlyIfMatch !== prev?.etag)
        return { modified: false };
      const etag = prev ? "v2" : "v1";
      files.set(k, { data, etag });
      return { modified: true, etag };
    },
  });
  const run = (...args) => serve(request(...args), storage);
  assert.equal((await run("POST")).status, 200);
  assert.equal((await run("POST")).status, 409);
  assert.equal((await run("GET", "b".repeat(64))).status, 401);
  assert.equal((await run("PUT", undefined, "v1")).status, 200);
  assert.equal((await run("PUT", undefined, "v1")).status, 409);
  assert.equal((await run("GET")).headers.get("x-vault-version"), "v2");
});
