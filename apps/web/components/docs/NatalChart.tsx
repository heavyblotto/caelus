import { BODIES, fmtLon } from "caelus";
import { ChartWheel } from "caelus-wheel";
import { wheelThemeAt } from "../../lib/wheelTheme";
import { sampleChart, SAMPLE } from "../../lib/sample-chart";
import { bodyName } from "../workspace/util";
import { DocFigure } from "./DocFigure";

/**
 * The sample natal chart rendered as a wheel beside its positions table: the
 * exact `Chart` object the code sample on this page produces, drawn live.
 */
export function NatalChart() {
  const c = sampleChart;
  return (
    <DocFigure
      caption={
        <>
          The sample chart from the code above: {SAMPLE.label}, {SAMPLE.place}, with {c.houseSystem} houses, drawn by{" "}
          <code>{"<ChartWheel chart={chart} />"}</code> from <code>caelus-wheel</code>.
        </>
      }
    >
      <div className="doc-pair">
        <div className="chart-fluid">
          <ChartWheel chart={c} size={320} theme={wheelThemeAt(290)} labels="none" />
        </div>
        <table className="rd doc-table">
          <tbody>
            {BODIES.map((b) => {
              const p = c.bodies[b];
              return (
                <tr key={b}>
                  <td className="mute">{bodyName(b)}</td>
                  {p ? (
                    <>
                      <td>{fmtLon(p.lon)}{p.retrograde ? " ℞" : ""}</td>
                      <td className="mute">h{p.house}</td>
                    </>
                  ) : (
                    <td className="mute" colSpan={2}>n/a (outside fitted range)</td>
                  )}
                </tr>
              );
            })}
            <tr><td className="mute">ASC</td><td>{fmtLon(c.angles.asc)}</td><td /></tr>
            <tr><td className="mute">MC</td><td>{fmtLon(c.angles.mc)}</td><td /></tr>
          </tbody>
        </table>
      </div>
    </DocFigure>
  );
}
