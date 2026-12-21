import Link from "next/link";
import PageClose from "../../components/PageClose";
import Cta from "../../components/Cta";
import CodeBlock from "../../components/CodeBlock";
import FAQ from "../../components/FAQ";
import { A } from "../../components/Prose";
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
  title: "Ephemeris Engine: charts, playground, and instruments",
  description:
    "The Caelus ephemeris and astrology engine on one page: the live sky, a chart playground that runs in your browser, five instruments, and the full list of what it computes, verified against JPL Horizons and Swiss Ephemeris.",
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
    <main className="container page--sticky-cta">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="bench home hero-bench">
        <section className="tile claim" aria-labelledby="home-title">
          <div className="tile__h">
            <b>WHAT</b>
            <span>Caelus {SITE.version}</span>
            <i><span className="led led--ok" aria-hidden />MIT · 0 deps</i>
          </div>
          <div className="tile__b">
            <div className="lab">TypeScript · Python · MCP · offline</div>
            <h1 id="home-title">Deterministic ephemeris and astrology engine</h1>
            <p>
              Sub-millisecond astronomical and astrological computation verified
              against JPL Horizons and Swiss Ephemeris. Compute charts,
              eclipses, physical shadows, and timing methods in browsers, edge
              workers, Node.js, Python, or MCP with zero network I/O and no
              external ephemeris files.
            </p>
            <Cta variant="hero" />
          </div>
        </section>

        <section className="tile proof-tile" aria-label="Measured proof figures">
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

        <HomeLiveIsland civil={nycCivilNow()} />

        <div className="band">
          <h2>Built for three workflows</h2>
          <p>One deterministic ephemeris kernel serving chart software, AI agents, and historical research.</p>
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
          <h2>Same engine across runtimes</h2>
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
            <h3>Numerically pinned across languages</h3>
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

      <div className="bench" id="playground">
        <div className="band">
          <span className="band__kicker">PLAY</span>
          <h2>Chart playground</h2>
          <p>
            Compute natal charts, paired 3D spheres, transits, cited readings, Vedic dashas, and sky
            frames in your browser, with the TypeScript, Python, and MCP call beside every view.
          </p>
        </div>
      </div>

      <SkyNow />

      <div className="bench">
        <div className="band">
          <span className="band__kicker">EX</span>
          <h2>Example charts</h2>
          <p>
            Open any chart in the playground above through its URL fragment. Nothing is sent to a server.
          </p>
        </div>
      </div>

      <PlaygroundExamples />

      <div className="bench" id="instruments">
        <div className="band">
          <span className="band__kicker">INST</span>
          <h2>Instruments</h2>
          <p>
            Each instrument answers one astronomical or astrological question in your browser, with
            the TypeScript, Python, MCP, and JSON output beside every result.
          </p>
          <div className="band__meta">
            <Link href="/docs/recipes" className="btn btn-secondary btn-sm">
              API Recipes
            </Link>
          </div>
        </div>
        {INSTRUMENTS.map((inst) => {
          const featured = inst.id === "I-05";
          return (
            <article
              key={inst.id}
              className={`tile ${featured ? "s12 tile--live inst-card--featured" : "s6"} inst-card`}
            >
              <div className="tile__h">
                <b>{inst.id}</b>
                <span>{inst.category}</span>
                <i>
                  <span className="led led--live" aria-hidden="true" />
                  {inst.status}
                </i>
              </div>
              <div className="tile__b stack">
                <div className="stack">
                  <div className="stack--sm">
                    <div className="row row--between row--wrap">
                      <h3>
                        <Link href={inst.href}>{inst.title}</Link>
                      </h3>
                      <span className="badge badge--muted mono">{inst.spanNote}</span>
                    </div>
                    <p>{inst.line}</p>
                  </div>

                  <div className="inst-meta">
                    <div className="row row--wrap">
                      {inst.apiCalls.map((fn) => (
                        <span key={fn} className="badge badge--accent mono">{fn}</span>
                      ))}
                      <span className="badge badge--muted mono">mcp:{inst.mcpTool}</span>
                    </div>
                  </div>
                </div>

                <div className="stack--sm">
                  <span className="field__label">Quick launch presets</span>
                  <div className="preset-bar inst-presets">
                    {inst.presets.map((p) => (
                      <Link
                        key={p.id}
                        href={`${inst.href}?preset=${encodeURIComponent(p.id)}`}
                        className="chip preset-chip"
                      >
                        {p.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
              <div className="tile__f row row--between">
                <span className="dim small mono">
                  {featured ? "Zero-upload client-side verification" : "Runs locally in browser"}
                </span>
                <Link href={inst.href} className="btn btn-secondary btn-sm">
                  Open {inst.title} &rarr;
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      <div className="bench">
        <div className="band">
          <h2>What it computes</h2>
          <p>Twelve computation domains backed by published astronomical models and automated conformance tests.</p>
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
          <h2>The packages</h2>
          <p>Modular MIT-licensed packages across npm and PyPI with zero third-party runtime dependencies.</p>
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
