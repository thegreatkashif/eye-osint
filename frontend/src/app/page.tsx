"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import StatusBadge from "@/components/StatusBadge";
import { api, errorMessage, formatDate, type Case } from "@/lib/eye-api";

export default function Dashboard() {
  const router = useRouter();
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [failedCase, setFailedCase] = useState<number | null>(null);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    let cancelled = false;

    api
      .listCases()
      .then((data) => {
        if (!cancelled) setCases(data);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function startInvestigation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = domain.trim();
    if (!value || busy) return;

    setBusy(true);
    setFormError("");
    setFailedCase(null);

    try {
      const created = await api.createCase({
        title: `Domain: ${value.toLowerCase()}`.slice(0, 160),
        description: `Investigation started from the dashboard for ${value}.`,
      });
      try {
        await api.runDomainRecon(created.id, value);
      } catch (error) {
        // Keep the case, but tell the user why the lookup did not run.
        setFormError(`Case created, but the lookup failed: ${errorMessage(error)}`);
        setFailedCase(created.id);
        setBusy(false);
        return;
      }
      router.push(`/cases/${created.id}`);
    } catch (error) {
      setFormError(errorMessage(error));
      setBusy(false);
    }
  }

  const count = (status: Case["status"]) =>
    cases.filter((item) => item.status === status).length;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Dashboard</h1>
        <p>Start an investigation, or pick up where you left off.</p>
      </header>

      <section className="workspace-banner">
        <div>
          <span className="eyebrow">LOCAL RESEARCH WORKSPACE</span>
          <h2>Find the evidence that matters.</h2>
          <p className="muted">Search saved cases and evidence together. Review original sources, not inferred identities.</p>
        </div>
        <Link className="btn primary" href="/search">Open workspace search →</Link>
      </section>

      <section className="card hero-card">
        <h2>Investigate a domain</h2>
        <p className="muted">
          Enter a domain. EYE creates a case, looks up its public DNS records
          and saves them as verifiable evidence.
        </p>
        <form className="row" onSubmit={startInvestigation}>
          <input
            className="input grow"
            aria-label="Domain name"
            placeholder="example.com"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            maxLength={253}
          />
          <button className="btn primary" type="submit" disabled={busy || !domain.trim()}>
            {busy ? "Working…" : "Start investigation"}
          </button>
        </form>
        {formError && <p role="alert" className="error">{formError} {failedCase && <Link className="link" href={`/cases/${failedCase}`}>Open case #{failedCase}</Link>}</p>}
        <p className="fine">
          Public sources only. Do not use EYE to access systems or data you are
          not authorized to.
        </p>
      </section>

      <section className="stats">
        <div className="stat">
          <span className="stat-num">{cases.length}</span>
          <span className="stat-label">Total cases</span>
        </div>
        <div className="stat">
          <span className="stat-num">{count("open")}</span>
          <span className="stat-label">Open</span>
        </div>
        <div className="stat">
          <span className="stat-num">{count("paused")}</span>
          <span className="stat-label">Paused</span>
        </div>
        <div className="stat">
          <span className="stat-num">{count("closed")}</span>
          <span className="stat-label">Closed</span>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Recent cases</h2>
          <Link href="/cases" className="link">
            View all →
          </Link>
        </div>

        {loading ? (
          <p className="muted">Loading…</p>
        ) : loadError ? (
          <p className="error">{loadError}</p>
        ) : cases.length === 0 ? (
          <p className="muted">No cases yet. Start one above.</p>
        ) : (
          <ul className="list">
            {cases.slice(0, 5).map((item) => (
              <li key={item.id}>
                <Link href={`/cases/${item.id}`} className="list-row">
                  <span className="mono dim">#{item.id}</span>
                  <span className="grow ellipsis">{item.title}</span>
                  <StatusBadge status={item.status} />
                  <span className="dim small">{formatDate(item.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
