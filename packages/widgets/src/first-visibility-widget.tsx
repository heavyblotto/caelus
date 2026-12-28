/**
 * caelus-widgets - the first-visibility instrument.
 *
 * Split from first-visibility.ts because this component calls hooks; a host
 * with React Server Components imports it across a client boundary.
 *
 * It stands in the shared shell (tool.tsx). The plots are inline SVG drawn
 * from the engine's own numbers. The host passes the engine. On the site
 * that is the embedded tier, so the search runs in the visitor's browser and
 * nothing is sent to a server.
 */
import type { ReactElement, ReactNode } from "react";
import { useMemo } from "react";
import { julianDay, type Engine, type HeliacalEvent } from "caelus";
import { eraYear, stampOf } from "./sky-dating.js";
import {
  crescentDays, dateText, eventId, firstEvent, isFirst, isMorning, kindLabel, kindsOf, readVisibilityQuery,
  searchVisibility, shortDate, twilightCurve, visibilityAnswer, visibilityCode, VISIBILITY_EXAMPLES,
  VISIBILITY_EXTINCTIONS, VISIBILITY_PLACES, VISIBILITY_PRESETS, VISIBILITY_SPAN, VISIBILITY_TARGETS,
  visibilityQueryOk, windowText, YALLOP_ZONES,
  type CrescentDay, type TwilightCurve, type TwilightPoint, type VisibilityQuery,
  type VisibilitySearch, type VisibilityTargetId,
} from "./first-visibility.js";
import { GraduatedAxis } from "./graduated-range.js";
import { shortEra } from "./tool-core.js";
import {
  codeTabs, FigCaption, MarkTrack, MoreOptions, NumberField, Panel, PickTable, PlaceFields, placeName,
  SelectField, Tool, TwoWidths, type PickColumn, type ToolCode,
} from "./tool.js";
import { useLiveResult, useToolState } from "./tool-state.js";

export interface FirstVisibilityProps {
  engine: Engine;
  /** Result of the first example, computed ahead, so the first drawing is
   *  in the page before any script runs. */
  initial?: VisibilitySearch | null;
  renderCode?: (tabs: ToolCode[]) => ReactNode;
}

const READER = {
  examples: VISIBILITY_EXAMPLES,
  read: readVisibilityQuery,
  readSelection: (v: unknown): string | null => (typeof v === "string" && v.length < 40 ? v : null),
};
const GROUPS = { star: "Stars", planet: "Planets", moon: "Moon" } as const;
const TARGETS = VISIBILITY_TARGETS.map((t) => ({ id: t.id, label: t.label, group: GROUPS[t.group] }));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const signed = (v: number, d: number): string => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(d)}`;
const day = (jd: number): string => shortEra(dateText(jd));
const c1 = (v: number): string => v.toFixed(1);

/** The twilight of one event: how far above or below the limit of sight the
 *  body stands, on the day of the event and on the day beside it. */
function TwilightPlot({ curve, ev, width: W, height: H, narrow }: {
  curve: TwilightCurve; ev: HeliacalEvent; width: number; height: number; narrow?: boolean;
}): ReactElement {
  const lo = -3;
  const hi = 1.5;
  const span = curve.day[curve.day.length - 1].minutes;
  const x = (m: number): number => ((m + span) / (2 * span)) * W;
  const y = (v: number): number => ((hi - v) / (hi - lo)) * H;
  const lines = (pts: TwilightPoint[]): string[] => {
    const out: string[] = [];
    let run: string[] = [];
    for (const p of pts) {
      if (p.margin === null) {
        if (run.length > 1) out.push(run.join(" "));
        run = [];
      } else run.push(`${c1(x(p.minutes))},${c1(y(p.margin))}`);
    }
    if (run.length > 1) out.push(run.join(" "));
    return out;
  };
  const ticks = narrow ? [-span, 0, span] : [-span, -span / 2, 0, span / 2, span];
  const at = (m: number): TwilightPoint =>
    curve.day.reduce((a, b) => (Math.abs(b.minutes - m) < Math.abs(a.minutes - m) ? b : a));
  const anchor = (m: number): "start" | "middle" | "end" => (m === -span ? "start" : m === span ? "end" : "middle");
  return (
    <svg
      viewBox={`0 0 ${W} ${H + 42}`} role="img"
      aria-label={`How far ${ev.target} stands above the limit of sight through the twilight of ${day(ev.jd)} and the day ${curve.besideIs}`}
    >
      <rect className="ins-frame" x={0} y={0} width={W} height={H} />
      {[-2, -1, 1].map((v) => <line key={v} className="ins-grid" x1={0} y1={c1(y(v))} x2={W} y2={c1(y(v))} />)}
      {ticks.map((m) => (
        <g key={m}>
          <line className="ins-grid" x1={x(m)} y1={0} x2={x(m)} y2={H} />
          <text className="ins-lab" x={x(m)} y={H + 17} textAnchor={anchor(m)}>{stampOf(ev.jd + m / 1440).ut} UT</text>
          <text className="ins-lab" x={x(m)} y={H + 36} textAnchor={anchor(m)}>Sun {signed(at(m).sunAltitude, 1)}°</text>
        </g>
      ))}
      <line className="ins-place" x1={0} y1={c1(y(0))} x2={W} y2={c1(y(0))} />
      <text className="ins-lab ins-lab--strong" x={8} y={c1(y(0) - 8)}>Bright enough to see</text>
      <text className="ins-lab" x={8} y={c1(y(0) + 20)}>Too faint</text>
      <svg x={0} y={0} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {lines(curve.beside).map((d, i) => <polyline key={`b${i}`} className="ins-line ins-line--beside" points={d} />)}
        {lines(curve.day).map((d, i) => <polyline key={`d${i}`} className="ins-line" points={d} />)}
      </svg>
      {ev.margin !== undefined && ev.margin > lo && ev.margin < hi && (
        <rect className="ins-dot" x={x(0) - 4} y={c1(y(ev.margin) - 4)} width={8} height={8} />
      )}
    </svg>
  );
}

/** Yallop's score for the evenings (or mornings) around one new Moon. */
function CrescentPlot({ days, ev, width: W, height: H }: {
  days: CrescentDay[]; ev: HeliacalEvent; width: number; height: number;
}): ReactElement {
  const lo = -1;
  const hi = 1.2;
  const TOP = 20; // head room, so a bar that runs off the scale keeps its label
  const y = (v: number): number => TOP + ((hi - Math.max(lo, Math.min(hi, v))) / (hi - lo)) * (H - TOP);
  const slot = W / days.length;
  const limit = YALLOP_ZONES.find((z) => z.zone === "B")!.above;
  return (
    <svg
      viewBox={`0 0 ${W} ${H + 22}`} role="img"
      aria-label={`Yallop's score for each ${ev.kind === "evening_first" ? "evening" : "morning"} around the new Moon, against the limit of sight`}
    >
      <rect className="ins-frame" x={0} y={0} width={W} height={H} />
      {days.map((d, i) => {
        const cx = slot * (i + 0.5);
        const top = d.q === null ? H : y(d.q);
        return (
          <g key={d.day}>
            {d.q !== null && (
              <rect
                className={d.chosen ? "ins-bar ins-bar--on" : "ins-bar"}
                x={c1(cx - slot * 0.28)} y={c1(top)} width={c1(slot * 0.56)} height={c1(Math.max(1, H - top))}
              />
            )}
            <text className={`ins-lab${d.chosen ? " ins-lab--strong" : ""}`} x={c1(cx)} y={c1(top - 6)} textAnchor="middle">
              {d.q === null ? "none" : d.q > hi ? signed(d.q, 1) : signed(d.q, 2)}
            </text>
            <text className="ins-lab" x={c1(cx)} y={H + 17} textAnchor="middle">{shortDate(d.jd)}</text>
          </g>
        );
      })}
      <line className="ins-place" x1={0} y1={c1(y(limit))} x2={W} y2={c1(y(limit))} />
      <text className="ins-lab ins-lab--strong" x={6} y={c1(y(limit) - 6)}>Seen</text>
    </svg>
  );
}

function Year({ search, q, picked, onPick }: {
  search: VisibilitySearch; q: VisibilityQuery; picked: string | null; onPick: (id: string) => void;
}): ReactElement {
  const { jdStart, jdEnd } = search;
  const at = (jd: number): number => Math.max(0, Math.min(1, (jd - jdStart) / (jdEnd - jdStart)));
  const box = (a: number, b: number): { left: string; width: string } =>
    ({ left: `${(at(a) * 100).toFixed(2)}%`, width: `${((at(b) - at(a)) * 100).toFixed(2)}%` });
  const months = MONTHS.map((label, i) => ({
    label, at: at(julianDay(q.year, i + 1, 1, 0, 0, 0, q.year < 1583 ? "julian" : "gregorian")),
  }));
  return (
    <div className="ins-tracks ins-tracks--events">
      {kindsOf(q.target).map((kind) => {
        const mine = search.events.filter((e) => e.kind === kind);
        return (
          <div className="ins-row" key={kind}>
            <span className="ins-row__label">{kindLabel(kind)}</span>
            <MarkTrack
              label={kindLabel(kind)} picked={picked} onPick={onPick}
              marks={mine.map((e) => ({ id: eventId(e), at: at(e.jd), label: `${kindLabel(kind)}, ${day(e.jd)}` }))}
            >
              {search.gaps.map(([a, b]) => <i key={a} className="track-gap" style={box(a, b)} />)}
              {mine.map((e) => (
                <i
                  key={e.jd} className="track-range"
                  style={box(Math.min(e.earliest ?? e.jd, e.jd), Math.max(e.latest ?? e.jd, e.jd))}
                />
              ))}
            </MarkTrack>
          </div>
        );
      })}
      <div className="ins-row">
        <span />
        <GraduatedAxis major={[...months.map((m) => m.at), 1]}>
          <div className="ins-axis ins-axis--months">
            {months.map((m, i) => (
              <span key={m.label} data-odd={i % 3 ? "" : undefined} style={{ left: `${(m.at * 100).toFixed(2)}%` }}>{m.label}</span>
            ))}
          </div>
        </GraduatedAxis>
      </div>
      <ul className="key">
        <li><i className="mark-key" />Date in the sky you set</li>
        <li><i className="key-swatch key-swatch--band" />From a clearer sky to a hazier one</li>
        <li><i className="key-swatch" />Out of sight</li>
      </ul>
    </div>
  );
}

const PLANET_COLUMNS: Array<PickColumn<HeliacalEvent>> = [
  { head: "Date", cell: (e) => day(e.jd) },
  { head: "UT", cell: (e) => stampOf(e.jd).ut },
  { head: "Event", cell: (e) => kindLabel(e.kind) },
  { head: "Possible dates", cell: (e) => windowText(e) },
  { head: "Altitude", number: true, cell: (e) => `${(e.altitude ?? 0).toFixed(1)}°` },
  { head: "Sun", number: true, cell: (e) => `${signed(e.sunAltitude ?? 0, 1)}°` },
  { head: "Margin", number: true, cell: (e) => signed(e.margin ?? 0, 2) },
  { head: "Arcus visionis", number: true, cell: (e) => `${(e.arcusVisionis ?? 0).toFixed(1)}°` },
];
const MOON_COLUMNS: Array<PickColumn<HeliacalEvent>> = [
  { head: "Date", cell: (e) => day(e.jd) },
  { head: "UT", cell: (e) => stampOf(e.jd).ut },
  { head: "Event", cell: (e) => kindLabel(e.kind) },
  { head: "Easily seen by", cell: (e) => windowText(e) },
  { head: "Score", number: true, cell: (e) => signed(e.q ?? 0, 3) },
  { head: "Zone", cell: (e) => e.zone },
  { head: "Lag", number: true, cell: (e) => `${Math.round(e.lagMinutes ?? 0)} min` },
];

export function FirstVisibility({ engine, initial = null, renderCode }: FirstVisibilityProps): ReactElement {
  const state = useToolState<VisibilityQuery, string>(READER);
  const { query, edit } = state;
  const live = useLiveResult<VisibilityQuery, VisibilitySearch>({
    query, ok: visibilityQueryOk(query), whole: state.whole,
    initial: initial ? { query: VISIBILITY_EXAMPLES[0].query, result: initial } : null,
    compute: (q, ctx) => searchVisibility(engine, q, {
      cancelled: ctx.cancelled, onProgress: (s) => ctx.progress(s.progress),
    }),
  });

  const shown = live.done?.query ?? query;
  const search = live.done?.result ?? null;
  const events = search?.events ?? [];
  const where = placeName(VISIBILITY_PLACES, shown.place);
  const moon = shown.target === "moon";
  const picked = useMemo(
    () => events.find((e) => eventId(e) === state.selection) ?? firstEvent(shown, events),
    [events, shown, state.selection],
  );
  const pickedId = picked ? eventId(picked) : null;
  const curve = useMemo(
    () => (picked && picked.method !== "crescent" ? twilightCurve(engine, shown, picked) : null),
    [engine, shown, picked],
  );
  const crescent = useMemo(
    () => (picked && picked.method === "crescent" ? crescentDays(engine, shown, picked) : null),
    [engine, shown, picked],
  );
  const code = useMemo(
    () => codeTabs(visibilityCode(query, live.stale ? null : search, live.stale ? null : picked)),
    [query, search, picked, live.stale],
  );
  const preset = VISIBILITY_PRESETS.find((p) => p.id === state.exampleId);
  const half = picked && isMorning(picked.kind) ? "morning" : "evening";

  return (
    <Tool
      title="First Visibility"
      question="When does it vanish and return?"
      examples={VISIBILITY_EXAMPLES} exampleId={state.exampleId} onExample={state.open} onReset={state.reset}
      link={state.link} live={live} renderCode={renderCode} code={code}
      codeNote={query.year < 1001 || query.year > 2996
        ? "The hosted MCP server covers 1001 to 2996; for other years run caelus-mcp on your computer." : undefined}
      summary={`${TARGETS.find((t) => t.id === query.target)!.label} from ${placeName(VISIBILITY_PLACES, query.place)}, ${shortEra(eraYear(query.year))}`}
      answer={search ? visibilityAnswer(shown, search, picked, where) : "Searching the year"}
      inputs={(
        <>
          <SelectField<VisibilityTargetId>
            label="Body" value={query.target} options={TARGETS} onChange={(target) => edit({ ...query, target })}
          />
          <PlaceFields places={VISIBILITY_PLACES} value={query.place} onChange={(place) => edit({ ...query, place })} />
          <NumberField
            label="Year" whole value={query.year} min={VISIBILITY_SPAN.from} max={VISIBILITY_SPAN.to}
            onChange={(year) => edit({ ...query, year })}
            help={query.year < 1583 ? `${eraYear(query.year)}, Julian calendar. Year 0 is 1 BCE.` : undefined}
          />
          {query.target !== "moon" && (
            <MoreOptions changed={query.extinction === 0.25 ? 0 : 1}>
              <SelectField
                label="Haze" value={String(query.extinction)}
                options={VISIBILITY_EXTINCTIONS.map((k) => ({
                  id: String(k),
                  label: `${k.toFixed(2)}${k === 0.15 ? ", high desert" : k === 0.25 ? ", clear at sea level" : k === 0.35 ? ", hazy" : ""}`,
                }))}
                onChange={(k) => edit({ ...query, extinction: Number(k) })}
                help="Magnitudes of light lost for each thickness of the atmosphere."
              />
            </MoreOptions>
          )}
        </>
      )}
      figure={(
        <>
          {search && <Year search={search} q={shown} picked={pickedId} onPick={state.select} />}
          {picked && curve && (
            <>
              <TwoWidths
                wide={<TwilightPlot curve={curve} ev={picked} width={760} height={250} />}
                narrow={<TwilightPlot curve={curve} ev={picked} width={340} height={210} narrow />}
              />
              <ul className="key">
                <li><i className="key-line" />{day(picked.jd)}</li>
                <li><i className="key-line key-line--beside" />The day {curve.besideIs}</li>
              </ul>
              <FigCaption>
                {shortDate(picked.jd)} is the {isFirst(picked.kind) ? "first" : "last"} {half} on which the solid
                curve rises above the line, with the best moment at the square.
              </FigCaption>
            </>
          )}
          {picked && crescent && (
            <>
              <TwoWidths
                wide={<CrescentPlot days={crescent} ev={picked} width={760} height={250} />}
                narrow={<CrescentPlot days={crescent} ev={picked} width={340} height={210} />}
              />
              <FigCaption>
                {shortDate(picked.jd)} is the {isFirst(picked.kind) ? "first evening" : "last morning"} on which
                Yallop&apos;s score passes the line, with the Moon {isFirst(picked.kind) ? "setting" : "rising"}{" "}
                {Math.round(picked.lagMinutes ?? 0)} minutes {isFirst(picked.kind) ? "after" : "before"} the Sun.
              </FigCaption>
            </>
          )}
          {preset && <p className="help">{preset.note}</p>}
        </>
      )}
      details={(
        <Panel title="First and last appearances" aside="Times are UT, at the best moment of the day">
          {events.length === 0
            ? <p>{search ? "A body that never sets, or never rises, has none." : "Searching."}</p>
            : (
              <>
                <PickTable
                  label="First and last appearances" rows={events} rowId={eventId} picked={pickedId}
                  onPick={(e) => state.select(eventId(e))} columns={moon ? MOON_COLUMNS : PLANET_COLUMNS}
                />
                <p className="help">
                  {moon
                    ? "Score is Yallop's q. From -0.014 (zone B) the crescent can be seen in a clear sky, and from 0.216 (zone A) easily. Lag is the time between the Sun and the Moon at the horizon."
                    : "Margin is how many magnitudes brighter the body is than the faintest thing the eye can see there. Arcus visionis is how far the Sun was below the horizon as the body crossed it."}
                </p>
              </>
            )}
        </Panel>
      )}
      method={[
        {
          title: "How it works",
          body: (
            <p>
              Through each dawn and dusk the search compares the body&apos;s brightness, dimmed by the
              air, with the faintest thing the eye can see against that sky. The sky is night glow,
              twilight, and moonlight from B. E. Schaefer&apos;s published equations. Lunar crescents
              use B. D. Yallop&apos;s q test instead.
            </p>
          ),
        },
        {
          title: "Accuracy",
          body: (
            <p>
              The haze on one past morning cannot be known, so each event is also solved at 0.05
              magnitudes less and more. The possible dates that gives usually span two or three days
              for a bright star, and up to three weeks for Mars. Use the whole range and not only
              the single date.
            </p>
          ),
        },
        {
          title: "Limits",
          body: (
            <p>
              The model assumes the naked eye, a flat horizon, and even haze, and real sightings vary
              by several days with the weather and the observer. Before about 800 BCE the uncertain
              rotation of the Earth (ΔT) can move a marginal crescent by a day. Dates before
              15 October 1582 are in the Julian calendar.
            </p>
          ),
        },
      ]}
      next={[
        { href: "/docs/heliacal", title: "First and last visibility guide", line: "The model behind each date, and the calls that return it." },
        { href: "/instruments/sky-dating", title: "Sky Dating", line: "When did the sky look like this?" },
        { href: "/instruments/eclipses", title: "Eclipses", line: "Which eclipses can I see from here?" },
      ]}
    />
  );
}
