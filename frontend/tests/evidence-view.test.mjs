import assert from "node:assert/strict";
import { test } from "node:test";
import { evidenceSummary, filterEvidence, buildBrief } from "../src/lib/evidence-view.ts";

const caseRecord = {id: 7, title: "Synthetic public research", status: "open", description: null};
const make = (id, overrides = {}) => ({
  id, case_id: 7, title: "Notice " + id, source_type: "manual", source_url: null,
  summary: null, artifact_path: null, content_sha256: null,
  created_at: "2026-12-21T10:00:00Z", collected_at: null, ...overrides,
});

test("evidence filtering and chronology use saved metadata with stable ties", () => {
  const first = make(1, {collected_at: "2026-12-19T10:00:00Z", summary: "Harbour notice"});
  const second = make(2, {source_type: "url", source_url: "https://example.org/harbour"});
  const third = make(3, {title: "Harbour study", source_type: "manual"});
  const rows = [third, second, first];
  assert.deepEqual(filterEvidence(rows, "HARBOUR", "all", "oldest").map(e => e.id), [1, 2, 3]);
  assert.deepEqual(filterEvidence(rows, "harbour", "url", "newest").map(e => e.id), [2]);
  assert.deepEqual(rows.map(e => e.id), [3, 2, 1]);
});

test("brief distinguishes hash metadata from integrity verification", () => {
  const rows = [make(2, {content_sha256: "a".repeat(64), artifact_path: "fixture.bin"}), make(1)];
  assert.deepEqual(evidenceSummary(rows), {total: 2, sources: 1, artifacts: 1, hashes: 1});
  const brief = buildBrief(caseRecord, rows, "2026-12-22T10:00:00Z");
  assert.ok(brief.indexOf("#1 | Notice 1") < brief.indexOf("#2 | Notice 2"));
  assert.match(brief, /A recorded hash is not a completed integrity check/);
});
