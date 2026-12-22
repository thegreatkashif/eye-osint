"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import StatusBadge from "@/components/StatusBadge";
import { api, errorMessage, formatDate, type WorkspaceScope, type WorkspaceSearchResult } from "@/lib/eye-api";

const PAGE_SIZE = 20;

export default function SearchWorkspace() {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<WorkspaceScope>("all");
  const [submitted, setSubmitted] = useState<{ query: string; scope: WorkspaceScope; offset: number } | null>(null);
  const [result, setResult] = useState<WorkspaceSearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search(value: string, kind: WorkspaceScope, offset = 0) {
    if (busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    setSubmitted({ query: value, scope: kind, offset });
    try {
      setResult(await api.searchWorkspace(value, kind, PAGE_SIZE, offset));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.trim().length >= 2) void search(query.trim(), scope);
  }

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">EYE / INTELLIGENCE LIBRARY</span>
        <h1>Workspace search</h1>
        <p>Find titles, notes and source references you have already saved. Search stays in your local database; it does not query the internet.</p>
      </header>
      <section className="card hero-card">
        <form className="stack" onSubmit={submit}>
          <label htmlFor="workspace-query">Search saved research</label>
          <div className="row">
            <input id="workspace-query" className="input grow" value={query}
              onChange={(event) => setQuery(event.target.value)} disabled={busy}
              placeholder="Project, domain or evidence keyword" maxLength={120}
              minLength={2} required autoComplete="off" />
            <select className="input" aria-label="Search scope" value={scope}
              disabled={busy} onChange={(event) => setScope(event.target.value as WorkspaceScope)}>
              <option value="all">All records</option>
              <option value="cases">Cases only</option>
              <option value="evidence">Evidence only</option>
            </select>
            <button type="submit" className="btn primary" disabled={busy || query.trim().length < 2}>
              {busy ? "Searching…" : "Search workspace"}
            </button>
          </div>
        </form>
        <p className="fine">Literal keyword matching, not identity matching or a web-wide people search. Do not store or share unauthorized personal information.</p>
      </section>
      <div aria-live="polite" role="status">
        {busy && <p className="muted">Searching the local index…</p>}
        {error && <p className="error">Search failed: {error}</p>}
        {!busy && !submitted && <p className="muted">Enter at least two characters to begin.</p>}
        {result && submitted && <p className="muted">Results for “{submitted.query}” · Page {Math.floor(submitted.offset / PAGE_SIZE) + 1}</p>}
      </div>

      {result && submitted && <>
        {submitted.scope !== "evidence" && <section className="card">
          <h2>Cases <span className="dim small">({result.cases.length} on this page)</span></h2>
          {result.cases.length ? <ul className="list">{result.cases.map((item) =>
            <li key={item.id}><Link href={"/cases/" + item.id} className="list-row">
              <span className="mono dim">#{item.id}</span>
              <strong className="grow">{item.title}</strong>
              <StatusBadge status={item.status} />
              <span className="small dim">{formatDate(item.created_at)}</span>
            </Link></li>
          )}</ul> : <p className="muted">No matching cases on this page.</p>}
        </section>}
        {submitted.scope !== "cases" && <section className="card">
          <h2>Evidence <span className="dim small">({result.evidence.length} on this page)</span></h2>
          {result.evidence.length ? <ul className="evidence-list">{result.evidence.map((item) =>
            <li key={item.id} className="evidence">
              <div className="row between"><strong>{item.title}</strong><span className="pill">{item.source_type}</span></div>
              <p className="muted small">Case #{item.case_id} · {item.case_title} · {formatDate(item.collected_at ?? item.created_at)}</p>
              <Link className="link" href={"/cases/" + item.case_id + "#evidence-" + item.id}>Open evidence →</Link>
            </li>
          )}</ul> : <p className="muted">No matching evidence on this page.</p>}
        </section>}
        <div className="row between">
          <button className="btn" disabled={busy || submitted.offset === 0}
            onClick={() => void search(submitted.query, submitted.scope, Math.max(0, submitted.offset - PAGE_SIZE))}>Previous page</button>
          <button className="btn" disabled={busy || !result.has_more || submitted.offset >= 10000}
            onClick={() => void search(submitted.query, submitted.scope, submitted.offset + PAGE_SIZE)}>Next page</button>
        </div>
      </>}
    </div>
  );
}
