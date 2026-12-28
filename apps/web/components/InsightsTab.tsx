"use client";

import {
  fmtLon, HERMETIC_LOTS,
  type ChartSignature, type ChartPattern, type DignityScore, type ChartLots, type Profection,
} from "caelus";
import { PATTERN_LABEL } from "../lib/chart-display";
import { bodyName } from "./workspace/util";

const ELEMENTS = ["fire", "earth", "air", "water"] as const;

function dignityLabel(d: DignityScore): string {
  if (d.rulership) return "domicile";
  if (d.exaltation) return "exalted";
  if (d.detriment) return "detriment";
  if (d.fall) return "fall";
  if (d.peregrine) return "peregrine";
  const minor = [d.triplicity && "triplicity", d.term && "term", d.face && "face"].filter(Boolean);
  return minor.length ? minor.join(", ") : "none";
}

export interface InsightsData {
  signature: ChartSignature;
  patterns: ChartPattern[];
  dignities: DignityScore[];
  lots: ChartLots;
  profection: Profection;
  sect: string;
  almuten?: { planet: string; score: number };
}

/** The balance of the chart, its configurations, dignities, lots, and lord of the year. */
export default function InsightsTab({
  insights, focus, onToggle,
}: {
  insights: InsightsData;
  focus: { key: string; bodies: string[] } | null;
  onToggle: (key: string, bodies: string[]) => void;
}) {
  const { signature, patterns, dignities, lots, profection, sect, almuten } = insights;
  const total = ELEMENTS.reduce((s, el) => s + signature.elements[el], 0) || 1;

  return (
    <div className="chart-summary">
      <section className="chart-part">
        <h3>Balance</h3>
        <dl className="chart-bars">
          {ELEMENTS.map((e) => (
            <div key={e}>
              <dt>{bodyName(e)}</dt>
              <dd>
                <span className="chart-bars__track" aria-hidden="true">
                  <span style={{ width: `${(signature.elements[e] / total) * 100}%` }} />
                </span>
                {signature.elements[e]}
              </dd>
            </div>
          ))}
        </dl>
        <p>
          Modalities: {signature.modalities.cardinal} cardinal, {signature.modalities.fixed} fixed, and {signature.modalities.mutable} mutable.
          The chart leans {signature.dominant.element} and {signature.dominant.modality}
          {signature.dominant.sign ? `, with ${signature.dominant.sign} most prominent` : ""}
          {signature.ruler ? `, and ${bodyName(signature.ruler)} as chart ruler` : ""}.
        </p>
      </section>

      <section className="chart-part">
        <h3>Configurations</h3>
        {patterns.length === 0 ? (
          <p>No major aspect patterns found in this chart.</p>
        ) : (
          <>
            <ul className="chart-list chart-list--buttons">
              {patterns.map((p, i) => (
                <li key={i}>
                  <button type="button" aria-pressed={focus?.key === `p${i}`} onClick={() => onToggle(`p${i}`, p.bodies)}>
                    <span>{PATTERN_LABEL[p.kind] ?? p.kind}</span>
                    <span>
                      {p.bodies.map(bodyName).join(", ")}
                      {p.sign ? ` in ${p.sign}` : ""}
                      {p.apex ? `, apex ${bodyName(p.apex)}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="help">Click any configuration to isolate its bodies on the wheel.</p>
          </>
        )}
      </section>

      <section className="chart-part">
        <h3>Dignities in a {sect} chart</h3>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Dignities">
          <table>
            <thead>
              <tr>
                <th scope="col">Body</th>
                <th scope="col" className="r">Score</th>
                <th scope="col">Dignity</th>
                <th scope="col">Term</th>
                <th scope="col">Face</th>
              </tr>
            </thead>
            <tbody>
              {dignities.map((d) => (
                <tr key={d.planet}>
                  <th scope="row">{bodyName(d.planet)}</th>
                  <td className="r">{d.total > 0 ? "+" : d.total < 0 ? "−" : ""}{Math.abs(d.total)}</td>
                  <td>{dignityLabel(d)}</td>
                  <td>{bodyName(d.term_ruler)}</td>
                  <td>{bodyName(d.face_ruler)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {almuten ? <p>Almuten of the Ascendant: {bodyName(almuten.planet)}, with a score of {almuten.score}.</p> : null}
      </section>

      <section className="chart-part">
        <h3>Hermetic lots</h3>
        <ul className="chart-list">
          {HERMETIC_LOTS.map((name) => (
            <li key={name}><span>{bodyName(name)}</span> <span>{fmtLon(lots[name]).trim()}</span></li>
          ))}
        </ul>
      </section>

      <section className="chart-part">
        <h3>Profection today</h3>
        <p>
          At age {profection.age_years}, the annual profection is ruled by {bodyName(profection.annual.lord)} ({profection.annual.sign}, house{" "}
          {profection.annual.house}), and month {profection.month} is ruled by {bodyName(profection.monthly.lord)} ({profection.monthly.sign}).
        </p>
      </section>
    </div>
  );
}
