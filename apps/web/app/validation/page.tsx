import accuracy from "caelus/accuracy.json";
import horizons from "../../../../packages/caelus/horizons-accuracy.json";
import CodeBlock from "../../components/CodeBlock";
import { AccuracyFigure, bodyName } from "../../components/EvidenceFigures";
import { Figure } from "../../components/Caption";
import { A, Code, H2, H3, Lead, P } from "../../components/Prose";
import { formatGoldenChecks, formatHouseSystemsProse, formatWorstNanoProse } from "../../lib/facts";
import { pageMetadata } from "../../lib/seo";
import { SITE } from "../../lib/site";

export const metadata = pageMetadata({
  title: "Accuracy",
  description: `Measured errors for every body and event Caelus computes, how they were measured against JPL Horizons and Swiss Ephemeris, and the ${formatGoldenChecks()} golden checks that hold the TypeScript engine to them.`,
  path: "/validation",
});

/** Arcseconds unless the figure already carries a unit, such as seconds or magnitudes. */
const withUnit = (v: string) => (/^[\d.]+$/.test(v) ? `${v}″` : v === "—" ? "–" : v);

const bound = (label: string) => accuracy.summary.find((s) => s.label === label)?.bound.replace("≤ ", "") ?? "";

// The largest difference from Horizons, 1900 to 2099, for a group of bodies.
const core = horizons.bands["1900-2099"];
const worst = (...names: Array<keyof typeof core.bodies>) =>
  Math.max(...names.map((n) => core.bodies[n])).toFixed(2);

const LAYERS: Array<[string, React.ReactNode]> = [
  ["Planet and Moon longitudes", "JPL Horizons (DE441) across 1000–3000, and Swiss Ephemeris across 1001–2999"],
  ["House cusps (additional systems)", <><Code>swe_houses_armc</Code>, including high-latitude cases</>],
  ["Vertex and east point", <Code key="v">swe_houses_armc</Code>],
  ["Rise, set, meridian transit", <>Root-finding against <Code>swe_rise_trans</Code></>],
  ["Crossings and lunar phases", <><Code>swe_solcross</Code> and <Code>swe_mooncross</Code></>],
  ["Eclipse types", "All 181 eclipses from 1990 to 2030, with zero mismatches"],
];

/** Notes in full sentences where accuracy.json keeps working shorthand. */
const NOTES: Record<string, string> = {
  "Moon (precise tier)": "Fitted to JPL DE423, which differs from DE440 by less than 0.1″ over this span",
  "Moon (embedded series)": "The shortened ELP series with 60 terms",
  Uranus: "The series is shortened; the complete VSOP87 stays within 1″",
  Neptune: "The series is shortened; the complete VSOP87 stays within 1″",
  Pluto: "Compared with the built-in Pluto of Swiss Ephemeris over the modern era. The fit to JPL Horizons, 1000–3000, is within about 0.005″",
  Chiron: "Fitted to JPL Horizons, 1600–2484, close to the full span Horizons serves",
  "True node": "Compared with JPL DE431. Against the built-in lunar theory of Swiss Ephemeris the difference reaches 50″, with a median of 8″ over 300 dates, and that error belongs to the theory",
  "Mean Lilith": "The mean lunar apogee on the inclined orbit; latitude within 0.1″",
  "Sidereal longitudes": "The zodiac offset agrees with Swiss Ephemeris within 0.005″, and each body adds its own error above",
  "RA / Dec": "The rotation is exact, so the error is that of each body, with the Moon the largest",
  "Topocentric Moon": "The parallax model adds at most 0.1″",
  "House cusps, 8 new systems": "Koch, Regiomontanus, Campanus, Alcabitius, Morinus, Meridian, Polich-Page, and Vehlow match Swiss Ephemeris exactly in 200 cases each, polar latitudes included",
  "Vertex / east point": "Match Swiss Ephemeris exactly",
  Magnitudes: "Mallama 2018 for the planets, and Allen's law for the Moon up to a phase angle of 140°",
  "Rise/set/meridian transit": "Compared with Swiss Ephemeris in 48 cases for each body, polar latitudes included",
  "Crossings / lunar phases": "Compared with the crossing functions of Swiss Ephemeris",
  Stations: "Speed passes through zero so slowly that a difference under 1″ in longitude moves the time by up to a minute",
  "True Lilith (osc. apogee)": "Very sensitive to the lunar theory, so software packages disagree at this scale",
  "Ceres, Pallas, Juno, Vesta, Pholus": "Fitted to JPL Horizons, 1600–2484, within 0.000005 AU, and reduced the same way as Chiron. Not compared with Swiss Ephemeris",
  "Uranian bodies (Cupido…Poseidon)": "Fixed orbits of the Hamburg School, fitted to the definitions in Swiss Ephemeris. The practice works in arcminutes",
  "Fixed stars (319-star catalog)": "Positions and motions from the HYG catalog, compared with Swiss Ephemeris given the same rows",
  "Star-anchored ayanamsas": "The two zodiacs tied to a star follow the star's own error, within 0.3″, plus that of each body",
  "Gauquelin sectors": "From the rise and set of the disc center with refraction, and exact to the error of rise and set",
  "Eclipses (solar + lunar)": "Time of maximum. All 181 types from 1990 to 2030 match (92 lunar and 89 solar), and lunar magnitudes agree within 0.0013. Contact times are usually within 15 s, and grazing eclipses within minutes. This row does not measure ground paths, which are computed separately",
};

export default function Accuracy() {
  return (
    <>
      <h1>Accuracy</h1>
      <Lead>
        From AD 1000 to 3000, the Sun and the planets to Saturn stay within {bound("Sun–Saturn")}.
        The Moon stays within {bound("Moon (1920–2080 tier)")} from 1920 to 2080.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            Largest and RMS position error for each body in arcseconds (″), on a logarithmic scale, from{" "}
            <A href={`${SITE.repo}/blob/main/packages/caelus/accuracy.json`}>
              <Code>accuracy.json</Code>
            </A>
            . The line at 60″ is one arcminute, the precision astrology software usually displays.
          </>
        }
      >
        <AccuracyFigure />
      </Figure>

      <H2 id="how-it-was-measured">How it was measured</H2>
      <P>
        Accuracy is checked in two stages. First, the Python reference is compared with JPL Horizons
        (DE441) across 1000–3000 and with Swiss Ephemeris 2.10 at 200 random times between 1001 and
        2999. The Swiss comparison uses apparent geocentric ecliptic longitude at
        the true equinox of date, plus angles and house cusps at latitudes that reach Iceland.
        Second, CI replays {formatGoldenChecks()} golden checks exported from that reference against
        the TypeScript engine on every commit.
      </P>

      <H2 id="all-measured-errors">All measured errors</H2>
      <P>
        Table 1 gives each error with its unit: arcseconds (″) for positions, seconds of time for
        events, and magnitudes for brightness. Notes name the comparison where it differs from the
        method above.
      </P>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="All measured errors">
        <table className="data-table">
          <caption className="caption">Table 1. Largest and RMS error for every body, angle, and event.</caption>
          <thead>
            <tr>
              <th scope="col">What</th>
              <th scope="col" className="r">Largest</th>
              <th scope="col" className="r">RMS</th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {accuracy.bodies.map((row) => (
              <tr key={row.name}>
                <th scope="row">{bodyName(row.name)}</th>
                <td className="r num" data-label="Largest">{withUnit(row.max)}</td>
                <td className="r num" data-label="RMS">{withUnit(row.rms)}</td>
                <td>{NOTES[row.name] ?? row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2 id="two-independent-benchmarks">Two independent benchmarks</H2>
      <P>
        <A href="https://www.astro.com/swisseph/swephinfo_e.htm">Swiss Ephemeris</A> is the primary
        calibration target because it shares the apparent-place definition used here, so agreement
        with it is agreement with standard astrological software. Caelus uses it only in automated
        tests and ships none of its code or data files.
      </P>
      <P>
        <A href="https://ssd.jpl.nasa.gov/horizons/">JPL Horizons</A> comes from different underlying
        integrations and gives equatorial right ascension and declination, so checking against both
        catches frame errors and shared textbook biases. Between 1900 and 2099, apparent positions
        at {core.epochs} epochs match Horizons within{" "}
        {worst("sun", "mercury", "venus", "mars")}″ for the Sun and inner planets, {worst("moon")}″
        for the Moon, and {worst("jupiter", "saturn", "uranus", "neptune", "pluto")}″ for Jupiter to
        Pluto.
      </P>

      <H2 id="typescript-against-python">TypeScript against Python</H2>
      <P>
        Each model is written first in the Python reference, which exports JSON fixtures for
        positions and events at fixed timestamps. The golden checks cover body longitudes,
        timescales, nutation, all {formatHouseSystemsProse()} house systems, fixed stars, Gauquelin
        sectors, eclipses, speeds, retrograde flags, and high-latitude Placidus fallbacks. A feature
        merges only when the reference, the fixtures, and the TypeScript engine match.
      </P>
      <P>
        The largest difference across the suite is {formatWorstNanoProse()}. That figure says how
        closely the two implementations agree, because both execute matching IEEE 754
        floating-point operations. The error against the sky is the one in Table 1.
      </P>
      <P>
        The core engine performs no file or network I/O and takes its coefficient tables as plain
        data, so the implementation that is tested is the one that runs in browsers, edge workers,
        and Node.js.
      </P>

      <H2 id="what-each-layer-is-checked-against">What each layer is checked against</H2>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="What each layer is checked against">
        <table className="data-table">
          <caption className="caption">Table 2. The comparison behind each kind of result.</caption>
          <thead>
            <tr>
              <th scope="col">Layer</th>
              <th scope="col">Checked against</th>
            </tr>
          </thead>
          <tbody>
            {LAYERS.map(([layer, against]) => (
              <tr key={layer}>
                <th scope="row">{layer}</th>
                <td>{against}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H3 id="independent-cross-checks">Independent cross-checks</H3>
      <P>
        The lunar Chebyshev fit against JPL DE423 has a residual of 0.19 km (about 0.1″). The Chiron
        fit from JPL Horizons agrees with the Swiss Ephemeris asteroid file within 0.85″ in the worst
        case. The MCP aspect-date search was compared with an independent scan and matched all nine
        Mars sextiles over a seven-year window to the minute, including a retrograde triple pass.
      </P>

      <H3 id="astrological-conventions">Astrological conventions</H3>
      <P>
        Hellenistic timing systems and Vedic calculations are deterministic, but classical texts
        sometimes disagree on minor conventions. Where sources diverge, Caelus documents the
        convention it uses (such as Brihat Parashara Hora Shastra or P.V.R. Narasimha Rao&apos;s
        JHora definitions) and locks it into the <Code>validate_jyotish</Code> test suite with source
        citations. That suite does not depend on Swiss Ephemeris.
      </P>

      <H2 id="fitted-models">Fitted models and empirical constants</H2>
      <P>
        Where closed-form formulas are unavailable or too large to bundle, coefficients are fit to
        reference ephemerides and committed alongside the raw samples:
      </P>
      <ul>
        <li>
          <strong>Minor bodies.</strong> Chiron and the major asteroids use Chebyshev polynomials fit
          to JPL Horizons geometric states across 1600–2484 (residuals under 5×10⁻⁶ AU), passed
          through the same geocentric reduction as the planets.
        </li>
        <li>
          <strong>Lunar eclipse magnitude.</strong> The enlargement of Earth&apos;s shadow by the
          atmosphere (the Danjon effect) is fit against Swiss Ephemeris and matches lunar magnitudes
          within 0.0013.
        </li>
        <li>
          <strong>Uranian points.</strong> These hypothetical bodies use fixed orbital elements
          matched to the Hamburg School definitions in Swiss Ephemeris.
        </li>
        <li>
          <strong>Rise, set, and Gauquelin sectors.</strong> The altitude of the disc center and the
          standard refraction follow the Swiss Ephemeris convention for horizon events.
        </li>
      </ul>

      <H2 id="limits">Limits</H2>
      <ul>
        <li>
          <strong>Date range.</strong> The Sun, Moon, planets, and Pluto are checked across AD
          1000–3000. Asteroids and Chiron cover 1600–2484, close to the full span Horizons serves
          for them. The hosted edge API uses the embedded Moon data (1920–2080).
        </li>
        <li>
          <strong>Precession over long spans.</strong> Across 1000–3000, Table 1 compares positions
          without a frame of date. Apparent positions of date also carry a uniform term of about
          3.3″, because Horizons and Caelus use different precession models there.
        </li>
        <li>
          <strong>Moshier mode.</strong> Swiss Ephemeris without its data files uses the Moshier
          theory, which has its own error. The true lunar node agrees within 1″ of JPL DE431 and
          within about 1′ of Moshier, and that gap belongs to Moshier.
        </li>
        <li>
          <strong>Stations.</strong> A planet near a station accelerates by roughly 0.01° per day
          squared, so a sub-arcsecond difference in longitude can move the station by several
          seconds to a minute.
        </li>
        <li>
          <strong>True Lilith.</strong> The osculating lunar apogee amplifies errors in the lunar
          theory by roughly 1/e, so software packages differ at that scale.
        </li>
        <li>
          <strong>Polar houses.</strong> Placidus is undefined above the polar circles. Caelus falls
          back to whole-sign houses there and flags the fallback on the chart.
        </li>
        <li>
          <strong>Birth times and future dates.</strong> A small error in a recorded birth time moves
          the angles and the Moon by much more than the errors above. Dates after 2025 also depend on
          a forecast of ΔT, which{" "}
          <A href="/how-it-was-built#delta-t">How it was built</A> explains.
        </li>
      </ul>

      <H2 id="reproduce">Reproduce the figures</H2>
      <P>
        Clone the <A href={SITE.repo}>repository</A> and run the test suite. The two Python scripts
        repeat the comparisons with Swiss Ephemeris and JPL Horizons.
      </P>
      <CodeBlock
        lang="bash"
        code={`npm install && npm run build && npm test

cd python
python3 validate_swiss.py            # needs pyswisseph
python3 validate_horizons.py --wide  # adds the 1000 to 3000 band`}
      />
      <P>
        If you find a discrepancy against another ephemeris, open an issue with the UTC timestamp and
        coordinates you used.
      </P>
    </>
  );
}
