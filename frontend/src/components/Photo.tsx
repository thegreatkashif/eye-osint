import Link from "next/link";
import { useState } from "react";
import { api, type WorkspaceSearchResult } from "@/lib/eye-api";

type Details = {
  title: string;
  dimensions: string;
  camera: string;
  digest: string;
};

async function inspect(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 15 * 1024 * 1024
  )
    throw new Error("Choose a JPEG, PNG or WebP up to 15 MB.");
  const bitmap = await createImageBitmap(file);
  const dimensions = bitmap.width + " × " + bitmap.height + " px";
  bitmap.close();
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const digest = Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const { parse } = await import("exifr");
  const tags = await parse(file, { pick: ["Make", "Model"], gps: false }).catch(
    () => null,
  );
  const camera =
    [tags?.Make, tags?.Model].filter((t) => typeof t === "string").join(" ") ||
    "Unavailable";
  return { title: file.name, dimensions, camera, digest };
}

export default function Photo() {
  const [data, setData] = useState<Details>();
  const [matches, setMatches] = useState<WorkspaceSearchResult>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load(file: File) {
    setBusy(true);
    setMatches(undefined);
    setData(undefined);
    setError("");
    try {
      setData(await inspect(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unreadable image");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <label className="drop">
        Choose an image to inspect
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file);
          }}
        />
      </label>
      <p className="fine">
        Local analysis only. JPEG, PNG or WebP up to 15 MB. No facial
        recognition or image upload.
      </p>
      {data && (
        <div className="stack">
          <strong>
            {data.title} · {data.dimensions}
          </strong>
          <span>Camera · {data.camera}</span>
          <code className="hash">SHA-256 · {data.digest}</code>
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                setMatches(
                  await api.searchWorkspace(data.digest, "evidence", 50),
                );
              } catch {
                setError("Workspace unavailable.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Search workspace for this digest
          </button>
          {matches &&
            (matches.evidence.length ? (
              matches.evidence.map((hit) => (
                <Link
                  key={hit.id}
                  href={"/cases/" + hit.case_id + "#evidence-" + hit.id}
                >
                  {hit.case_title} → {hit.title}
                </Link>
              ))
            ) : (
              <p>No matching evidence.</p>
            ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
