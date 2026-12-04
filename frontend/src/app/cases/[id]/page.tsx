"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import EvidenceForm from "@/components/EvidenceForm";
import StatusBadge from "@/components/StatusBadge";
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

  function exportReport() {
    const report = {
      exported_at: new Date().toISOString(), case: item, evidence,
      footer: { credit: "Made by thegreatkashif", url: "https://github.com/thegreatkashif" },
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "eye-case-" + caseId + ".json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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
        <div><button className="btn" onClick={exportReport}>Download case report (JSON)</button></div>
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

        {evidence.length === 0 ? (
          <p className="muted">No evidence yet. Run a lookup above.</p>
        ) : (
          <ul className="evidence-list">
            {evidence.map((entry) => {
              const check = checks[entry.id];
              return (
                <li className="evidence" key={entry.id}>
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
