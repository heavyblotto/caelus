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
    "Caelus computes planetary positions, eclipses, lighting, and astrological charts for Earth or custom star systems. It runs offline with deterministic output in TypeScript, Python, and MCP under the MIT license.",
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
    "Deterministic sky engine for games, applications, and astrology in TypeScript, Python, and MCP with zero runtime dependencies and MIT licensing.",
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
          lead="Caelus works out where every sun, moon, and planet stands, for Earth or for a world you invent. It runs offline and gives the same answer every time."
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

        <Section title="Three ways in">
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
                Describe a star system once. Your game then asks for the light in this frame, the next eclipse, or a
                whole year of seasons at any place.
              </p>
              <p className="way__links">
                <Link href="/games">See the worlds running</Link>
                <Link href="/docs/game-integration">Game integration guide</Link>
              </p>
            </article>

            <article className="way">
              <div className="way__picture way__picture--code">
                <CodeBlock lang="typescript" label="chart.ts" code={SNIPPET} />
              </div>
              <h3>Applications</h3>
              <p>
                Use one MIT-licensed library in TypeScript or Python, or give an AI agent the MCP server. Start with{" "}
                <code>npm install caelus</code>.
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
                Cast a chart in your browser, with houses, aspects, transits, and eclipses. Birth details stay on your
                device.
              </p>
              <p className="way__links">
                <Link href="/ephemeris-engine#playground">Cast a chart</Link>
                <Link href="/instruments">Instruments</Link>
              </p>
            </article>
          </div>
        </Section>

        <Section
          title="The sky now"
          lead="The Sun, the Moon, and the five planets you can see without a telescope, computed in your browser."
        >
          <HomeLiveIsland />
        </Section>

        <Section title="Six questions it answers" aside={<Link href="/features">All features</Link>}>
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
              <h2 id="home-proof-title">Checked on every change</h2>
              <ul className="numbers">
                <li>
                  <b>{formatGoldenChecks()}</b>
                  <span>checks of TypeScript against the Python reference, with none failing</span>
                </li>
                <li>
                  <b>{formatWorstNano()}</b>
                  <span>nano-arcseconds, the largest difference between the two</span>
                </li>
                <li>
                  <b>~162 KB</b>
                  <span>for the engine and its data, compressed, with no other packages needed</span>
                </li>
              </ul>
              <p className="home-proof__links">
                <Link href="/validation">See how it is checked</Link>
                <Link href="/provenance">Where the data comes from</Link>
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
