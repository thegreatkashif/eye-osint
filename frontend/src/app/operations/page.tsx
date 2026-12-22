"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorMessage, type Case } from "@/lib/eye-api";

type Citation = { title: string; url: string; summary: string };

export default function Operations() {
  const tool = useSearchParams().get("tool");
  const anchor = tool === "images" || tool === "username" ? "#" + tool : "";
  const frame = useRef<HTMLIFrameElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [record, review] = useState<Citation>();
  const [cases, list] = useState<Case[]>([]);
  const [destination, choose] = useState(0);
  const [failure, fail] = useState("");
  const [saving, busy] = useState(false);
  const [saved, done] = useState("");
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/console/api/index", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((result) => setAvailable(!!result?.sources))
      .catch(() => {
        if (!controller.signal.aborted) setAvailable(false);
      });
    function receive(event: MessageEvent) {
      if (
        event.origin !== location.origin ||
        event.source !== frame.current?.contentWindow ||
        event.data?.type !== "eye-citation" ||
        dialog.current?.open
      )
        return;
      const item = event.data.item;
      if (
        !item ||
        typeof item.title !== "string" ||
        typeof item.summary !== "string" ||
        typeof item.url !== "string" ||
        !/^https?:\/\//i.test(item.url)
      )
        return;
      review(item);
      fail("");
      done("");
      choose(0);
      dialog.current?.showModal();
      api
        .listCases()
        .then(list)
        .catch((e) => fail(errorMessage(e)));
    }
    window.addEventListener("message", receive);
    return () => {
      controller.abort();
      window.removeEventListener("message", receive);
    };
  }, []);
  async function save() {
    if (!record || saving) return;
    busy(true);
    fail("");
    try {
      let id = destination;
      if (!id) {
        const created = await api.createCase({
          title: record.title.slice(0, 160),
        });
        id = created.id;
        list((prev) => [created, ...prev]);
        choose(id);
      }
      const item = await api.addNote(
        id,
        record.title.slice(0, 200),
        record.summary.slice(0, 10000),
        record.url,
        "EYE OSINT Operations",
      );
      done("/cases/" + id + "#evidence-" + item.id);
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      busy(false);
    }
  }
  return (
    <>
      {available ? (
        <iframe
          key={anchor}
          ref={frame}
          className="ops-frame"
          title="EYE OSINT Operations"
          src={"/console/index.html" + anchor}
        />
      ) : (
        <section className="page">
          <h1>Operations</h1>
          <p>
            {available === false
              ? "Operations is offline. Start the integrated stack with docker compose up or bash run-local.sh."
              : "Connecting to the operations service…"}
          </p>
          <Link href="/">Return to Discover</Link>
        </section>
      )}
      <dialog
        ref={dialog}
        className="ops-dialog"
        onCancel={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <div className="stack">
          <span className="eyebrow">EYE OSINT / SOURCE REFERENCE</span>
          <h2>{record?.title}</h2>
          <pre>{record?.summary}</pre>
          <a href={record?.url} target="_blank" rel="noreferrer">
            Review original source ↗
          </a>
          {saved ? (
            <Link
              className="btn primary"
              href={saved}
              onClick={() => dialog.current?.close()}
            >
              Open saved evidence →
            </Link>
          ) : (
            <>
              <label>
                Destination case
                <select
                  className="input"
                  value={destination}
                  onChange={(e) => choose(Number(e.target.value))}
                  disabled={saving}
                >
                  <option value={0}>Create a new case</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.id} · {c.title}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn primary" disabled={saving} onClick={save}>
                {saving ? "Saving…" : "Save reference"}
              </button>
            </>
          )}
          {failure && <p role="alert">{failure}</p>}
          <button
            className="btn"
            disabled={saving}
            onClick={() => dialog.current?.close()}
          >
            Back to operations
          </button>
        </div>
      </dialog>
    </>
  );
}
