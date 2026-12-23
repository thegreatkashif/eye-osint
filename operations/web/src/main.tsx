import { useWorkspace, CloudButton, CloudPanel } from "./Cloud";
import { desks, reviewIndex, identity, triage } from "./triage";
import { ReviewTools, ShiftLog } from "./Shift";
import {
  Layers,
  Flame,
  Plane,
  Ship,
  Satellite,
  Newspaper,
  BookOpen,
  SlidersHorizontal,
  ShieldCheck,
} from "lucide-react";
import { Credit, matchesCam, publicCams, Webcams } from "./Webcams";
import { Notebook } from "./Notebook";
import { direct } from "./live";
import { hosted, snapshot, publicTime } from "./public";
import { CitySearch } from "./City";
import { Brief, FenceEditor } from "./Analysis";
import { alerts, density, type Fence } from "./analysis";
import { Graph, type Edge } from "./Graph";
import { Handles, Images } from "./Research";
import { orbit } from "./orbit";
import { Passes } from "./Passes";
import { useState, useMemo, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ScanEye,
  Search,
  Volume2,
  VolumeX,
  Orbit,
  Focus,
  X,
  Activity,
  Radio,
  Globe2,
} from "lucide-react";
import { Globe, type Dot } from "./Globe";
import {
  key,
  when,
  places,
  palette,
  type Item,
  type Frame,
  type Pos,
} from "./types";
import "./style.css";

function now() {
  return hosted ? publicTime() : Math.floor(Date.now() / 1000);
}
function useFeeds(mode: string, at?: number) {
  const [frames, set] = useState<Record<string, Frame>>({});
  const [times, timeline] = useState<number[]>([]);
  const [failure, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    set({});
    fail(false);
    let latest: Record<string, Frame> = {};
    let lastSnapshot = 0;
    async function update() {
      try {
        if (hosted) {
          const live = mode === "live" && !at;
          if (
            !live ||
            !lastSnapshot ||
            performance.now() - lastSnapshot >= 120000
          ) {
            try {
              const bundle = await snapshot(mode, at, signal);
              if (signal.aborted) return;
              timeline(bundle.history);
              latest = bundle.frames;
              if (!lastSnapshot || !live) set(latest);
              lastSnapshot = performance.now();
              fail(false);
            } catch (error) {
              if (!live || !lastSnapshot) throw error;
              fail(true);
            }
          }
          if (live && !signal.aborted) {
            await Promise.all(
              Object.values(latest).map(async (frame) => {
                const update = await direct(frame, signal);
                if (!signal.aborted)
                  set((prev) =>
                    prev[frame.source] === update
                      ? prev
                      : { ...prev, [frame.source]: update },
                  );
              }),
            );
          }
          return;
        }
        const { sources, history } = await fetch("./api/index", {
          signal,
        }).then((r) => r.json());
        if (signal.aborted) return;
        timeline(mode === "demo" ? [] : history);
        fail(false);
        await Promise.all(
          sources.map(async (name: string) => {
            try {
              const r = await fetch(
                "./api/feed/" +
                  name +
                  "?mode=" +
                  mode +
                  (at ? "&at=" + at : ""),
                { signal },
              );
              if (!r.ok) throw Error();
              const frame: Frame = await r.json();
              if (!signal.aborted)
                set((prev) => ({ ...prev, [frame.source]: frame }));
            } catch {
              if (!signal.aborted)
                set((prev) => ({
                  ...prev,
                  [name]: {
                    source: name,
                    status: "OFF",
                    records: [],
                    error: "Request failed",
                    fetched: 0,
                    ttl: 0,
                  },
                }));
            }
          }),
        );
        if (mode === "live" && !at && !signal.aborted) {
          const latest = await fetch("./api/index", { signal }).then((r) =>
            r.json(),
          );
          if (!signal.aborted) timeline(latest.history);
        }
      } catch {
        if (!signal.aborted) {
          fail(true);
          set((prev) =>
            Object.fromEntries(
              Object.entries(prev).map(([name, f]) => [
                name,
                { ...f, status: f.records.length ? "STALE" : "OFF" },
              ]),
            ),
          );
        }
      }
    }
    void update();
    const timer =
      mode === "live" && !at ? setInterval(update, 30000) : undefined;
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [mode, at]);
  return { frames, times, failure };
}
function App() {
  const [mode, changeMode] = useState(hosted ? "live" : "demo"),
    [at, rewind] = useState<number>();
  const {
    frames,
    times: stored,
    failure,
  } = useFeeds(mode, mode === "demo" ? undefined : at);
  const [camId, setCamId] = useState("");
  const cams = hosted ? publicCams : frames.Windy?.records || [];
  const showCams = mode === "live" && !at && cams.length > 0;
  function watch(id = "") {
    setCamId(id);
    open("World webcams");
    select("");
  }
  const [time, tick] = useState(now);
  const [tab, open] = useState(
      hosted && publicCams.length && location.hash === "#webcams"
        ? "World webcams"
        : location.hash === "#username"
          ? "Username"
          : location.hash === "#images"
            ? "Reverse image"
            : "",
    ),
    [query, search] = useState("");
  const [selected, select] = useState(""),
    [focus, fly] = useState<Pos>();
  const [hidden, hide] = useState<string[]>([]);
  const [motion, effects] = useState(
    () =>
      localStorage.fx !== "off" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [sound, audio] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const [root, setRoot] = useState("");
  const workspace = useWorkspace();
  const citations = workspace.selected.items,
    saveCitations = workspace.setItems;
  const [inventory, store] = useState<Edge[]>([]);
  const [area, fence] = useState<Fence>();
  const [heat, heatmap] = useState(false);
  const [desk, setDesk] = useState("Global");
  const { log, record, state: journalState, clear } = workspace;
  const decisions = useMemo(() => reviewIndex(log), [log]);
  const [filter, setFilter] = useState("All");
  const [text, setText] = useState("");
  const [order, setOrder] = useState("Priority");
  const [pins, setPins] = useState(false);
  const [limit, more] = useState(60);
  function resetStream() {
    setText("");
    setFilter("All");
    more(60);
  }
  function switchDesk(name: string) {
    resetStream();
    setDesk(name);
    hide([]);
    select("");
    heatmap(name === "Maritime");
    const pos: Record<string, Pos> = {
      Aviation: { lat: 51.47, lon: -0.45, alt: 280000 },
      Maritime: { lat: 60.5, lon: 22, alt: 1650000 },
    };
    fly(pos[name] || { lat: 23, lon: 26, alt: 13400000 });
  }
  const previous = useRef(new Set<string>());
  function tone() {
    const ac = (ctx.current ??= new AudioContext());
    void ac.resume();
    const osc = ac.createOscillator(),
      gain = ac.createGain();
    osc.frequency.value = 620;
    osc.frequency.linearRampToValueAtTime(920, ac.currentTime + 0.13);
    gain.gain.value = 0.055;
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.34);
    osc.connect(gain).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + 0.36);
  }
  const input = useRef<HTMLInputElement>(null);
  const clock = at || time;
  const all = useMemo(
    () =>
      Object.values(frames)
        .flatMap((f) => f.records)
        .sort((a, b) => b.rank - a.rank || b.observed - a.observed),
    [frames],
  );
  const times = useMemo(
    () =>
      mode === "demo"
        ? [
            ...new Set(
              all.filter((r) => r.source === "USGS").map((r) => r.observed),
            ),
          ].sort((a, b) => a - b)
        : stored,
    [all, stored, mode],
  );
  const rows = useMemo(
    () => (at && mode === "demo" ? all.filter((r) => r.observed <= at) : all),
    [at, mode, all],
  );
  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          !hidden.includes(r.source) &&
          (desk === "Global" || desks[desk].includes(r.source)),
      ),
    [rows, hidden, desk],
  );
  const minute = Math.floor(
    (mode === "demo" && !at
      ? Math.max(1, ...rows.map((r) => r.fetched))
      : clock) / 60,
  );
  const queue = useMemo(
    () =>
      triage(
        visible.filter((r) => {
          const action = decisions.get(identity(r, mode))?.action;
          return (
            (filter === "All" ||
              (filter === "New"
                ? !action || action === "New" || action === "Reopened"
                : filter === action)) &&
            [r.source, r.title, r.detail, r.id]
              .join(" ")
              .toLowerCase()
              .includes(text.trim().toLowerCase())
          );
        }),
        frames,
        minute * 60 + 59,
        order,
      ),
    [visible, decisions, filter, mode, text, frames, minute, order],
  );
  const stats = Object.values(frames);
  const degraded = stats.filter((f) =>
    ["OFF", "STALE"].includes(f.status),
  ).length;
  const warnings = useMemo(() => alerts(rows, area), [rows, area]);
  const cells = useMemo(() => (heat ? density(visible) : []), [heat, visible]);
  useEffect(() => {
    const current = warnings
      .filter(
        (r) =>
          frames[r.source]?.status === "LIVE" ||
          (hosted && frames[r.source]?.status === "CACHED"),
      )
      .map((r) => key(r) + r.observed);
    if (
      mode === "live" &&
      !at &&
      sound &&
      current.some((id) => !previous.current.has(id))
    )
      tone();
    previous.current = new Set(warnings.map((r) => key(r) + r.observed));
  }, [warnings, frames, sound, mode, at]);
  const step = Math.floor(clock / 15) * 15;
  const eventDots = useMemo(
    () =>
      visible.flatMap<Dot>((r) => {
        if (r.source === "satellite.js" || r.source === "CelesTrak") {
          const p = orbit(
            r.data,
            r.source === "satellite.js" ? r.observed : step,
          );
          if (p)
            return [
              {
                ...p,
                path:
                  selected === key(r) || r.source === "satellite.js"
                    ? p.path
                    : undefined,
                id: key(r),
                source: r.source,
                size: 9,
              },
            ];
        }
        return r.lon != null && r.lat != null
          ? [
              {
                id: key(r),
                source: r.source,
                lat: r.lat,
                lon: r.lon,
                size: 5 + r.rank / 15,
                path: r.data.trail as Pos[] | undefined,
                alt: (r.data.trail as Pos[] | undefined)?.at(-1)?.alt,
              },
            ]
          : [];
      }),
    [visible, selected, step],
  );
  const dots = useMemo(
    () =>
      hosted && showCams && (pins || selected.startsWith("Windy:"))
        ? eventDots.concat(
            cams.map((c) => ({
              id: key(c),
              source: "Windy",
              lat: c.lat!,
              lon: c.lon!,
              size: 7,
            })),
          )
        : eventDots,
    [eventDots, showCams, cams, pins, selected],
  );
  const active = rows.find((r) => key(r) === selected);
  function choose(id: string) {
    if (showCams && id.startsWith("Windy:")) {
      watch(id.slice(6));
      return;
    }
    if (!visible.some((r) => key(r) === id)) setDesk("Global");
    select(id);
    open("");
    hide((prev) => prev.filter((s) => s !== id.split(":")[0]));
    const d = dots.find((p) => p.id === id);
    if (!d) {
      const found = rows.find((r) => key(r) === id);
      if (found?.lat != null && found.lon != null)
        fly({ lat: found.lat, lon: found.lon });
    }
    if (d)
      fly({ lon: d.lon, lat: d.lat, alt: Math.max(2100000, (d.alt || 0) * 2) });
  }
  useEffect(() => {
    const timer = setInterval(() => tick(now()), 1000);
    function press(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("Search");
        search("");
      }
      if (e.key === "Escape") {
        open("");
        select("");
      }
    }
    window.addEventListener("keydown", press);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", press);
    };
  }, []);
  useEffect(() => {
    if (tab === "Search") input.current?.focus();
  }, [tab]);
  const contains = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const tools = [
    "Sources",
    ...(hosted ? ["Case notebook"] : []),
    "Briefing",
    "Reverse image",
    "Username",
    "Cyber desk",
    "Link graph",
    "Geofence",
    "Alerts",
  ];
  const card = (r: Item) => (
    <button
      key={key(r)}
      className={"event " + (key(r) === selected ? "on" : "")}
      onClick={() => choose(key(r))}
    >
      <span style={{ color: palette[r.source] }}>
        {r.source} <small>{frames[r.source]?.status}</small>
      </span>
      <b>{r.title}</b>
      <time>
        {when(r.observed)}{" "}
        <strong>{decisions.get(identity(r, mode))?.action}</strong>
      </time>
    </button>
  );
  return (
    <div className={motion ? "app fx" : "app"}>
      {motion && (
        <div className="boot">
          <ScanEye size={46} /> EYE OSINT / INITIALIZING
        </div>
      )}
      <header>
        <div className="brand">
          <ScanEye size={31} />
          EYE OSINT <span className="division">OPERATIONS</span>
        </div>
        <button
          className="command"
          onClick={() => {
            open("Search");
            search("");
          }}
        >
          <Search size={15} />
          Search <kbd>Ctrl K</kbd>
        </button>
        <div className="push"></div>
        <span className="clock">{when(time)}</span>
        {hosted && (
          <CloudButton
            w={workspace}
            open={() => {
              select("");
              open("Cloud vault");
            }}
          />
        )}
        <button
          onClick={() => {
            effects(!motion);
            localStorage.fx = motion ? "off" : "on";
          }}
        >
          FX {motion ? "ON" : "OFF"}
        </button>
        <button
          aria-label={sound ? "Mute" : "Enable sound"}
          onClick={() => {
            if (!sound) tone();
            audio(!sound);
          }}
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          className="mode"
          onClick={() => {
            changeMode(mode === "demo" ? "live" : "demo");
            rewind(undefined);
            select("");
            open("");
            switchDesk("Global");
            setPins(false);
          }}
        >
          {mode === "demo"
            ? "DEMO → Connect"
            : hosted
              ? "PUBLIC → Demo"
              : "LIVE MODE → Demo"}
        </button>
      </header>
      <nav className="desks" aria-label="Operational views">
        {Object.entries(desks).map(([name, sources], i) => {
          const Icon = [Layers, Flame, Plane, Ship, Satellite, Newspaper][i];
          const count = rows.filter(
            (r) => !sources.length || sources.includes(r.source),
          ).length;
          return (
            <button
              key={name}
              aria-pressed={desk === name}
              disabled={!count && name !== "Global"}
              onClick={() => switchDesk(name)}
            >
              <Icon size={15} />
              {name}
              <b>{count}</b>
            </button>
          );
        })}
        <div className="push" />
        <button className="shiftBtn" onClick={() => open("Shift log")}>
          <BookOpen size={15} />
          Shift log <b>{log.length}</b>
        </button>
      </nav>
      <main>
        <aside>
          {!hosted && !showCams && (
            <a
              className="tool camLink"
              href="https://thegreatkashif.github.io/eye-osint/#webcams"
              target="_blank"
              rel="noreferrer"
            >
              World webcams ↗
            </a>
          )}
          {showCams && (
            <button className="camLaunch" onClick={() => watch()}>
              World webcams <b>{cams.length}</b>
            </button>
          )}
          <button className="health" onClick={() => open("Sources")}>
            <span>
              <ShieldCheck size={16} />
              Feed health
            </span>
            <span className="segments">
              {stats.map((f) => (
                <i
                  key={f.source}
                  title={f.source + " · " + f.status}
                  data-status={f.status}
                />
              ))}
            </span>
            <span>
              {stats.filter((f) => f.status === "LIVE").length} live ·{" "}
              {stats.filter((f) => f.status === "CACHED").length} cached
            </span>
            <span>
              {degraded} stale or offline ·{" "}
              {stats.filter((f) => f.status === "DEMO").length} demo
            </span>
          </button>
          <h2>
            <Radio />
            Data layers
          </h2>
          {Object.values(frames)
            .filter((f) => desk === "Global" || desks[desk].includes(f.source))
            .sort((a, b) => a.source.localeCompare(b.source))
            .map((f) => (
              <button
                key={f.source}
                className={"layer " + (hidden.includes(f.source) ? "dim" : "")}
                aria-pressed={!hidden.includes(f.source)}
                onClick={() =>
                  hide(
                    hidden.includes(f.source)
                      ? hidden.filter((s) => s !== f.source)
                      : [...hidden, f.source],
                  )
                }
              >
                <i style={{ background: palette[f.source] }} />
                {f.source}
                <span className="push" />
                <small data-status={f.status}>{f.status}</small>
                {f.records.length}
              </button>
            ))}
          {failure && (
            <p role="alert">
              {hosted ? "Snapshot unavailable" : "Service unavailable"}
            </p>
          )}
          <h2>
            <Activity />
            Analysis
          </h2>
          {tools.map((t) => (
            <button
              key={t}
              className="tool"
              onClick={() => {
                setRoot("");
                open(t);
              }}
            >
              {t}
              {t === "Alerts" ? " · " + warnings.length : ""}
              <span>↗</span>
            </button>
          ))}
          <button
            className="tool"
            aria-pressed={heat}
            onClick={() => heatmap(!heat)}
          >
            Ship density {heat ? "ON" : "OFF"}
          </button>
        </aside>
        <section className="stage">
          <Globe
            cells={cells}
            fence={area}
            dots={dots}
            selected={selected}
            motion={motion}
            clock={clock}
            focus={focus}
            onPick={choose}
          />
          <div className="tag">
            <Globe2 size={16} />
            {at
              ? mode === "demo"
                ? "DEMO REPLAY"
                : "REPLAY"
              : mode === "demo"
                ? "ARCHIVE / DEMO"
                : hosted
                  ? "PUBLIC FEEDS"
                  : "CONNECTED SOURCES"}{" "}
            · {dots.length} MAPPED
          </div>
          <button
            className="home"
            aria-label="Reset view"
            onClick={() => fly({ lat: 23, lon: 26, alt: 13400000 })}
          >
            <Focus />
          </button>
          {showCams && hosted && (
            <button
              className="pinToggle"
              aria-pressed={pins}
              onClick={() => {
                setPins(!pins);
                if (selected.startsWith("Windy:")) select("");
              }}
            >
              Camera pins {pins ? "ON" : "OFF"}
            </button>
          )}
          <div className="radar" />
          {(heat || warnings.length > 0) && (
            <div className="alertbar">
              {warnings.length > 0 && (
                <button onClick={() => open("Alerts")}>
                  {warnings.length} alert matches · {at ? "Replay" : mode}
                </button>
              )}
              {heat && (
                <span>
                  Ship positions / 0.2° cell · {cells.length} occupied
                </span>
              )}
            </div>
          )}
          {showCams && selected.startsWith("Windy:") && (
            <button
              className="camReturn"
              onClick={() => watch(selected.slice(6))}
            >
              View webcam ↗
            </button>
          )}
          {active && active.source !== "Windy" && (
            <div className="detail" key={identity(active, mode)}>
              <button
                className="close"
                aria-label="Close report"
                onClick={() => select("")}
              >
                <X />
              </button>
              <label>
                {active.source} / {frames[active.source].status}
              </label>
              <h3>{active.title}</h3>
              {active.detail}
              <p>
                Observed {when(active.observed)}
                <br />
                Fetched {when(active.fetched)}
              </p>
              {active.lat != null && (
                <p>
                  {active.lat}, {active.lon}
                </p>
              )}
              {(active.source === "satellite.js" ||
                active.source === "CelesTrak") && (
                <Passes item={active} clock={clock} />
              )}
              {hosted && (
                <button
                  className="capture"
                  onClick={() => {
                    const status = frames[active.source].status;
                    if (
                      !citations.some(
                        (c) =>
                          key(c) === key(active) &&
                          c.fetched === active.fetched &&
                          c.status === status,
                      )
                    )
                      saveCitations([{ ...active, status }, ...citations]);
                    open("Case notebook");
                  }}
                >
                  Save to case · {workspace.selected.name}
                </button>
              )}
              {!hosted && window.parent !== window && (
                <button
                  className="capture"
                  onClick={() =>
                    window.parent.postMessage(
                      {
                        type: "eye-citation",
                        item: {
                          title: active.title,
                          url: active.url,
                          summary: [
                            active.detail,
                            active.source +
                              " · " +
                              frames[active.source].status,
                            "Observed " + when(active.observed),
                            "Fetched " + when(active.fetched),
                            active.lat != null
                              ? "Coordinates " + active.lat + ", " + active.lon
                              : "",
                          ]
                            .filter(Boolean)
                            .join("\n"),
                        },
                      },
                      location.origin,
                    )
                  }
                >
                  Save to case · {workspace.selected.name}
                </button>
              )}
              <a href={active.url} target="_blank" rel="noreferrer">
                Open source ↗
              </a>
              <ReviewTools
                item={active}
                previous={decisions.get(identity(active, mode))}
                rows={rows}
                choose={choose}
                state={journalState}
                save={(action, note, draft) =>
                  record({
                    draft,
                    item: active,
                    action,
                    note,
                    at: now(),
                    mode,
                    replay: at || null,
                    status: frames[active.source].status,
                  })
                }
              />
            </div>
          )}
        </section>
        <aside className="stream">
          <div className="streamHead">
            <h2>
              <Orbit />
              Event stream · {queue.length}
            </h2>
            <input
              type="search"
              placeholder="Filter reports…"
              aria-label="Filter reports"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                more(60);
              }}
            />
            <div className="sort">
              <SlidersHorizontal size={15} />
              <select
                aria-label="Review status"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  more(60);
                }}
              >
                {["All", "New", "Flagged", "Reviewed"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <select
                aria-label="Sort reports"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              >
                <option>Priority</option>
                <option>Latest</option>
              </select>
            </div>
          </div>
          {queue.slice(0, limit).map(card)}
          {queue.length > limit && (
            <button className="tool" onClick={() => more(limit + 60)}>
              Show more · {queue.length - limit}
            </button>
          )}
          {!queue.length && visible.length > 0 && (
            <button onClick={resetStream}>No matches · Clear filters</button>
          )}
          {!visible.length && (
            <p>No visible records. Check sources or enable a layer.</p>
          )}
        </aside>
      </main>
      <footer>
        {showCams && <Credit />}
        <b>{at ? when(at) : mode === "demo" ? "DEMO SNAPSHOT" : "LATEST"}</b>
        <input
          aria-label="Replay captured frames"
          type="range"
          min={0}
          max={times.length}
          value={at ? times.indexOf(at) : times.length}
          disabled={!times.length}
          onChange={(e) => {
            rewind(times[+e.target.value]);
            select("");
          }}
        />
        <button onClick={() => rewind(undefined)}>Latest</button>
        <span>{times.length} frames</span>
      </footer>
      {tab && (
        <div className="veil" onClick={() => open("")}>
          <section
            className="modal"
            role="dialog"
            aria-label={tab}
            onClick={(e) => e.stopPropagation()}
          >
            <button className="close" onClick={() => open("")}>
              <X />
            </button>
            <h2>{tab}</h2>
            {hosted && tab === "Cloud vault" && <CloudPanel w={workspace} />}
            {tab === "Shift log" && (
              <ShiftLog
                cloud={workspace.cloud}
                log={log}
                state={journalState}
                clear={clear}
              />
            )}
            {tab === "World webcams" && (
              <Webcams
                cams={cams}
                initial={camId}
                locate={(cam) => {
                  open("");
                  select(key(cam));
                  fly({ lat: cam.lat!, lon: cam.lon!, alt: 140000 });
                }}
              />
            )}
            {tab === "Search" && (
              <>
                <input
                  ref={input}
                  placeholder="Place, call sign, satellite, domain or record ID"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {showCams &&
                  query.trim().length > 1 &&
                  cams
                    .filter((c) => matchesCam(c, query))
                    .slice(0, 5)
                    .map((c) => (
                      <button
                        key={c.id}
                        className="tool"
                        onClick={() => watch(c.id)}
                      >
                        Webcam · {c.title}
                      </button>
                    ))}
                {inventory
                  .filter((e) => contains(e.domain + " " + e.value))
                  .slice(0, 15)
                  .map((e, i) => (
                    <button
                      className="tool"
                      key={i}
                      onClick={() => {
                        setRoot(e.domain);
                        open("Link graph");
                      }}
                    >
                      {e.domain} · {e.value}
                    </button>
                  ))}
                <CitySearch
                  query={query}
                  go={(p) => {
                    fly({ ...p, alt: 650000 });
                    open("");
                    select("");
                  }}
                />
                {!query &&
                  Object.entries(places)
                    .filter(([n]) => contains(n))
                    .map(([n, p]) => (
                      <button
                        className="tool"
                        key={n}
                        onClick={() => {
                          fly({ ...p });
                          open("");
                          select("");
                        }}
                      >
                        {n} ↗
                      </button>
                    ))}
                {rows
                  .filter((r) =>
                    contains(
                      [r.title, r.source, r.id, r.url, r.detail].join(" "),
                    ),
                  )
                  .slice(0, 60)
                  .map(card)}
              </>
            )}
            {tab === "Case notebook" && (
              <Notebook
                workspace={workspace}
                items={citations}
                change={saveCitations}
              />
            )}
            {tab === "Username" && <Handles />}
            {tab === "Reverse image" && <Images />}
            {tab === "Sources" && (
              <section>
                {showCams && (
                  <p>
                    Windy · {cams.length} cameras ·{" "}
                    {cams.filter((c) => c.data.live).length} listed live streams
                    · directory refreshed every six hours. Open World webcams to
                    view the provider player.
                  </p>
                )}
                {hosted && (
                  <p>
                    Public snapshots · scheduled every 15 minutes. Live checks
                    use USGS and Fintraffic directly, and a shared relay for six
                    other feeds. LIVE means a successful collection within the
                    polling interval. Relay responses are shared until the next
                    check. CACHED means fallback or replay. Check each
                    observation time for event age.{" "}
                    <a href="https://github.com/thegreatkashif/eye-osint">
                      Full local edition ↗
                    </a>
                  </p>
                )}
                <p>
                  Aircraft within 40 nautical miles of the air center ·{" "}
                  <a href="https://www.adsb.lol/">adsb.lol</a> ·{" "}
                  <a href="https://opendatacommons.org/licenses/odbl/1-0/">
                    ODbL 1.0
                  </a>
                  . Moving vessels and Finnish camera links · filtered{" "}
                  <a href="https://www.digitraffic.fi/en/">
                    Fintraffic / digitraffic.fi
                  </a>{" "}
                  ·{" "}
                  <a href="https://creativecommons.org/licenses/by/4.0/">
                    CC BY 4.0
                  </a>
                  . Thermal detections via NASA FIRMS. For research only.
                </p>
              </section>
            )}
            {tab === "Sources" &&
              Object.values(frames)
                .sort((a, b) => a.source.localeCompare(b.source))
                .map((f) => (
                  <p key={f.source}>
                    <b>
                      {f.source} / {f.status}
                    </b>{" "}
                    · {f.records.length} records · {f.ttl}s provider polling
                    floor
                    <br />
                    {f.fetched ? when(f.fetched) : ""} {f.error}
                  </p>
                ))}
            {tab === "Briefing" && (
              <Brief
                rows={visible}
                frames={frames}
                clock={
                  at ||
                  (mode === "demo"
                    ? Math.max(1, ...rows.map((r) => r.fetched))
                    : clock)
                }
              />
            )}
            {tab === "Geofence" && (
              <FenceEditor
                value={area}
                save={(f) => {
                  fence(f);
                  open("");
                  if (f) fly({ ...f, alt: Math.max(400000, f.radius * 4000) });
                }}
              />
            )}
            {tab === "Alerts" && (
              <>
                <p>
                  Current area matches and reported emergency squawks. No
                  emergency confirmation. Never use for safety decisions.
                </p>
                {warnings.length ? (
                  warnings.map(card)
                ) : (
                  <p>No matches in the loaded records.</p>
                )}
              </>
            )}
            {tab === "Cyber desk" && (
              <>
                <p>
                  Latest CISA Known Exploited Vulnerabilities catalog additions.
                  Use the source link for remediation guidance.
                </p>
                <button onClick={() => open("Link graph")}>
                  Review local inventory
                </button>
                {rows.filter((r) => r.source === "KEV").map(card)}
              </>
            )}
            {tab === "Link graph" && (
              <Graph
                initial={root}
                items={rows}
                inventory={inventory}
                store={store}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
