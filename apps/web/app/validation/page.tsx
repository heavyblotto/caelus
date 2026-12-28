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
  description: `Measured accuracy for every body and sky event Caelus computes, how each is verified against JPL Horizons and Swiss Ephemeris, and the ${formatGoldenChecks()} golden checks that keep TypeScript and Python in sync.`,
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
  "Moon (precise tier)": "Fitted to JPL DE423, which agrees with DE440 to better than 0.1″ across this range.",
  "Moon (embedded series)": "Uses the abridged 60-term ELP lunar series for compact browser bundles.",
  Uranus: "Uses an abridged VSOP87 series; the full VSOP87 dataset stays within 1″.",
  Neptune: "Uses an abridged VSOP87 series; the full VSOP87 dataset stays within 1″.",
  Pluto: "Compared against Swiss Ephemeris's built-in Pluto over the modern era. The fit to JPL Horizons across 1000–3000 stays within about 0.005″.",
  Chiron: "Fitted to JPL Horizons across 1600–2484, nearly the full span Horizons provides.",
  "True node": "Compared against JPL DE431. Against Swiss Ephemeris's built-in Moshier lunar theory, the difference reaches 50″ (median 8″ across 300 dates) due to the accuracy limits of the Moshier theory.",
  "Mean Lilith": "Mean lunar apogee on the inclined orbit, with latitude within 0.1″.",
  "Sidereal longitudes": "The ayanamsa offset agrees with Swiss Ephemeris within 0.005″, plus each body's individual position error above.",
  "RA / Dec": "The coordinate rotation itself is exact, so the error matches each body's ecliptic error (largest for the Moon).",
  "Topocentric Moon": "The parallax adjustment adds at most 0.1″.",
  "House cusps, 8 new systems": "Koch, Regiomontanus, Campanus, Alcabitius, Morinus, Meridian, Polich-Page, and Vehlow match Swiss Ephemeris exactly across 200 test cases each, including polar latitudes.",
  "Vertex / east point": "Matches Swiss Ephemeris exactly.",
  Magnitudes: "Uses Mallama (2018) for planets and Allen's formula for the Moon up to a 140° phase angle.",
  "Rise/set/meridian transit": "Checked against Swiss Ephemeris across 48 cases per body, including polar latitudes.",
  "Crossings / lunar phases": "Checked against Swiss Ephemeris crossing functions.",
  Stations: "Near a station, planetary speed crosses zero so slowly that a sub-arcsecond longitude difference can shift the station time by up to a minute.",
  "True Lilith (osc. apogee)": "Highly sensitive to small differences in the underlying lunar theory, so ephemeris packages naturally diverge at this scale.",
  "Ceres, Pallas, Juno, Vesta, Pholus": "Fitted to JPL Horizons across 1600–2484 within 0.000005 AU and reduced with the same pipeline as Chiron (not benchmarked against Swiss Ephemeris).",
  "Uranian bodies (Cupido…Poseidon)": "Uses the fixed Hamburg School orbital elements matched to Swiss Ephemeris definitions; typical usage works at arcminute precision.",
  "Fixed stars (319-star catalog)": "Positions and proper motions come from the HYG catalog and match Swiss Ephemeris when given the same catalog entries.",
  "Star-anchored ayanamsas": "The two star-anchored zodiacs carry the anchor star's error (within 0.3″) on top of each body's position error.",
  "Gauquelin sectors": "Derived from disc-center rise and set times with refraction, matching the accuracy of the horizon calculations.",
  "Eclipses (solar + lunar)": "Measures the time of maximum eclipse. All 181 eclipse types from 1990 to 2030 match (92 lunar, 89 solar), and lunar magnitudes agree within 0.0013. Contact times are typically within 15 s (a few minutes for grazing eclipses). Ground paths are computed separately.",
};

export default function Accuracy() {
  return (
    <>
      <h1>Accuracy</h1>
      <Lead>
        Across AD 1000–3000, the Sun and planets through Saturn stay within {bound("Sun–Saturn")}.
        The Moon stays within {bound("Moon (1920–2080 tier)")} from 1920 to 2080.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            Maximum and RMS position error for each body in arcseconds (″) on a logarithmic scale, pulled from{" "}
            <A href={`${SITE.repo}/blob/main/packages/caelus/accuracy.json`}>
              <Code>accuracy.json</Code>
            </A>
            . The line at 60″ marks one arcminute, which is the display precision most astrology software uses.
          </>
        }
      >
        <AccuracyFigure />
      </Figure>

      <H2 id="how-it-was-measured">How accuracy is measured</H2>
      <P>
        We verify accuracy in two stages. First, the Python reference engine is tested against JPL
        Horizons (DE441) across 1000–3000 and against Swiss Ephemeris 2.10 at 200 random timestamps
        between 1001 and 2999. The Swiss Ephemeris check compares apparent geocentric ecliptic
        longitude at the true equinox of date, along with angles and house cusps at latitudes
        reaching Iceland. Second, CI replays {formatGoldenChecks()} golden checks exported from the
        Python reference against the TypeScript engine on every commit.
      </P>

      <H2 id="all-measured-errors">All measured errors</H2>
      <P>
        Table 1 lists each error with its unit: arcseconds (″) for positions, seconds of time for
        events, and magnitudes for brightness. The notes call out any benchmark that differs from
        the two-stage method above.
      </P>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="All measured errors">
        <table className="data-table">
          <caption className="caption">Table 1. Maximum and RMS error for every body, angle, and event.</caption>
          <thead>
            <tr>
              <th scope="col">Body or event</th>
              <th scope="col" className="r">Max error</th>
              <th scope="col" className="r">RMS</th>
              <th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            {accuracy.bodies.map((row) => (
              <tr key={row.name}>
                <th scope="row">{bodyName(row.name)}</th>
                <td className="r num" data-label="Max error">{withUnit(row.max)}</td>
                <td className="r num" data-label="RMS">{withUnit(row.rms)}</td>
                <td>{NOTES[row.name] ?? row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2 id="two-independent-benchmarks">Two independent benchmarks</H2>
      <P>
        <A href="https://www.astro.com/swisseph/swephinfo_e.htm">Swiss Ephemeris</A> is our primary
        calibration target because it uses the same apparent-place conventions as standard
        astrological software. Caelus runs it only inside automated test suites and ships none of
        its code or data files.
      </P>
      <P>
        <A href="https://ssd.jpl.nasa.gov/horizons/">JPL Horizons</A> is built from independent
        numerical integrations and outputs equatorial right ascension and declination, so testing
        against both references catches coordinate-frame mistakes and shared textbook biases.
        Between 1900 and 2099, apparent positions across {core.epochs} epochs match Horizons within{" "}
        {worst("sun", "mercury", "venus", "mars")}″ for the Sun and inner planets, {worst("moon")}″
        for the Moon, and {worst("jupiter", "saturn", "uranus", "neptune", "pluto")}″ for Jupiter
        through Pluto.
      </P>

      <H2 id="typescript-against-python">Keeping TypeScript and Python in sync</H2>
      <P>
        Every astronomical model is written first in the Python reference, which exports JSON
        fixtures for positions and events at fixed timestamps. Those golden checks cover planetary
        longitudes, timescales, nutation, all {formatHouseSystemsProse()} house systems, fixed
        stars, Gauquelin sectors, eclipses, speeds, retrograde flags, and high-latitude Placidus
        fallbacks. Changes merge only when the Python reference, the exported fixtures, and the
        TypeScript engine agree.
      </P>
      <P>
        The largest difference across the entire golden suite is {formatWorstNanoProse()}. Because
        both runtimes perform matching IEEE 754 floating-point math, that number tracks parity
        between TypeScript and Python. Actual accuracy against the sky is shown in Table 1.
      </P>
      <P>
        The core engine performs no file or network I/O and accepts its coefficient tables as plain
        in-memory data, so the exact code path tested in CI is what runs in browsers, edge workers,
        and Node.js.
      </P>

      <H2 id="what-each-layer-is-checked-against">How each layer is verified</H2>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="How each layer is verified">
        <table className="data-table">
          <caption className="caption">Table 2. Reference benchmarks used for each calculation layer.</caption>
          <thead>
            <tr>
              <th scope="col">Layer</th>
              <th scope="col">Verified against</th>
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
        The lunar Chebyshev fit against JPL DE423 has a residual of 0.19 km (about 0.1″). Our Chiron
        fit from JPL Horizons agrees with the Swiss Ephemeris asteroid file within 0.85″ at worst.
        We also cross-checked the MCP aspect-date search against an independent scan, matching all
        nine Mars sextiles over a seven-year window to the minute, including a retrograde triple
        pass.
      </P>

      <H3 id="astrological-conventions">Astrological conventions</H3>
      <P>
        Hellenistic timing techniques and Vedic calculations are deterministic, though classical
        texts occasionally differ on minor conventions. Whenever sources diverge, Caelus documents
        the convention it follows (such as Brihat Parashara Hora Shastra or P.V.R. Narasimha
        Rao&apos;s JHora definitions) and pins it in the <Code>validate_jyotish</Code> test suite
        with citations. That suite runs independently of Swiss Ephemeris.
      </P>

      <H2 id="fitted-models">Fitted models and empirical constants</H2>
      <P>
        When closed-form formulas are unavailable or too large for a browser bundle, we fit compact
        coefficients to reference ephemerides and commit the raw samples alongside them:
      </P>
      <ul>
        <li>
          <strong>Minor bodies.</strong> Chiron and the major asteroids use Chebyshev polynomials
          fitted to JPL Horizons geometric states across 1600–2484 (residuals under 5×10⁻⁶ AU),
          reduced through the same geocentric pipeline as the planets.
        </li>
        <li>
          <strong>Lunar eclipse magnitude.</strong> Atmospheric enlargement of Earth&apos;s shadow
          (the Danjon effect) is calibrated against Swiss Ephemeris, matching lunar magnitudes
          within 0.0013.
        </li>
        <li>
          <strong>Uranian points.</strong> These hypothetical bodies use fixed orbital elements
          matched to the Hamburg School definitions in Swiss Ephemeris.
        </li>
        <li>
          <strong>Rise, set, and Gauquelin sectors.</strong> Disc-center altitude and standard
          atmospheric refraction follow the Swiss Ephemeris convention for horizon events.
        </li>
      </ul>

      <H2 id="limits">Known limits</H2>
      <ul>
        <li>
          <strong>Date range.</strong> The Sun, Moon, major planets, and Pluto are verified across
          AD 1000–3000. Asteroids and Chiron cover 1600–2484, close to the full range Horizons
          serves for them. The hosted edge API uses the embedded Moon dataset (1920–2080).
        </li>
        <li>
          <strong>Precession over long spans.</strong> Across 1000–3000, Table 1 compares positions
          in a common frame. Apparent positions of date carry an additional uniform offset of about
          3.3″ because Horizons and Caelus use different precession models over multi-century spans.
        </li>
        <li>
          <strong>Moshier mode.</strong> When Swiss Ephemeris runs without external data files, it
          falls back to the Moshier analytical theory, which has wider error bounds. Our true lunar
          node agrees within 1″ of JPL DE431 and within about 1′ of Moshier because Moshier&apos;s
          lunar theory has a wider error band than DE431.
        </li>
        <li>
          <strong>Stations.</strong> A planet near a station accelerates by roughly 0.01° per day
          squared, so a sub-arcsecond longitude difference can shift the station timestamp by
          several seconds to a minute.
        </li>
        <li>
          <strong>True Lilith.</strong> The osculating lunar apogee amplifies lunar-theory
          differences by roughly 1/e, so ephemeris packages naturally diverge at that scale.
        </li>
        <li>
          <strong>Polar houses.</strong> Placidus houses are mathematically undefined above the
          polar circles. Caelus falls back to whole-sign houses there and flags the fallback on the
          returned chart.
        </li>
        <li>
          <strong>Birth times and future dates.</strong> Even a few minutes of uncertainty in a
          recorded birth time shifts the Ascendant, house cusps, and Moon far more than the
          ephemeris errors listed above. Dates after 2025 also rely on a ΔT forecast, explained on{" "}
          <A href="/how-it-was-built#delta-t">How it was built</A>.
        </li>
      </ul>

      <H2 id="reproduce">Reproduce these numbers</H2>
      <P>
        Clone the <A href={SITE.repo}>repository</A> and run the test suite locally. The two Python
        validation scripts repeat our full comparisons against Swiss Ephemeris and JPL Horizons.
      </P>
      <CodeBlock
        lang="bash"
        code={`npm install && npm run build && npm test

cd python
python3 validate_swiss.py            # needs pyswisseph
python3 validate_horizons.py --wide  # adds the 1000 to 3000 band`}
      />
      <P>
        If you spot a discrepancy against another ephemeris, open an issue on GitHub with the UTC
        timestamp and observer coordinates you used.
      </P>
    </>
  );
}
