import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  api,
  errorMessage,
  type Case,
  type Catalog,
  type Hit,
} from "@/lib/eye-api";
import Globe from "./Globe";
import Photo from "./Photo";

const languages = {
  en: "English",
  hi: "हिन्दी",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  ja: "日本語",
  ar: "العربية",
  pt: "Português",
  zh: "中文",
  ru: "Русский",
};
const modes = ["Public sources", "Instagram", "Photo"] as const;
type Mode = (typeof modes)[number];

export default function Discover({
  cases,
  onCreate,
}: {
  cases: Case[];
  onCreate: (item: Case) => void;
}) {
  const [mode, setMode] = useState<Mode>("Public sources");
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("en");
  const [results, setResults] = useState<Catalog[]>([]);
  const [filter, setFilter] = useState("");
  const [searched, setSearched] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [destination, setDestination] = useState(0);
  const [saved, setSaved] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState("");
  const [stamp, setStamp] = useState("");
  const locked = busy || !!saving;
  function change(next: Mode, value = "") {
    if (locked) return;
    setMode(next);
    setQuery(value);
    setResults([]);
    setError("");
    setFilter("");
  }
  async function run(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    const text = query.trim();
    setError("");
    setResults([]);
    setFilter("");
    setSearched(text);
    setBusy(true);
    try {
      if (mode === "Instagram") {
        const user = text.replace(/^@/, "");
        if (!/^(?!\.)(?!.*\.\.)(?!.*\.$)[A-Za-z0-9._]{1,30}$/.test(user))
          throw new Error("Enter an Instagram username, for example @nasa.");
        setResults([
          {
            name: "Instagram",
            available: true,
            hits: [
              {
                title: "@" + user,
                summary:
                  "Unverified link based on your input. Open Instagram to check the public profile. Account ownership and availability are unknown.",
                url: "https://www.instagram.com/" + user + "/",
              },
            ],
          },
        ]);
      } else {
        await Promise.all(
          ["Wikipedia", "Wikidata", "Crossref", "Open Library"].map(
            async (source) => {
              try {
                const groups = await api.discover(text, language, source);
                setResults((previous) => [...previous, ...groups]);
              } catch (e) {
                setError(errorMessage(e));
                setResults((previous) => [
                  ...previous,
                  { name: source, available: false, hits: [] },
                ]);
              }
            },
          ),
        );
      }
      setStamp(new Date().toISOString());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function save(hit: Hit, source: string) {
    setSaving(hit.url);
    setError("");
    try {
      let id = destination;
      if (!id) {
        const created = await api.createCase({
          title: "Research · " + searched,
        });
        onCreate(created);
        id = created.id;
        setDestination(id);
      }
      await api.addNote(
        id,
        hit.title,
        [
          hit.summary,
          source + " · " + stamp,
          "Search term · " + searched,
          "Unverified reference",
        ].join("\n"),
        hit.url,
        "EYE Discovery",
      );
      setSaved((prev) => ({ ...prev, [hit.url]: id }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving("");
    }
  }
  const hits = results.flatMap((group) =>
    group.hits.map((hit) => ({ ...hit, source: group.name })),
  );
  const visible = hits.filter((hit) => !filter || hit.source === filter);
  return (
    <>
      <section className="atlas">
        <div className="console stack">
          <span className="eyebrow">EYE OSINT &nbsp; / &nbsp; DISCOVERY</span>
          <h1>
            Explore public sources<span>.</span>
          </h1>
          <div className="row modes">
            {modes.map((name) => (
              <button
                key={name}
                disabled={locked}
                aria-pressed={mode === name}
                onClick={() => change(name)}
              >
                {name}
              </button>
            ))}
          </div>
          {process.env.NEXT_PUBLIC_OPERATIONS!=="off" && <div className="row discovery-tools">
            <Link href="/operations">◎ Operations globe</Link>
            <Link href="/operations?tool=username">Username search</Link>
            <Link href="/operations?tool=images">Reverse image</Link>
          </div>}
          {mode === "Photo" ? (
            <Photo />
          ) : (
            <form className="stack" onSubmit={run}>
              <div className="row">
                <input
                  aria-label="Public query"
                  className="input grow"
                  value={query}
                  autoComplete="off"
                  disabled={locked}
                  minLength={mode === "Instagram" ? 1 : 2}
                  maxLength={120}
                  placeholder={
                    mode === "Instagram"
                      ? "@username"
                      : "Public figures, places, organizations, topics…"
                  }
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button
                  className="btn primary"
                  disabled={locked || !query.trim()}
                >
                  {busy
                    ? "Searching…"
                    : mode === "Instagram"
                      ? "Build link"
                      : "Search ↗"}
                </button>
              </div>
              {mode === "Public sources" ? (
                <>
                  <div className="row">
                    <select
                      className="input narrow"
                      aria-label="Wikimedia language"
                      value={language}
                      disabled={locked}
                      onChange={(e) => setLanguage(e.target.value)}
                    >
                      {Object.entries(languages).map(([code, label]) => (
                        <option value={code} key={code}>
                          {label}
                        </option>
                      ))}
                    </select>
                    {["Ada Lovelace", "Chandrayaan-3", "UNESCO"].map(
                      (value) => (
                        <button
                          type="button"
                          className="pill"
                          key={value}
                          disabled={locked}
                          onClick={() => setQuery(value)}
                        >
                          {value}
                        </button>
                      ),
                    )}
                  </div>
                  <p className="fine">
                    Sends your query to Wikipedia, Wikidata, Crossref and Open
                    Library. Language applies to Wikimedia results.
                  </p>
                </>
              ) : (
                <p className="fine">
                  Build a direct profile link locally. Instagram receives the
                  username only when you open the link.
                </p>
              )}
            </form>
          )}
        </div>
        <Globe choose={(country) => change("Public sources", country)} />
      </section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {results.length > 0 && (
        <section className="card" aria-live="polite">
          <div className="row between">
            <h2>
              {hits.length} {mode === "Instagram" ? "profile link" : "results"}{" "}
              · {searched}
            </h2>
            <select
              className="input narrow"
              aria-label="Save destination"
              disabled={locked}
              value={destination}
              onChange={(e) => setDestination(Number(e.target.value))}
            >
              <option value="0">Save to a new case</option>
              {cases.map((item) => (
                <option key={item.id} value={item.id}>
                  #{item.id} · {item.title}
                </option>
              ))}
            </select>
          </div>
          {results.length > 1 && (
            <div className="row modes">
              <button aria-pressed={!filter} onClick={() => setFilter("")}>
                All
              </button>
              {results.map((group) => (
                <button
                  key={group.name}
                  disabled={!group.available}
                  aria-pressed={filter === group.name}
                  onClick={() => setFilter(group.name)}
                >
                  {group.name} ·{" "}
                  {group.available ? group.hits.length : "Unavailable"}
                </button>
              ))}
            </div>
          )}
          {!busy && !visible.length && (
            <p>No records returned. Try another term or language.</p>
          )}
          {visible.map((hit) => (
            <article className="finding" key={hit.url}>
              <div className="stack grow">
                <span className="eyebrow">{hit.source}</span>
                <a href={hit.url} rel="noreferrer" target="_blank">
                  <strong>{hit.title} ↗</strong>
                </a>
                <p className="muted">{hit.summary}</p>
              </div>
              {saved[hit.url] === destination ? (
                <Link className="ok-text" href={"/cases/" + destination}>
                  Case #{destination} →
                </Link>
              ) : (
                <button
                  className="btn"
                  disabled={locked}
                  onClick={() => save(hit, hit.source)}
                >
                  {saving === hit.url ? "Saving…" : "+ Save"}
                </button>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
