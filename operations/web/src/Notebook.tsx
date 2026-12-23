import { useState } from "react";
import type { useWorkspace } from "./Cloud";
import { key, when, type Item } from "./types";

export type Citation = Item & { status: string };
export function Notebook({
  workspace: w,
  items,
  change,
}: {
  workspace: ReturnType<typeof useWorkspace>;
  items: Citation[];
  change: (items: Citation[]) => void;
}) {
  const [name, write] = useState("");
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(items, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "eye-citations.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <p>
        {w.cloud
          ? w.status + " · Encrypted cloud notebook. Downloads are plaintext."
          : "Guest cases stay in this tab. Sign in and import device data to keep them."}
      </p>
      <div className="caseRow">
        <select
          aria-label="Active case"
          value={w.selected.id}
          onChange={(e) => w.pick(e.target.value)}
        >
          {w.cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.items.length}
            </option>
          ))}
        </select>
        {w.cases.length > 1 && <button onClick={w.remove}>Delete case</button>}
      </div>
      <form
        className="caseRow"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            w.add(name.trim());
            write("");
          }
        }}
      >
        <input
          aria-label="Case name"
          placeholder="New case name"
          value={name}
          maxLength={80}
          onChange={(e) => write(e.target.value)}
        />
        <button disabled={!name.trim()}>Create case</button>
      </form>
      <button disabled={!items.length} onClick={download}>
        Download case · {items.length}
      </button>
      {items.map((r, i) => (
        <article key={key(r) + ":" + i} className="result">
          <label>
            {r.source} · {r.status}
          </label>
          <p>
            <a href={r.url} target="_blank" rel="noreferrer">
              {r.title} ↗
            </a>
          </p>
          {r.detail}
          <p>
            Observed {when(r.observed)}
            <br />
            Fetched {when(r.fetched)}
          </p>
          <button
            onClick={() => change(items.filter((_, index) => index !== i))}
          >
            Remove reference
          </button>
        </article>
      ))}
    </>
  );
}
