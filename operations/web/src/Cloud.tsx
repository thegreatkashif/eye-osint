import { useEffect, useState, useRef } from "react";
import { Cloud, CloudOff, KeyRound } from "lucide-react";
import {
  credentials,
  transfer,
  generate,
  Conflict,
  emptyFile,
  type FileData,
  type Case,
} from "./vault";
import { merge, useJournal } from "./journal";
import type { Review } from "./triage";
import type { Citation } from "./Notebook";

type Session = {
  auth: Awaited<ReturnType<typeof credentials>>;
  etag: string;
  file: FileData;
  dirty: boolean;
  busy: boolean;
  conflict: boolean;
};
function backup(file: FileData) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
  );
  a.download = "eye-backup-" + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function useWorkspace() {
  const local = useJournal();
  const [guest, setGuest] = useState(emptyFile);
  const [active, pick] = useState("inbox");
  const session = useRef<Session | null>(null);
  const [status, report] = useState("");
  const [, render] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const current = session.current;
  const file = current?.file || { ...guest, log: local.log };
  const selected = file.cases.find((c) => c.id === active) || file.cases[0];
  const cloud = !!current;
  function signal(message: string) {
    report(message);
    render((v) => v + 1);
  }
  function schedule() {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void sync(), 800);
  }
  async function sync(reload = false) {
    const s = session.current;
    if (!s || s.busy || (s.conflict && !reload)) return;
    if (
      reload &&
      !confirm(
        "Discard unsynced edits in this tab and load the latest cloud copy? Download a backup first.",
      )
    )
      return;
    s.busy = true;
    const initial = s.file;
    const writing = s.dirty && !reload;
    if (writing || reload) signal("Syncing…");
    try {
      const reply = await transfer(
        s.auth,
        reload ? "" : s.etag,
        writing ? initial : undefined,
      );
      if (session.current !== s) return;
      if (reply) {
        if (!writing && s.file !== initial) throw new Conflict();
        s.etag = reply.etag;
        s.file = writing ? s.file : reply.file;
        s.dirty = writing && s.file !== initial;
        s.conflict = false;
      }
      signal(s.dirty ? "Saving…" : "Synced");
      if (s.dirty) schedule();
    } catch (e) {
      if (session.current !== s) return;
      if (e instanceof Conflict) s.conflict = true;
      signal(
        s.conflict
          ? "Sync conflict"
          : e instanceof Error && e.message.startsWith("Vault full")
            ? "Vault full"
            : s.dirty
              ? "Unsynced"
              : "Check connection",
      );
    } finally {
      s.busy = false;
    }
  }
  useEffect(() => {
    if (!cloud) return;
    const check = () => {
      if (!document.hidden) void sync();
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (session.current?.dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const interval = setInterval(check, 60000);
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(interval);
      clearTimeout(timer.current);
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("beforeunload", warn);
    };
  }, [cloud]);
  function edit(file: FileData) {
    const s = session.current;
    if (!s) {
      setGuest({ ...file, log: [] });
      return;
    }
    s.file = file;
    s.dirty = true;
    signal(s.conflict ? "Sync conflict" : "Saving…");
    if (!s.conflict) schedule();
  }
  function record(r: Review) {
    if (!session.current) return local.record(r);
    const f = session.current.file;
    edit({ ...f, log: merge(f.log, r) });
  }
  function clear() {
    if (!cloud) return local.clear();
    if (
      confirm(
        "Clear all shift notes and actions from this cloud vault on every device?",
      )
    )
      edit({ ...file, log: [] });
  }
  function setItems(items: Citation[]) {
    edit({
      ...file,
      cases: file.cases.map((c) =>
        c.id === selected.id ? { ...c, items } : c,
      ),
    });
  }
  function add(name: string) {
    const c: Case = { id: crypto.randomUUID(), name, items: [] };
    edit({ ...file, cases: [...file.cases, c] });
    pick(c.id);
  }
  function remove() {
    if (
      file.cases.length < 2 ||
      !confirm(
        "Delete this case and its references" +
          (cloud ? " from the cloud vault" : "") +
          "?",
      )
    )
      return;
    const cases = file.cases.filter((c) => c.id !== selected.id);
    edit({ ...file, cases });
    pick(cases[0].id);
  }
  async function login(
    code: string,
    create: boolean,
    include: boolean,
    canceled: AbortSignal,
  ) {
    const auth = await credentials(code.trim());
    const start = include ? { ...guest, log: local.log } : emptyFile();
    const result = await transfer(auth, "", create ? start : undefined);
    if (canceled.aborted) return;
    if (!result) throw Error("Could not open vault");
    session.current = {
      auth,
      ...result,
      dirty: false,
      conflict: false,
      busy: false,
    };
    pick(result.file.cases[0].id);
    signal("Synced");
  }
  function logout() {
    if (
      session.current?.dirty &&
      !confirm("Discard unsynced changes and sign out?")
    )
      return;
    session.current = null;
    pick("inbox");
    signal("");
  }
  const available =
    local.log.length + guest.cases.reduce((n, c) => n + c.items.length, 0);
  function copy() {
    if (
      !confirm(
        "Copy this device's guest notes and case references into the cloud vault? Device copies will remain.",
      )
    )
      return;
    const seen = new Set(file.log.map((r) => JSON.stringify(r)));
    const log = [
      ...file.log,
      ...local.log.filter((r) => !seen.has(JSON.stringify(r))),
    ].sort((a, b) => a.at - b.at);
    const cases = guest.cases
      .filter((c) => c.items.length > 0)
      .map((c) => ({
        ...c,
        id: crypto.randomUUID(),
        name: c.name + " · imported",
      }));
    edit({ ...file, log, cases: [...file.cases, ...cases] });
  }
  return {
    cloud,
    status,
    login,
    logout,
    available,
    copy,
    sync,
    dirty: current?.dirty,
    conflict: current?.conflict,
    download: () => backup(file),
    log: file.log,
    record,
    clear,
    state: cloud ? status : local.state,
    selected,
    cases: file.cases,
    setItems,
    pick,
    add,
    remove,
  };
}
type Workspace = ReturnType<typeof useWorkspace>;
export function CloudButton({ w, open }: { w: Workspace; open: () => void }) {
  const Icon = w.cloud ? (w.dirty ? CloudOff : Cloud) : KeyRound;
  return (
    <button
      className={
        "vaultBtn" + (w.cloud && w.status !== "Synced" ? " pending" : "")
      }
      onClick={open}
    >
      <Icon size={15} />
      {w.cloud ? w.status : "Sign in"}
    </button>
  );
}
export function CloudPanel({ w }: { w: Workspace }) {
  const [gate] = useState(() => new AbortController());
  useEffect(() => () => gate.abort(), [gate]);
  const [key, set] = useState("");
  const [newKey, create] = useState("");
  const [saved, ack] = useState(false);
  const [include, check] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function enter() {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await w.login(newKey || key, !!newKey, include, gate.signal);
      set("");
      create("");
      ack(false);
      check(false);
    } catch (e) {
      fail(
        e instanceof Error && e.message.startsWith("Vault not found")
          ? e.message
          : "Unable to open vault. Check your key and connection.",
      );
    } finally {
      wait(false);
    }
  }
  if (w.cloud)
    return (
      <div className="vault">
        <h3>
          {w.status} · {w.cases.length}{" "}
          {w.cases.length === 1 ? "case" : "cases"} · {w.log.length} log{" "}
          {w.log.length === 1 ? "entry" : "entries"}
        </h3>
        <p>
          Notes and case references are encrypted in this browser before sync.
          Changes sync automatically. Check for Synced before closing this tab.
          Sign in with your saved key on another device.
        </p>
        {w.conflict && (
          <p role="alert">
            Another device saved a newer copy. Your edits remain in this tab.
            Download them before loading the newer copy.
          </p>
        )}
        {w.dirty && (
          <p role="alert">Changes are waiting to sync. Keep this tab open.</p>
        )}
        <div className="vaultActions">
          <button onClick={() => void w.sync(!!w.conflict)}>
            {w.conflict ? "Load cloud copy" : "Sync now"}
          </button>
          <button onClick={w.download}>Export plaintext backup</button>
          {!!w.available && (
            <button onClick={w.copy}>Import device data</button>
          )}
          <button onClick={w.logout}>Sign out</button>
        </div>
        <p>
          1 MiB per vault. Backups contain readable notes. Keep them private.
          Signing out returns to this device’s separate guest workspace.
        </p>
      </div>
    );
  return (
    <form
      className="vault"
      onSubmit={(e) => {
        e.preventDefault();
        void enter();
      }}
    >
      {newKey ? (
        <>
          <h3>Save your private key</h3>
          <p>
            This key unlocks your notes and cases on any device. Store it in a
            password manager. Anyone with it can access this vault. Lost keys
            cannot be recovered.
          </p>
          <input
            aria-label="Generated vault key"
            readOnly
            value={newKey}
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(newKey);
                fail("Copied. Save it now.");
              } catch {
                fail("Select and copy the key manually.");
              }
            }}
          >
            Copy key
          </button>
          <label>
            <input
              type="checkbox"
              checked={saved}
              required
              onChange={(e) => ack(e.target.checked)}
            />{" "}
            I saved my key
          </label>
          {!!w.available && (
            <label>
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => check(e.target.checked)}
              />{" "}
              Include this device’s guest notes and cases
            </label>
          )}
        </>
      ) : (
        <>
          <p>
            Open your encrypted notes and cases from any device. The key stays
            in this tab. Refreshing or closing the tab signs you out.
          </p>
          <label>
            Vault key
            <input
              type="password"
              autoComplete="current-password"
              value={key}
              onChange={(e) => set(e.target.value)}
              placeholder="eye1-…"
              maxLength={80}
            />
          </label>
        </>
      )}
      <div className="vaultActions">
        <button
          type="submit"
          disabled={busy || (!newKey ? !key.trim() : !saved)}
        >
          {busy ? "Opening…" : newKey ? "Create vault" : "Unlock vault"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            fail("");
            set("");
            ack(false);
            check(false);
            create(newKey ? "" : generate());
          }}
        >
          {newKey ? "Back" : "Create new vault"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p>
        Guest mode keeps notes in this browser and case references in this tab.
        Cloud sync is optional and excludes local PostgreSQL workspaces and
        attachments.
      </p>
    </form>
  );
}
