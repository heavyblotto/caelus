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
        <p className="help">A body is out of bounds when its declination exceeds the Sun&apos;s maximum reach of about 23.4° north or south of the celestial equator.</p>
      </section>
      <section className="chart-part">
        <h3>Parallels and contraparallels within 1°</h3>
        {decl.pairs.length === 0 ? (
          <p>No parallels or contraparallels found within 1°.</p>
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
