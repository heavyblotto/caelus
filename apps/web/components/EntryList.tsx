import Link from "next/link";
import type { ReactNode } from "react";

export type Entry = {
  /** Omit for a row that is not a link. */
  href?: string;
  title: ReactNode;
  /** One line under the title. */
  line?: ReactNode;
  /** A short fact at the right: a date, a count, a verdict. */
  meta?: ReactNode;
  /** A small drawing at the left. Decorative: the title names the entry. */
  thumb?: ReactNode;
};

type EntryListProps = {
  entries: Entry[];
  /** Columns from 640px up. */
  columns?: 1 | 2;
  /** Makes each title a real heading, for rows that head a topic. */
  headingLevel?: 3 | 4;
  className?: string;
};

/** Ruled rows, no boxes: a name, one line, and an optional thumbnail (apps/web/DESIGN.md). */
export default function EntryList({ entries, columns = 1, headingLevel, className }: EntryListProps) {
  const Title = headingLevel === 3 ? "h3" : headingLevel === 4 ? "h4" : "span";
  const list = ["entries", columns === 2 && "entries--2", className];

  return (
    <ul className={list.filter(Boolean).join(" ")}>
      {entries.map((entry, i) => {
        const body = (
          <>
            {entry.thumb ? (
              <span className="entry__thumb" aria-hidden="true">
                {entry.thumb}
              </span>
            ) : null}
            <Title className="entry__title">{entry.title}</Title>
            {entry.meta ? <span className="entry__meta">{entry.meta}</span> : null}
            {entry.line ? <span className="entry__line">{entry.line}</span> : null}
          </>
        );
        const cls = entry.thumb ? "entry entry--thumb" : "entry";
        // Files and endpoints are not pages, so the router must not fetch them.
        const plainLink = entry.href && !/^\/(?!api\/)[^.]*$/.test(entry.href);
        return (
          <li key={`${i} ${entry.href ?? ""}`}>
            {!entry.href ? (
              <div className={cls}>{body}</div>
            ) : plainLink ? (
              <a
                href={entry.href}
                className={cls}
                {...(entry.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
              >
                {body}
              </a>
            ) : (
              <Link href={entry.href} className={cls}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
