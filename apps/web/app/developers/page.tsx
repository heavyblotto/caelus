import Link from "next/link";
import CodeBlock from "../../components/CodeBlock";
import Rosette from "../../components/motifs/Rosette";
import { FACTS, formatGoldenChecks, formatMcpToolsProse, formatWorstNano, formatWorstNanoProse } from "../../lib/facts";
import { PACKAGES, RUNTIME_TABS } from "../../lib/showcase";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Caelus for developers",
  description:
    "Install Caelus in TypeScript, Python, or as an MCP server. The library has zero runtime dependencies, runs offline, and verifies matching outputs across runtimes using golden fixtures in CI.",
  path: "/developers",
});

const START: Array<{ href: string; label: string; note: string }> = [
  { href: "/docs/quickstart", label: "Quickstart", note: "Install Caelus and compute your first chart" },
  { href: "/docs/cookbook", label: "Common tasks", note: "Short examples for common tasks" },
  { href: "/docs/recipes", label: "Recipes", note: "End-to-end worked examples" },
  { href: "/docs/architecture", label: "Architecture", note: "How the engine and data tiers fit together" },
  { href: "/docs/data-tiers", label: "Data tiers", note: "Embedded vs. on-demand ephemeris data" },
  { href: "/docs/edge-cases", label: "Edge cases", note: "Polar house fallbacks, float precision, and date limits" },
  { href: "/docs/api", label: "API reference", note: "All exported functions and TypeScript types" },
];

/**
 * Developers: how to install and call the engine, proof that the runtimes
 * agree, where the documentation starts, and the packages.
 */
export default function DevelopersPage() {
  return (
    <main>
      <div className="engine-page">
        <header className="opener opener--split">
          <div>
            <h1>Deterministic ephemeris for TypeScript, Python, and MCP</h1>
            <p className="opener__lead">
              Caelus ships with zero third-party runtime dependencies and embedded ephemeris data,
              so it runs offline in browsers, edge workers, Node.js, and Python without fetching
              external files. The companion MCP server exposes the same calculations to AI agents.
            </p>
            <div className="opener__actions">
              <code className="install-line">npm install caelus</code>
              <Link href="/docs/quickstart" className="btn btn-primary">
                Quickstart
              </Link>
            </div>
          </div>
          <figure className="fig">
            <CodeBlock tabs={RUNTIME_TABS} />
            <figcaption className="caption">
              Listing 1. Computing the same chart in TypeScript, Python, and MCP. Click Run on
              the TypeScript tab to execute it in your browser.
            </figcaption>
          </figure>
        </header>

        <section className="sheet verified">
          <Rosette version={SITE.version} />
          <div className="verified__body">
            <h2>Tested in CI against reference outputs</h2>
            <div className="readings">
              <Link href="/validation" className="reading">
                <b>{formatGoldenChecks()}</b>
                <span>golden checks against the Python reference with 0 failures</span>
              </Link>
              <Link href="/validation" className="reading">
                <b>{formatWorstNano()}</b>
                <span>nano-arcseconds max difference between TypeScript and Python</span>
              </Link>
              <Link href="/docs/data-tiers" className="reading">
                <b>~162 KB</b>
                <span>gzipped core and embedded data with zero runtime dependencies</span>
              </Link>
            </div>
          </div>
        </section>

        <section className="section">
          <h2>Cross-runtime parity and tooling</h2>
          <div className="columns">
            <div>
              <h3>Matching outputs across runtimes</h3>
              <p>
                Every algorithm is implemented first in the Python reference package. In CI, the
                TypeScript engine replays {formatGoldenChecks()} golden fixtures exported from
                Python, keeping the largest discrepancy within {formatWorstNanoProse()}.
              </p>
              <Link href="/validation">Validation tables</Link>
            </div>
            <div>
              <h3>MCP tools for AI agents</h3>
              <p>
                <code>caelus-mcp</code> exposes {formatMcpToolsProse()} tools ({FACTS.mcpTools})
                over stdio or Streamable HTTP, running locally with no API keys or outbound
                network requests.
              </p>
              <Link href="/docs/mcp">MCP setup</Link>
            </div>
            <div>
              <h3>Cacheable, auditable outputs</h3>
              <p>
                Canonical mode rounds outputs to a fixed grid and computes a SHA-256 digest so
                separate machines can verify they produced the same chart. Raw floating-point
                outputs can differ in the final bit across JavaScript runtimes; see the Edge Cases
                guide for measured bounds.
              </p>
              <Link href="/docs/canonical">Canonical mode</Link>
            </div>
          </div>
        </section>

        <section className="section">
          <h2>Documentation guides</h2>
          <div className="index">
            {START.map((d) => (
              <Link key={d.href} href={d.href} className="index__row">
                <strong>{d.label}</strong>
                <span className="index__note">{d.note}</span>
              </Link>
            ))}
            <Link href="/docs" className="index__row">
              <strong>All docs</strong>
              <span className="index__note">Browse all guides by topic</span>
            </Link>
          </div>
        </section>

        <section className="section">
          <h2>Packages</h2>
          <div className="sheet">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Package</th>
                    <th scope="col">Registry</th>
                    <th scope="col">What it is</th>
                  </tr>
                </thead>
                <tbody>
                  {PACKAGES.map((pkg) => (
                    <tr key={pkg.name}>
                      <th scope="row">
                        <a href={pkg.href} target="_blank" rel="noreferrer">
                          <code>{pkg.name}</code>
                        </a>
                      </th>
                      <td>{pkg.registry}</td>
                      <td>{pkg.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="caption">
              Table 1. Published Caelus packages. All packages are MIT licensed with zero
              third-party runtime dependencies.
            </p>
            <div className="link-line">
              <Link href="/features">Full feature list</Link>
              <Link href="/methods">Verification methodology</Link>
              <Link href="/provenance">Ephemeris sources and licensing</Link>
              <Link href="/lab">Lab field notes</Link>
              <Link href="/changelog">Changelog</Link>
              <a href={SITE.starter} target="_blank" rel="noreferrer">
                Starter template
              </a>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
