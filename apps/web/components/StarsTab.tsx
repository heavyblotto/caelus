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
        <h3>Fixed star conjunctions (within 1°)</h3>
        {stars.conjunctions.length === 0 ? (
          <p>No bright fixed stars within 1° of any body.</p>
        ) : (
          <ul className="chart-list">
            {stars.conjunctions.map((h, i) => (
              <li key={i}><span>{bodyName(h.body)} conjunct {h.star}</span> <span>orb {h.orb}°</span></li>
            ))}
          </ul>
        )}
        <p className="help">Measured in ecliptic longitude across stars of magnitude 2.5 or brighter from the 319-star catalog.</p>
      </section>
      <section className="chart-part">
        <h3>Parans</h3>
        {stars.parans.length === 0 ? (
          <p>No parans within 12 minutes.</p>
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
        <p className="help">Parans occur when a fixed star and a planet cross the horizon or meridian at the same time on that day and latitude.</p>
      </section>
    </div>
  );
}
