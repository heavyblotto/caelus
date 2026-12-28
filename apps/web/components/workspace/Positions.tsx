"use client";

import { useId, useState } from "react";
import { BODIES, fmtLon, type Chart } from "caelus";
import { bodyName } from "./util";

/** Rows a phone shows before "Show all": the Sun to Saturn, then the two main angles. */
const FIRST_BODIES = 7;
const FIRST_ANGLES = 2;

/** The right column of the chart tool. A row selects its body in the figure. */
export default function Positions({
  chart,
  selectedBody,
  hoveredBody,
  onSelectBody,
  onHoverBody,
}: {
  chart: Chart;
  selectedBody: string | null;
  hoveredBody: string | null;
  onSelectBody: (body: string | null) => void;
  onHoverBody: (body: string | null) => void;
}) {
  const core = BODIES as readonly string[];
  const ids = [...core, ...Object.keys(chart.bodies).filter((b) => !core.includes(b))];
  const [all, setAll] = useState(false);
  const tableId = useId();
  const angles: Array<[string, number]> = [
    ["Ascendant", chart.angles.asc],
    ["Midheaven", chart.angles.mc],
    ["Vertex", chart.angles.vertex],
    ["East point", chart.angles.eastPoint],
  ];
  return (
    <div className="chart-positions">
      <h2 className="tool__title">Positions</h2>
      <table id={tableId} data-all={all || undefined}>
        <thead>
          <tr>
            <th scope="col">Body</th>
            <th scope="col">Position</th>
            <th scope="col" className="r">House</th>
            <th scope="col" className="r">°/day</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((b, i) => {
            const p = chart.bodies[b];
            if (!p) return null;
            const selected = selectedBody === b;
            return (
              <tr
                key={b}
                data-extra={(i >= FIRST_BODIES && !selected) || undefined}
                data-selected={selected || undefined}
                data-hovered={hoveredBody === b || undefined}
                onClick={() => onSelectBody(selected ? null : b)}
                onMouseEnter={() => onHoverBody(b)}
                onMouseLeave={() => onHoverBody(null)}
              >
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectBody(selected ? null : b);
                    }}
                  >
                    {bodyName(b)}
                  </button>
                </th>
                <td>{fmtLon(p.lon)}</td>
                <td className="r">{p.house}</td>
                <td className={p.speed < 0 ? "r now" : "r"}>
                  {p.speed < 0 ? "−" : "+"}
                  {Math.abs(p.speed).toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tbody className="chart-positions__angles">
          {angles.map(([name, lon], i) => (
            <tr key={name} data-extra={i >= FIRST_ANGLES || undefined}>
              <th scope="row">{name}</th>
              <td>{fmtLon(lon)}</td>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        className="btn btn-secondary btn-sm chart-positions__more"
        aria-expanded={all}
        aria-controls={tableId}
        onClick={() => setAll(!all)}
      >
        {all ? "Show fewer positions" : `Show all ${ids.filter((b) => chart.bodies[b]).length + angles.length} positions`}
      </button>
      <p className="help">
        A minus sign indicates retrograde motion.
        {chart.unavailable.length
          ? ` Excluded because this date falls outside their ephemeris range: ${chart.unavailable.map(bodyName).join(", ")}.`
          : ""}
      </p>
    </div>
  );
}
