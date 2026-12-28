/**
 * caelus-widgets - the eclipses instrument.
 *
 * Split from eclipses.ts because this component calls hooks; a host with
 * React Server Components imports it across a client boundary.
 *
 * It stands in the shared shell (tool.tsx). The map is inline SVG drawn from
 * the engine's own numbers: no map tiles, no images, and no requests.
 *
 * The host passes the engine. On the site that is the embedded tier, so the
 * search runs in the visitor's browser and nothing is sent to a server.
 */
import type { ReactElement, ReactNode } from "react";
import { useMemo } from "react";
import type { Engine } from "caelus";
import { eraYear } from "./sky-dating.js";
import {
  clockText, contactsText, dateText, eclipseAnswer, eclipseCode, ECLIPSE_EXAMPLES, eclipseId,
  ECLIPSE_LIVE_YEARS, ECLIPSE_PLACES, ECLIPSE_SPAN, eclipseQueryOk, firstChoice, moonUpEdge,
  plotMoonUp, plotPath, plotWorld, readEclipseQuery, searchEclipses, seenText, tracePath,
  type EclipseKinds, type EclipseQuery, type EclipseRow, type EclipseSearch, type MapPlot,
} from "./eclipses.js";
import { shortEra } from "./tool-core.js";
import { GraduatedAxis } from "./graduated-range.js";
import {
  codeTabs, FieldPair, FigCaption, MarkTrack, NumberField, PickTable, Panel, PlaceFields, placeName,
  SelectField, Tool, TwoWidths, type ToolCode, type TrackMark,
} from "./tool.js";
import { useLiveResult, useToolState } from "./tool-state.js";

export interface EclipsesProps {
  engine: Engine;
  /** Result of the first example, computed ahead, so the first drawing is
   *  in the page before any script runs. */
  initial?: EclipseSearch | null;
  renderCode?: (tabs: ToolCode[]) => ReactNode;
}

const READER = {
  examples: ECLIPSE_EXAMPLES,
  read: readEclipseQuery,
  readSelection: (v: unknown): string | null => (typeof v === "string" && v.length < 40 ? v : null),
};

const day = (jd: number): string => shortEra(dateText(jd));
const isSeen = (r: EclipseRow): boolean => r.local.seen === "seen" || r.local.seen === "partly";
const sentenceCase = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The grid, the cities, and the chosen place, with the drawing between. */
function MapFrame({ plot, where, label, children }: {
  plot: MapPlot; where: string; label: string; children?: ReactNode;
}): ReactElement {
  const { width: w, height: h, place } = plot;
  const flip = place !== null && place[0] + where.length * 8 + 14 > w;
  return (
    <svg className="ins-map" viewBox={`0 0 ${w} ${h + 22}`} role="img" aria-label={label}>
      <rect className="ins-frame" x={0} y={0} width={w} height={h} />
      {plot.meridians.map((m, i) => (
        <g key={`m${i}`}>
          <line className="ins-grid" x1={m.x} y1={0} x2={m.x} y2={h} />
          <text className="ins-lab" x={m.x} y={h + 16} textAnchor="middle">{m.label}</text>
        </g>
      ))}
      {plot.parallels.map((p, i) => <line key={`p${i}`} className="ins-grid" x1={0} y1={p.y} x2={w} y2={p.y} />)}
      {children}
      {plot.parallels.map((p, i) => (p.y > 14 && p.y < h - 6
        ? <text key={`l${i}`} className="ins-lab" x={5} y={(p.y - 4).toFixed(1)}>{p.label}</text> : null))}
      {plot.cities.map((c) => (
        <g key={c.label}>
          <circle className="ins-city" cx={c.x} cy={c.y} r={2} />
          <text className="ins-lab" x={c.x + (c.end ? -6 : 6)} y={c.y + 4} textAnchor={c.end ? "end" : "start"}>{c.label}</text>
        </g>
      ))}
      {place && (
        <g>
          <path className="ins-place" d={`M${place[0] - 7} ${place[1]}h14M${place[0]} ${place[1] - 7}v14`} />
          <text
            className="ins-lab ins-lab--strong" x={place[0] + (flip ? -10 : 10)} y={place[1] - 6}
            textAnchor={flip ? "end" : "start"}
          >
            {where}
          </text>
        </g>
      )}
    </svg>
  );
}

/** The selected eclipse on a map, and the sentence that goes with it. */
function useEclipseMap(engine: Engine, row: EclipseRow | null, q: EclipseQuery, where: string): {
  map: (w: number, h: number) => ReactElement; caption: string;
} {
  const drawn = useMemo(() => {
    if (!row) return null;
    if (row.kind === "lunar") return { up: moonUpEdge(engine, row.tMax), trace: null };
    return { up: null, trace: row.type === "partial" ? null : tracePath(engine, row.eclipse) };
  }, [engine, row]);
  const name = row ? `${sentenceCase(row.type)} ${row.kind} eclipse of ${day(row.tMax)}` : "";
  const at = row ? `At ${where}: ${seenText(row)}.` : "";
  const trace = drawn?.trace ?? null;
  const up = drawn?.up ?? null;

  if (row && trace) {
    const a = clockText(trace.points[0].jd).slice(0, 5);
    const b = clockText(trace.points[trace.points.length - 1].jd).slice(0, 5);
    const wide = trace.widthAtMaxKm === null ? "" : `, ${Math.round(trace.widthAtMaxKm)} km wide at the square`;
    return {
      caption: `${name}: the shaded path runs from ${a} to ${b} UT${wide}. ${at}`,
      map: (w, h) => {
        const plot = plotPath(trace, q.place, w, h);
        return (
          <MapFrame plot={plot} where={where} label={`Path of the ${name.toLowerCase()}, by latitude and longitude`}>
            <polygon className="ins-band" points={plot.band} />
            <polyline className="ins-edge" points={plot.north} />
            <polyline className="ins-edge" points={plot.south} />
            <polyline className="ins-line" points={plot.center} />
            <rect className="ins-dot" x={plot.greatest[0] - 4} y={plot.greatest[1] - 4} width={8} height={8} />
          </MapFrame>
        );
      },
    };
  }
  const caption = !row ? "No eclipse to draw."
    : up ? `${name}: the Moon is above the horizon in the shaded area at greatest eclipse, ${clockText(row.tMax).slice(0, 5)} UT. ${at}`
      : `${name}: partial everywhere on Earth, so there is no path to draw. ${at}`;
  return {
    caption,
    map: (w, h) => {
      const moon = up ? plotMoonUp(up, w, h) : null;
      return (
        <MapFrame plot={plotWorld(q.place, w, h)} where={where} label={up ? `Where the ${name.toLowerCase()} can be seen` : "World map"}>
          {moon && <polygon className="ins-band" points={moon.region} />}
          {moon && <polyline className="ins-line" points={moon.edge} />}
        </MapFrame>
      );
    },
  };
}

function Timeline({ search, q, where, picked, onPick }: {
  search: EclipseSearch; q: EclipseQuery; where: string; picked: string | null; onPick: (id: string) => void;
}): ReactElement {
  const span = q.endYear - q.startYear + 1;
  const step = [1, 2, 5, 10, 20, 25].find((s) => span / s <= 8) ?? 50;
  const sub = step >= 5 ? step / 5 : step === 2 ? 1 : 0.25;
  const years: number[] = [];
  for (let y = Math.ceil(q.startYear / step) * step; y <= q.endYear; y += step) years.push(y);
  const minor: number[] = [];
  for (let y = Math.ceil(q.startYear / sub) * sub; y <= q.endYear + 1; y += sub) minor.push((y - q.startYear) / span);
  const marks = (kind: "solar" | "lunar"): TrackMark[] => search.rows.filter((r) => r.kind === kind).map((r) => ({
    id: eclipseId(r), at: (r.tMax - search.jdStart) / (search.jdEnd - search.jdStart),
    label: `${day(r.tMax)}, ${r.type} ${r.kind}, ${isSeen(r) ? "seen" : "not seen"} from ${where}`,
    className: `mark--${r.type}${isSeen(r) ? "" : " mark--off"}`,
  }));
  const kinds = (["solar", "lunar"] as const).filter((k) => q.kinds === "both" || q.kinds === k);
  return (
    <div className="ins-tracks">
      {kinds.map((k) => (
        <div className="ins-row" key={k}>
          <span className="ins-row__label">{k === "solar" ? "Solar" : "Lunar"}</span>
          <MarkTrack label={`${sentenceCase(k)} eclipses`} marks={marks(k)} picked={picked} onPick={onPick} />
        </div>
      ))}
      <div className="ins-row">
        <span />
        <GraduatedAxis major={[...years.map((y) => (y - q.startYear) / span), 1]} minor={minor}>
          <div className="ins-axis">
            {years.map((y, i) => (
              <span key={y} data-odd={i % 2 ? "" : undefined} style={{ left: `${(((y - q.startYear) / span) * 100).toFixed(2)}%` }}>
                {y >= 1000 ? y : eraYear(y)}
              </span>
            ))}
          </div>
        </GraduatedAxis>
      </div>
      <ul className="key">
        <li><i className="mark-key mark--total" />Total or annular</li>
        <li><i className="mark-key mark--partial" />Partial</li>
        {q.kinds !== "solar" && <li><i className="mark-key mark--penumbral" />Penumbral</li>}
        <li><i className="mark-key mark--total mark--off" />Not seen from {where}</li>
      </ul>
    </div>
  );
}

export function Eclipses({ engine, initial = null, renderCode }: EclipsesProps): ReactElement {
  const state = useToolState<EclipseQuery, string>(READER);
  const { query, edit } = state;
  const ok = eclipseQueryOk(query);
  const live = useLiveResult<EclipseQuery, EclipseSearch>({
    query, ok, whole: state.whole, auto: query.endYear - query.startYear < ECLIPSE_LIVE_YEARS,
    initial: initial ? { query: ECLIPSE_EXAMPLES[0].query, result: initial } : null,
    compute: (q, ctx) => searchEclipses(engine, q, {
      cancelled: ctx.cancelled,
      onProgress: (s) => ctx.progress((s.jdDone - s.jdStart) / (s.jdEnd - s.jdStart)),
    }),
  });

  const shown = live.done?.query ?? query;
  const search = live.done?.result ?? null;
  const rows = search?.rows ?? [];
  const where = placeName(ECLIPSE_PLACES, shown.place);
  const picked = useMemo(
    () => rows.find((r) => eclipseId(r) === state.selection) ?? firstChoice(rows),
    [rows, state.selection],
  );
  const pickedId = picked ? eclipseId(picked) : null;
  const { map, caption } = useEclipseMap(engine, picked, shown, where);
  const code = useMemo(
    () => codeTabs(eclipseCode(query, live.stale ? [] : rows, live.stale ? null : picked)),
    [query, rows, picked, live.stale],
  );
  const wide = useMemo(() => map(760, 380), [picked, shown, where]); // eslint-disable-line react-hooks/exhaustive-deps
  const narrow = useMemo(() => map(340, 255), [picked, shown, where]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Tool
      title="Eclipses"
      question="Which eclipses can I see from here?"
      examples={ECLIPSE_EXAMPLES} exampleId={state.exampleId} onExample={state.open} onReset={state.reset}
      link={state.link} live={live} renderCode={renderCode} code={code}
      codeNote="The MCP server searches up to 370 days at a time, so its call covers the year of the selected eclipse."
      summary={`${query.startYear} to ${query.endYear}, ${placeName(ECLIPSE_PLACES, query.place)}`}
      answer={search ? eclipseAnswer(rows, shown, where) : "Searching for eclipses"}
      inputs={(
        <>
          <PlaceFields places={ECLIPSE_PLACES} value={query.place} onChange={(place) => edit({ ...query, place })} />
          <FieldPair>
            <NumberField
              label="First year" whole value={query.startYear} min={ECLIPSE_SPAN.from} max={ECLIPSE_SPAN.to}
              onChange={(startYear) => edit({ ...query, startYear })}
            />
            <NumberField
              label="Last year" whole value={query.endYear} min={ECLIPSE_SPAN.from} max={ECLIPSE_SPAN.to}
              onChange={(endYear) => edit({ ...query, endYear })}
            />
          </FieldPair>
          {!ok && (
            <p className="field__error">
              Enter a last year on or after the first, for at most {ECLIPSE_SPAN.maxYears} years in all.
            </p>
          )}
          {ok && query.startYear < 1 && (
            <p className="help">{eraYear(query.startYear)} to {eraYear(query.endYear)}. Year 0 is 1 BCE.</p>
          )}
          <SelectField<EclipseKinds>
            label="Eclipses" value={query.kinds} onChange={(kinds) => edit({ ...query, kinds })}
            options={[
              { id: "both", label: "Solar and lunar" },
              { id: "solar", label: "Solar" },
              { id: "lunar", label: "Lunar" },
            ]}
          />
        </>
      )}
      figure={(
        <>
          <TwoWidths wide={wide} narrow={narrow} />
          <FigCaption live>{caption}</FigCaption>
          {search && <Timeline search={search} q={shown} where={where} picked={pickedId} onPick={state.select} />}
        </>
      )}
      details={(
        <Panel title={`Eclipses from ${where}`} aside="Times are UT">
          {rows.length === 0 ? <p>{search ? "No eclipse of this kind falls in these years." : "Searching."}</p> : (
            <PickTable
              label={`Eclipses from ${where}`} rows={rows} rowId={eclipseId} picked={pickedId}
              onPick={(r) => state.select(eclipseId(r))}
              columns={[
                { head: "Date", cell: (r) => day(r.tMax) },
                { head: "Greatest", cell: (r) => clockText(r.tMax) },
                { head: "Eclipse", cell: (r) => `${sentenceCase(r.type)} ${r.kind}` },
                {
                  head: `From ${where}`,
                  cell: (r) => {
                    const times = contactsText(r);
                    return <>{sentenceCase(seenText(r))}{times && <small>{sentenceCase(times)}</small>}</>;
                  },
                },
              ]}
            />
          )}
        </Panel>
      )}
      method={[
        {
          title: "How it works",
          body: (
            <p>
              The search finds every new and full Moon in the years you give and works out the
              eclipse geometry from the same solar and lunar positions as the chart API. For each
              solar eclipse it then computes what is seen at your place, and checks that the Sun is
              above the horizon there.
            </p>
          ),
        },
        {
          title: "Accuracy",
          body: (
            <p>
              Times of greatest eclipse agree with Swiss Ephemeris within 9 seconds, and every
              eclipse from 1990 to 2030 is classified the same way (92 lunar and 89 solar). Contact
              times are typically within 15 seconds, more for grazing paths, and the centre of the
              shadow stays within 10 km.
            </p>
          ),
        },
        {
          title: "Limits",
          body: (
            <p>
              Near the edge of a path a single kilometre can decide totality, so use a dedicated
              Besselian map there. Eclipses centuries away also carry the uncertainty of the Earth&apos;s
              rotation (ΔT). Dates before 15 October 1582 are in the Julian calendar.
            </p>
          ),
        },
      ]}
      next={[
        { href: "/docs/eclipses", title: "Eclipses guide", line: "Search a date range, trace a central path, and compute contact times for a place." },
        { href: "/instruments/first-visibility", title: "First Visibility", line: "When does it vanish and return?" },
        { href: "/instruments/sky-dating", title: "Sky Dating", line: "When did the sky look like this?" },
      ]}
    />
  );
}
