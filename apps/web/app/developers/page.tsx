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
    "Install Caelus in TypeScript or Python, or connect it as an MCP server. It is MIT licensed, needs no data files, and is tested to give the same numbers in both languages.",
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
    "Largest error",
    `${accuracy.summary.find((s) => s.label === "Sun–Saturn")!.bound} for the Sun and Mercury to Saturn. Moon: ${max("Moon (precise tier)")}″ with precise data, ${max("Moon (embedded series)")}″ with the short series.`,
    `${swiss.accuracy}, as its authors state`,
  ],
  ["License", "MIT", "AGPL-3.0, or a paid license (700 CHF)"],
  ["Runs in the browser", "Yes, about 162 KB gzipped with its data", "Through WASM ports, 250 KB to 1.7 MB plus data files"],
  ["Data files", "None needed", "Needed for full precision; a built-in mode runs without them at lower precision"],
  ["Years covered", "1000 to 3000, or from 3000 BC with an optional pack", "About 13,000 years either side of the present, with its full set of files"],
];

const GUIDES = [
  { href: "/docs/charts", title: "Computing charts", line: "What a chart contains, and how times and places are read." },
  { href: "/docs/cookbook", title: "Common tasks", line: "Short listings to copy." },
  { href: "/docs/data-tiers", title: "Data tiers", line: "Which data to load for which years, and what each costs in size." },
  { href: "/docs/api", title: "API reference", line: "Every exported function, class, and type." },
];

/** Install it, see its result, compare it, and find out why the numbers can be trusted. */
export default function DevelopersPage() {
  return (
    <main>
      <div className="landing developers">
        <Opener
          layout="split"
          title="One engine for TypeScript, Python, and MCP"
          lead="Caelus computes positions, charts, and sky events with no runtime dependencies and no data files. It runs offline in browsers, edge workers, Node.js, and Python."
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
          caption="The chart for New York at 18:00 UT on 21 June 2026. Python prints the same longitudes in degrees."
        />

        <Section
          id="swiss-ephemeris"
          title="Compared with Swiss Ephemeris"
          lead="Swiss Ephemeris is more precise and reaches further back. Caelus is smaller, needs no files, and has a permissive license."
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
              Caelus errors are measured against JPL Horizons from 1000 to 3000. Swiss Ephemeris figures come from{" "}
              <A href={swiss.href}>its documentation</A>, read {COMPARISON_REVIEWED}. The <Link href="/validation">Accuracy</Link>{" "}
              page lists every body.
            </Caption>
          </figure>
        </Section>

        <Section id="packages" title="Packages" lead="Install only what you need. Each one is MIT licensed.">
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

        <Section id="run" title="Ways to run it">
          <EntryList
            columns={2}
            headingLevel={3}
            entries={[
              { href: "/docs/quickstart", title: "Browser", line: "Import the caelus package. Charts are computed on the reader's device, so no birth data leaves it." },
              { href: "https://pypi.org/project/caelus-engine/", title: "Python", line: "Install caelus-engine, the reference implementation, written with the standard library alone." },
              { href: "/docs/mcp", title: "MCP", line: `Give an AI client ${formatMcpToolsProse()} tools, from a local server or the hosted endpoint at /api/mcp.` },
              { href: "/api/chart?date=2026-06-21T18:00:00Z&lat=40.71&lon=-74.01", title: "REST", line: "Request a chart as JSON from /api/chart, for dates from 1920 to 2080." },
            ]}
          />
        </Section>

        <Section
          id="proof"
          title="The same numbers in both languages"
          aside={<Link href="/how-it-was-built">How it was tested</Link>}
        >
          <div className="dev-proof">
            <p>
              Each algorithm is written first in Python. On every change, the TypeScript engine repeats {formatGoldenChecks()}{" "}
              checks exported from it, and the two differ by at most {formatWorstNano()} nano-arcseconds.
            </p>
            <p>
              That figure says how closely TypeScript and Python agree. It is not the accuracy against the sky, which is the
              largest error in the table above.
            </p>
            <p>
              Different JavaScript engines can still differ in the last bit of a number.{" "}
              <Link href="/docs/canonical">Canonical mode</Link> rounds a chart to a fixed grid and gives it a SHA-256 digest,
              so two machines can confirm that they have the same one.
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
