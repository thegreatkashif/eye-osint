import type { Case, Evidence } from "./eye-api";

export type EvidenceOrder = "newest" | "oldest";

function evidenceTime(entry: Evidence): number {
  const collected = entry.collected_at ? Date.parse(entry.collected_at) : NaN;
  const created = Date.parse(entry.created_at);
  return Number.isFinite(collected) ? collected : Number.isFinite(created) ? created : 0;
}

export function filterEvidence(
  records: Evidence[], query: string, source: string, order: EvidenceOrder,
): Evidence[] {
  const needle = query.trim().toLowerCase();
  return records.filter(entry => {
    if (source !== "all" && entry.source_type !== source) return false;
    return !needle || [entry.title, entry.summary, entry.source_url, entry.collector, entry.content_sha256]
      .some(value => value?.toLowerCase().includes(needle));
  }).sort((left, right) => {
    const byTime = evidenceTime(left) - evidenceTime(right);
    const byId = left.id - right.id;
    return (byTime || byId) * (order === "oldest" ? 1 : -1);
  });
}

export function evidenceSummary(records: Evidence[]) {
  return {
    total: records.length,
    sources: new Set(records.map(record => record.source_type)).size,
    artifacts: records.filter(record => record.artifact_path != null).length,
    hashes: records.filter(record => record.content_sha256 != null).length,
  };
}

export function buildBrief(item: Case, records: Evidence[], exportedAt: string): string {
  const summary = evidenceSummary(records);
  const lines = [
    "EYE / RESEARCH BRIEF",
    "Case #" + item.id + ": " + item.title,
    "Status: " + item.status,
    "Exported (UTC): " + exportedAt,
    "",
    item.description ?? "No case description recorded.",
    "",
    "EVIDENCE SUMMARY",
    "Records: " + summary.total,
    "Source categories: " + summary.sources,
    "Saved artifacts: " + summary.artifacts,
    "Records with SHA-256 metadata: " + summary.hashes,
    "",
    "EVIDENCE CHRONOLOGY (EARLIEST FIRST)",
  ];
  for (const entry of filterEvidence(records, "", "all", "oldest")) {
    lines.push(
      "",
      "#" + entry.id + " | " + entry.title,
      "Time: " + (entry.collected_at ?? entry.created_at) + (entry.collected_at ? " (collected)" : " (recorded)"),
      "Source category: " + entry.source_type,
      "Source reference: " + (entry.source_url ?? "Not entered"),
      "SHA-256 metadata: " + (entry.content_sha256 ?? "Not recorded"),
      entry.summary ? "Notes: " + entry.summary : "Notes: None",
    );
  }
  lines.push(
    "",
    "LIMITATIONS",
    "This report describes saved research records. It does not establish the truth of a claim, a person's identity, or an artifact's current integrity.",
    "A recorded hash is not a completed integrity check. Independently verify claims and compare saved artifacts with their recorded hashes before relying on them.",
    "Review and redact sensitive information before sharing this file.",
  );
  return lines.join("\n") + "\n";
}
