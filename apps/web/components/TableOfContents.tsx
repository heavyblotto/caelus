"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type Item = { id: string; text: string; level: 2 | 3 };

// Mirror github-slugger (what rehype-slug uses) closely enough for the headings
// we generate on TSX pages. MDX and API markdown already carry rehype-slug ids,
// which we reuse verbatim; we only mint ids for headings that lack one.
function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\w\- ]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Right-rail "On this page" navigation. Reads the rendered headings out of
 * `.docs-content` after each navigation, so it works uniformly across MDX
 * guides, the generated API markdown, and hand-written TSX pages without any
 * per-page wiring. Hidden on narrow viewports via CSS.
 */
export default function TableOfContents() {
  const pathname = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const root = document.querySelector(".docs-content");
    // The docs index is itself a list of links, and takes the full width.
    if (!root || pathname === "/docs") {
      setItems([]);
      return;
    }
    const next: Item[] = [];
    const idCounts = new Map<string, number>();
    for (const h of Array.from(root.querySelectorAll<HTMLElement>("h2, h3"))) {
      // Headings folded away in a <details> are not places to jump to.
      const fold = h.closest("details");
      if (fold && !h.closest("summary")) continue;
      const text = (h.dataset.toc ?? h.textContent ?? "").replace(/[¶#]/g, "").trim();
      if (!text) continue;
      const base = h.id || slugify(text);
      const n = idCounts.get(base) ?? 0;
      const id = n === 0 ? base : `${base}-${n + 1}`;
      idCounts.set(base, n + 1);
      h.id = id;
      next.push({ id, text, level: h.tagName === "H3" ? 3 : 2 });
    }
    setItems(next);
    setActive(next[0]?.id ?? "");
  }, [pathname]);

  // The section being read is the last heading above a line just under the sticky header.
  useEffect(() => {
    if (items.length === 0) return;
    let frame = 0;
    const mark = () => {
      frame = 0;
      const line = (document.querySelector("header")?.getBoundingClientRect().bottom ?? 0) + 40;
      let current = items[0].id;
      for (const { id } of items) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) current = id;
      }
      // The last sections can be too short to reach the line.
      const doc = document.documentElement;
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= doc.scrollHeight - 2) {
        const last = document.getElementById(items[items.length - 1].id)?.getBoundingClientRect().top;
        if (last !== undefined && last < window.innerHeight) current = items[items.length - 1].id;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(mark);
    };
    mark();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [items]);

  if (items.length < 2) return null;

  return (
    <nav className="docs-toc" aria-label="On this page">
      <p className="docs-toc__title">On this page</p>
      <ul>
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? "docs-toc__sub" : undefined}>
            <a href={`#${item.id}`} aria-current={active === item.id ? "true" : undefined}>
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
