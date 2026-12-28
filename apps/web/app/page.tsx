import Link from "next/link";
import { ChartWheel } from "caelus-wheel";
import { fmtLon } from "caelus";
import CodeBlock from "../components/CodeBlock";
import Opener from "../components/Opener";
import Section from "../components/Section";
import HomeLiveIsland from "../components/home/HomeLiveIsland";
import WorldsMiniIsland from "../components/home/WorldsMiniIsland";
import { HomeSummedLine } from "../components/home/HomeNow";
import Rosette from "../components/motifs/Rosette";
import { CAPABILITY_GROUPS } from "../lib/capabilities";
import { formatGoldenChecks, formatWorstNano } from "../lib/facts";
import { SAMPLE, sampleChart } from "../lib/sample-chart";
import { pageMetadata } from "../lib/seo";
import { SITE } from "../lib/site";
import { wheelThemeAt } from "../lib/wheelTheme";
import { WORLD_STILL } from "./worlds/gate";

export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "A sky engine for games, apps, and astrology",
  description:
    "Caelus calculates planetary positions, eclipses, sky lighting, and astrological charts for Earth or custom star systems. It runs offline in TypeScript, Python, and MCP under the MIT license, giving identical results every time.",
  path: "/",
});

const SNIPPET = `const chart = engine.chart(
  ${SAMPLE.y}, ${SAMPLE.mo}, ${SAMPLE.d}, ${SAMPLE.h}, ${SAMPLE.mi}, 0,
  ${SAMPLE.lat}, ${SAMPLE.lon});

fmtLon(chart.bodies.sun!.lon);
// "${fmtLon(sampleChart.bodies.sun!.lon)}"
fmtLon(chart.bodies.moon!.lon);
// "${fmtLon(sampleChart.bodies.moon!.lon)}"`;

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  name: "Caelus",
  description:
    "Open-source sky engine for games, applications, and astrology in TypeScript, Python, and MCP, with deterministic output, zero runtime dependencies, and MIT licensing.",
  url: SITE.url,
  codeRepository: SITE.repo,
  programmingLanguage: ["TypeScript", "Python"],
  license: "https://opensource.org/licenses/MIT",
  keywords:
    "sky engine, game development, procedural worlds, ephemeris, astronomy, astrology, natal chart, MCP, TypeScript, Python",
};

/**
 * Home: a live invented world beside the claim, then a way in for each of
 * three readers, the real sky now, the questions the engine answers, and the
 * measured proof.
 */
export default function Home() {
  // The request time under Next. The static Astro build redraws the line for
  // the reader's own clock.
  const at = Date.now();

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="landing home">
        <Opener
          layout="split"
          className="home-opener"
          title="A sky engine for games, apps, and astrology"
          lead="Caelus calculates planetary positions, eclipses, sky lighting, and astrological charts for Earth or custom star systems. It runs offline and returns the same results every time."
          actions={
            <>
              <Link href="/games" className="btn btn-primary">
                Build a game world
              </Link>
              <Link href="/ephemeris-engine" className="btn btn-secondary">
                Cast a chart
              </Link>
              <Link href="/docs/quickstart">Quickstart</Link>
            </>
          }
          figure={<WorldsMiniIsland />}
        />

        <Section title="Three ways to use Caelus">
          <div className="ways">
            <article className="way">
              <div className="way__picture way__picture--world">
                <img
                  src={WORLD_STILL.src("ice-moon-binary").replace(".webp", "-1200.webp")}
                  width={1200}
                  height={520}
                  alt="Glowing domed plants on a frozen moon under a pale sky"
                  loading="lazy"
                />
              </div>
              <h3>Game worlds</h3>
              <p>
                Define a star system once, then query lighting for any frame, upcoming eclipses, or a full year of
                seasons at any location in your world.
              </p>
              <p className="way__links">
                <Link href="/games">Explore the live worlds</Link>
                <Link href="/docs/game-integration">Game integration guide</Link>
              </p>
            </article>

            <article className="way">
              <div className="way__picture way__picture--code">
                <CodeBlock lang="typescript" label="chart.ts" code={SNIPPET} />
              </div>
              <h3>Applications</h3>
              <p>
                Use the same MIT-licensed library in TypeScript or Python, or connect an AI agent through the MCP
                server. Get started with <code>npm install caelus</code>.
              </p>
              <p className="way__links">
                <Link href="/developers">Compare the packages</Link>
                <Link href="/docs/mcp">MCP server guide</Link>
              </p>
            </article>

            <article className="way">
              <div
                className="way__picture way__picture--wheel"
                role="img"
                aria-label={`Chart wheel for ${SAMPLE.label}, ${SAMPLE.place}`}
              >
                <ChartWheel chart={sampleChart} size={360} theme={wheelThemeAt(320)} labels="none" />
              </div>
              <h3>Astrology</h3>
              <p>
                Cast charts right in your browser with houses, aspects, transits, and eclipses. Everything runs locally,
                so birth details stay on your device.
              </p>
              <p className="way__links">
                <Link href="/ephemeris-engine#playground">Cast a chart</Link>
                <Link href="/instruments">Explore instruments</Link>
              </p>
            </article>
          </div>
        </Section>

        <Section
          title="The sky right now"
          lead="Track the Sun, Moon, and five naked-eye planets live in your browser. Pick a city or drag the time slider to see how the sky shifts."
        >
          <HomeLiveIsland />
        </Section>

        <Section title="What you can ask Caelus" aside={<Link href="/features">All features</Link>}>
          <ul className="questions">
            {CAPABILITY_GROUPS.map((g) => (
              <li key={g.id}>
                <Link href={`/features#${g.id}`}>
                  <span className="questions__name">{g.question}</span>
                  <span className="questions__group">{g.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <section className="home-proof" aria-labelledby="home-proof-title">
          <HomeSummedLine at={at} />
          <div className="home-proof__body">
            <Rosette version={SITE.version} size={132} />
            <div className="home-proof__text">
              <h2 id="home-proof-title">Verified on every change</h2>
              <ul className="numbers">
                <li>
                  <b>{formatGoldenChecks()}</b>
                  <span>passing checks comparing TypeScript against the Python reference in CI</span>
                </li>
                <li>
                  <b>{formatWorstNano()}</b>
                  <span>nano-arcseconds maximum difference between TypeScript and Python</span>
                </li>
                <li>
                  <b>~162 KB</b>
                  <span>gzipped for the engine and embedded data, with zero runtime dependencies</span>
                </li>
              </ul>
              <p className="home-proof__links">
                <Link href="/validation">How accuracy is verified</Link>
                <Link href="/provenance">Where the data comes from</Link>
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
