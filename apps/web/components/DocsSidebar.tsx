"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { docsGroupOf } from "../lib/capabilities";
import { DOCS_NAV } from "../lib/site";
import Search from "./Search";

/**
 * The docs menu, from lib/capabilities.ts. Start is always open, and so is the
 * group that holds the current page; the rest open on request. Native
 * <details>, so the groups work before scripts run.
 */
export default function DocsSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = docsGroupOf(pathname);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <div className="docs-sidebar">
      <div className="docs-sidebar__bar">
        <Search />
        <button
          type="button"
          className="docs-sidebar__toggle"
          aria-expanded={open}
          aria-controls="docs-nav"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Close menu" : "Browse"}
        </button>
      </div>
      <nav id="docs-nav" className={`docs-sidebar__nav${open ? " is-open" : ""}`} aria-label="Documentation">
        {DOCS_NAV.map((group) => {
          const links = (
            <ul>
              {group.items.map((item) => {
                const here = pathname === item.href;
                const within = !here && item.href !== "/docs" && pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link href={item.href} aria-current={here ? "page" : within ? "true" : undefined}>
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          );
          return group.id === "start" ? (
            <div key={group.id} className="docs-sidebar__group">
              <p className="docs-sidebar__title">{group.title}</p>
              {links}
            </div>
          ) : (
            <details key={`${group.id}-${pathname}`} className="docs-sidebar__group" open={group.id === current?.id}>
              <summary>{group.title}</summary>
              {links}
            </details>
          );
        })}
      </nav>
    </div>
  );
}
