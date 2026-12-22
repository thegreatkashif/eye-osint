import { hosted, research } from "./public";
import { useState, useEffect } from "react";
import { when } from "./types";

type Result = {
  url: string;
  source: string;
  handle?: string;
  title?: string;
  status: string;
  observed: number;
  result?: string;
};
async function request(route: string, body: object | Blob) {
  if (hosted)
    return research(route, body as { handle?: string; sha1?: string });
  const r = await fetch("./api/" + route, {
    method: "POST",
    headers:
      body instanceof Blob
        ? { "Content-Type": "image/jpeg", "X-Eye-Consent": "web-match" }
        : { "Content-Type": "application/json" },
    body: body instanceof Blob ? body : JSON.stringify(body),
  });
  const json = await r.json();
  if (!r.ok)
    throw Error(
      typeof json.detail === "string" ? json.detail : "Invalid request",
    );
  return json as Result[];
}
function Results({ rows }: { rows: Result[] }) {
  return (
    <>
      {rows.map((r, i) => (
        <article className="result" key={i}>
          <label>
            {r.source} · {r.status}
          </label>{" "}
          {r.handle} {r.result} {r.title}
          {(!r.handle || r.result === "Public match") && (
            <p>
              <a href={r.url} target="_blank" rel="noreferrer">
                {r.url} ↗
              </a>
            </p>
          )}
          <time>{when(r.observed)}</time>
        </article>
      ))}
    </>
  );
}
export function Handles() {
  const [name, set] = useState(""),
    [rows, show] = useState<Result[]>([]),
    [message, note] = useState(""),
    [busy, wait] = useState(false);
  return (
    <>
      <p>
        One exact public handle on GitHub, GitLab, mastodon.social and Bluesky
        (.bsky.social by default). Same spelling does not establish the same
        owner. Runs online even in demo. One new query per minute.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          show([]);
          note("Checking public profiles…");
          try {
            show(
              await request("handles", {
                handle: name.trim().replace(/^@/, ""),
              }),
            );
            note("");
          } catch (e) {
            note(String(e));
          } finally {
            wait(false);
          }
        }}
      >
        <input
          aria-label="Public username"
          required
          maxLength={40}
          value={name}
          placeholder="@handle"
          onChange={(e) => set(e.target.value)}
        />
        <button disabled={busy}>Check accounts</button>
      </form>
      <p role="status">{message}</p>
      <Results rows={rows} />
    </>
  );
}
async function inspect(file: File, full: boolean) {
  if (
    file.size > 15000000 ||
    !["image/png", "image/webp", "image/jpeg"].includes(file.type)
  )
    throw Error("Use JPEG, WebP or PNG under 15 MB");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  canvas.width = 9;
  canvas.height = 8;
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const pixels = ctx.getImageData(0, 0, 9, 8).data;
  const lum = (i: number) =>
    pixels[i * 4] * 0.299 +
    pixels[i * 4 + 1] * 0.587 +
    pixels[i * 4 + 2] * 0.114;
  const bits = Array.from({ length: 64 }, (_, i) => {
    const j = i + Math.floor(i / 8);
    return lum(j) > lum(j + 1);
  });
  if (full) {
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close();
  const digest = await crypto.subtle.digest("SHA-1", await file.arrayBuffer());
  const sha1 = Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return { bits, sha1, canvas };
}
export function Images() {
  const [data, set] = useState<Awaited<ReturnType<typeof inspect>>>();
  const [rows, show] = useState<Result[]>([]),
    [message, note] = useState(""),
    [busy, wait] = useState(false),
    [vision, enable] = useState(false),
    [consent, allow] = useState(false);
  const [matches, list] = useState<
    { name: string; distance: number; exact: boolean }[]
  >([]);
  useEffect(() => {
    if (hosted) return;
    fetch("./api/index")
      .then((r) => r.json())
      .then((x) => enable(x.vision))
      .catch(() => enable(false));
  }, []);
  async function run(task: () => Promise<void>) {
    wait(true);
    note("Processing…");
    show([]);
    try {
      await task();
    } catch (e) {
      note(String(e));
    } finally {
      wait(false);
    }
  }
  async function online(route: string, body: object | Blob) {
    const hits = await request(route, body);
    show(hits);
    note(
      hits.length
        ? hits.length + " results"
        : "No results returned by this source.",
    );
  }
  return (
    <div>
      <p>
        Check image reuse. Only use files you have permission to process. No
        facial identification.
      </p>
      <label>
        Reference image
        <input
          type="file"
          disabled={busy}
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f)
              void run(async () => {
                set(undefined);
                allow(false);
                list([]);
                set(await inspect(f, true));
                note(
                  "Ready · image stays local until you choose an online search",
                );
              });
          }}
        />
      </label>
      {data && (
        <>
          <h3>Local reverse search</h3>
          <p>
            Select up to 100 comparison files. Ranked by differing
            brightness-gradient bits out of 64. Low values can also occur by
            chance.
          </p>
          <input
            aria-label="Comparison images"
            type="file"
            multiple
            disabled={busy}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              void run(async () => {
                const results = [];
                list([]);
                if (files.length > 100) throw Error("Choose at most 100 files");
                for (const f of files) {
                  const other = await inspect(f, false);
                  results.push({
                    name: f.name,
                    distance: data.bits.filter((b, i) => b !== other.bits[i])
                      .length,
                    exact: data.sha1 === other.sha1,
                  });
                }
                list(
                  results.sort(
                    (a, b) =>
                      Number(b.exact) - Number(a.exact) ||
                      a.distance - b.distance,
                  ),
                );
                note(results.length + " files compared");
              });
            }}
          />
          {matches.map((m, i) => (
            <div key={i}>
              {m.name} ·{" "}
              {m.exact ? "Matching digest" : m.distance + "/64 different"}
            </div>
          ))}
          <h3>Wikimedia Commons</h3>
          <p>
            Only the original file’s SHA-1 digest goes to Commons for an exact
            file search.
          </p>
          <button
            disabled={busy}
            onClick={() => run(() => online("commons", { sha1: data.sha1 }))}
          >
            Search Commons
          </button>
          <h3>Google Cloud Vision · Web Detection</h3>
          {vision ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => allow(e.target.checked)}
                />{" "}
                Send this image as a resized JPEG to Google. Charges may apply.
              </label>
              <button
                disabled={busy || !consent}
                onClick={() =>
                  run(async () => {
                    const blob = await new Promise<Blob | null>((done) =>
                      data.canvas.toBlob(done, "image/jpeg", 0.91),
                    );
                    if (blob) await online("web-image", blob);
                    allow(false);
                  })
                }
              >
                Find web pages and matching images
              </button>
            </>
          ) : (
            <p>
              Local edition only · configure VISION_KEY for matching pages and
              full or partial web matches.
            </p>
          )}
        </>
      )}
      <p role="status">{message}</p>
      <Results rows={rows} />
    </div>
  );
}
