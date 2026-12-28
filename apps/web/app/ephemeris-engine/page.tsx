import Link from "next/link";
import EngineOpenerIsland from "../../components/engine/EngineOpenerIsland";
import EntryList from "../../components/EntryList";
import FAQ from "../../components/FAQ";
import InstrumentCards from "../../components/InstrumentCards";
import Opener from "../../components/Opener";
import Section from "../../components/Section";
import { CAPABILITY_GROUPS, CHART_SECTIONS } from "../../lib/capabilities";
import { pageMetadata } from "../../lib/seo";
import { SITE } from "../../lib/site";

export const metadata = pageMetadata({
  title: "Ephemeris Engine",
  description:
    "Calculate a natal chart right in your browser for any date and location: wheel, transits, celestial sphere, houses, astrocartography map, and readings, paired with matching TypeScript, Python, and MCP code.",
  path: "/ephemeris-engine",
});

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

const CHARTS = CAPABILITY_GROUPS.find((g) => g.id === "charts")!;
const OTHERS = CAPABILITY_GROUPS.filter((g) => g.id !== "charts");

/** One chart tool on the first screen, then the instruments, what charts cover, and questions. */
export default function EphemerisEngine() {
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="landing engine">
        <Opener
          layout="wide"
          title="Ephemeris Engine"
          lead="Enter a date, time, and location to calculate a chart right in your browser. Everything runs locally on your device, so nothing you enter is sent to a server."
          figure={<EngineOpenerIsland />}
        />

        <Section id="instruments" title="Interactive instruments" lead="Focused tools for exploring eclipses, visibility, sky dating, shadows, and custom worlds.">
          <InstrumentCards chartTool={false} compact />
        </Section>

        <Section id="charts" title="What charts include" aside={<Link href="/features">All features</Link>}>
          <EntryList
            columns={2}
            headingLevel={3}
            entries={CHARTS.capabilities.map((c) => ({ href: CHART_SECTIONS[c.title] ?? c.guide, title: c.title, line: c.line }))}
          />
        </Section>

        <Section title="Beyond natal charts">
          <EntryList
            entries={OTHERS.map((g) => ({ href: `/features#${g.id}`, title: g.title, line: g.summary }))}
          />
        </Section>

        <FAQ />

        <Section title="Get started and verify the numbers">
          <EntryList
            columns={2}
            entries={[
              { href: "/developers", title: "Developers", line: "Install the packages and run Caelus in TypeScript, Python, or MCP." },
              { href: "/validation", title: "Accuracy", line: "See the measured error of every body against JPL Horizons and Swiss Ephemeris." },
              { href: "/provenance", title: "Sources and licensing", line: "Check where the astronomical data comes from and what the MIT license allows." },
              { href: "/how-it-was-built", title: "How it was built", line: "Read how the engine was built and tested, including the bugs our benchmarks caught." },
            ]}
          />
        </Section>
      </div>
    </main>
  );
}
