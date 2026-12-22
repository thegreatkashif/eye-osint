import { hosted } from "./public";
import { useMemo, useState } from "react";
import { key, when, type Item, type Frame } from "./types";
import { daily, type Fence } from "./analysis";
export function FenceEditor({
  value,
  save,
}: {
  value?: Fence;
  save: (f?: Fence) => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        save({
          lat: Number(d.get("lat")),
          lon: Number(d.get("lon")),
          radius: Number(d.get("radius")),
        });
      }}
    >
      <p>
        Highlight earthquakes, GDACS bulletins and thermal detections inside a
        circle. Audio applies to new observations while the live view is open.
        Emergency squawk reports are shown regardless of this fence.
      </p>
      {(["lat", "lon", "radius"] as const).map((k, i) => (
        <label key={k}>
          {["Latitude", "Longitude", "Radius in km"][i]}
          <input
            type="number"
            step="any"
            min={[-90, -180, 1][i]}
            max={[90, 180, 3000][i]}
            name={k}
            required
            defaultValue={value?.[k]}
          />
        </label>
      ))}
      <button>Set alert area</button>
      <button type="button" onClick={() => save()}>
        Clear area
      </button>
    </form>
  );
}
export function Brief({
  rows,
  clock,
  frames,
}: {
  rows: Item[];
  clock: number;
  frames: Record<string, Frame>;
}) {
  const items = useMemo(() => daily(rows, clock), [rows, clock]);
  const [label, set] = useState("Rank by source priority");
  const [order, rank] = useState<string[]>([]);
  const sorted = items
    .slice()
    .sort(
      (a, b) =>
        (order.indexOf(key(a)) + 1 || 100) - (order.indexOf(key(b)) + 1 || 100),
    );
  return (
    <>
      <p>
        24 hours ending {when(clock)} · visible feeds only. Up to three per
        source by priority, then recency. Reports may be unconfirmed.
      </p>
      {items.length > 0 && (
        <>
          <button
            onClick={() => {
              const text = sorted
                .map((r) =>
                  [
                    r.title,
                    r.detail,
                    r.source + " · " + frames[r.source].status,
                    "Observed " + when(r.observed),
                    "Fetched " + when(r.fetched),
                    r.url,
                  ].join("\n"),
                )
                .join("\n\n");
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob(
                  ["EYE · 24 hours ending " + when(clock) + "\n\n" + text],
                  { type: "text/plain" },
                ),
              );
              link.download = "eye-brief-" + clock + ".txt";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }}
          >
            Download sourced brief
          </button>
          <button
            hidden={hosted}
            onClick={async () => {
              set("Ranking…");
              try {
                const r = await fetch("./api/prioritize", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ titles: items.map((r) => r.title) }),
                });
                if (!r.ok) throw Error();
                rank((await r.json()).map((i: number) => key(items[i])));
                set("Local model ranking");
              } catch {
                rank([]);
                set("Local model unavailable · default ranking");
              }
            }}
          >
            Reorder using local Ollama
          </button>
          <small>{label}</small>
        </>
      )}
      {!items.length && <p>No observations for this window.</p>}
      {sorted.map((r) => (
        <article className="result" key={key(r)}>
          <a href={r.url} rel="noreferrer" target="_blank">
            {r.title} ↗
          </a>
          <p>{r.detail}</p>
          <time>
            {r.source} / {frames[r.source].status} · observed {when(r.observed)}{" "}
            · fetched {when(r.fetched)}
          </time>
        </article>
      ))}
    </>
  );
}
