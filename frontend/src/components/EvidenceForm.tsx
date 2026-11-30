"use client";

import { useState, type FormEvent } from "react";
import { api, errorMessage, type Evidence } from "@/lib/eye-api";

export default function EvidenceForm({ caseId, onSave }: {
  caseId: number;
  onSave: (record: Evidence) => void;
}) {
  const [mode, setMode] = useState("note");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    setBusy(true);
    setMessage("");
    try {
      const record = mode === "note"
        ? await api.addNote(caseId, field("title"), field("summary"), field("url") || null, field("collector") || null)
        : await api.capture(caseId, field("url"), field("title") || null, field("collector") || null);
      onSave(record);
      form.reset();
      setMessage("Saved to case evidence.");
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Add evidence</h2>
      <label>Collection method{" "}
        <select value={mode} disabled={busy} className="input" onChange={event => {
          setMode(event.target.value);
          setMessage("");
        }}>
          <option value="note">Manual note</option>
          <option value="capture">Capture public URL</option>
        </select>
      </label>
      <form onSubmit={save} key={mode}>
        <fieldset className="stack" disabled={busy}>
          <label>Evidence title{mode === "capture" && " (optional)"}<input className="input" name="title" maxLength={200} required={mode === "note"} /></label>
          <label>Source URL{mode === "note" && " (optional)"}<input className="input" name="url" type="url" required={mode === "capture"} placeholder="https://example.org/report" /></label>
          <label>Collector (optional)<input className="input" name="collector" maxLength={120} /></label>
          {mode === "note" && <label>Notes<textarea className="input" name="summary" maxLength={10000} rows={3} /></label>}
          <button className="btn primary" type="submit">{busy ? "Saving…" : mode === "note" ? "Save note" : "Capture URL"}</button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
