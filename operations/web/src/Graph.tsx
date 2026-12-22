import { useMemo, useState } from "react";
import { type Item, when } from "./types";
type Edge = {
  domain: string;
  kind: "Article" | "IP" | "Certificate" | "RDAP";
  value: string;
  observed: number;
  url: string;
  source: string;
  fetched: number;
};
function parse(input: string): Edge[] {
  const list = JSON.parse(input);
  if (!Array.isArray(list) || list.length > 2000) throw Error();
  return list.map((r) => {
    if (
      !["IP", "Certificate", "RDAP"].includes(r.kind) ||
      typeof r.value !== "string" ||
      !r.value ||
      typeof r.domain !== "string" ||
      !/^[a-z\d.-]{1,253}$/i.test(r.domain) ||
      typeof r.source !== "string" ||
      !r.source ||
      ![r.observed, r.fetched].every(
        (t) => Number.isInteger(t) && t > 0 && t < 1e11,
      ) ||
      typeof r.url !== "string" ||
      new URL(r.url).protocol !== "https:"
    )
      throw Error();
    return { ...r, domain: r.domain.toLowerCase() };
  });
}
export function Graph({
  initial,
  items,
  inventory,
  store,
}: {
  initial: string;
  items: Item[];
  inventory: Edge[];
  store: (e: Edge[]) => void;
}) {
  const [domain, change] = useState(initial),
    [active, pick] = useState(0),
    [filter, search] = useState(""),
    [error, set] = useState("");
  const edges = useMemo(
    () => [
      ...inventory,
      ...items.map((r) => ({
        domain: new URL(r.url).hostname,
        value: r.title,
        kind: "Article" as const,
        url: r.url,
        source: r.source,
        observed: r.observed,
        fetched: r.fetched,
      })),
    ],
    [items, inventory],
  );
  const domains = [...new Set(edges.map((e) => e.domain))].filter((s) =>
    s.includes(filter.toLowerCase()),
  );
  const host = domains.includes(domain) ? domain : domains[0];
  const linked = edges.filter((r) => r.domain === host);
  const current = linked[active] || linked[0];
  const group = linked.slice(
    Math.floor(active / 10) * 10,
    Math.floor(active / 10) * 10 + 10,
  );
  return (
    <>
      <p>
        Publisher domains come from the source URLs. An edge records publication
        or a supplied inventory entry. It implies no ownership or attribution.
      </p>
      <label>
        Load authorized DNS, RDAP or certificate inventory (JSON, local only)
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file)
              try {
                if (file.size > 1500000) throw Error();
                store(parse(await file.text()));
                change("");
                pick(0);
                set("");
              } catch {
                set("Invalid inventory. See the README for the schema.");
              }
          }}
        />
      </label>
      {error && <p>{error}</p>}
      <input
        value={filter}
        aria-label="Find domain"
        placeholder="Filter domains"
        onChange={(e) => {
          search(e.target.value);
          pick(0);
        }}
      />
      {domains.length ? (
        <>
          <select
            aria-label="Graph root"
            value={host}
            onChange={(e) => {
              change(e.target.value);
              pick(0);
            }}
          >
            {domains.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </select>
          <svg viewBox="0 0 640 340" className="graph">
            {group.map((e, i) => {
              const angle = (i / group.length) * 2 * Math.PI,
                x = 320 + 210 * Math.cos(angle),
                y = 170 + 133 * Math.sin(angle);
              return (
                <g
                  tabIndex={0}
                  role="button"
                  key={i}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter") pick(linked.indexOf(e));
                  }}
                  onClick={() => pick(linked.indexOf(e))}
                >
                  <line
                    x1={320}
                    y1={170}
                    x2={x}
                    y2={y}
                    stroke={e === current ? "#ffc45a" : "#226171"}
                  />
                  <circle
                    cx={x}
                    cy={y}
                    r={8}
                    fill={e === current ? "#ffc45a" : "#65eaf0"}
                  />
                  <text x={x} y={y + 24}>
                    {e.kind} {linked.indexOf(e) + 1}
                  </text>
                  <title>{e.value}</title>
                </g>
              );
            })}
            <rect x={190} y={152} width={260} height={36} fill="#10333d" />
            <text x={320} y={175}>
              {host.slice(0, 31)}
            </text>
          </svg>
          {current && (
            <>
              <a href={current.url} target="_blank" rel="noreferrer">
                {current.value} ↗
              </a>
              <p>
                {current.source} · observed {when(current.observed)} · fetched{" "}
                {when(current.fetched)}
              </p>
            </>
          )}
          {linked.map((e, i) => (
            <button className="tool" key={i} onClick={() => pick(i)}>
              {i + 1} / {e.kind} · {e.value}
            </button>
          ))}
        </>
      ) : (
        <p>
          No matching domains. Load a local inventory or connect public feeds.
        </p>
      )}
    </>
  );
}
export type { Edge };
