/**
 * caelus-widgets - the sky-dating instrument.
 *
 * Split from sky-dating.ts because this component calls hooks; a host with
 * React Server Components imports it across a client boundary.
 *
 * It stands in the shared shell (tool.tsx). The host passes the engine. On
 * the site that is the embedded tier, so the search runs in the visitor's
 * browser and nothing is sent to a server.
 *
 * A host that publishes the binary packs can also pass `packs`. The form then
 * offers the full packs as a second source of positions: it gives the size of
 * the files the search needs, downloads them when the reader runs it, and
 * builds an engine on them. The widget stays framework-neutral: the host
 * supplies the manifest URL and the fetch.
 */
import type { ReactElement, ReactNode } from "react";
import { useEffect, useId, useMemo, useState } from "react";
import {
  heliacalKindsFor, SIGNS, type Engine, type HeliacalKind, type PackManifest, type Zodiac,
} from "caelus";
import { GraduatedAxis } from "./graduated-range.js";
import { kindLabel, VISIBILITY_PLACES, VISIBILITY_TARGETS } from "./first-visibility.js";
import {
  buildConstraints, eraYear, megabytes, packBytes, packsForQuery, PackStore, readSkyQuery, searchCost,
  searchSky, signAbbr, signDegree, signsAt, skyAnswer, SKY_BODIES, skyCode, SKY_EXAMPLES, SKY_LIVE_COST,
  SKY_PHASES, SKY_PRESETS, skyQueryOk, SKY_SPAN, SKY_WITHIN, SKY_ZODIACS, stageText, stampOf,
  visibilityIssue, windowDates, windowId, yearScale,
  type PackSource, type SkyBodyId, type SkyPhaseId, type SkyQuery, type SkySearch, type SkyTier,
  type SkyVisibilityQuery,
} from "./sky-dating.js";
import { shortEra } from "./tool-core.js";
import {
  codeTabs, DetailTabs, Field, FieldPair, FigCaption, MarkTrack, MoreOptions, NumberField, PickTable,
  PlaceFields, Removable, SelectField, Tool, type PickColumn, type ToolCode,
} from "./tool.js";
import { useLiveResult, useToolState } from "./tool-state.js";

const PADS = [0, 3, 6, 10];
const MAX_ROWS = 40;

export interface SkyDatingProps {
  engine: Engine;
  /** Result of the first example, computed ahead, so the first drawing is
   *  in the page before any script runs. */
  initial?: SkySearch | null;
  /** Where the host publishes the binary packs. With it the form offers the
   *  full packs; without it the widget runs on `engine` only. Pass the same
   *  object on every render. */
  packs?: PackSource;
  renderCode?: (tabs: ToolCode[]) => ReactNode;
}

const READER = {
  examples: SKY_EXAMPLES,
  read: readSkyQuery,
  readSelection: (v: unknown): string | null => (typeof v === "string" && v.length < 40 ? v : null),
};

/** The place a visibility opens on when it is added: Babylon. */
const OPENING_PLACE = VISIBILITY_PLACES.find((p) => p.id === "babylon") ?? VISIBILITY_PLACES[0];
const GROUPS = { star: "Stars", planet: "Planets", moon: "Moon" } as const;
const TARGETS = VISIBILITY_TARGETS.map((t) => ({ id: t.id as string, label: t.label, group: GROUPS[t.group] }));
const SIGN_OPTIONS = SIGNS.map((name, i) => ({ id: String(i), label: name }));
const year = (y: number): string => shortEra(eraYear(y));

/** A search and the positions it was run on. */
interface Run { query: SkyQuery; tier: SkyTier }
interface Found { search: SkySearch; engine: Engine; files: number; bytes: number }

/** The time left after one constraint, as filled stretches of the span. Each
 *  is drawn at least one unit wide, or a match of two days would vanish. */
function Spans({ spans, jd0, jd1 }: { spans: Array<[number, number]>; jd0: number; jd1: number }): ReactElement {
  const k = 1000 / (jd1 - jd0);
  const d = spans.map(([s, e]) => {
    const w = Math.max(1.5, (e - s) * k);
    return `M${((s - jd0) * k).toFixed(1)} 0h${w.toFixed(1)}v1h-${w.toFixed(1)}z`;
  }).join("");
  return (
    <svg className="sky-spans" viewBox="0 0 1000 1" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Funnel({ search, q, picked, onPick }: {
  search: SkySearch; q: SkyQuery; picked: string | null; onPick: (id: string) => void;
}): ReactElement {
  const { jdStart: jd0, jdEnd: jd1, stages, windows } = search;
  const scale = yearScale(q.startYear, q.endYear);
  const inner = scale.labels.slice(1, -1);
  const middle = inner.reduce<number | null>(
    (best, l) => (best === null || Math.abs(l.at - 0.5) < Math.abs(best - 0.5) ? l.at : best), null,
  );
  return (
    <div className="ins-tracks ins-tracks--funnel">
      {stages.map((st, i) => {
        const last = i === stages.length - 1;
        return (
          <div className="ins-row" key={st.constraint}>
            <span className="ins-row__label">
              {i > 0 ? "and " : ""}{stageText(st, q)}{" "}
              <small>{Math.round(st.days).toLocaleString("en-US")} days</small>
            </span>
            {last && windows.length <= MAX_ROWS ? (
              <MarkTrack
                label="Dates that fit" picked={picked} onPick={onPick}
                marks={windows.map((w) => ({
                  id: windowId(w), at: (w[0] - jd0) / (jd1 - jd0), label: windowDates(w[0], w[1], q),
                }))}
              />
            ) : <div className="sky-track"><Spans spans={st.spans} jd0={jd0} jd1={jd1} /></div>}
          </div>
        );
      })}
      <div className="ins-row">
        <span />
        <GraduatedAxis major={scale.labels.map((l) => l.at)} minor={scale.minor}>
          <div className="ins-axis">
            {scale.labels.map((l, i) => (
              <span
                key={l.year} style={{ left: `${(l.at * 100).toFixed(2)}%` }}
                className={i > 0 && l.at === 1 ? "ins-axis__end" : undefined}
                data-odd={inner.includes(l) && l.at !== middle ? "" : undefined}
              >
                {year(l.year)}
              </span>
            ))}
          </div>
        </GraduatedAxis>
      </div>
      <FigCaption>Each row keeps only the days on which it and every row above it hold.</FigCaption>
    </div>
  );
}

export function SkyDating({ engine, initial = null, packs, renderCode }: SkyDatingProps): ReactElement {
  const state = useToolState<SkyQuery, string>(READER);
  const { query, edit } = state;
  const [tier, setTier] = useState<SkyTier>("embedded");
  const [manifest, setManifest] = useState<PackManifest | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const store = useMemo(() => (packs ? new PackStore(packs, engine.data) : null), [packs, engine]);
  const run = useMemo<Run>(() => ({ query, tier }), [query, tier]);

  // Read the list of files when the reader first asks for the full packs, so
  // the form can give a size before anything is fetched.
  useEffect(() => {
    if (tier !== "full" || !store || manifest) return;
    store.manifest().then(setManifest, (e: unknown) => setPackError(e instanceof Error ? e.message : String(e)));
  }, [tier, store, manifest]);

  const needed = tier === "full" && manifest ? packsForQuery(manifest, query) : [];
  const toFetch = store ? store.missing(needed) : [];
  const ready = tier === "embedded" || (manifest !== null && toFetch.length === 0);
  const live = useLiveResult<Run, Found>({
    query: run, ok: skyQueryOk(query), whole: state.whole,
    auto: ready && (state.whole || searchCost(query) <= SKY_LIVE_COST),
    initial: initial
      ? { query: { query: SKY_EXAMPLES[0].query, tier: "embedded" }, result: { search: initial, engine, files: 0, bytes: 0 } }
      : null,
    compute: async ({ query: q, tier: on }, ctx) => {
      let used = { engine, files: 0, bytes: 0 };
      if (on === "full" && store) {
        const list = await store.manifest();
        const files = packsForQuery(list, q);
        used = {
          engine: await store.engineFor(list, files, (p) => ctx.progress(p.bytesTotal ? p.bytesDone / p.bytesTotal : 0)),
          files: files.length, bytes: packBytes(files),
        };
      }
      const search = await searchSky(used.engine, q, {
        cancelled: ctx.cancelled,
        onProgress: (s) => ctx.progress((s.jdDone - s.jdStart) / (s.jdEnd - s.jdStart)),
        // a search that starts from a quick body finds far more in each slice
        ...(searchCost(q) / (q.endYear - q.startYear + 1) >= 5 ? { sliceYears: q.visibility ? 5 : 20 } : {}),
      });
      return { search, ...used };
    },
  });

  const shown = live.done?.query.query ?? query;
  const found = live.done?.result ?? null;
  const windows = found?.search.windows ?? [];
  const picked = windows.some((w) => windowId(w) === state.selection) ? state.selection : null;
  const bodies = SKY_BODIES.filter((b) => shown.signs[b.id] !== undefined);
  const rows = useMemo(() => (found?.search.windows ?? []).slice(0, MAX_ROWS), [found]);
  const code = useMemo(
    () => codeTabs(skyCode(query, live.stale ? null : found?.search ?? null, tier, packs?.manifestUrl)),
    [query, found, live.stale, tier, packs],
  );
  const preset = SKY_PRESETS.find((p) => p.id === state.exampleId);
  const issue = visibilityIssue(query);
  const vis = query.visibility;
  const kinds = useMemo(() => (vis ? heliacalKindsFor(engine, vis.target) : []), [engine, vis?.target]);
  const addId = useId();

  const setSign = (body: SkyBodyId, sign: number | null): void => {
    const signs = { ...query.signs };
    if (sign === null) delete signs[body];
    else signs[body] = sign;
    edit({ ...query, signs });
  };
  // No visibility is the absence of the key, so queries without one compare
  // equal before and after a round trip through the address.
  const setVisibility = (v: SkyVisibilityQuery | undefined): void => {
    const rest = { ...query };
    delete rest.visibility;
    edit(v ? { ...rest, visibility: v } : rest);
  };
  const add = (id: string): void => {
    if (id === "phase") edit({ ...query, phase: "full" });
    else if (id === "visibility") {
      setVisibility({
        target: "venus", kind: "evening_first",
        place: { lat: OPENING_PLACE.lat, lonEast: OPENING_PLACE.lonEast }, within: 0,
      });
    } else if (id === "now") {
      const signs = signsAt(engine, Date.now() / 86400000 + 2440587.5, query.zodiac);
      const rest: SkyQuery = { ...query, signs, phase: null };
      delete rest.visibility;
      edit(rest);
    } else if (id) setSign(id as SkyBodyId, 0);
  };
  const unused = SKY_BODIES.filter((b) => query.signs[b.id] === undefined);
  const count = buildConstraints(query).length;

  const columns: Array<PickColumn<[number, number]>> = [
    { head: "Dates", cell: (w) => shortEra(windowDates(w[0], w[1], shown)) },
    { head: "Opens, UT", cell: (w) => stampOf(w[0]).ut },
    {
      head: "Lasts", number: true,
      cell: (w) => (w[1] - w[0] < 1 ? `${((w[1] - w[0]) * 24).toFixed(1)} hours` : `${(w[1] - w[0]).toFixed(1)} days`),
    },
    ...bodies.map((b): PickColumn<[number, number]> => ({
      head: b.label, number: true,
      cell: (w) => {
        const lon = (found?.engine ?? engine).longitude(b.id, (w[0] + w[1]) / 2, { zodiac: shown.zodiac });
        return `${signDegree(lon)} ${signAbbr(Math.floor(lon / 30) % 12)}`;
      },
    })),
  ];

  return (
    <Tool
      className="tool-page--beside" title="Sky Dating"
      question="When did the sky look like this?"
      examples={SKY_EXAMPLES} exampleId={state.exampleId} onExample={state.open} onReset={state.reset}
      link={state.link} live={live} renderCode={renderCode} code={code}
      runLabel={toFetch.length > 0 ? `Download ${megabytes(packBytes(toFetch))} and search` : "Update results"}
      codeNote={query.startYear < 1001 || query.endYear > 2998
        ? "The hosted MCP server covers 1001 to 2998; for other years run caelus-mcp on your computer." : undefined}
      summary={`${count} ${count === 1 ? "constraint" : "constraints"}, ${year(query.startYear)} to ${year(query.endYear)}`}
      answer={found ? skyAnswer(shown, found.search) : "Searching"}
      inputs={(
        <>
          {SKY_BODIES.filter((b) => query.signs[b.id] !== undefined).map((b) => (
            <Removable key={b.id} name={b.label} onRemove={() => setSign(b.id, null)}>
              <SelectField
                label={`${b.label} in`} value={String(query.signs[b.id])} options={SIGN_OPTIONS}
                onChange={(v) => setSign(b.id, Number(v))}
              />
            </Removable>
          ))}
          {query.phase && (
            <Removable name="Moon phase" onRemove={() => edit({ ...query, phase: null })}>
              <SelectField<SkyPhaseId>
                label="Moon phase" value={query.phase} options={SKY_PHASES} onChange={(phase) => edit({ ...query, phase })}
              />
            </Removable>
          )}
          {vis && (
            <Removable name="first or last visibility" onRemove={() => setVisibility(undefined)}>
              <SelectField
                label="First or last visibility of" value={vis.target} options={TARGETS}
                onChange={(target) => {
                  const next = heliacalKindsFor(engine, target);
                  setVisibility({ ...vis, target, kind: next.includes(vis.kind) ? vis.kind : next[0] });
                }}
              />
              <SelectField<HeliacalKind>
                label="Event" value={vis.kind} options={kinds.map((k) => ({ id: k, label: kindLabel(k) }))}
                onChange={(kind) => setVisibility({ ...vis, kind })}
              />
              <PlaceFields places={VISIBILITY_PLACES} value={vis.place} onChange={(place) => setVisibility({ ...vis, place })} />
              <SelectField
                label="Allow" value={String(vis.within)}
                options={SKY_WITHIN.map((d) => ({
                  id: String(d), label: d === 0 ? "No extra days" : `${d} ${d === 1 ? "day" : "days"} each side`,
                }))}
                onChange={(d) => setVisibility({ ...vis, within: Number(d) })}
              />
            </Removable>
          )}
          <Field label="Add constraint" htmlFor={addId}>
            <select id={addId} value="" onChange={(e) => add(e.target.value)}>
              <option value="">Choose one</option>
              {unused.map((b) => <option key={b.id} value={b.id}>{b.label} in a sign</option>)}
              {!query.phase && <option value="phase">Moon phase</option>}
              {!vis && <option value="visibility">First or last visibility</option>}
              <option value="now">All seven signs of the present sky</option>
            </select>
          </Field>
          {count === 0 && <p className="field__error">Add a constraint to search.</p>}
          <FieldPair>
            <NumberField
              label="From year" whole value={query.startYear} min={SKY_SPAN.from} max={SKY_SPAN.to}
              onChange={(startYear) => edit({ ...query, startYear })}
            />
            <NumberField
              label="To year" whole value={query.endYear} min={SKY_SPAN.from} max={SKY_SPAN.to}
              onChange={(endYear) => edit({ ...query, endYear })}
            />
          </FieldPair>
          {query.endYear < query.startYear
            ? <p className="field__error">The first year must come before the last.</p>
            : <p className="help">Year 0 is 1 BCE, and -409 is 410 BCE.</p>}
          {issue && <p className="field__error">{issue}</p>}
          <MoreOptions changed={(query.pad ? 1 : 0) + (query.zodiac !== "tropical" ? 1 : 0) + (tier === "full" ? 1 : 0)}>
            <SelectField
              label="Widen each sign by" value={String(query.pad)}
              options={PADS.map((p) => ({ id: String(p), label: p === 0 ? "Nothing" : `${p}° each side` }))}
              onChange={(p) => edit({ ...query, pad: Number(p) })}
              help="For a source whose zodiac is offset from the one used here."
            />
            <SelectField<Zodiac>
              label="Zodiac" value={query.zodiac} options={SKY_ZODIACS} onChange={(zodiac) => edit({ ...query, zodiac })}
            />
            {packs && (
              <SelectField<SkyTier>
                label="Planet positions" value={tier}
                options={[
                  { id: "embedded", label: "Compact, already loaded" },
                  { id: "full", label: "Full, downloaded" },
                ]}
                onChange={(t) => { setTier(t); setPackError(null); }}
                help={tier === "full"
                  ? packError
                    ? `The list of files could not be loaded. ${packError}`
                    : manifest && needed.length > 0
                      ? `This search uses ${megabytes(packBytes(needed))} of positions${toFetch.length === 0 ? ", all downloaded." : "."}`
                      : undefined
                  : undefined}
              />
            )}
          </MoreOptions>
        </>
      )}
      figure={(
        <>
          {found && <Funnel search={found.search} q={shown} picked={picked} onPick={state.select} />}
          {preset && <p className="help">{preset.note}</p>}
        </>
      )}
      details={(
        <DetailTabs
          tabs={[
            {
              id: "dates", title: "Dates that fit",
              content: windows.length === 0
                ? <p>{found ? "No date in these years fits every constraint." : "Searching."}</p>
                : (
                  <>
                    <PickTable
                      label="Dates that fit" rows={rows} rowId={windowId} columns={columns}
                      picked={picked} onPick={(w) => state.select(windowId(w))}
                    />
                    <p className="help">
                      Positions are for the middle of each window.
                      {shown.visibility ? " Dates are local days at the place of the visibility." : ""}
                      {windows.length > MAX_ROWS
                        ? ` The table holds the first ${MAX_ROWS} of ${windows.length.toLocaleString("en-US")}.` : ""}
                    </p>
                  </>
                ),
            },
            {
              id: "constraints", title: "Days left by constraint",
              content: (
                <PickTable
                  label="Days left by constraint" rows={found?.search.stages ?? []} rowId={(s) => String(s.constraint)}
                  columns={[
                    { head: "Constraint", cell: (s) => stageText(s, shown, true, VISIBILITY_PLACES) },
                    { head: "Windows", number: true, cell: (s) => s.spans.length.toLocaleString("en-US") },
                    { head: "Days", number: true, cell: (s) => Math.round(s.days).toLocaleString("en-US") },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
      method={[
        {
          title: "How it works",
          body: (
            <p>
              The search starts with the slowest body, finds when it was in its sign, and looks for the
              next one only inside those dates. A first or last visibility is an event and not a
              position, so it comes last. The{" "}
              <a href="/instruments/first-visibility">First Visibility</a> instrument shows one such
              event in full.
            </p>
          ),
        },
        {
          title: "Accuracy",
          body: found && found.files > 0 ? (
            <p>
              These dates come from the full positions, fitted to JPL Horizons, in {found.files}{" "}
              {found.files === 1 ? "file" : "files"} ({megabytes(found.bytes)}). Each file is checked
              against its published SHA-256 before use.
            </p>
          ) : (
            <p>
              The compact positions agree with the full ones within 0.02° after 1 CE and 0.09° back to
              1000 BCE. At 3000 BCE Saturn differs by up to 0.7°. Both horoscopes give the same dates
              either way, with edges that move by about 6 minutes for the Babylonian tablet and 27 for
              Hadrian.
            </p>
          ),
        },
        {
          title: "Limits",
          body: (
            <p>
              Dates before 15 October 1582 are in the Julian calendar. A visibility covers whole local
              days, from the date a clearer sky would give to the date a hazier one would. The signs of
              the two horoscopes come from published translations and not from new critical editions.
            </p>
          ),
        },
      ]}
      next={[
        { href: "/docs/sky-dating", title: "Dating a described sky guide", line: "Arcs, orbs, phases, and the call that searches them." },
        { href: "/instruments/first-visibility", title: "First Visibility", line: "When does it vanish and return?" },
        { href: "/instruments/uncertain-time", title: "Uncertain Time", line: "What survives if the birth time is off?" },
      ]}
    />
  );
}
