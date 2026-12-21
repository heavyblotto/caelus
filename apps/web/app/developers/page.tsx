import Link from "next/link";
import Cta from "../../components/Cta";
import CodeBlock from "../../components/CodeBlock";
import PageClose from "../../components/PageClose";
import { A } from "../../components/Prose";
import { FACTS, formatGoldenChecks, formatMcpToolsProse, formatWorstNanoProse } from "../../lib/facts";
import { PACKAGES, PROOF, RUNTIME_TABS } from "../../lib/showcase";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Caelus for developers: one deterministic kernel",
  description:
    "Install Caelus in TypeScript, Python, or as an MCP server. It has no dependencies and makes no network calls, and golden fixtures in CI hold every runtime to the same number.",
  path: "/developers",
});

const START: Array<{ href: string; label: string; note: string }> = [
  { href: "/docs/quickstart", label: "Quickstart", note: "Install and compute a first chart" },
  { href: "/docs/cookbook", label: "Common tasks", note: "Short answers to frequent questions" },
  { href: "/docs/recipes", label: "Recipes", note: "Longer worked examples" },
  { href: "/docs/architecture", label: "Architecture", note: "How the engine and its data fit together" },
  { href: "/docs/data-tiers", label: "Data tiers", note: "What ships embedded and what loads on demand" },
  { href: "/docs/edge-cases", label: "Edge cases", note: "Polar houses, float output, and range limits" },
  { href: "/docs/api", label: "API reference", note: "Every exported function and type" },
];

/**
 * Developers: how to install and call the engine, proof that the runtimes
 * agree, the packages, and where the documentation starts.
 */
export default function DevelopersPage() {
  return (
    <main className="container">
      <div className="bench front">
        <section className="tile claim" aria-labelledby="dev-title">
          <div className="tile__h">
            <b>DEV</b>
            <span>Caelus {SITE.version}</span>
            <i><span className="led led--ok" aria-hidden />MIT · 0 deps</i>
          </div>
          <div className="tile__b">
            <div className="lab">TypeScript · Python · MCP · offline</div>
            <h1 id="dev-title">One deterministic kernel, every runtime</h1>
            <p>
              Caelus is a library with no dependencies. It runs in browsers,
              edge workers, Node.js, and Python, makes no network calls, and
              needs no data files fetched at run time. An MCP server gives AI
              agents the same functions.
            </p>
            <Cta variant="hero" />
          </div>
        </section>

        <section className="tile dev-code">
          <div className="tile__h">
            <b>CODE</b>
            <span>TypeScript · Python · MCP</span>
            <i><span className="led led--live" aria-hidden />Runnable in browser</i>
          </div>
          <div className="tile__b">
            <CodeBlock tabs={RUNTIME_TABS} />
          </div>
        </section>

        <section className="tile s12 proof-strip" aria-label="Measured proof figures">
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

        <div className="band">
          <h2>Why it is safe to build on</h2>
        </div>
        <section className="tile s4">
          <div className="tile__h">
            <b>SPEC</b>
            <span>Runtime parity</span>
          </div>
          <div className="tile__b stack">
            <h3>The same number in every runtime</h3>
            <p>
              Every algorithm is written first in the Python reference
              package. The TypeScript engine replays {formatGoldenChecks()}{" "}
              golden fixtures exported from it in CI, holding the largest
              difference to {formatWorstNanoProse()}.
            </p>
            <Link href="/validation" className="btn btn-sm btn-secondary">
              Validation tables →
            </Link>
          </div>
        </section>
        <section className="tile s4">
          <div className="tile__h">
            <b>MCP</b>
            <span>{FACTS.mcpTools} tools</span>
          </div>
          <div className="tile__b stack">
            <h3>The engine as tools for an AI agent</h3>
            <p>
              <code>caelus-mcp</code> serves {formatMcpToolsProse()} tools over
              stdio or Streamable HTTP, with no API key and no network call
              behind them.
            </p>
            <Link href="/docs/mcp" className="btn btn-sm btn-secondary">
              MCP setup →
            </Link>
          </div>
        </section>
        <section className="tile s4">
          <div className="tile__h">
            <b>HASH</b>
            <span>Canonical output</span>
          </div>
          <div className="tile__b stack">
            <h3>Results you can cache and audit</h3>
            <p>
              Canonical mode rounds a result to a fixed grid and hashes it with
              SHA-256, so two machines can show they computed the same chart.
              Raw floats can differ in the last digit between JavaScript
              runtimes; the Edge Cases guide gives the measured size.
            </p>
            <Link href="/docs/canonical" className="btn btn-sm btn-secondary">
              Canonical mode →
            </Link>
          </div>
        </section>

        <div className="band">
          <h2>Where to start</h2>
          <div className="band__meta">
            <Link href="/docs" className="btn btn-sm btn-secondary">
              All docs →
            </Link>
          </div>
        </div>
        <section className="tile s8">
          <div className="tile__h">
            <b>DOCS</b>
            <span>Guides and reference</span>
          </div>
          <div className="tile__b">
            <div className="kv-list">
              {START.map((d) => (
                <div key={d.href} className="kv-row">
                  <Link href={d.href}>{d.label} →</Link>
                  <span className="dim small">{d.note}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="tile s4">
          <div className="tile__h">
            <b>MORE</b>
            <span>Inventory and evidence</span>
          </div>
          <div className="tile__b stack stack--sm">
            <p>
              <A href="/features">Features</A> lists everything the engine
              computes and compares it with other libraries.
            </p>
            <Link href="/methods">Verification methodology →</Link>
            <Link href="/provenance">Ephemeris sources and licensing →</Link>
            <Link href="/lab">Lab field notes →</Link>
            <Link href="/changelog">Changelog →</Link>
            <a href={SITE.starter} target="_blank" rel="noreferrer">Starter template (Next.js) →</a>
          </div>
        </section>

        <div className="band">
          <h2>The packages</h2>
          <p>MIT-licensed packages on npm and PyPI with no third-party runtime dependencies.</p>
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

        <PageClose />
      </div>
    </main>
  );
}
