"use client";

import { type Chart } from "caelus";
import { ASPECT_GLYPH, aspectColor, ASPECTABLE_ORDER } from "../lib/chart-display";
import { bodyName } from "./workspace/util";

/** The triangular grid of aspects between bodies, and the same aspects as a list. */
export default function Aspectarian({
  chart, onIsolate, isolated,
}: {
  chart: Chart;
  /** Show only these two bodies on the wheel. */
  onIsolate?: (bodies: string[]) => void;
  /** The pair shown alone now, as "sun-moon". */
  isolated?: string | null;
}) {
  const present = ASPECTABLE_ORDER.filter((b) => chart.bodies[b]);
  const look: Record<string, { aspect: string; orb: number }> = {};
  for (const a of chart.aspects) look[[a.a, a.b].sort().join("|")] = { aspect: a.aspect, orb: a.orb };

  return (
    <div className="chart-aspects">
      <div className="chart-part">
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Grid of aspects">
          <table className="chart-grid">
            <tbody>
              {present.map((b, i) => (
                <tr key={b}>
                  <th scope="row">{bodyName(b)}</th>
                  {present.slice(0, i).map((other) => {
                    const a = look[[b, other].sort().join("|")];
                    return (
                      <td key={other} title={a ? `${bodyName(b)} ${a.aspect} ${bodyName(other)}, orb ${a.orb}°` : undefined} style={{ color: aspectColor(a?.aspect) }}>
                        {a ? <span aria-label={`${a.aspect} ${bodyName(other)}`}>{ASPECT_GLYPH[a.aspect]}</span> : null}
                      </td>
                    );
                  })}
                  <td className="chart-grid__end" aria-hidden="true">{bodyName(b).slice(0, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="key">
          {(["conjunction", "sextile", "square", "trine", "opposition"] as const).map((a) => (
            <li key={a}>
              <span style={{ color: aspectColor(a) }} aria-hidden="true">{ASPECT_GLYPH[a]}</span> {a.charAt(0).toUpperCase() + a.slice(1)}
            </li>
          ))}
        </ul>
      </div>
      <div className="chart-part">
        <ul className="chart-list chart-list--buttons">
          {chart.aspects.map((a) => {
            const key = `${a.a}-${a.b}`;
            return (
              <li key={`${key}-${a.aspect}`}>
                <button type="button" aria-pressed={isolated === key} onClick={() => onIsolate?.([a.a, a.b])}>
                  <span>{bodyName(a.a)} {a.aspect} {bodyName(a.b)}</span>
                  <span>orb {a.orb}°</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="help">Select an aspect to show only its two bodies on the wheel.</p>
      </div>
    </div>
  );
}
