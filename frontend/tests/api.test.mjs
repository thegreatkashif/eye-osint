import assert from "node:assert/strict";
import { mock, test, afterEach } from "node:test";
import { api } from "../src/lib/eye-api.ts";

afterEach(() => mock.restoreAll());

for (const [name, list, path] of [
  ["cases", api.listCases, "/api/v1/cases"],
  ["evidence", () => api.listEvidence(8), "/api/v1/cases/8/evidence"],
]) {
  test(name + " includes records after the first hundred", async () => {
    const fetch = mock.method(globalThis, "fetch", async url => {
      const request = new URL(url);
      assert.equal(request.pathname, path);
      const offset = Number(request.searchParams.get("offset"));
      return Response.json(Array.from({length: offset === 0 ? 100 : 1}, (_, i) => ({id: offset + i})));
    });
    const items = await list();
    assert.equal(items.length, 101);
    assert.equal(items[100].id, 100);
    assert.equal(fetch.mock.callCount(), 2);
  });
}

test("case, capture, note, DNS and verification actions use their API contracts", async () => {
  const calls = [];
  mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([new URL(url).pathname, init.method ?? "GET", init.body && JSON.parse(init.body)]);
    return Response.json({id: 1});
  });
  await api.health();
  await api.createCase({title: "One"});
  await api.getCase(1);
  await api.updateCase(1, {status: "paused"});
  await api.addNote(1, "Note", "Observation", null, "Researcher");
  await api.capture(1, "https://example.org/", null, null);
  await api.runDomainRecon(1, "example.org");
  await api.verifyEvidence(1);
  assert.deepEqual(calls, [
    ["/health/ready", "GET", undefined],
    ["/api/v1/cases", "POST", {title: "One"}],
    ["/api/v1/cases/1", "GET", undefined],
    ["/api/v1/cases/1", "PATCH", {status: "paused"}],
    ["/api/v1/cases/1/evidence", "POST", {title: "Note", summary: "Observation", source_url: null, collector: "Researcher", source_type: "manual"}],
    ["/api/v1/cases/1/evidence/capture", "POST", {source_url: "https://example.org/", title: null, collector: null}],
    ["/api/v1/cases/1/recon/domain", "POST", {domain: "example.org"}],
    ["/api/v1/evidence/1/verify", "GET", undefined],
  ]);
  assert.equal(new URL(api.artifactUrl(1)).pathname, "/api/v1/evidence/1/artifact");
});

test("validation errors are readable", async () => {
  mock.method(globalThis, "fetch", async () => Response.json({detail: [{msg: "Value error, invalid domain"}]}, {status: 422}));
  await assert.rejects(api.runDomainRecon(1, "invalid"), /invalid domain/);
});

test("workspace search sends a bounded local POST body, not a URL query", async () => {
  mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(new URL(url).pathname, "/api/v1/workspace/search");
    assert.equal(new URL(url).search, "");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), {query: "Harbour", scope: "evidence", limit: 20, offset: 40});
    return Response.json({cases: [], evidence: [], has_more: false});
  });
  assert.equal((await api.searchWorkspace("Harbour", "evidence", 20, 40)).has_more, false);
});
