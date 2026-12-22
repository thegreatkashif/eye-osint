import { useState, useEffect } from "react";
import type { Pos } from "./types";
type City = Pos & { name: string; country: string; id: number };
export function CitySearch({
  query,
  go,
}: {
  query: string;
  go: (p: Pos) => void;
}) {
  const [rows, set] = useState<City[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    set([]);
    if (query.trim().length < 2) return;
    const timer = setTimeout(
      () =>
        fetch("./api/places?q=" + encodeURIComponent(query.trim()), {
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : []))
          .then(set)
          .catch(() => {}),
      150,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  return (
    <>
      {rows.length > 0 && (
        <p>
          City coordinates from{" "}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>
        </p>
      )}
      {rows.map((r) => (
        <button className="tool" key={r.id} onClick={() => go(r)}>
          {r.name}, {r.country}{" "}
          <span>
            {r.lat.toFixed(2)} / {r.lon.toFixed(2)}
          </span>
        </button>
      ))}
    </>
  );
}
