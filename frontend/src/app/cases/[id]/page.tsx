"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import EvidenceForm from "@/components/EvidenceForm";
import StatusBadge from "@/components/StatusBadge";
import { buildBrief, evidenceSummary, filterEvidence, type EvidenceOrder } from "@/lib/evidence-view";
import {
  api,
  errorMessage,
  formatDate,
  type Case,
  type CaseStatus,
  type Evidence,
  type VerifyResult,
} from "@/lib/eye-api";

export default function CaseDetail() {
  const params = useParams<{ id: string }>();
  const caseId = Number(params.id);

  const [item, setItem] = useState<Case | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [domain, setDomain] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");

  const [evidenceQuery, setEvidenceQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [order, setOrder] = useState<EvidenceOrder>("newest");
  const [checks, setChecks] = useState<Record<number, VerifyResult | string>>({});

  const load = useCallback(async () => {
    try {
      const [loadedCase, loadedEvidence] = await Promise.all([
        api.getCase(caseId),
        api.listEvidence(caseId),
      ]);
      setItem(loadedCase);
      setEvidence(loadedEvidence);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    if (!Number.isInteger(caseId) || caseId < 1) {
      setError("Invalid case number.");
      setLoading(false);
      return;
    }
    void load();
  }, [caseId, load]);

  useEffect(() => {
    if (loading || !evidence.length) return;
    const anchor = window.location.hash.slice(1);
    if (/^evidence-\d+$/.test(anchor)) document.getElementById(anchor)?.scrollIntoView({ block: "center" });
  }, [loading, evidence]);

  async function changeStatus(status: CaseStatus) {
    if (!item) return;
    try {
      setItem(await api.updateCase(item.id, { status }));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function runLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!domain.trim() || running) return;

    setRunning(true);
    setRunError("");

    try {
      const created = await api.runDomainRecon(caseId, domain.trim());
      setEvidence((previous) => [created, ...previous]);
      setDomain("");
    } catch (err) {
      setRunError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  }

  async function verify(evidenceId: number) {
    setChecks((previous) => ({ ...previous, [evidenceId]: "Checking…" }));
    try {
      const result = await api.verifyEvidence(evidenceId);
      setChecks((previous) => ({ ...previous, [evidenceId]: result }));
    } catch (err) {
      setChecks((previous) => ({ ...previous, [evidenceId]: errorMessage(err) }));
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="page">
        <Link href="/cases" className="link">
          ← All cases
        </Link>
        <p className="error">{error || "Case not found."}</p>
      </div>
    );
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      setItem(await api.updateCase(caseId, {
        title: String(data.get("title")).trim(),
        description: String(data.get("description")).trim() || null,
      }));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const sourceTypes = [...new Set(evidence.map(entry => entry.source_type))].sort();
  const visibleEvidence = filterEvidence(evidence, evidenceQuery, sourceFilter, order);
  const overview = evidenceSummary(evidence);

  function download(content: string, filename: string, type: string) {
    const blob = new Blob([content], { type });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function exportBrief() {
    if (item) download(buildBrief(item, evidence, new Date().toISOString()),
      "eye-brief-" + caseId + ".txt", "text/plain;charset=utf-8");
  }

  function exportReport() {
    const report = { exported_at: new Date().toISOString(), case: item, evidence };
    download(JSON.stringify(report, null, 2), "eye-case-" + caseId + ".json", "application/json");
  }

  return (
    <div className="page">
      <Link href="/cases" className="link">
        ← All cases
      </Link>

      <header className="page-head">
        <div className="row between">
          <h1>
            <span className="dim mono">#{item.id}</span> {item.title}
          </h1>
          <StatusBadge status={item.status} />
        </div>
        {item.description && <p style={{ whiteSpace: "pre-wrap" }}>{item.description}</p>}
        <div className="row">
          <label className="small dim" htmlFor="case-status">
            Status
          </label>
          <select
            id="case-status"
            className="input narrow"
            value={item.status}
            onChange={(event) => void changeStatus(event.target.value as CaseStatus)}
          >
            <option value="open">open</option>
            <option value="paused">paused</option>
            <option value="closed">closed</option>
          </select>
          <span className="dim small">Created {formatDate(item.created_at)}</span>
        </div>
        <details>
          <summary>Edit case details</summary>
          <form className="stack" onSubmit={saveDetails}>
            <label>Case title<input className="input" name="title" defaultValue={item.title} maxLength={160} required /></label>
            <label>Description<textarea className="input" name="description" defaultValue={item.description ?? ""} /></label>
            <button className="btn" type="submit">Save changes</button>
          </form>
        </details>
        <div className="row"><button className="btn" onClick={exportReport}>Download case report (JSON)</button>
          <button className="btn" onClick={exportBrief}>Download research brief (TXT)</button></div>
        <p className="fine">Exports contain your saved research. Check for sensitive information before sharing.</p>
        {error && <p className="error">{error}</p>}
      </header>

      <section className="card">
        <h2>Domain lookup</h2>
        <p className="muted">Query public DNS records and save them as evidence.</p>
        <form className="row" onSubmit={runLookup}>
          <input
            className="input grow"
            aria-label="Domain name"
            placeholder="example.com"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            disabled={running}
            autoComplete="off"
            spellCheck={false}
            maxLength={253}
          />
          <button className="btn primary" type="submit" disabled={running || !domain.trim()}>
            {running ? "Looking up…" : "Run lookup"}
          </button>
        </form>
        {runError && <p className="error">{runError}</p>}
      </section>

      <EvidenceForm caseId={caseId} onSave={record => setEvidence(previous => [record, ...previous])} />

      <section className="card">
        <div className="card-head">
          <h2>Evidence ({evidence.length})</h2>
        </div>

        <div className="evidence-overview">
          <span className="pill">{overview.total} records</span><span className="pill">{overview.sources} source categories</span>
          <span className="pill">{overview.artifacts} saved artifacts</span><span className="pill">{overview.hashes} with hash metadata</span>
        </div>
        <p className="fine">Hash metadata is not a completed integrity check. Review dates and original sources before drawing conclusions.</p>
        <div className="row">
          <input className="input grow" aria-label="Filter evidence" placeholder="Filter saved evidence"
            value={evidenceQuery} onChange={event => setEvidenceQuery(event.target.value)} />
          <select className="input" aria-label="Evidence source type" value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}>
            <option value="all">All sources</option>{sourceTypes.map(source => <option key={source} value={source}>{source}</option>)}
          </select>
          <select className="input" aria-label="Evidence chronology" value={order} onChange={event => setOrder(event.target.value as EvidenceOrder)}>
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
          </select>
        </div>
        <p className="small dim" role="status">Showing {visibleEvidence.length} of {evidence.length} evidence records</p>
        {evidence.length === 0 ? (
          <p className="muted">No evidence yet. Run a lookup above.</p>
        ) : visibleEvidence.length === 0 ? (
          <p className="muted">No evidence matches the current filters.</p>
        ) : (
          <ul className="evidence-list">
            {visibleEvidence.map((entry) => {
              const check = checks[entry.id];
              return (
                <li className="evidence" id={"evidence-" + entry.id} key={entry.id}>
                  <div className="row between">
                    <strong>{entry.title}</strong>
                    <span className="dim small">
                      {formatDate(entry.collected_at ?? entry.created_at)}
                    </span>
                  </div>
                  {entry.source_url && <p className="source-url">{entry.source_url}</p>}
                  {entry.summary && <p className="muted">{entry.summary}</p>}
                  <div className="meta">
                    <span>Source: {entry.source_type}</span>
                    {entry.collector && <span>Collector: {entry.collector}</span>}
                    {entry.size_bytes != null && <span>{entry.size_bytes} bytes</span>}
                  </div>
                  {entry.content_sha256 && (
                    <div className="hash mono" title={entry.content_sha256}>
                      SHA-256 {entry.content_sha256}
                    </div>
                  )}
                  {entry.artifact_path && entry.content_sha256 && (
                    <div className="row">
                      <a className="btn" href={api.artifactUrl(entry.id)}>Download artifact</a>
                      <button className="btn" onClick={() => void verify(entry.id)}>
                        Verify integrity
                      </button>
                      {typeof check === "string" && <span className="dim small">{check}</span>}
                      {check && typeof check !== "string" && (
                        <span className={check.verified ? "ok-text" : "error"}>
                          {check.verified
                            ? "✓ Verified — file matches its stored hash"
                            : "✗ MISMATCH — file differs from its stored hash"}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
