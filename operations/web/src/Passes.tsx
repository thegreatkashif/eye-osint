import { useState, useMemo } from "react";
import { places, when, type Item } from "./types";
import { passes } from "./orbit";
export function Passes({ item, clock }: { item: Item; clock: number }) {
  const [site, choose] = useState("Delhi");
  const start =
    item.source === "satellite.js"
      ? item.observed
      : Math.floor(clock / 60) * 60;
  const list = useMemo(
    () => passes(item.data, start, places[site]),
    [site, item, start],
  );
  return (
    <div>
      <p>Estimated passes above 10° in 24h from {when(start)} · 30s sampling</p>
      <select
        aria-label="Pass observer"
        value={site}
        onChange={(e) => choose(e.target.value)}
      >
        {Object.keys(places).map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      {list.length ? (
        list.map((p) => (
          <p key={p.start}>
            {when(p.start)} · {Math.round((p.end - p.start) / 60)} min · peak{" "}
            {p.peak.toFixed(1)}°
          </p>
        ))
      ) : (
        <p>No qualifying passes</p>
      )}
    </div>
  );
}
