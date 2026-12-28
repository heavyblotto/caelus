"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CAPABILITY_GROUPS, docsNeighbours } from "../lib/capabilities";
import { INSTRUMENTS } from "../lib/instruments";

/** The instruments that show what a guide teaches. */
function instrumentsFor(pathname: string) {
  const hrefs = new Set(
    CAPABILITY_GROUPS.flatMap((g) => g.capabilities)
      .filter((c) => c.guide === pathname && c.instrument)
      .map((c) => c.instrument),
  );
  return INSTRUMENTS.filter((i) => hrefs.has(i.href));
}

/** End of a page in the docs shell: its instrument, then the pages on either side. */
export default function DocsPageFooter() {
  const pathname = usePathname();
  const { previous, next } = docsNeighbours(pathname);
  const tools = instrumentsFor(pathname);
  if (tools.length === 0 && !previous && !next) return null;

  return (
    <footer className="docs-end">
      {tools.map((tool) => (
        <p key={tool.href} className="docs-end__tool">
          <span>{tool.question}</span> <Link href={tool.href}>Open {tool.title}</Link>
        </p>
      ))}
      {previous || next ? (
        <nav className="neighbours" aria-label="Previous and next pages">
          {previous ? (
            <Link href={previous.href} rel="prev">
              <span>Previous</span>
              <b>{previous.label}</b>
            </Link>
          ) : null}
          {next ? (
            <Link href={next.href} rel="next" className="neighbours__next">
              <span>Next</span>
              <b>{next.label}</b>
            </Link>
          ) : null}
        </nav>
      ) : null}
    </footer>
  );
}
