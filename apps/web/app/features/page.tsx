import type { ReactNode } from "react";
import Link from "next/link";
import { A } from "../../components/Prose";
import Caption from "../../components/Caption";
import EntryList from "../../components/EntryList";
import Opener from "../../components/Opener";
import Section from "../../components/Section";
import {
  ConditionBars, EclipseDiscs, EphemerisDrawing, ShadowFan, TwinSunsDrawing, WheelDrawing,
} from "../../components/docs/GuideFigures";
import { CAPABILITY_GROUPS, RUNTIMES, type CapabilityGroupId } from "../../lib/capabilities";
import { FACTS, formatGoldenChecks, formatWorstNano } from "../../lib/facts";
import { INSTRUMENTS } from "../../lib/instruments";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Features",
  description:
    `Everything Caelus computes, by group: charts with ${FACTS.houseSystems} house systems, eclipses and visibility, time searches, shadows, custom worlds, and output, with a comparison of ephemeris and astrology libraries.`,
  path: "/features",
});

const DRAWINGS: Record<CapabilityGroupId, ReactNode> = {
  charts: <WheelDrawing />,
  events: <EclipseDiscs />,
  "finding-times": <ConditionBars />,
  observation: <ShadowFan />,
  worlds: <TwinSunsDrawing />,
  output: <EphemerisDrawing />,
};

/** The named methods, functions, and ranges behind each group's list. */
const DETAILS: Record<CapabilityGroupId, Array<[term: string, text: ReactNode]>> = {
  charts: [
    ["Default bodies", "Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto, Chiron, and the mean and true lunar node."],
    ["House systems", "Placidus, Koch, Porphyry, Equal, Whole-sign, Regiomontanus, Campanus, Alcabitius, Morinus, Meridian, Polich-Page, and Vehlow. Above the polar circles the engine falls back to whole signs and says so."],
    ["Star catalog", <>319 fixed stars, listed by <code>starNames</code>, in the embedded data.</>],
    ["Ayanamsas", "Lahiri, Fagan/Bradley, Krishnamurti, Raman, Yukteshwar, Galactic Center, and Spica."],
    ["Coordinates", "Apparent geocentric or topocentric positions with light-time, annual aberration, IAU 1980 nutation, and Vondrák 2011 precession. Aspects can use great-circle separation."],
    ["Derived charts", "Solar and lunar returns, secondary progressions, solar arc directions, composite and Davison charts, harmonics, draconic charts, antiscia and contra-antiscia, declination parallels, and out-of-bounds status. Dignities include Lilly's weighted score with the degree almuten."],
    ["Hellenistic methods", "The seven sect-aware Hermetic lots, annual and monthly profections with the lord of the year, 75-year firdaria, four levels of zodiacal releasing with the loosing of the bond, and primary directions with Ptolemy or Naibod keys."],
    ["Vedic methods", "Nakshatras with padas and lords; Vimshottari (120-year), Yogini (36-year), and Ashtottari (108-year) dashas; divisional charts D1, D2, D3, D9, D10, D12, and D30; Ashtakavarga; and classical yogas tested against documented conventions."],
    ["Patterns", <><code>detectPatterns</code> also finds mystic rectangles, and <code>chartSignature</code> counts elements and modalities.</>],
    ["Years covered", "The Sun, Moon, major planets, and Pluto are validated against JPL Horizons for AD 1000–3000, and asteroids and Chiron for 1600–2484. Era packs reach 3000 BC."],
  ],
  events: [
    ["Eclipse results", "The place of greatest eclipse, central paths, and for any location the magnitude, obscuration, and contact times."],
    ["Visibility events", "Heliacal risings and settings, inner-planet apparitions, and first lunar crescents, for any place and a range of air clarity."],
    ["Dates before 1582", <><code>julianDay</code> and <code>calendarDate</code> read Julian calendar dates. Before 1948, ΔT follows the Morrison, Stephenson, Hohenkerk, and Zawilski spline back to 720 BC, with its uncertainty stated.</>],
  ],
  "finding-times": [
    ["Long searches", "The turbo tier evaluates segmented Chebyshev polynomials, so a scan over decades runs in milliseconds."],
    ["Scoring", <><code>rankMoments</code> scores candidate windows, and <code>compileForm</code> solves weighted placement constraints.</>],
    ["Sky dating conditions", "Sign placements, longitudes with an orb, arcs, lunar phases, and visibility events."],
    ["Uncertain time results", <><code>chartStability</code> reports angle signs, sect, planet signs, houses, directions, and aspects, with each change timed to about one second.</>],
    ["Electional factors", "Applying and separating aspects, cazimi, combust, and under the beams, planetary hours, void-of-course windows, and angular houses."],
  ],
  observation: [
    ["Scene geometry", <><code>sceneGeometry</code> returns refracted altitude and azimuth, shadow direction and length on flat or sloped ground, camera glare angles, and the tilt of the Moon&apos;s lit edge.</>],
    ["Checking and solving", <><code>verifyObservation</code> tests a stated time and place and says what would have matched. <code>chronolocate</code> finds the times, and <code>geolocate</code> the locations, that fit what was seen.</>],
  ],
  worlds: [
    ["Definition checks", <><code>diagnoseSyntheticSystem</code> finds broken hierarchies, Roche limit breaches, Hill sphere escapes, and orbits that break Kepler&apos;s third law. <code>validateWorldFrame</code> checks the world itself.</>],
    ["Built-in worlds", "Earth and Mars frames ship with the package."],
    ["Bodies in Earth's sky", <><code>registerSyntheticSystem</code> places invented bodies in the real sky, so returns, transits, and the sky view include them.</>],
    ["What it leaves out", "World light is sky geometry. Weather, clouds, and ecology are not modelled."],
  ],
  output: [
    ["Drawing", <>The <code>caelus-wheel</code> components return SVG from the server or in the browser. The sky view gives pixel positions and an image prompt with magnitudes, Moon phase, twilight, and the Milky Way.</>],
    ["Cited facts", <><code>interpretationContext</code> ranks the facts of a chart, and <code>auditCitations</code> checks that a text cites only those ids.</>],
    ["Origin labels", <><code>Realm</code>, <code>TemporalAnchor</code>, and <code>SpatialAnchor</code>.</>],
    ["Canonical output", <><code>canonicalChart</code> and <code>chartDigest</code>.</>],
  ],
};

const instrumentName = (href: string) => INSTRUMENTS.find((i) => i.href === href)?.title;

// ---- comparison ----------------------------------------------------------------
// Taken from each project's own documentation and license, linked in the table.

type Library = {
  name: string;
  href?: string;
  license: string;
  runs: string;
  data: string;
  accuracy: string;
  astrology: string;
};

const LIBRARIES: Library[] = [
  { name: "Caelus", license: "MIT", runs: "TypeScript and Python; browser, edge, and Node.js",
    data: "None needed; about 162 KB gzipped with embedded data", accuracy: "Within 1″ for the Sun to Saturn",
    astrology: `${FACTS.houseSystems} house systems, Chiron, nodes` },
  { name: "Swiss Ephemeris", href: "https://www.astro.com/swisseph/swephinfo_e.htm", license: "AGPL-3.0, or 700 CHF",
    runs: "C; native Node.js and WASM ports", data: "Data files for full precision; ports are 250 KB to 1.7 MB",
    accuracy: "0.001″", astrology: "Many house systems, Chiron, nodes" },
  { name: "Kerykeion", href: "https://kerykeion.net/", license: "AGPL", runs: "Python",
    data: "JPL DE440s by default", accuracy: "Depends on backend", astrology: "Several house systems" },
  { name: "Immanuel", href: "https://github.com/theriftlab/immanuel-python", license: "AGPL", runs: "Python",
    data: "Swiss Ephemeris files", accuracy: "That of Swiss Ephemeris", astrology: "Several house systems" },
  { name: "celestine", href: "https://github.com/Anonyfox/celestine", license: "MIT", runs: "JavaScript",
    data: "None needed; 59 KB gzipped", accuracy: "Sub-arcsecond (claimed)", astrology: "Houses in 7 systems, Chiron, nodes" },
  { name: "Circular Natal JS", href: "https://github.com/0xStarcat/CircularNatalHoroscopeJS", license: "Unlicense",
    runs: "JavaScript, in the browser", data: "None needed", accuracy: "Not published", astrology: "Houses in 7 systems" },
  { name: "Astronomy Engine", href: "https://github.com/cosinekitty/astronomy", license: "MIT",
    runs: "TypeScript and other languages; browser and edge", data: "None needed; 41 KB gzipped", accuracy: "±60″",
    astrology: "None" },
  { name: "astronomia", href: "https://www.npmjs.com/package/astronomia", license: "MIT", runs: "JavaScript",
    data: "48 KB gzipped plus VSOP data", accuracy: "Sub-arcsecond planets", astrology: "None" },
  { name: "ephemeris", href: "https://www.npmjs.com/package/ephemeris", license: "GPL-3.0",
    runs: "JavaScript; not updated since about 2020", data: "235 KB minified", accuracy: "Under 0.1″ planets, about 3″ Moon",
    astrology: "No houses" },
  { name: "Skyfield", href: "https://rhodesmill.org/skyfield/", license: "MIT", runs: "Python",
    data: "JPL files, 32 MB to 3.1 GB", accuracy: "Milliarcsecond (JPL)", astrology: "None" },
];

const COMPUTED = ["Caelus", "Swiss Ephemeris", "Kerykeion", "Immanuel", "Circular Natal JS", "Astronomy Engine"];

const ROWS: Array<[label: string, cells: string[]]> = [
  ["Positions and aspects", ["yes", "yes", "yes", "yes", "yes", "positions only"]],
  ["Sidereal zodiacs", [`${FACTS.siderealAyanamsas} ayanamsas`, "yes", "yes", "yes", "yes", "no"]],
  ["Eclipses, rise and set, stations", ["yes", "yes", "yes", "no", "no", "yes"]],
  ["Shadows and checking a claimed time", ["yes", "no", "no", "no", "no", "no"]],
  ["Returns and progressions", ["yes", "no", "yes", "yes", "no", "no"]],
  ["Hellenistic lots, profections, releasing", ["yes", "no", "yes", "no", "no", "no"]],
  ["Vedic dashas, divisional charts, yogas", ["yes", "no", "no", "no", "no", "no"]],
  ["Aspect patterns", ["yes", "no", "no", "no", "no", "no"]],
  ["Sky dating", ["yes", "no", "no", "no", "no", "no"]],
  ["Uncertain birth times", ["yes", "no", "no", "no", "no", "no"]],
  ["Chart digests", ["yes", "no", "no", "no", "no", "no"]],
  ["MCP server", ["yes", "no", "no", "no", "no", "no"]],
  ["Independent of Swiss Ephemeris", ["yes", "is the source", "optional backend", "no", "yes", "yes"]],
  ["Accuracy published and tested", ["yes", "reference", "depends on backend", "via Swiss Ephemeris", "no", "yes"]],
];

function Cell({ value }: { value: string }) {
  if (value === "yes") {
    return (
      <td>
        <svg className="tick" viewBox="0 0 16 16" role="img" aria-label="Yes">
          <path d="M3 8.5l3.5 3.5L13 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </td>
    );
  }
  if (value === "no") {
    return (
      <td className="cross">
        <span aria-hidden="true">–</span>
        <span className="visually-hidden">Not built in</span>
      </td>
    );
  }
  return <td>{value}</td>;
}

export default function Features() {
  return (
    <main>
      <div className="landing features">
        <Opener
          layout="wide"
          title="Features"
          lead="Everything Caelus computes, sorted by the question it answers. Each entry links to the guide that teaches it."
          figure={
            <ul className="group-panels">
              {CAPABILITY_GROUPS.map((g) => (
                <li key={g.id}>
                  <a href={`#${g.id}`} className="card-link">
                    <span className="card-link__drawing">{DRAWINGS[g.id]}</span>
                    <span className="card-link__question">{g.title}</span>
                    <span className="card-link__result">{g.question}</span>
                  </a>
                </li>
              ))}
            </ul>
          }
          caption="Each drawing is computed when this page is built: a birth chart from 1990, the August 2026 eclipse from Madrid, three conditions tested through 2026, a stick's shadow on the June solstice, two suns over an invented moon, and two years of planet longitudes."
        />

        {CAPABILITY_GROUPS.map((g) => (
          <Section key={g.id} id={g.id} title={g.title} lead={g.question}>
            <div className="capabilities-wrap">
              <ul className="entries entries--2 capabilities">
                {g.capabilities.map((c) => {
                  const instrument = c.instrument ? instrumentName(c.instrument) : undefined;
                  return (
                    <li key={c.title} className="capability">
                      <h3 className="entry__title">
                        <Link href={c.guide}>{c.title}</Link>
                      </h3>
                      <p className="entry__line">{c.line}</p>
                      {c.instrument && instrument ? (
                        <Link href={c.instrument} className="capability__try">
                          Try it in {instrument}
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <details className="more">
                <summary>Methods and names in {g.title}</summary>
                <dl>
                  {DETAILS[g.id].map(([term, text]) => (
                    <div key={term}>
                      <dt>{term}</dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </div>
          </Section>
        ))}

        <Section
          id="runtimes"
          title="Ways to run it"
          lead={`MIT licensed, with no runtime dependencies. ${formatGoldenChecks()} checks compare TypeScript with Python on every change; they agree to ${formatWorstNano()} nano-arcseconds or better.`}
        >
          <EntryList columns={2} headingLevel={3} entries={RUNTIMES.map((r) => ({ href: r.href, title: r.title, line: r.line }))} />
        </Section>

        <Section
          id="compare"
          title="Compared with other libraries"
          lead="Facts come from each project's documentation and license, reviewed between February and June 2026."
        >
          <figure className="figure">
            <div className="table-scroll">
              <table className="rd stack-table">
                <thead>
                  <tr>
                    <th scope="col">Library</th>
                    <th scope="col">License</th>
                    <th scope="col">Runs in</th>
                    <th scope="col">Data and size</th>
                    <th scope="col">Stated accuracy</th>
                    <th scope="col">Astrology</th>
                  </tr>
                </thead>
                <tbody>
                  {LIBRARIES.map((l) => (
                    <tr key={l.name}>
                      <th scope="row">{l.href ? <A href={l.href}>{l.name}</A> : l.name}</th>
                      <td data-label="License">{l.license}</td>
                      <td data-label="Runs in">{l.runs}</td>
                      <td data-label="Data and size">{l.data}</td>
                      <td data-label="Stated accuracy">{l.accuracy}</td>
                      <td data-label="Astrology">{l.astrology}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Caption>
              Swiss Ephemeris is dual-licensed: AGPL-3.0, or a paid Professional License from Astrodienst. Its built-in
              Moshier mode runs without data files at lower precision. Kerykeion 6.1 uses libephemeris by default and
              offers Swiss Ephemeris as an option. celestine is the closest match to Caelus under an MIT license; the
              version reviewed is 0.2.1, from January 2026.
            </Caption>
          </figure>

          <figure className="figure">
            <div className="table-scroll" tabIndex={0} role="region" aria-label="What each library computes">
              <table className="rd check-table">
                <thead>
                  <tr>
                    <th scope="col">Built in</th>
                    {COMPUTED.map((name) => (
                      <th scope="col" key={name}>{name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map(([label, cells]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      {cells.map((v, i) => <Cell key={COMPUTED[i]} value={v} />)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Caption>
              A tick means built in; a dash means outside that library&apos;s scope. Kerykeion writes charts as XML for
              language models and has no MCP server. Caelus publishes its error for every body on{" "}
              <A href="/validation">Accuracy</A>.
            </Caption>
          </figure>
        </Section>
      </div>
    </main>
  );
}
