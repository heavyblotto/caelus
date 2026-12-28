"use client";

import { useEffect, useMemo, useState } from "react";
import {
  interpretationContext, interpret, reconcile, enrichContextOptions,
  enrichSynastryOptions, julianDay,
  type Chart, type Engine, type FactAtom, type InterpretationSource,
  type ReadingGroup, type Zodiac,
} from "caelus";
import { FAMILY_NOTES } from "caelus-corpus/notes";
import { bodyName } from "./workspace/util";

const MAX_GROUPS = 16;
/** Shown before "Show more". */
const FIRST_GROUPS = 4;
const MAX_PER_GROUP = 3;
const MAX_TEXT = 260;

/** Whole sentences up to MAX_TEXT, and always the first one. */
const excerpt = (s: string): string => {
  if (s.length <= MAX_TEXT) return s;
  const ends = [...s.matchAll(/[.!?]["”’)]?(?=\s)/g)].map((m) => m.index + m[0].length);
  return s.slice(0, ends.filter((e) => e <= MAX_TEXT).pop() ?? ends[0] ?? s.length);
};

/** The corpus family a rule came from, carried as a `family:<name>` tag. */
function familyOf(tags: string[] | undefined): string | null {
  const t = (tags ?? []).find((x) => x.startsWith("family:"));
  return t ? t.slice("family:".length).replace(/-/g, " ") : null;
}

export interface ReadingTabProps {
  chart: Chart;
  engine: Engine;
  lat: number;
  lonEast: number;
  zodiac: Zodiac;
  stars: { body: string; star: string; orb: number }[];
  lots: { lot: string; sign: string; signDeg: number; house: number }[];
  /** When set, project synastry/composite atoms against this partner chart. */
  partner?: { chart: Chart; label?: string };
  /** Optional focused body from figure selection; bubbles matching essays to the top. */
  selectedBody?: string | null;
  /** Show the id of each fact and the family of each essay. */
  showIds?: boolean;
}

export default function ReadingTab({
  chart, engine, lat, lonEast, zodiac, stars, lots, partner, selectedBody, showIds = false,
}: ReadingTabProps) {
  const withPartner = Boolean(partner);
  const [all, setAll] = useState(false);
  /** Essays opened to their full text. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [sources, setSources] = useState<InterpretationSource[] | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [natal, conditions, degrees, transits, timing, relationship] = await Promise.all([
        import("caelus-corpus/natal"),
        import("caelus-corpus/conditions"),
        import("caelus-corpus/degrees"),
        import("caelus-corpus/transits"),
        import("caelus-corpus/timing"),
        withPartner ? import("caelus-corpus/relationship") : Promise.resolve(null),
      ]);
      if (!alive) return;
      setSources([
        ...natal.natalSources,
        ...conditions.conditionSources,
        ...degrees.degreeSources,
        ...transits.transitSources,
        ...timing.timingSources,
        ...(relationship ? relationship.relationshipSources : []),
      ]);
    })();
    return () => { alive = false; };
  }, [withPartner]);

  const computed = useMemo(() => {
    if (!sources) return null;
    const now = new Date();
    const targetJd = julianDay(
      now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate(),
      now.getUTCHours(), now.getUTCMinutes(),
    );
    const isLiveNow = Math.abs(targetJd - chart.jdUt) < 0.25;
    const ctx = interpretationContext(chart, {
      stars,
      lots,
      ...(isLiveNow ? {} : enrichContextOptions(engine, chart, { jd: targetJd, lat, lonEast, zodiac })),
      ...(partner ? enrichSynastryOptions(engine, chart, partner.chart) : {}),
    });
    const reading = interpret(ctx, sources);
    const grouped = reconcile(reading, { dedupe: true });
    const kinds = new Set(ctx.atoms.map((a) => a.kind));
    const firedRules = reading.entries.map((e) => e.rule);
    return {
      groups: grouped,
      atomById: new Map(ctx.atoms.map((a) => [a.id, a] as const)),
      statements: reading.entries.length,
      notes: FAMILY_NOTES.filter((n) => firedRules.some((r) => n.appliesTo(r))),
      enriched: kinds.has("transit") || kinds.has("timelord")
        || kinds.has("synastry") || kinds.has("composite"),
    };
  }, [sources, chart, engine, lat, lonEast, zodiac, stars, lots, partner]);

  if (!computed) {
    return <p className="help">Loading chart reading...</p>;
  }

  const { groups, atomById, statements, notes, enriched } = computed;

  const factOf = (g: ReadingGroup): FactAtom | undefined => {
    let best: FactAtom | undefined;
    for (const id of g.atomIds) {
      const a = atomById.get(id);
      if (a && (!best || a.salience > best.salience)) best = a;
    }
    return best;
  };

  if (!groups.length) {
    return (
      <p className="help">
        No interpretation entries matched the placements in this chart.
      </p>
    );
  }

  const orderedGroups = selectedBody
    ? [...groups].sort((a, b) => {
        const aHit = a.atomIds.some((id) => id.includes(selectedBody)) ? 0 : 1;
        const bHit = b.atomIds.some((id) => id.includes(selectedBody)) ? 0 : 1;
        return aHit - bHit;
      })
    : groups;

  return (
    <div className="chart-parts">
      <p>
        {statements} matching interpretation notes for this chart, grouped by placement.
        {selectedBody ? ` Notes for ${bodyName(selectedBody)} are shown first.` : enriched && !partner ? " Includes today's active transits and time-lords." : ""}
      </p>

      <div className="chart-reading">
      {orderedGroups.slice(0, showIds || all ? MAX_GROUPS : FIRST_GROUPS).map((g, gi) => {
        const fact = factOf(g);
        const extra = g.entries.length - MAX_PER_GROUP;
        const matchesBody = Boolean(selectedBody && g.atomIds.some((id) => id.includes(selectedBody)));
        return (
          <article
            key={gi}
            data-selected={matchesBody ? "true" : undefined}
          >
            {fact && (
              <h3>
                {fact.text}{showIds ? <> <code>{fact.id}</code></> : null}
              </h3>
            )}
            {g.entries.slice(0, MAX_PER_GROUP).map((e, ei) => {
              const family = familyOf(e.tags);
              const short = excerpt(e.text);
              const folded = short.length < e.text.length && !opened.has(e.text);
              return (
                <p key={ei}>
                  {folded ? short : e.text}
                  {folded ? (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="chart-readmore"
                        aria-label={`Read more${fact ? ` about ${fact.text}` : ""}`}
                        onClick={() => setOpened((o) => new Set(o).add(e.text))}
                      >
                        Read more
                      </button>
                    </>
                  ) : null}
                  {showIds ? (
                    <span className="help">
                      {" "}{family ? `Category: ${family}. ` : ""}Matched facts: <code>{e.atomIds.join(", ")}</code>.
                    </span>
                  ) : null}
                </p>
              );
            })}
            {extra > 0 && (
              <p className="help">{extra} more note{extra === 1 ? "" : "s"} for this placement.</p>
            )}
          </article>
        );
      })}

      </div>

      {!showIds && !all && orderedGroups.length > FIRST_GROUPS ? (
        <div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll(true)}>
            Show {Math.min(orderedGroups.length, MAX_GROUPS) - FIRST_GROUPS} more placements
          </button>
        </div>
      ) : null}

      <p className="help">
        {notes.map((n) => n.note).join(" ")}{notes.length ? " " : ""}
        These notes are written specifically for Caelus. See the <a href="/docs/interpretation">interpretation guide</a> to learn how
        rules are matched to chart placements.
      </p>
    </div>
  );
}
