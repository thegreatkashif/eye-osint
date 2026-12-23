import { useState } from "react";
import { when, key, type Item } from "./types";
import { nearby, type Review } from "./triage";

export function ReviewTools({
  item,
  previous,
  save,
  rows,
  choose,
}: {
  item: Item;
  previous?: Review;
  save: (action: Review["action"], note: string) => void;
  rows: Item[];
  choose: (id: string) => void;
}) {
  const [note, write] = useState(previous?.note || "");
  const related = nearby(item, rows);
  return (
    <div className="reviewTools">
      <label>
        Analyst review · {previous?.action || "New"}
        <textarea
          aria-label="Review note"
          placeholder="Add context for the next shift"
          value={note}
          onChange={(e) => write(e.target.value)}
          maxLength={800}
        />
      </label>
      <div className="choices">
        {(["Flagged", "Reviewed", "Reopened"] as const).map((state, i) => (
          <button
            key={state}
            disabled={
              (state === "Reopened" && !previous) ||
              (previous?.action === state && previous.note === note.trim())
            }
            onClick={() => save(state, note.trim())}
          >
            {["Flag", "Mark reviewed", "Reopen"][i]}
          </button>
        ))}
      </div>
      <small>Choose an action to log your note for this tab.</small>
      {related.length > 0 && (
        <>
          <h2>Nearby reports</h2>
          <p>
            Other sources within 100 km and six hours. Proximity alone does not
            confirm a connection.
          </p>
          {related.map(({ r, km }) => (
            <button
              className="event"
              key={key(r)}
              onClick={() => choose(key(r))}
            >
              <span>
                {r.source} · {Math.round(km)} km
              </span>
              <b>{r.title}</b>
              <time>{when(r.observed)}</time>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

export function ShiftLog({ log }: { log: Review[] }) {
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              schema: "eye-shift-1",
              timeUnit: "UTC epoch seconds",
              entries: log,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    link.download = "eye-shift-" + log.at(-1)?.at + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }
  return (
    <>
      <p>
        Actions and source references from this tab, newest first. Download
        before refreshing. Review decisions are personal annotations and do not
        verify reports.
      </p>
      <button onClick={download} disabled={!log.length}>
        Download shift log · {log.length}
      </button>
      {!log.length && (
        <p>
          Select a report, add an optional note and choose Flag or Mark
          reviewed.
        </p>
      )}
      {log
        .slice()
        .reverse()
        .map(({ item, action, note, mode, status, at, replay }, i) => (
          <article className="result" key={i}>
            <label>
              {action} · {when(at)}
            </label>
            <h3>
              <a href={item.url} target="_blank" rel="noreferrer">
                {item.title} ↗
              </a>
            </h3>
            <p>
              {item.source} · {mode === "demo" ? "DEMO" : status}{" "}
              {replay ? "· Replay " + when(replay) : ""}
              <br />
              Observed {when(item.observed)}
              <br />
              Fetched {when(item.fetched)}
            </p>
            {note && <div style={{ whiteSpace: "pre-wrap" }}>{note}</div>}
          </article>
        ))}
    </>
  );
}
