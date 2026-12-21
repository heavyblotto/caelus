import Link from "next/link";
import { Engine, julianDay } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import HomeLiveIsland from "../components/home/HomeLiveIsland";
import WorldsMiniIsland from "../components/home/WorldsMiniIsland";
import LongitudeScale from "../components/motifs/LongitudeScale";
import Rosette from "../components/motifs/Rosette";
import SummedLine from "../components/motifs/SummedLine";
import { FACTS, formatGoldenChecks, formatWorstNano } from "../lib/facts";
import { SITE } from "../lib/site";
import { CAPABILITIES } from "../lib/showcase";
import { INSTRUMENTS } from "../lib/instruments";
import { pageMetadata } from "../lib/seo";
import { nycCivilNow } from "../lib/nycNow";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "A sky engine for games, apps, and astrology",
  description:
    "Caelus computes planetary positions, eclipses, lighting, and astrological charts for Earth or custom star systems. It runs offline with deterministic output in TypeScript, Python, and MCP under the MIT license.",
  path: "/",
});

const BODIES: Array<[id: string, short: string]> = [
  ["sun", "Su"],
  ["moon", "Mo"],
  ["mercury", "Me"],
  ["venus", "Ve"],
  ["mars", "Ma"],
  ["jupiter", "Ju"],
  ["saturn", "Sa"],
  ["uranus", "Ur"],
  ["neptune", "Ne"],
  ["pluto", "Pl"],
];

const APP_SNIPPET = `const chart = engine.chart(
  2026, 12, 21, 0, 0, 0,
  51.4779, -0.0015, "placidus");`;

const GAME_SNIPPET = `const engine = base.withWorld(world, system);
const sky = sceneGeometry(engine, t, lat, lon);
const year = skyClimate(engine, lat, lon);`;

// A preview of the capability list; the full list is on Features.
const PREVIEW_TITLES = [
  "Charts and houses",
  "Events and eclipses",
  "Physical observation",
  "Sky dating",
  "Interpretation and briefs",
  "MCP server",
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  name: "Caelus",
  description:
    "Deterministic sky engine for games, applications, and astrology in TypeScript, Python, and MCP with zero runtime dependencies and MIT licensing.",
  url: SITE.url,
  codeRepository: SITE.repo,
  programmingLanguage: ["TypeScript", "Python"],
  license: "https://opensource.org/licenses/MIT",
  keywords:
    "sky engine, game development, procedural worlds, ephemeris, astronomy, astrology, natal chart, MCP, TypeScript, Python",
};

const fmtDate = (d: Date) =>
  `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${d.getUTCFullYear()}`;

/**
 * Home orients and routes three kinds of reader: game developers, application
 * developers, and astrologers. It opens on the claim and the summed line,
 * shows one live invented world, gives each reader a sheet with a small figure
 * and three links, shows the real sky beside a preview of the capability
 * table, and closes on the measured proof.
 */
export default function Home() {
  const now = new Date();
  const jd = julianDay(
    now.getUTCFullYear(),
    now.getUTCMonth() + 1,
    now.getUTCDate(),
    now.getUTCHours(),
    now.getUTCMinutes(),
    0,
  );
  const engine = new Engine(embeddedData);
  const marks = BODIES.map(([id, short]) => ({ id, short, lon: engine.position(id, jd).lon }));
  const preview = CAPABILITIES.filter((c) => PREVIEW_TITLES.includes(c.title));
  const stamp = `${fmtDate(now)}, ${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")} UT`;

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="home-page">
        <header className="opener">
          <h1>A sky engine for games, apps, and astrology</h1>
          <p className="opener__lead">
            Use the same deterministic ephemeris library to drive game worlds, power web
            applications, and calculate astrological charts. Every position runs locally from
            published astronomical formulas, so you can reproduce and verify every result.
          </p>
          <div className="opener__actions">
            <code className="install-line">npm install caelus</code>
            <Link href="/games" className="btn btn-primary">
              Explore game worlds
            </Link>
            <Link href="/ephemeris-engine" className="btn btn-secondary">
              Open the Ephemeris Engine
            </Link>
            <Link href="/docs" className="btn btn-secondary">
              Read the docs
            </Link>
          </div>
          <figure className="fig">
            <SummedLine
              jd={jd}
              label="Four periodic terms of the Moon's longitude in grey and their sum in indigo"
            />
            <figcaption className="caption">
              Fig. 1. The four largest periodic terms of the Moon&apos;s longitude and their sum
              over 60 days starting {fmtDate(now)} (mean arguments from Meeus, Chapter 47).
            </figcaption>
          </figure>
        </header>

        <section className="section" aria-label="A live invented world">
          <WorldsMiniIsland />
        </section>

        <section className="section">
          <h2>What you can build with Caelus</h2>
          <div className="sheets">
            <div className="sheet">
              <h3>Game worlds</h3>
              <p>
                Define a star system once to query sun and moon positions, twilight stages,
                eclipses, and yearly sky climate for any site. Caelus handles the orbital math
                while your game engine handles rendering.
              </p>
              <pre>{GAME_SNIPPET}</pre>
              <div className="link-rows">
                <Link href="/games">
                  <span>Live alien world demos and game queries</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/games#for-games">
                  <span>Game capabilities and API calls</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/docs/synthetic">
                  <span>Synthetic star systems guide</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>

            <div className="sheet">
              <h3>Applications</h3>
              <p>
                Run the same MIT-licensed library in TypeScript, Python, or an MCP server with
                zero third-party runtime dependencies and matching outputs across every runtime.
              </p>
              <pre>{APP_SNIPPET}</pre>
              <div className="link-rows">
                <Link href="/developers">
                  <span>Compare TypeScript, Python, and MCP</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/docs/quickstart">
                  <span>Quickstart guide</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/docs/mcp">
                  <span>{FACTS.mcpTools} MCP tools for AI agents</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>

            <div className="sheet">
              <h3>Astrology</h3>
              <p>
                Calculate natal charts, house cusps, aspects, transits, and eclipses from current
                planetary positions in your browser or backend.
              </p>
              <div className="well">
                <LongitudeScale
                  marks={marks}
                  numbers={false}
                  label={`Ten bodies marked on a scale of ecliptic longitude, ${stamp}`}
                />
              </div>
              <div className="link-rows">
                <Link href="/ephemeris-engine">
                  <span>Charts, houses, and aspects</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/ephemeris-engine#playground">
                  <span>Interactive chart playground</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/ephemeris-engine#instruments">
                  <span>{INSTRUMENTS.length} tools for sky dating, eclipses, and visibility</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <h2>Current sky positions</h2>
          <div className="split">
            <HomeLiveIsland civil={nycCivilNow()} variant="hero-only" />
            <div className="sheet">
              <h3>Core capabilities</h3>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Capability</th>
                      <th scope="col">Kind</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">
                        <Link href="/docs/synthetic">World frames</Link>
                      </th>
                      <td>Worlds</td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <Link href="/docs/synthetic">Sky climate</Link>
                      </th>
                      <td>Simulation</td>
                    </tr>
                    {preview.map((c) => (
                      <tr key={c.title}>
                        <th scope="row">
                          <Link href={c.href}>{c.title}</Link>
                        </th>
                        <td>{c.tag}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="caption">
                Table 1. Selected Caelus capabilities. See <Link href="/features">Features</Link>{" "}
                for the full list, error bounds, and library comparisons.
              </p>
            </div>
          </div>
        </section>

        <section className="sheet verified">
          <Rosette version={SITE.version} />
          <div className="verified__body">
            <h2>Tested in CI against reference outputs</h2>
            <div className="readings">
              <Link href="/validation" className="reading">
                <b>{formatGoldenChecks()}</b>
                <span>golden checks against the Python reference with 0 failures</span>
              </Link>
              <Link href="/validation" className="reading">
                <b>{formatWorstNano()}</b>
                <span>nano-arcseconds max difference between TypeScript and Python</span>
              </Link>
              <Link href="/docs/data-tiers" className="reading">
                <b>~162 KB</b>
                <span>gzipped core and embedded data with zero runtime dependencies</span>
              </Link>
            </div>
            <div className="link-line">
              <Link href="/validation">Validation tables and error bounds</Link>
              <Link href="/methods">Verification methodology</Link>
              <Link href="/provenance">Ephemeris sources and licensing</Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
