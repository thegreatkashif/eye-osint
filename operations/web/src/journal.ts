import { openDB } from "idb";
import { useState, useRef, useEffect } from "react";
import { identity, type Review } from "./triage";

const store = "entries";
const database = async () =>
  openDB("eye-osint-operations-v1", 1, {
    upgrade(db) {
      db.createObjectStore(store, { autoIncrement: true });
    },
  });
const draftKey = (r: Review) => "draft:" + identity(r.item, r.mode);
export function merge(log: Review[], entry: Review) {
  return [
    ...log.filter((r) => !r.draft || draftKey(r) !== draftKey(entry)),
    entry,
  ];
}
export function useJournal() {
  const [log, set] = useState<Review[]>([]);
  const [state, status] = useState("Opening notes…");
  const pending = useRef(0);
  const db = useRef<ReturnType<typeof database> | null>(null);
  const session = "Storage unavailable · export before leaving";
  useEffect(() => {
    let active = true;
    const connection = (db.current = database());
    connection
      .then(async (d) => {
        const saved: Review[] = await d.getAll(store);
        if (active) {
          set((prev) =>
            prev.reduce(
              merge,
              saved.sort(
                (a, b) => a.at - b.at || Number(!!a.draft) - Number(!!b.draft),
              ),
            ),
          );
          if (!pending.current) status("Saved on this device");
        }
      })
      .catch(() => {
        if (active) status(session);
      });
    return () => {
      active = false;
      void connection.then((d) => d.close()).catch(() => {});
    };
  }, []);
  async function record(entry: Review) {
    set((log) => merge(log, entry));
    const revision = ++pending.current;
    status("Saving…");
    try {
      const connection = await db.current!;
      const tx = connection.transaction(store, "readwrite");
      const key = draftKey(entry);
      await Promise.all([
        tx.store.delete(key),
        entry.draft ? tx.store.put(entry, key) : tx.store.add(entry),
        tx.done,
      ]);
      if (revision === pending.current) status("Saved on this device");
    } catch {
      status(session);
    }
  }
  async function clear() {
    if (
      !confirm(
        "Delete all saved EYE shift notes and actions on this device, including demo entries?",
      )
    )
      return;
    try {
      await (await db.current!).clear(store);
      set([]);
      status("Saved on this device");
    } catch {
      status("Could not clear saved notes");
    }
  }
  return { log, record, state, clear };
}
