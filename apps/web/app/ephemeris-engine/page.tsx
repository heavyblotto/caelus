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
    "Compute a natal chart in your browser for any date and place: wheel, transits, sphere, houses, map, and readings, with the matching TypeScript, Python, and MCP call.",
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
          lead="Enter a date and place to compute the chart in your browser. Nothing you type is sent to a server."
          figure={<EngineOpenerIsland />}
        />

        <Section id="instruments" title="Instruments" lead="Each one answers a single question about the sky.">
          <InstrumentCards chartTool={false} compact />
        </Section>

        <Section id="charts" title="Everything about charts" aside={<Link href="/features">All features</Link>}>
          <EntryList
            columns={2}
            headingLevel={3}
            entries={CHARTS.capabilities.map((c) => ({ href: CHART_SECTIONS[c.title] ?? c.guide, title: c.title, line: c.line }))}
          />
        </Section>

        <Section title="What else the engine computes">
          <EntryList
            entries={OTHERS.map((g) => ({ href: `/features#${g.id}`, title: g.title, line: g.summary }))}
          />
        </Section>

        <FAQ />

        <Section title="Use it and check it">
          <EntryList
            columns={2}
            entries={[
              { href: "/developers", title: "Developers", line: "Install the packages and run them in TypeScript, Python, or MCP." },
              { href: "/validation", title: "Accuracy", line: "The measured error of every body against JPL Horizons and Swiss Ephemeris." },
              { href: "/provenance", title: "Sources and licensing", line: "Where the numbers come from, and why the license is MIT." },
              { href: "/how-it-was-built", title: "How it was built", line: "How each part was tested, and the bugs that were found." },
            ]}
          />
        </Section>
      </div>
    </main>
  );
}
