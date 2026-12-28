import Link from "next/link";
import accuracy from "caelus/accuracy.json";
import { Engine, fmtLon } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import Caption from "../../components/Caption";
import CodeBlock, { type CodeBlockTab } from "../../components/CodeBlock";
import EntryList from "../../components/EntryList";
import Opener from "../../components/Opener";
import { A } from "../../components/Prose";
import Section from "../../components/Section";
import { formatGoldenChecks, formatMcpToolsProse, formatWorstNano } from "../../lib/facts";
import { COMPARISON_REVIEWED, RIVAL_ROWS } from "../../lib/comparison";
import { PACKAGES } from "../../lib/showcase";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Caelus for developers",
  description:
    "Install Caelus in TypeScript or Python, or connect it over MCP. It is MIT licensed, bundles its own ephemeris data, and produces matching numbers in both languages.",
  path: "/developers",
});

// One chart, three ways to ask for it. The result under the listing is computed below.
const TABS: CodeBlockTab[] = [
  {
    id: "ts",
    label: "TypeScript",
    lang: "typescript",
    fileLabel: "chart.ts",
    run: true,
    code: `import { Engine, fmtLon } from "caelus";
import { embeddedData } from "caelus/data-embedded";

const engine = new Engine(embeddedData);
const chart = engine.chart(2026, 6, 21, 18, 0, 0, 40.71, -74.01);

({
  sun: fmtLon(chart.bodies.sun.lon).trim(),
  moon: fmtLon(chart.bodies.moon.lon).trim(),
  ascendant: fmtLon(chart.angles.asc).trim(),
});`,
  },
  {
    id: "py",
    label: "Python",
    lang: "python",
    fileLabel: "chart.py",
    code: `from astroengine import Engine

chart = Engine().chart(2026, 6, 21, 18, 0, 0, 40.71, -74.01)

print(chart["bodies"]["sun"]["lon"])
print(chart["bodies"]["moon"]["lon"])
print(chart["angles"]["asc"])`,
  },
  {
    id: "mcp",
    label: "MCP",
    lang: "json",
    fileLabel: "tool call",
    code: `{
  "tool": "natal_chart",
  "arguments": {
    "date": "2026-06-21T18:00:00Z",
    "lat": 40.71,
    "lon": -74.01
  }
}`,
  },
];

const sample = new Engine(embeddedData).chart(2026, 6, 21, 18, 0, 0, 40.71, -74.01);
const RESULT = `{
  sun: "${fmtLon(sample.bodies.sun!.lon).trim()}",
  moon: "${fmtLon(sample.bodies.moon!.lon).trim()}",
  ascendant: "${fmtLon(sample.angles.asc).trim()}"
}`;

const max = (name: string) => accuracy.bodies.find((b) => b.name === name)!.max;
const swiss = RIVAL_ROWS.find((r) => r.name.startsWith("Swiss Ephemeris"))!;

const COMPARISON: Array<[string, string, string]> = [
  [
    "Max error",
    `${accuracy.summary.find((s) => s.label === "Sun–Saturn")!.bound} for the Sun and Mercury through Saturn. Moon: ${max("Moon (precise tier)")}″ with the precise tier, or ${max("Moon (embedded series)")}″ with the embedded series.`,
    `${swiss.accuracy} (as documented by its authors)`,
  ],
  ["License", "MIT", "AGPL-3.0, or a paid license (700 CHF)"],
  ["Browser support", "Runs natively at about 162 KB gzipped, including data", "Via WASM ports (250 KB to 1.7 MB) plus external data files"],
  ["External data files", "None required", "Required for full precision (a built-in mode runs without them at lower precision)"],
  ["Date coverage", "AD 1000 to 3000, or back to 3000 BC with an optional era pack", "Roughly 13,000 years before and after the present with the full file set"],
];

const GUIDES = [
  { href: "/docs/charts", title: "Computing charts", line: "Explore what a chart contains and how Caelus handles dates, times, and coordinates." },
  { href: "/docs/cookbook", title: "Common tasks", line: "Copy-and-paste TypeScript snippets for everyday calculations." },
  { href: "/docs/data-tiers", title: "Data tiers", line: "Pick the right data pack for your date range and see what each adds to bundle size." },
  { href: "/docs/api", title: "API reference", line: "Look up every exported function, class, and TypeScript type." },
];

export default function DevelopersPage() {
  return (
    <main>
      <div className="landing developers">
        <Opener
          layout="split"
          title="One ephemeris engine for TypeScript, Python, and MCP"
          lead="Caelus calculates planetary positions, natal charts, and sky events with zero runtime dependencies and no external data files. Run it offline in browsers, edge workers, Node.js, or Python."
          actions={
            <>
              <Link href="/docs/quickstart" className="btn btn-primary">Read the Quickstart</Link>
              <code className="dev-install">npm install caelus</code>
            </>
          }
          figure={
            <div className="dev-listing">
              <CodeBlock tabs={TABS} />
              <div className="dev-result">
                <h2>Result</h2>
                <pre>{RESULT}</pre>
              </div>
            </div>
          }
          caption="Chart output for New York City at 18:00 UT on 21 June 2026. The Python snippet prints the same longitudes in decimal degrees."
        />

        <Section
          id="swiss-ephemeris"
          title="How it compares with Swiss Ephemeris"
          lead="Swiss Ephemeris offers tighter precision and a wider historical span. Caelus focuses on a smaller footprint, zero external files, and an MIT license."
          aside={<Link href="/features#compare">Compare ten libraries</Link>}
        >
          <figure className="figure">
            <table className="rd dev-compare">
              <thead>
                <tr>
                  <td />
                  <th scope="col">Caelus</th>
                  <th scope="col">Swiss Ephemeris</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map(([label, ours, theirs]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td data-label="Caelus">{ours}</td>
                    <td data-label="Swiss Ephemeris">{theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Caption>
              Caelus errors are measured against JPL Horizons across AD 1000 to 3000. Swiss Ephemeris details come from{" "}
              <A href={swiss.href}>its documentation</A>, reviewed {COMPARISON_REVIEWED}. See the{" "}
              <Link href="/validation">Accuracy</Link> page for the full per-body breakdown.
            </Caption>
          </figure>
        </Section>

        <Section id="packages" title="Packages" lead="Install only the packages you need. Every package is published under the MIT license.">
          <table className="rd dev-packages">
            <thead>
              <tr>
                <th scope="col">Package</th>
                <th scope="col">Registry</th>
                <th scope="col">What it does</th>
              </tr>
            </thead>
            <tbody>
              {PACKAGES.map((pkg) => (
                <tr key={pkg.name}>
                  <th scope="row">
                    <a href={pkg.href} target="_blank" rel="noreferrer"><code>{pkg.name}</code></a>
                  </th>
                  <td data-label="Registry">{pkg.registry}</td>
                  <td>{pkg.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section id="run" title="Ways to run Caelus">
          <EntryList
            columns={2}
            headingLevel={3}
            entries={[
              { href: "/docs/quickstart", title: "Browser", line: "Import caelus directly in your app. Charts compute right in the user's browser, so birth data never leaves their device." },
              { href: "https://pypi.org/project/caelus-engine/", title: "Python", line: "Install caelus-engine, the Python reference implementation built with the standard library." },
              { href: "/docs/mcp", title: "MCP", line: `Give an AI assistant ${formatMcpToolsProse()} astronomical tools via a local MCP server or the hosted endpoint at /api/mcp.` },
              { href: "/api/chart?date=2026-06-21T18:00:00Z&lat=40.71&lon=-74.01", title: "REST", line: "Fetch a chart as JSON from /api/chart for any date between 1920 and 2080." },
            ]}
          />
        </Section>

        <Section
          id="proof"
          title="Identical results in TypeScript and Python"
          aside={<Link href="/how-it-was-built">How it was built and tested</Link>}
        >
          <div className="dev-proof">
            <p>
              Every astronomical model is implemented in Python first. On every commit, the TypeScript engine replays{" "}
              {formatGoldenChecks()} golden test fixtures exported from Python, matching within {formatWorstNano()}{" "}
              nano-arcseconds.
            </p>
            <p>
              That number measures how closely TypeScript and Python match each other. Accuracy against the sky is shown
              in the error table above.
            </p>
            <p>
              Because JavaScript runtimes can still differ in the last floating-point bit,{" "}
              <Link href="/docs/canonical">canonical mode</Link> rounds chart outputs to a fixed grid and computes a
              SHA-256 digest so different machines can confirm they produced the exact same chart.
            </p>
          </div>
        </Section>

        <Section title="Read next" aside={<a href={SITE.starter} target="_blank" rel="noreferrer">Starter template</a>}>
          <EntryList columns={2} entries={GUIDES} />
        </Section>
      </div>
    </main>
  );
}
