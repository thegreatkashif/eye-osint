import { key, when, type Item } from "./types";

export type Citation = Item & { status: string };
export function Notebook({
  items,
  change,
}: {
  items: Citation[];
  change: (items: Citation[]) => void;
}) {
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
        This case stays in this tab until reload. Download your references
        before leaving. The full local edition supports persistent cases.
      </p>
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
