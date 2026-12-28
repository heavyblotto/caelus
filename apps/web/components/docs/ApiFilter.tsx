"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";

export type ApiGroup = {
  kind: string;
  items: Array<{ name: string; slug: string; line: string }>;
};

/**
 * Every exported name, by kind. Groups are closed until opened or until a
 * filter matches inside them. The filter is kept in the address as `?q=`.
 */
export default function ApiFilter({ groups }: { groups: ApiGroup[] }) {
  const inputId = useId();
  const [query, setQuery] = useState("");

  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get("q") ?? "");
  }, []);

  const change = (value: string) => {
    setQuery(value);
    const url = new URL(window.location.href);
    if (value.trim()) url.searchParams.set("q", value.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
  };

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      groups
        .map((g) => ({
          ...g,
          items: q
            ? g.items
                .filter((i) => i.name.toLowerCase().includes(q) || i.line.toLowerCase().includes(q))
                .sort((a, b) => Number(b.name.toLowerCase().includes(q)) - Number(a.name.toLowerCase().includes(q)))
            : g.items,
        }))
        .filter((g) => g.items.length > 0),
    [groups, q],
  );
  const total = shown.reduce((n, g) => n + g.items.length, 0);

  return (
    <div className="api-filter">
      <div className="field">
        <label htmlFor={inputId}>Find a name</label>
        <input
          id={inputId}
          type="search"
          value={query}
          placeholder="solarEclipse"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => change(e.target.value)}
        />
      </div>
      <p className="api-filter__count" role="status">
        {q ? `${total} ${total === 1 ? "match" : "matches"}` : `${total} exported names`}
      </p>
      {shown.map((g) => (
        <details key={`${g.kind}-${q ? "found" : "all"}`} className="more" open={q !== ""}>
          <summary>
            {g.kind} ({g.items.length})
          </summary>
          <ul className="api-names">
            {g.items.map((i) => (
              <li key={i.slug}>
                <Link href={`/docs/api/${i.slug}`} prefetch={false}>
                  <code>{i.name}</code>
                  {i.line ? <span>{i.line}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {q && total === 0 ? (
        <button type="button" className="btn btn-secondary" onClick={() => change("")}>
          Clear the filter
        </button>
      ) : null}
    </div>
  );
}
