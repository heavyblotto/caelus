"use client";

import type { StarParan } from "caelus";
import { bodyName } from "./workspace/util";

export interface StarsData {
  conjunctions: Array<{ body: string; star: string; orb: number }>;
  parans: StarParan[];
}

/** Bright stars beside a body in longitude, and Brady parans for the latitude. */
export default function StarsTab({ stars }: { stars: StarsData }) {
  return (
    <div className="chart-summary">
      <section className="chart-part">
        <h3>Bright stars within 1° of a body</h3>
        {stars.conjunctions.length === 0 ? (
          <p>None.</p>
        ) : (
          <ul className="chart-list">
            {stars.conjunctions.map((h, i) => (
              <li key={i}><span>{bodyName(h.body)} on {h.star}</span> <span>orb {h.orb}°</span></li>
            ))}
          </ul>
        )}
        <p className="help">Measured in longitude, for stars of magnitude 2.5 and brighter from the 319-star catalog.</p>
      </section>
      <section className="chart-part">
        <h3>Parans</h3>
        {stars.parans.length === 0 ? (
          <p>None within 12 minutes.</p>
        ) : (
          <ul className="chart-list">
            {stars.parans.map((p, i) => (
              <li key={i}>
                <span>{p.star} ({p.star_angle}) with {bodyName(p.body)} ({p.body_angle})</span>
                <span>{Math.round(p.gap_min)} min apart</span>
              </li>
            ))}
          </ul>
        )}
        <p className="help">A star and a body on the horizon or the meridian together, that day at that latitude.</p>
      </section>
    </div>
  );
}
