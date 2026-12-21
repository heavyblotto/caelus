import Link from "next/link";
import PageClose from "../../components/PageClose";
import Cta from "../../components/Cta";
import CodeBlock from "../../components/CodeBlock";
import FAQ from "../../components/FAQ";
import { A } from "../../components/Prose";
import EngineOpenerIsland from "../../components/engine/EngineOpenerIsland";
import HomeLiveIsland from "../../components/home/HomeLiveIsland";
import { SkyNow, PlaygroundExamples } from "../../components/PlaygroundPanels";
import PlaygroundStickyBar from "../../components/PlaygroundStickyBar";
import { FACTS, formatGoldenChecks, formatWorstNanoProse } from "../../lib/facts";
import { SITE } from "../../lib/site";
import { CAPABILITIES, PACKAGES, PROOF, RUNTIME_TABS } from "../../lib/showcase";
import { INSTRUMENTS } from "../../lib/instruments";
import { pageMetadata } from "../../lib/seo";
import { nycCivilNow } from "../../lib/nycNow";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "Ephemeris Engine and Chart Playground",
  description:
    "Explore the Caelus ephemeris and astrology engine with a live chart playground, five interactive instruments, multi-runtime code examples, and full capability listings verified against JPL Horizons and Swiss Ephemeris.",
  path: "/ephemeris-engine",
});

// Three core developer workflows Caelus serves.
const TRACKS: Array<{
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
    id: "APP",
    badge: "Web · Edge · Mobile",
    title: "Astronomy and chart apps",
    summary:
      "Compute natal, transit, synastry, and locational charts directly in the browser or at the edge so birth data stays on the user's device.",
    bullets: [
      `${FACTS.defaultBodies} default bodies, ${FACTS.houseSystems} house systems, and ${FACTS.zodiacModes} zodiac modes`,
      "SSR-safe SVG wheels, 3D spheres, astrocartography maps, and ephemeris graphs",
      "MIT licensed with bundled data and zero external ephemeris files",
    ],
    primaryHref: "/docs/quickstart",
    primaryLabel: "Quickstart →",
    secondaryHref: "#playground",
    secondaryLabel: "Open Playground",
  },
  {
    id: "MCP",
    badge: "AI Agents · Forensics",
    title: "AI agents, MCP, and field verification",
    summary:
      "Give language models and multimodal agents deterministic sky geometry, shadow verification, and structured chart facts without API keys or network calls.",
    bullets: [
      `${FACTS.mcpTools} MCP tools over stdio or Streamable HTTP via caelus-mcp`,
      "Verify outdoor shadows, twilight, and lunar bright-limb tilt with verifyObservation",
      "Emit compact local diurnal context headers and audit LLM chart citations",
    ],
    primaryHref: "/docs/mcp",
    primaryLabel: "MCP setup →",
    secondaryHref: "/docs/observation",
    secondaryLabel: "Observation guide",
  },
  {
    id: "LAB",
    badge: "Deep Time · Traditions",
    title: "Historical and comparative research",
    summary:
      "Query multi-century windows with explicit ΔT uncertainty bounds, invert planetary constraints to dates, and compare classical systems side by side.",
    bullets: [
      "Validated AD 1000–3000 against JPL Horizons, with an optional pack back to 3000 BC",
      "Inverse sky dating (dateSky), birth-time stability sweeps, and heliacal visibility",
      "Hellenistic time-lords, Vedic dashas and vargas, and canonical SHA-256 digests",
    ],
    primaryHref: "#instruments",
    primaryLabel: "Try Instruments →",
    secondaryHref: "/validation",
    secondaryLabel: "Accuracy tables",
  },
];

// A shared chart link carries its inputs in the fragment (#c=...). Take the
// reader straight to the bench that will draw it.
const SCROLL_TO_SHARED_CHART =
  "if(/(^#|&)(c|s2)=/.test(location.hash)){var p=document.getElementById('playground');if(p)p.scrollIntoView();}";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  name: "Caelus",
  description:
    "Deterministic astronomical and astrological ephemeris engine in TypeScript, Python, and MCP with zero runtime dependencies and MIT licensing.",
  url: SITE.url,
  codeRepository: SITE.repo,
  programmingLanguage: ["TypeScript", "Python"],
  license: "https://opensource.org/licenses/MIT",
  keywords: "ephemeris, astronomy, astrology, natal chart, MCP, TypeScript, Python, JPL Horizons",
};

/**
 * The ephemeris and astrology page, one long bench: live computed sky beside
 * the claim and proof figures, workflow tracks, multi-runtime code, the chart
 * playground, the instruments, the capability list, and package links. The
 * Playground and the Instruments index used to be pages of their own.
 */
export default function EphemerisEngine() {
  return (
    <main className="page--sticky-cta">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="engine-page">
        <header className="opener">
          <h1 id="home-title">Ephemeris Engine</h1>
          <p className="opener__lead">
            Compute planetary positions, natal charts, and astronomical events directly in the
            browser with no external data files. All positions are verified against JPL Horizons
            and Swiss Ephemeris.
          </p>
        </header>

        <EngineOpenerIsland />

        <section className="section" id="instruments">
          <h2>Instruments</h2>
          <p className="opener__lead">
            Five focused browser tools for sky dating, birth-time stability, eclipses, heliacal
            visibility, and outdoor observation verification.
          </p>
          <div className="sheet">
            <div className="link-rows">
              {INSTRUMENTS.map((inst) => (
                <Link key={inst.id} href={inst.href}>
                  <span>
                    <strong>{inst.title}.</strong> {inst.line}
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>

      <div className="bench" id="playground">
        <div className="band">
          <h2>Chart playground</h2>
          <p>
            Build natal charts, 3D celestial spheres, transits, cited readings, Vedic dashas, and
            sky views, with the matching TypeScript, Python, and MCP code shown beside each view.
          </p>
        </div>
      </div>

      <SkyNow />

      <div className="bench">
        <div className="band">
          <h2>Example charts</h2>
          <p>
            Select an example to load it into the playground above via its URL fragment. All
            calculations run locally, so nothing is sent to a server.
          </p>
        </div>
      </div>

      <PlaygroundExamples />

      <div className="bench">
        <div className="band">
          <h2>Current sky and live chart</h2>
          <p>
            Live planetary positions and the corresponding natal wheel for the selected observer
            coordinates and current UTC time.
          </p>
        </div>
        <HomeLiveIsland civil={nycCivilNow()} />

        <div className="band">
          <h2>Common use cases</h2>
          <p>
            The same deterministic ephemeris engine powers client-side chart apps, MCP tools for
            AI agents, and historical research scripts.
          </p>
        </div>
        {TRACKS.map((track) => (
          <section key={track.id} className="tile s4 track-tile">
            <div className="tile__h">
              <b>{track.id}</b>
              <span>{track.badge}</span>
            </div>
            <div className="tile__b stack">
              <h3>{track.title}</h3>
              <p>{track.summary}</p>
              <ul className="track-list">
                {track.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <div className="row row--wrap">
                <Link href={track.primaryHref} className="btn btn-sm btn-secondary">
                  {track.primaryLabel}
                </Link>
                <Link href={track.secondaryHref} className="btn btn-sm btn-ghost">
                  {track.secondaryLabel}
                </Link>
              </div>
            </div>
          </section>
        ))}

        <div className="band">
          <h2>TypeScript, Python, and MCP</h2>
          <p>Run the TypeScript example directly in your browser, or switch tabs to compare Python and MCP.</p>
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
            <h3>Verified parity across languages</h3>
            <p>
              Every algorithm is implemented first in the Python reference
              package and verified against Swiss Ephemeris and JPL Horizons. The
              TypeScript engine replays {formatGoldenChecks()} exported golden
              fixtures in CI, holding worst-case deviation to{" "}
              {formatWorstNanoProse()}.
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
              <Link href="/validation" className="btn btn-sm btn-secondary">
                Validation tables →
              </Link>
              <Link href="/docs/architecture" className="btn btn-sm btn-ghost">
                Architecture
              </Link>
            </div>
          </div>
        </section>

      </div>

      <div className="bench">
        <div className="band">
          <h2>What it computes</h2>
          <p>
            Caelus covers twelve computation domains backed by published astronomical models and
            automated conformance tests.
          </p>
        </div>
        {CAPABILITIES.map((c) => (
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
              Browse the full capability matrix, live build-time SVG figures,
              and library comparison against Swiss Ephemeris, Kerykeion,
              Immanuel, and Astronomy Engine on <A href="/features">Features</A>.
            </p>
            <Link href="/features" className="btn btn-sm btn-secondary">
              Explore Features →
            </Link>
          </div>
        </section>

        <div className="band">
          <h2>Packages</h2>
          <p>
            Install only what you need from npm or PyPI. Every package is MIT-licensed with zero
            third-party runtime dependencies.
          </p>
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
              Every release passes two verification stages. First, the Python
              reference implementation is calibrated against Swiss Ephemeris
              2.10 across 1850–2150 and validated against JPL Horizons (DE441)
              across AD 1000–3000. Second, the TypeScript engine runs{" "}
              {formatGoldenChecks()} golden fixtures exported from that
              reference on every commit. The largest deviation across the suite
              is {formatWorstNanoProse()}, so numerical regressions fail CI
              before a package publishes.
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
            <Link href="/notes">Build notes and bug postmortems →</Link>
            <Link href="/how-it-was-built">How Caelus was built →</Link>
          </div>
        </section>

        <FAQ />

        <PageClose />
      </div>

      <PlaygroundStickyBar />
      <script dangerouslySetInnerHTML={{ __html: SCROLL_TO_SHARED_CHART }} />
    </main>
  );
}
