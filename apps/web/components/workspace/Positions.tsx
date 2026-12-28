"use client";

import { BODIES, fmtLon, type Chart } from "caelus";
import { bodyName } from "./util";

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
  const angles: Array<[string, number]> = [
    ["Ascendant", chart.angles.asc],
    ["Midheaven", chart.angles.mc],
    ["Vertex", chart.angles.vertex],
    ["East point", chart.angles.eastPoint],
  ];
  return (
    <div className="chart-positions">
      <h2 className="tool__title">Positions</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Body</th>
            <th scope="col">Position</th>
            <th scope="col" className="r">House</th>
            <th scope="col" className="r">°/day</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((b) => {
            const p = chart.bodies[b];
            if (!p) return null;
            const selected = selectedBody === b;
            return (
              <tr
                key={b}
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
          {angles.map(([name, lon]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{fmtLon(lon)}</td>
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <p className="help">
        A minus sign marks retrograde motion.
        {chart.unavailable.length
          ? ` Left out, because this date is beyond their data: ${chart.unavailable.map(bodyName).join(", ")}.`
          : ""}
      </p>
    </div>
  );
}
