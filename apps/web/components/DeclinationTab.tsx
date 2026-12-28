"use client";

import type { DeclinationPair } from "caelus";
import { bodyName } from "./workspace/util";

export interface DeclData {
  bodies: Array<{ body: string; dec: number; oob: boolean }>;
  pairs: DeclinationPair[];
}

/** Declination of each body, the ones out of bounds, and parallels. */
export default function DeclinationTab({ decl }: { decl: DeclData }) {
  return (
    <div className="chart-summary">
      <section className="chart-part">
        <h3>Declinations</h3>
        <ul className="chart-list">
          {decl.bodies.map(({ body, dec, oob }) => (
            <li key={body}>
              <span>{bodyName(body)}</span>
              <span>{oob ? "out of bounds, " : ""}{dec >= 0 ? "+" : "−"}{Math.abs(dec).toFixed(2)}°</span>
            </li>
          ))}
        </ul>
        <p className="help">Out of bounds means farther from the equator than the Sun ever goes, about 23.4°.</p>
      </section>
      <section className="chart-part">
        <h3>Parallels and contraparallels within 1°</h3>
        {decl.pairs.length === 0 ? (
          <p>None.</p>
        ) : (
          <ul className="chart-list">
            {decl.pairs.map((p, i) => (
              <li key={i}>{bodyName(p.a)} {p.kind} {bodyName(p.b)}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
