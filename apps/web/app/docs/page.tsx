import { ChartWheel } from "caelus-wheel";
import Caption from "../../components/Caption";
import CodeBlock from "../../components/CodeBlock";
import EntryList from "../../components/EntryList";
import Section from "../../components/Section";
import { DOCS_GROUPS } from "../../lib/capabilities";
import { sampleChart } from "../../lib/sample-chart";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";
import { WHEEL_THEME } from "../../lib/wheelTheme";

export const metadata = pageMetadata({
  title: "Documentation",
  description:
    "Guides and API reference for Caelus: compute charts, search eclipses and dates, check shadows, define custom worlds, and run it all from TypeScript, Python, or an AI client.",
  path: "/docs",
});

const FIRST_CHART = `import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";

const engine = new Engine(embeddedData);

const chart = engine.chart(
  1990, 6, 10, 14, 30, 0, // UT
  27.95, -82.46,          // Tampa
);

chart.bodies.sun.sign; // "Gemini"`;

export default function DocsHome() {
  return (
    <div className="docs-index">
      <header className="docs-index__opener">
        <h1>Documentation</h1>
        <p className="docs-lead">
          Install with <code>npm install caelus</code>, then ask for a chart. The wheel is drawn from this call.
        </p>
        <figure className="figure" data-figure="">
          <div className="docs-index__pair">
            <CodeBlock run lang="typescript" label="chart.ts" code={FIRST_CHART} />
            <div className="chart-fluid">
              <ChartWheel chart={sampleChart} size={400} theme={WHEEL_THEME} labels="none" />
            </div>
          </div>
          <Caption>
            Tampa, 10 June 1990, 14:30 UT, drawn with <code>ChartWheel</code> from <code>caelus-wheel</code>.
          </Caption>
        </figure>
      </header>

      {DOCS_GROUPS.map((group) => (
        <Section key={group.id} title={group.title} lead={group.question}>
          <EntryList
            columns={2}
            headingLevel={3}
            entries={[
              ...group.items.filter((i) => i.href !== "/docs").map((i) => ({ href: i.href, title: i.label, line: i.line })),
              ...(group.id === "start"
                ? [{ href: SITE.starter, title: "Starter template", line: "A complete Next.js app with a birth form, time zones, and an SVG wheel." }]
                : []),
            ]}
          />
        </Section>
      ))}
    </div>
  );
}
