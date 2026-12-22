import { useState } from "react";
import { geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import earth from "world-atlas/countries-110m.json";

const topology = earth as unknown as Topology<{
  countries: GeometryCollection<{ name: string }>;
}>;
const land = feature(topology, topology.objects.countries).features;

export default function Globe({
  choose,
}: {
  choose: (country: string) => void;
}) {
  const [angle, setAngle] = useState(-38);
  const path = geoPath(
    geoOrthographic().rotate([angle, -19]).scale(132).translate([150, 150]),
  );
  return (
    <div className="planet">
      <svg
        viewBox="0 0 300 300"
        aria-label="World map. Select a country to fill the search field."
      >
        <circle
          cx="150"
          cy="150"
          r="146"
          fill="none"
          stroke="#508485"
          strokeDasharray="1 5"
        />
        <circle cx="150" cy="150" r="132" fill="#0a222e" stroke="#53d8cd" />
        <path
          d={path(geoGraticule10()) ?? ""}
          fill="none"
          stroke="#246060"
          strokeWidth=".45"
        />
        {land.map((country, i) => (
          <path
            key={i}
            className="country"
            d={path(country) ?? ""}
            onClick={() => choose(country.properties.name)}
          >
            <title>{country.properties.name}</title>
          </path>
        ))}
      </svg>
      <div className="orbit">
        <button aria-label="Rotate west" onClick={() => setAngle(angle + 45)}>
          ←
        </button>
        Select a country
        <button aria-label="Rotate east" onClick={() => setAngle(angle - 45)}>
          →
        </button>
      </div>
    </div>
  );
}
