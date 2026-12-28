import { fmtLon, type BodyId, type HouseSystem, type Zodiac } from "caelus";
import { GLYPHS } from "caelus-wheel";
import { sampleEngine, SAMPLE, SAMPLE_JD } from "../../lib/sample-chart";
import { DocFigure } from "./DocFigure";

const { lat, lon } = SAMPLE;

const SYSTEMS: HouseSystem[] = ["placidus", "koch", "whole_sign", "equal"];

/** The twelve house cusps of the sample chart across four systems. */
export function CuspComparison() {
  const charts = SYSTEMS.map((s) => ({ system: s, chart: sampleEngine.chartAt(SAMPLE_JD, lat, lon, s) }));
  return (
    <DocFigure caption={<>Four house systems compared for the same date and coordinates. The Ascendant and Midheaven remain identical across every system because they come from the horizon and meridian, while the intermediate cusps differ by division method.</>}>
      <table className="rd doc-table">
        <thead>
          <tr>
            <th scope="col">cusp</th>
            {charts.map(({ system }) => <th scope="col" key={system}>{system}</th>)}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 12 }, (_, i) => (
            <tr key={i}>
              <td className="mute">{i + 1}{i === 0 ? " (ASC)" : i === 9 ? " (MC)" : ""}</td>
              {charts.map(({ system, chart }) => (
                <td key={system}>{fmtLon(chart.cusps[i])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </DocFigure>
  );
}

const ZODIACS: Array<[string, Zodiac]> = [
  ["tropical", "tropical"],
  ["lahiri", "sidereal:lahiri"],
  ["fagan/bradley", "sidereal:fagan_bradley"],
  ["krishnamurti", "sidereal:krishnamurti"],
];
const ZBODIES: BodyId[] = ["sun", "moon", "mercury", "venus", "mars"];

/** The same bodies in the tropical zodiac and three sidereal ayanamsas. */
export function ZodiacComparison() {
  return (
    <DocFigure caption={<>Planetary longitudes compared between tropical and three sidereal ayanamsas. Each sidereal mode subtracts its ayanamsa offset, shifting every longitude back by roughly 24°.</>}>
      <table className="rd doc-table">
        <thead>
          <tr>
            <td />
            {ZODIACS.map(([label]) => <th scope="col" key={label}>{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {ZBODIES.map((b) => (
            <tr key={b}>
              <td className="mute">{GLYPHS[b] ? `${GLYPHS[b]} ` : ""}{b}</td>
              {ZODIACS.map(([label, z]) => (
                <td key={label}>{fmtLon(sampleEngine.longitude(b, SAMPLE_JD, { zodiac: z }))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </DocFigure>
  );
}
