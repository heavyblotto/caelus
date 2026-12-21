import Link from "next/link";
import PageClose from "../components/PageClose";
import Cta from "../components/Cta";
import CodeBlock from "../components/CodeBlock";
import { A } from "../components/Prose";
import HomeLiveIsland from "../components/home/HomeLiveIsland";
import WorldsMiniIsland from "../components/home/WorldsMiniIsland";
import { FACTS, formatGoldenChecks, formatWorstNanoProse } from "../lib/facts";
import { SITE } from "../lib/site";
import { CAPABILITIES, PACKAGES, PROOF, RUNTIME_TABS } from "../lib/showcase";
import { GAME_SAMPLE } from "../lib/game-sample";
import { INSTRUMENTS } from "../lib/instruments";
import { pageMetadata } from "../lib/seo";
import { nycCivilNow } from "../lib/nycNow";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "A sky engine for games, apps, and astrology",
  description:
    "Caelus computes where everything in a sky is and what that sky does, for Earth or an invented world. Deterministic, offline, MIT licensed, in TypeScript, Python, and MCP, for game developers, application developers, and astrologers.",
  path: "/",
});

// The three kinds of reader the home page routes.
const AUDIENCES: Array<{
  id: string;
  badge: string;
  title: string;
  summary: string;
  bullets: string[];
  primaryHref: string;
  primaryLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
}> = [
  {
    id: "GAME",
    badge: "Game developers",
    title: "A sky that drives the world",
    summary:
      "Define a star system once. Caelus returns where every sun and moon stands, when the next eclipse starts, and what a year of that sky does to one place. Every client computes the same answer from a timestamp.",
    bullets: [
      "Multiple suns, fast moons, tidal locks, and thick or absent atmospheres",
      "Eclipse and twilight windows found ahead of time with when()",
      "skyClimate: a year of light, seasons, nights, and tides for any site",
    ],
    primaryHref: "/games",
    primaryLabel: "Caelus for games →",
    secondaryHref: "/docs/synthetic",
    secondaryLabel: "Synthetic guide",
  },
  {
    id: "DEV",
    badge: "Developers",
    title: "One deterministic kernel",
    summary:
      "A library with no dependencies that runs in browsers, edge workers, Node.js, and Python, with no network calls and no data files to fetch. An MCP server gives AI agents the same functions.",
    bullets: [
      `${FACTS.mcpTools} MCP tools over stdio or Streamable HTTP`,
      "TypeScript and Python pinned to each other by golden fixtures in CI",
      "Canonical JSON with SHA-256 digests for caching and audits",
    ],
    primaryHref: "/developers",
    primaryLabel: "For developers →",
    secondaryHref: "/docs/quickstart",
    secondaryLabel: "Quickstart",
  },
  {
    id: "ASTRO",
    badge: "Astrologers",
    title: "A verified ephemeris with the techniques built in",
    summary:
      "Charts, houses, transits, returns, Hellenistic time-lords, and Vedic dashas, checked against JPL Horizons and Swiss Ephemeris. Try all of it in the browser before writing any code.",
    bullets: [
      `${FACTS.defaultBodies} default bodies, ${FACTS.houseSystems} house systems, and ${FACTS.zodiacModes} zodiac modes`,
      `A chart playground and ${INSTRUMENTS.length} instruments that run in the browser`,
      "Validated AD 1000–3000, with an optional pack back to 3000 BC",
    ],
    primaryHref: "/ephemeris-engine",
    primaryLabel: "Ephemeris Engine →",
    secondaryHref: "/validation",
    secondaryLabel: "Accuracy tables",
  },
];

// What a game reads from the engine, and how often.
const GAME_READS: Array<{ when: string; call: string; gives: string }> = [
  { when: "Every frame", call: "sceneGeometry()", gives: "Sun and moon directions, twilight stage, eclipse state" },
  { when: "Ahead of time", call: "when(inEclipse())", gives: "Exact start and end of every eclipse or twilight" },
  { when: "Per site", call: "skyClimate()", gives: "A year of light, seasons, nights, and tides" },
  { when: "While authoring", call: "diagnoseSyntheticSystem()", gives: "Broken orbits and impossible worlds, before they ship" },
];

// A preview of the capability list; the full list is on Features and on the
// Ephemeris Engine page.
const PREVIEW_TITLES = [
  "Charts and houses",
  "Events and eclipses",
  "Physical observation",
  "Sky dating",
  "Interpretation and briefs",
  "MCP server",
];

const PLAYGROUND_MODES = [
  "Natal & Transits",
  "3D Celestial Sphere",
  "Sky View & Shadows",
  "Astrocartography",
  "Vedic Dashas & Vargas",
  "Synastry & Composite",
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

/**
 * Home orients and routes three kinds of reader: game developers, application
 * developers, and astrologers. It opens on a live alien world beside the claim
 * and install commands, gives each reader one section with a working example,
 * previews the capability list, and hands off to Games, Developers, Features, and
 * the Ephemeris Engine page.
 */
export default function Home() {
  const preview = CAPABILITIES.filter((c) => PREVIEW_TITLES.includes(c.title));

  return (
    <main className="container">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="bench front">
        <section className="tile claim" aria-labelledby="home-title">
          <div className="tile__h">
            <b>WHAT</b>
            <span>Caelus {SITE.version}</span>
            <i><span className="led led--ok" aria-hidden />MIT · 0 deps</i>
          </div>
          <div className="tile__b">
            <div className="lab">TypeScript · Python · MCP · offline</div>
            <h1 id="home-title">A sky engine for games, apps, and astrology</h1>
            <p>
              Caelus computes where everything in a sky is and what that sky
              does, for Earth or for a world you invent. It runs offline with
              no dependencies, gives the same answer on every machine, and its
              solar system positions are checked against JPL Horizons and
              Swiss Ephemeris.
            </p>
            <Cta variant="hero" />
          </div>
        </section>

        <WorldsMiniIsland />

        <section className="tile s12 proof-strip" aria-label="Measured proof figures">
          <div className="tile__h">
            <b>PROOF</b>
            <span>Measured in CI, with source</span>
          </div>
          <div className="proof">
            {PROOF.map((s) => {
              const body = (
                <>
                  <span className="lab">{s.label}</span>
                  <b className="num">{s.num}</b>
                  <em>src: {s.src}</em>
                </>
              );
              return s.href.startsWith("/") ? (
                <Link key={s.label} href={s.href}>{body}</Link>
              ) : (
                <a key={s.label} href={s.href} target="_blank" rel="noreferrer">{body}</a>
              );
            })}
          </div>
        </section>

        <div className="band">
          <h2>One engine, three kinds of builder</h2>
          <p>The same deterministic kernel serves a game world, an application, and an astrologer&apos;s chart.</p>
        </div>
        {AUDIENCES.map((a) => (
          <section key={a.id} className="tile s4 track-tile">
            <div className="tile__h">
              <b>{a.id}</b>
              <span>{a.badge}</span>
            </div>
            <div className="tile__b stack">
              <h3>{a.title}</h3>
              <p>{a.summary}</p>
              <ul className="track-list">
                {a.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <div className="row row--wrap">
                <Link href={a.primaryHref} className="btn btn-sm btn-secondary">
                  {a.primaryLabel}
                </Link>
                <Link href={a.secondaryHref} className="btn btn-sm btn-ghost">
                  {a.secondaryLabel}
                </Link>
              </div>
            </div>
          </section>
        ))}

        <div className="band" id="games">
          <span className="band__kicker">GAME</span>
          <h2>For game developers</h2>
          <p>One world definition answers every question the game asks about its sky.</p>
        </div>
        <section className="tile s7 code-clip">
          <div className="tile__h">
            <b>CODE</b>
            <span>A world, a frame, a year, and its eclipses</span>
            <i><span className="led led--live" aria-hidden />Runnable in browser</i>
          </div>
          <div className="tile__b">
            <CodeBlock lang="typescript" label="world.ts" code={GAME_SAMPLE} run />
          </div>
        </section>
        <section className="tile s5">
          <div className="tile__h">
            <b>LOOP</b>
            <span>What a game reads</span>
            <i><span className="led led--next" aria-hidden />v0.27 · not yet on npm</i>
          </div>
          <div className="tile__b stack">
            <h3>Caelus computes, your engine draws</h3>
            <p>
              The world at the top of this page is drawn by Three.js and
              AstrobotanyJS. Caelus supplies the suns, the twilight, the
              eclipses, the season clock, and the choice of which plants suit
              each site&apos;s sky. It is not a renderer, a weather model, or
              an ecology simulator.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Call</th>
                    <th>Returns</th>
                  </tr>
                </thead>
                <tbody>
                  {GAME_READS.map((r) => (
                    <tr key={r.call}>
                      <td>{r.when}</td>
                      <td className="mono">{r.call}</td>
                      <td>{r.gives}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="dim small">
              World frames are on the <code>v0.27</code> branch. The release on npm and PyPI
              is {SITE.version}, which has the Earth sky and flat synthetic systems.
            </p>
            <div className="row row--wrap">
              <Link href="/games" className="btn btn-sm btn-primary">
                Caelus for games →
              </Link>
              <Link href="/docs/synthetic" className="btn btn-sm btn-secondary">
                Synthetic guide
              </Link>
            </div>
          </div>
        </section>

        <div className="band" id="developers">
          <span className="band__kicker">DEV</span>
          <h2>For developers</h2>
          <p>Run the TypeScript example in your browser, or switch tabs to compare Python and MCP.</p>
        </div>
        <section className="tile s8">
          <div className="tile__h">
            <b>CODE</b>
            <span>TypeScript · Python · MCP</span>
            <i><span className="led led--live" aria-hidden />Runnable in browser</i>
          </div>
          <div className="tile__b">
            <CodeBlock tabs={RUNTIME_TABS} />
          </div>
        </section>
        <section className="tile s4">
          <div className="tile__h">
            <b>SPEC</b>
            <span>Runtime parity</span>
          </div>
          <div className="tile__b stack">
            <h3>The same number in every runtime</h3>
            <p>
              Every algorithm is written first in the Python reference package.
              The TypeScript engine replays {formatGoldenChecks()} golden
              fixtures exported from it in CI, holding the largest difference
              to {formatWorstNanoProse()}.
            </p>
            <div className="kv-list">
              <div className="kv-row">
                <span className="lab">Browser / Edge</span>
                <span className="mono">caelus (~162 KB gz)</span>
              </div>
              <div className="kv-row">
                <span className="lab">Python 3</span>
                <span className="mono">caelus-engine (stdlib)</span>
              </div>
              <div className="kv-row">
                <span className="lab">AI Clients</span>
                <span className="mono">caelus-mcp ({FACTS.mcpTools} tools)</span>
              </div>
              <div className="kv-row">
                <span className="lab">Network I/O</span>
                <span className="mono">None by default</span>
              </div>
            </div>
            <div className="row row--wrap">
              <Link href="/developers" className="btn btn-sm btn-primary">
                For developers →
              </Link>
              <Link href="/docs/quickstart" className="btn btn-sm btn-secondary">
                Quickstart
              </Link>
            </div>
          </div>
        </section>

        <div className="band" id="astrology">
          <span className="band__kicker">ASTRO</span>
          <h2>For astrologers</h2>
          <p>The real sky, computed in this browser for this moment, and every chart technique behind it.</p>
        </div>
        <HomeLiveIsland civil={nycCivilNow()} variant="hero-only" />
        <section className="tile s7 tile--accent">
          <div className="tile__h">
            <b>EPHEM</b>
            <span>Ephemeris Engine</span>
            <i><span className="led led--live" aria-hidden />Client-side</i>
          </div>
          <div className="tile__b stack">
            <h3>Charts, a playground, and {INSTRUMENTS.length} instruments on one page</h3>
            <p>
              Cast a chart in Western tropical, Hellenistic, or Vedic form,
              scrub time, and copy the TypeScript, Python, or MCP call for
              anything you see. Nothing you enter leaves your browser.
            </p>
            <div className="row row--wrap">
              {PLAYGROUND_MODES.map((mode) => (
                <span key={mode} className="badge badge--muted">
                  {mode}
                </span>
              ))}
            </div>
            <div className="stack--sm">
              <span className="field__label">Instruments</span>
              <div className="preset-bar">
                {INSTRUMENTS.map((inst) => (
                  <Link key={inst.id} href={inst.href} className="chip preset-chip">
                    {inst.title}
                  </Link>
                ))}
              </div>
            </div>
            <div className="row row--wrap">
              <Link href="/ephemeris-engine" className="btn btn-sm btn-primary">
                Open Ephemeris Engine →
              </Link>
              <Link href="/ephemeris-engine#playground" className="btn btn-sm btn-secondary">
                Chart playground
              </Link>
            </div>
          </div>
        </section>

        <div className="band">
          <h2>What it computes</h2>
          <p>A preview of the capability list.</p>
          <div className="band__meta">
            <Link href="/features" className="btn btn-sm btn-secondary">
              All features →
            </Link>
          </div>
        </div>
        <Link href="/docs/synthetic" className="tile s3">
          <div className="tile__h">
            <b>CAP</b>
            <span>Worlds</span>
          </div>
          <div className="tile__b">
            <h3>World frames</h3>
            <p>
              Put the observer on any body of a star system you define, with its
              own spin, atmosphere, suns, and moons, and ask for its horizon,
              twilight, and eclipses.
            </p>
          </div>
        </Link>
        <Link href="/docs/synthetic" className="tile s3">
          <div className="tile__h">
            <b>CAP</b>
            <span>Simulation</span>
          </div>
          <div className="tile__b">
            <h3>Sky climate</h3>
            <p>
              Summarise what a sky delivers to one site over a cycle with{" "}
              <code>skyClimate</code>: light, seasons, day length, eclipse loss,
              moonlit nights, and tide.
            </p>
          </div>
        </Link>
        {preview.map((c) => (
          <Link key={c.title} href={c.href} className="tile s3">
            <div className="tile__h">
              <b>CAP</b>
              <span>{c.tag}</span>
            </div>
            <div className="tile__b">
              <h3>{c.title}</h3>
              <p>{c.desc}</p>
            </div>
          </Link>
        ))}
        <section className="tile s12">
          <div className="tile__b row row--between row--wrap">
            <p>
              The full capability matrix, build-time figures, and a comparison
              against Swiss Ephemeris, Kerykeion, Immanuel, and Astronomy Engine
              are on <A href="/features">Features</A>.
            </p>
            <Link href="/features" className="btn btn-sm btn-secondary">
              Explore Features →
            </Link>
          </div>
        </section>

        <div className="band">
          <h2>The packages</h2>
          <p>MIT-licensed packages on npm and PyPI with no third-party runtime dependencies.</p>
        </div>
        {PACKAGES.map((pkg) => (
          <a key={pkg.name} href={pkg.href} target="_blank" rel="noreferrer" className="tile s4">
            <div className="tile__h">
              <b>{pkg.registry}</b>
              <span>{pkg.name}</span>
            </div>
            <div className="tile__b">
              <p>{pkg.desc}</p>
            </div>
          </a>
        ))}

        <div className="band">
          <h2>Verification and provenance</h2>
        </div>
        <section className="tile s8">
          <div className="tile__h">
            <b>CI</b>
            <span>Golden conformance suite</span>
          </div>
          <div className="tile__b">
            <p>
              The Python reference is calibrated against Swiss Ephemeris 2.10
              across 1850–2150 and validated against JPL Horizons (DE441) across
              AD 1000–3000. The TypeScript engine then runs {formatGoldenChecks()}{" "}
              golden fixtures exported from that reference on every commit, so a
              numerical regression fails CI before a package publishes.
            </p>
          </div>
        </section>
        <section className="tile s4">
          <div className="tile__h">
            <b>REFS</b>
            <span>Evidence pages</span>
          </div>
          <div className="tile__b stack stack--sm">
            <Link href="/validation">Validation tables and error bounds →</Link>
            <Link href="/methods">Verification methodology →</Link>
            <Link href="/provenance">Ephemeris sources and MIT licensing →</Link>
            <Link href="/lab">Lab field notes →</Link>
            <Link href="/how-it-was-built">How Caelus was built →</Link>
          </div>
        </section>

        <PageClose />
      </div>
    </main>
  );
}
