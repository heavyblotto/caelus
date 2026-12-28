"use client";

import { useEffect, useMemo, useState } from "react";
import { astrocartography, angularity, fmtLon, type Engine } from "caelus";
import type { AngleKind } from "caelus-wheel";
import { Measured } from "caelus-widgets/measured";
import CityPicker, { loadCities, type City } from "../CityPicker";
import { WHEEL_THEME_PLOT, WHEEL_LINE_COLORS, WHEEL_LINE_MARKS, WHEEL_LINE_WEIGHTS } from "../../lib/wheelTheme";
import { bodyName, MAP_ANGLES, MAP_BODIES, type MapAngle } from "./util";
import { InteractiveAstroMap } from "./VizBridge";

const ANGLE_NAMES: Record<MapAngle, string> = {
  mc: "Culminating", ic: "Lower meridian", asc: "Rising", dsc: "Setting",
};

/**
 * Where people live, as one dot for each degree square that holds a city. The
 * dots draw the inhabited land well enough to find a coast, from the city list
 * the page already uses.
 */
function useLand(): Array<[lon: number, lat: number]> {
  const [cells, setCells] = useState<Array<[number, number]>>([]);
  useEffect(() => {
    let gone = false;
    loadCities().then((rows) => {
      if (gone) return;
      const seen = new Map<string, [number, number]>();
      for (const [, , lat, lon] of rows) {
        const cell: [number, number] = [Math.round(lon), Math.round(lat)];
        seen.set(cell.join(), cell);
      }
      setCells([...seen.values()]);
    });
    return () => { gone = true; };
  }, []);
  return cells;
}

export default function LocationalMap({
  engine,
  natalJd,
  lat,
  lon,
  place,
  selectedBody,
  hoveredBody,
  onSelectBody,
  onHoverBody,
  onRelocate,
}: {
  engine: Engine;
  natalJd: number;
  lat: number;
  lon: number;
  place?: string;
  selectedBody?: string | null;
  hoveredBody?: string | null;
  onSelectBody?: (body: string | null) => void;
  onHoverBody?: (body: string | null) => void;
  onRelocate: (lat: number, lon: number, place?: string) => void;
}) {
  const [show, setShow] = useState<MapAngle[]>([...MAP_ANGLES]);
  const land = useLand();
  const lines = useMemo(() => {
    try { return astrocartography(engine, natalJd, [...MAP_BODIES]); }
    catch { return null; }
  }, [engine, natalJd]);

  const relocated = useMemo(() => {
    try {
      const c = engine.chartAt(natalJd, lat, lon);
      const angular = Object.entries(c.bodies)
        .filter(([, p]) => p && angularity(p.house) === "angular")
        .map(([b]) => b);
      return { asc: c.angles.asc, mc: c.angles.mc, angular };
    } catch { return null; }
  }, [engine, natalJd, lat, lon]);

  function toggle(a: MapAngle) {
    setShow((cur) => {
      const next = cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a];
      return next.length ? next : cur;
    });
  }

  function onClick(e: React.MouseEvent<HTMLDivElement>) {
    // A click on a line picks its body and leaves the chart where it is.
    if ((e.target as Element).closest("[data-body]")) return;
    const svg = e.currentTarget.querySelector("svg");
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const clickLon = Math.max(-180, Math.min(180, (x / r.width) * 360 - 180));
    const clickLat = Math.max(-90, Math.min(90, 90 - (y / r.height) * 180));
    onRelocate(Math.round(clickLat * 100) / 100, Math.round(clickLon * 100) / 100);
  }

  function onCity(c: City) {
    onRelocate(c.lat, c.lon, `${c.name}, ${c.country}`);
  }

  if (!lines) return <p className="help">Could not generate the astrocartography map for this chart.</p>;

  return (
    <div className="chart-parts">
      <div className="chart-map__controls">
        <fieldset className="chart-checks">
          <legend>Lines</legend>
          {MAP_ANGLES.map((a) => (
            <label key={a} className="chart-check">
              <input type="checkbox" checked={show.includes(a)} onChange={() => toggle(a)} />
              {ANGLE_NAMES[a]}
            </label>
          ))}
        </fieldset>
        <div className="field">
          <span className="field__label">Relocate chart to</span>
          <CityPicker onSelect={onCity} label="Relocate chart to a city" />
        </div>
      </div>
      <div className="locational-map__canvas" onClick={onClick} role="presentation">
        <Measured max={1200}>
          {(width) => {
            const k = width / 360;
            return (
              <InteractiveAstroMap
                lines={lines}
                width={width}
                height={width / 2}
                show={show as AngleKind[]}
                theme={WHEEL_THEME_PLOT}
                colors={WHEEL_LINE_COLORS}
                weights={WHEEL_LINE_WEIGHTS}
                endLabels={WHEEL_LINE_MARKS}
                lineLabels="active"
                observer={{ lat, lonEast: lon, label: place || undefined }}
                selectedBody={selectedBody}
                hoveredBody={hoveredBody}
                onSelectBody={onSelectBody}
                onHoverBody={onHoverBody}
              >
                <path
                  className="chart-map__land"
                  strokeWidth={k * 0.9}
                  d={land.map(([x, y]) => `M${((x + 180) * k).toFixed(1)} ${((90 - y) * k).toFixed(1)}h0`).join("")}
                />
              </InteractiveAstroMap>
            );
          }}
        </Measured>
      </div>
      <div className="chips chart-map__key" role="group" aria-label="Lines of one body">
        {Object.keys(lines).map((b) => (
          <button
            key={b}
            type="button"
            className="chip"
            aria-pressed={selectedBody === b}
            onClick={() => onSelectBody?.(selectedBody === b ? null : b)}
            onMouseEnter={() => onHoverBody?.(b)}
            onMouseLeave={() => onHoverBody?.(null)}
          >
            <svg width="20" height="8" aria-hidden="true">
              <path d="M0 4H20" stroke={WHEEL_LINE_COLORS[b]} strokeWidth={(WHEEL_LINE_WEIGHTS[b] ?? 1) * 1.5} />
            </svg>
            {bodyName(b)}
          </button>
        ))}
      </div>
      <p className="help">
        Solid lines show where a body rises (ASC) or culminates (MC), and dashed lines show where it sets (DSC) or crosses the lower meridian (IC).
        Dots represent cities. Click anywhere on the map or pick a city above to recalculate houses and angles for that location.
        {relocated && (
          <>
            {" "}At the current location, the Ascendant is {fmtLon(relocated.asc).trim()} and the Midheaven is {fmtLon(relocated.mc).trim()}
            {relocated.angular.length ? `, placing ${relocated.angular.map(bodyName).join(", ")} in angular houses` : ""}.
          </>
        )}
      </p>
    </div>
  );
}
