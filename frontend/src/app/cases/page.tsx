"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import StatusBadge from "@/components/StatusBadge";
import {
  api,
  errorMessage,
  formatDate,
  type Case,
  type CaseStatus,
} from "@/lib/eye-api";

const FILTERS: ("all" | CaseStatus)[] = ["all", "open", "paused", "closed"];

export default function CasesPage() {
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | CaseStatus>("all");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  useEffect(() => {
    let cancelled = false;

    api
      .listCases()
      .then((data) => {
        if (!cancelled) setCases(data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function createCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || creating) return;

    setCreating(true);
    setCreateError("");

    try {
      const created = await api.createCase({
        title: title.trim(),
        description: description.trim() || null,
      });
      setCases((previous) => [created, ...previous]);
      setQuery("");
      setFilter("all");
      setTitle("");
      setDescription("");
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  const needle = query.trim().toLowerCase();
  const visible = (
    filter === "all" ? cases : cases.filter((item) => item.status === filter)
  ).filter(item => [`#${item.id}`, item.title, item.description]
    .some(value => value?.toLowerCase().includes(needle)));

  return (
    <div className="page">
      <header className="page-head">
        <h1>Cases</h1>
        <p>Every investigation in one place.</p>
      </header>

      <section className="card">
        <h2>New case</h2>
        <form className="stack" onSubmit={createCase}>
          <input
            className="input"
            placeholder="Case title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            disabled={creating}
          />
          <textarea
            className="input"
            placeholder="Description (optional)"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            disabled={creating}
          />
          <div className="row">
            <button className="btn primary" type="submit" disabled={loading || creating || !title.trim()}>
              {creating ? "Creating…" : "Create case"}
            </button>
            {createError && <span className="error">{createError}</span>}
          </div>
        </form>
      </section>

      <section className="card">
        <input className="input search" type="search" id="case-search"
          aria-label="Search cases" placeholder="Search by case number, title or description"
          value={query} onChange={event => setQuery(event.target.value)} />
        <div className="tabs" role="tablist">
          {FILTERS.map((name) => (
            <button
              key={name}
              role="tab"
              aria-selected={filter === name}
              className={filter === name ? "tab active" : "tab"}
              onClick={() => setFilter(name)}
            >
              {name}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="muted">Loading…</p>
        ) : error ? (
          <p className="error">{error}</p>
        ) : visible.length === 0 ? (
          <p className="muted">No cases here.</p>
        ) : (
          <ul className="list">
            {visible.map((item) => (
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
