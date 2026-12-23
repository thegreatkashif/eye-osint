import { when, key, type Item } from "./types";
import { nearby, type Review } from "./triage";

export function ReviewTools({
  item,
  previous,
  state,
  save,
  rows,
  choose,
}: {
  item: Item;
  previous?: Review;
  state: string;
  save: (action: Review["action"], note: string, draft?: boolean) => void;
  rows: Item[];
  choose: (id: string) => void;
}) {
  const note = previous?.note || "";
  const related = nearby(item, rows);
  return (
    <div className="reviewTools">
      <label>
        Analyst review · {previous?.action || "New"}
        <textarea
          aria-label="Review note"
          placeholder="Add context for the next shift"
          value={note}
          onChange={(e) =>
            save(previous?.action || "New", e.target.value, true)
          }
          maxLength={800}
        />
      </label>
      <div className="choices">
        {(["Flagged", "Reviewed", "Reopened"] as const).map((state, i) => (
          <button
            key={state}
            disabled={
              (state === "Reopened" &&
                (!previous || previous.action === "New")) ||
              (!previous?.draft &&
                previous?.action === state &&
                previous.note === note.trim())
            }
            onClick={() => save(state, note.trim())}
          >
            {["Flag", "Mark reviewed", "Reopen"][i]}
          </button>
        ))}
      </div>
      <small>{state} · Notes autosave as you type.</small>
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

export function ShiftLog({
  cloud,
  log,
  state,
  clear,
}: {
  cloud: boolean;
  log: Review[];
  state: string;
  clear: () => void;
}) {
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
        {state}.{" "}
        {cloud
          ? "Notes and actions sync to this vault. Clearing the log affects all devices."
          : "Notes and actions stay in this browser profile. Anyone using it can read them."}{" "}
        Exported backups are plaintext.
      </p>
      <button onClick={download} disabled={!log.length}>
        Download shift log · {log.length}
      </button>
      {log.length > 0 && <button onClick={clear}>Clear saved log</button>}
      {!log.length && (
        <p>
          Select a report, add an optional note and choose Flag or Mark
          reviewed.
        </p>
      )}
      {log
        .slice()
        .reverse()
        .map(({ item, action, note, mode, status, at, replay, draft }, i) => (
          <article className="result" key={i}>
            <label>
              {action}
              {draft ? " · Note" : ""} · {when(at)}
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
