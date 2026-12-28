import {
  lots, HERMETIC_LOTS, fmtLon,
  profectionAt,
  firdaria, isDayChart,
  zrRelease, zrAt,
  primaryDirections,
} from "caelus";
import { GLYPHS } from "caelus-wheel";
import {
  sampleEngine, SAMPLE, SAMPLE_JD, TARGET_JD, TARGET, jdToDate,
} from "../../lib/sample-chart";
import { DocFigure } from "./DocFigure";

const { lat, lon } = SAMPLE;

/** The seven Hermetic lots of the sample natal. */
export function LotsTable() {
  const l = lots(sampleEngine, SAMPLE_JD, lat, lon);
  return (
    <DocFigure caption={<>The seven Hermetic lots of the sample chart ({l.day ? "a day chart" : "a night chart"}). Fortune and Spirit are symmetric about the Ascendant.</>}>
      <table className="rd doc-table">
        <tbody>
          {HERMETIC_LOTS.map((name) => (
            <tr key={name}>
              <td className="mute">{name}</td>
              <td>{fmtLon(l[name])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DocFigure>
  );
}

/** Annual and monthly profection of the sample natal at the fixed target date. */
export function ProfectionPanel() {
  const p = profectionAt(sampleEngine, SAMPLE_JD, TARGET_JD, lat, lon);
  return (
    <DocFigure caption={<>Profection at {TARGET.y}-{String(TARGET.mo).padStart(2, "0")}-{String(TARGET.d).padStart(2, "0")}, age {p.age_years}. The lord of the year rules the profected sign; the monthly profection advances one further sign per twelfth of the year.</>}>
      <table className="rd doc-table">
        <tbody>
          <tr>
            <td className="mute">annual (age {p.age_years})</td>
            <td>house {p.annual.house}</td>
            <td>{p.annual.sign}</td>
            <td>lord {GLYPHS[p.annual.lord] ?? ""} {p.annual.lord}</td>
          </tr>
          <tr>
            <td className="mute">monthly (month {p.month})</td>
            <td>house {p.monthly.house}</td>
            <td>{p.monthly.sign}</td>
            <td>lord {GLYPHS[p.monthly.lord] ?? ""} {p.monthly.lord}</td>
          </tr>
        </tbody>
      </table>
    </DocFigure>
  );
}

/** The nine firdaria major periods, with the one active at the target marked. */
export function FirdariaTimeline() {
  const day = isDayChart(sampleEngine, SAMPLE_JD, lat, lon);
  const periods = firdaria(day, SAMPLE_JD);
  return (
    <DocFigure caption={<>The nine firdaria periods (75 years), {day ? "a day chart beginning with the Sun" : "a night chart beginning with the Moon"}. The highlighted row is active at the target date; its sub-period lord comes from <code>firdariaAt</code>.</>}>
      <table className="rd doc-table">
        <tbody>
          {periods.map((per) => {
            const active = per.start <= TARGET_JD && TARGET_JD < per.end;
            return (
              <tr key={per.lord} className={active ? "is-current" : undefined}>
                <td>
                  {GLYPHS[per.lord] ?? ""} {per.lord}
                </td>
                <td className="mute">{per.years}y</td>
                <td className="mute">{jdToDate(per.start)} → {jdToDate(per.end)}</td>
                <td>{active ? "active at the target date" : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DocFigure>
  );
}

/** The L1 zodiacal-releasing periods from Spirit, with the active level shown. */
export function ReleasingPanel() {
  const z = zrAt(sampleEngine, SAMPLE_JD, TARGET_JD, lat, lon, "spirit");
  // The L1 timeline needs the Lot of Spirit's sign index; derive it once.
  const l = lots(sampleEngine, SAMPLE_JD, lat, lon);
  const lotSign = ((Math.floor(l.spirit / 30) % 12) + 12) % 12;
  const periods = zrRelease(lotSign, SAMPLE_JD, 1, 100);
  return (
    <DocFigure caption={<>Zodiacal releasing from the Lot of Spirit ({z.lot_sign}). The L1 periods release sign by sign in 360-day years; the loosing of the bond (<code>lb</code>) jumps to the opposite sign. Active at the target: L1 {z.l1} › L2 {z.l2} › L3 {z.l3} › L4 {z.l4}.</>}>
      <table className="rd doc-table">
        <tbody>
          {periods.map((per, i) => {
            const active = per.start <= TARGET_JD && TARGET_JD < per.end;
            return (
              <tr key={i} className={active ? "is-current" : undefined}>
                <td>{per.sign}</td>
                <td className="mute">{jdToDate(per.start)} → {jdToDate(per.end)}</td>
                <td className="mute">{per.lb ? "loosing of the bond" : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DocFigure>
  );
}

/** Primary directions to the four angles, soonest first. */
export function DirectionsTable() {
  const dirs = primaryDirections(sampleEngine, SAMPLE_JD, lat, lon).slice(0, 10);
  return (
    <DocFigure caption={<>Direct primary directions of the seven traditional planets to the four angles (Naibod key), soonest first. The age is the arc of diurnal rotation converted by the time key.</>}>
      <table className="rd doc-table">
        <tbody>
          {dirs.map((d, i) => (
            <tr key={i}>
              <td className="mute">{GLYPHS[d.body] ?? ""} {d.body}</td>
              <td>→ {d.angle}</td>
              <td className="mute">age {d.years.toFixed(1)}</td>
              <td className="mute">{jdToDate(d.jd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </DocFigure>
  );
}
