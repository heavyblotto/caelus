"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export type EssayRow = {
  slug: string;
  title: string;
  description: string;
  track: string;
  /** The track as it appears in the address, after the #. */
  trackId: string;
  published: string;
  date: string;
  minutes: number;
};

/** Every essay, newest first, filtered by track. The track is kept in the address as `#track`. */
export default function EssayList({ essays }: { essays: EssayRow[] }) {
  const [track, setTrack] = useState("");
  const tracks = [...new Map(essays.map((e) => [e.trackId, e.track]))];

  useEffect(() => {
    const read = () => {
      const id = window.location.hash.slice(1);
      setTrack(essays.some((e) => e.trackId === id) ? id : "");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [essays]);

  const choose = (id: string) => {
    setTrack(id);
    window.history.replaceState(window.history.state, "", id ? `#${id}` : window.location.pathname + window.location.search);
  };

  return (
    <div className="essay-list">
      <div className="chips" role="group" aria-label="Filter essays by topic">
        {[["", "All"] as [string, string], ...tracks].map(([id, label]) => (
          <button key={label} type="button" className="chip" aria-pressed={track === id} onClick={() => choose(id)}>
            {label}
          </button>
        ))}
      </div>
      <ul className="entries">
        {essays
          .filter((e) => !track || e.trackId === track)
          .map((e) => (
            <li key={e.slug}>
              <Link href={`/blog/${e.slug}`} className="entry">
                <h3 className="entry__title">{e.title}</h3>
                <span className="entry__meta">
                  <time dateTime={e.published}>{e.date}</time>, {e.minutes} min
                </span>
                <span className="entry__line">{e.description}</span>
              </Link>
            </li>
          ))}
      </ul>
    </div>
  );
}
