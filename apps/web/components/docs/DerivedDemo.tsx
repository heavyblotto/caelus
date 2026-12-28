import {
  solarReturn, declinationAspects, outOfBounds,
  BODIES, julianDay,
  type BodyId,
} from "caelus";
import { ChartWheel, GLYPHS } from "caelus-wheel";
import { wheelThemeAt } from "../../lib/wheelTheme";
import {
  sampleEngine, sampleChart, SAMPLE, SAMPLE_JD, jdToDate, jdToMinute,
} from "../../lib/sample-chart";
import { DocFigure } from "./DocFigure";

const { lat, lon } = SAMPLE;

/** The 2026 solar-return chart of the sample natal, rendered as a wheel. */
export function SolarReturnChart() {
  const [jd] = solarReturn(sampleEngine, SAMPLE_JD, julianDay(2026, 1, 1), julianDay(2027, 1, 1));
  const chart = sampleEngine.chartAt(jd, lat, lon, "placidus");
  return (
    <DocFigure
      center
      caption={<>The 2026 solar return: the Sun back at its natal longitude, {jdToMinute(jd)} UT. Built with one <code>chartAt</code> call at the return instant and drawn with <code>ChartWheel</code>.</>}
    >
      <div className="chart-fluid">
        <ChartWheel chart={chart} size={340} theme={wheelThemeAt(290)} labels="none" />
      </div>
    </DocFigure>
  );
}

/** A decade of solar-return dates. */
export function ReturnsTimeline() {
  const from = julianDay(2026, 1, 1);
  const dates = solarReturn(sampleEngine, SAMPLE_JD, from, from + 365.25 * 10).map(jdToDate);
  return (
    <DocFigure caption={<>Ten years of solar returns starting from {jdToDate(from)}. Because <code>solarReturn</code> accepts a date range, you can generate an entire timeline in a single call.</>}>
      <div className="date-list">
        {dates.map((d) => <span key={d} className="mute">{d}</span>)}
      </div>
    </DocFigure>
  );
}

/** Declinations of the sample chart, out-of-bounds flags, and parallels. */
export function DeclinationTable() {
  const present = BODIES.filter((b) => sampleChart.bodies[b]) as BodyId[];
  const pairs = declinationAspects(sampleEngine, present, SAMPLE_JD);
  return (
    <DocFigure caption={<>Each body&rsquo;s declination, with out-of-bounds (beyond the obliquity, ±23.4°) flagged, and the parallels and contraparallels among them.</>}>
      <div className="doc-pair doc-pair--even">
        <table className="rd doc-table">
          <tbody>
            {present.map((b) => {
              const dec = sampleChart.bodies[b]!.dec;
              const oob = outOfBounds(sampleEngine, b, SAMPLE_JD);
              return (
                <tr key={b}>
                  <td className="mute">{GLYPHS[b] ? `${GLYPHS[b]} ` : ""}{b}</td>
                  <td>{dec >= 0 ? "+" : ""}{dec.toFixed(2)}°</td>
                  <td className="is-exception">{oob ? "out of bounds" : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div>
          <p>Parallels (∥) and contraparallels (⊼) within 1°</p>
          {pairs.length === 0 ? (
            <p>None.</p>
          ) : (
            <ul className="doc-list">
              {pairs.map((p, i) => (
                <li key={i}>{p.a} {p.kind === "parallel" ? "∥" : "⊼"} {p.b} <span className="mute">({p.kind})</span></li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </DocFigure>
  );
}
