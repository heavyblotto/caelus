import {
  type Engine,
  aspectBetween, solarPhase, voidOfCourse, planetaryHour, rankMoments,
} from "caelus";
import { toUT } from "caelus-birth";
import { ChartWheel } from "caelus-wheel";
import { wheelThemeAt } from "../../lib/wheelTheme";
import { sampleEngine, jdToMinute } from "../../lib/sample-chart";
import { DocFigure } from "./DocFigure";

const place = { lat: 40.69, lon: -73.99 }; // Brooklyn, NY

/** The exact scoring function from the code sample on this page. */
function electionalScore(engine: Engine, jd: number, lat: number, lon: number): number {
  let score = 0;
  const trine = aspectBetween(engine, "moon", "venus", jd);
  if (trine?.aspect === "trine") score += trine.phase === "applying" ? 3 : 1;
  if (voidOfCourse(engine, jd).isVoid) score -= 4;
  const venus = solarPhase(engine, "venus", jd);
  if (venus === "combust" || venus === "under_beams") score -= 2;
  if (venus === "cazimi") score += 1;
  const hour = planetaryHour(engine, jd, lat, lon);
  if (hour && (hour.ruler === "venus" || hour.ruler === "jupiter")) score += 1;
  return score;
}

const from = toUT({ year: 2026, month: 7, day: 1, hour: 0, minute: 0, ...place });
const until = toUT({ year: 2026, month: 7, day: 4, hour: 0, minute: 0, ...place });

// The same hourly scan the page describes, run at build time over the window.
const ranked = rankMoments(
  { start: from.jdUt, end: until.jdUt, step: 1 / 24, limit: 5 },
  (jd) => electionalScore(sampleEngine, jd, place.lat, place.lon),
);

/** The winning chart plus the five best instants from the live scan. */
export function ElectionalResult() {
  const best = ranked[0];
  const chart = sampleEngine.chartAt(best.jd, place.lat, place.lon, "placidus");
  return (
    <DocFigure
      caption={<>Top result from a 72-sample hourly sweep across the three-day window above ({from.zone}, {jdToMinute(best.jd)} UT, score {best.score}). The table lists the five highest-scoring timestamps.</>}
    >
      <div className="doc-pair">
        <div className="chart-fluid">
          <ChartWheel chart={chart} size={300} theme={wheelThemeAt(290)} labels="none" />
        </div>
        <table className="rd doc-table">
          <thead>
            <tr>
              <th scope="col">rank</th><th scope="col">instant (UT)</th><th scope="col">score</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((m, i) => (
              <tr key={m.jd} className={i === 0 ? "is-current" : undefined}>
                <td>{i + 1}</td>
                <td>{jdToMinute(m.jd)}</td>
                <td>{m.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DocFigure>
  );
}
