"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, SITE, formatGoldenChecks, navOwner } from "../lib/site";

/**
 * The site navigation (apps/web/DESIGN.md): wordmark, primary navigation,
 * golden check count, version and licence, and a GitHub button. It wraps onto
 * a second row when the links do not fit.
 */
export default function SiteHeader() {
  const pathname = usePathname();
  // Phone only: the links live in a sheet opened by a Menu button.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  // "page" on the item's own page; "true" on a page the item only owns, such as
  // an instrument under Ephemeris Engine or Accuracy under Docs.
  const owner = navOwner(pathname);
  const current = (href: string) =>
    pathname === href ? "page" : owner === href ? "true" : undefined;

  return (
    <header className="bar">
      <div className="bar__in">
        <Link href="/" className="bar__cell bar__mark" aria-label="Caelus home">
          Caelus
        </Link>
        <button
          type="button"
          className="btn btn-secondary bar__menu"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen((v) => !v)}
        >
          Menu
        </button>
        <nav id="site-nav" className="bar__nav" aria-label="Primary" data-open={open}>
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={current(item.href)}
            >
              {item.label}
            </Link>
          ))}
          <a href={SITE.repo} className="bar__nav-github" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
        <span className="bar__sp" aria-hidden="true" />
        <Link href="/validation" className="bar__cell bar__opt">
          <span className="led led--ok" aria-hidden="true" />
          {formatGoldenChecks()} checks
        </Link>
        <span className="bar__cell bar__ver" aria-label="Current version and licence">
          <span>v{SITE.version}</span> <span>MIT</span>
        </span>
        <a href={SITE.repo} className="btn btn-secondary bar__github" target="_blank" rel="noreferrer">
          GitHub
        </a>
      </div>
    </header>
  );
}
