/**
 * caelus-widgets - the uncertain-time instrument.
 *
 * Split from chart-stability.ts because this component calls hooks; a host
 * with React Server Components imports it across a client boundary.
 *
 * It stands in the shared shell (tool.tsx). The host passes the engine. On
 * the site that is the embedded tier, so the scan runs in the visitor's
 * browser and nothing is sent to a server.
 */
import type { ReactElement, ReactNode } from "react";
import { useId, useMemo, useState } from "react";
import {
  HOUSE_SYSTEMS, STABILITY_KINDS, type Engine, type HouseSystem, type StabilityFact, type Zodiac,
} from "caelus";
import { ChartWheel, labelScaleFor, type WheelTheme } from "caelus-wheel";
import {
  changeId, changesOf, factLabel, halfWidthOf, kindLabel, queryOk, readStabilityQuery, scanStability,
  stabilityAnswer, stabilityCode, STABILITY_EXAMPLES, STABILITY_PLACES, STABILITY_WINDOWS,
  STABILITY_ZODIACS, statedText, subjectLabel, timeText, trackLabel, valueLabel, widthText, windowWheel,
  type StabilityQuery, type StabilityScan, type WindowWheel,
} from "./chart-stability.js";
import { GraduatedAxis } from "./graduated-range.js";
import {
  codeTabs, DetailTabs, Field, FigCaption, MarkTrack, MoreOptions, PickTable, PlaceFields, placeName,
  SelectField, Tool, type ToolCode,
} from "./tool.js";
import { Measured } from "./measured.js";
import { useLiveResult, useToolState } from "./tool-state.js";

/** Bars shown before "Show all". */
const FIRST_TRACKS = 6;

export interface ChartStabilityProps {
  engine: Engine;
  /** Result of the first example, computed ahead, so the first drawing is
   *  in the page before any script runs. */
  initial?: StabilityScan | null;
  /** Colors for the wheel. The host passes its own so the wheel follows the
   *  page; left out, the wheel draws in its default dark inks. */
  wheelTheme?: Partial<WheelTheme>;
  renderCode?: (tabs: ToolCode[]) => ReactNode;
}

const READER = {
  examples: STABILITY_EXAMPLES,
  read: readStabilityQuery,
  readSelection: (v: unknown): string | null => (typeof v === "string" && v.length < 60 ? v : null),
};

/** A list as prose: `the Moon`, `the Moon and Mercury`, `a, b, and c`. */
function listed(items: string[]): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/** One sentence on what changes sign across the window. */
function crossingText(w: WindowWheel): string {
  const bodies = w.bodiesCrossing.map((b) => (b === "sun" || b === "moon" ? `the ${subjectLabel(b)}` : subjectLabel(b)));
  const head = bodies.length === 0
    ? "No body changes sign in this time"
    : `${listed(bodies).replace(/^t/, "T")} ${bodies.length === 1 ? "changes" : "change"} sign in this time`;
  if (!w.placed) return `${head}.`;
  const angles = w.anglesCrossing.map((a) => (a === "asc" ? "the Ascendant" : "the Midheaven"));
  if (angles.length === 0) return `${head}, and neither angle does.`;
  if (bodies.length === 0) return `${head}, and ${listed(angles)} ${angles.length === 1 ? "does" : "do"}.`;
  return `${head}, and so ${angles.length === 1 ? "does" : "do"} ${listed(angles)}.`;
}

const pad2 = (n: number): string => String(n).padStart(2, "0");
const houseLabel = (h: HouseSystem): string =>
  h.split("_").map((w, i) => (i ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

/** The time axis under the tracks as a graduated scale: long ticks at the
 *  ends and at the stated time, and short ticks every minute, 5 minutes, 10
 *  minutes, or hour by the width of the window. */
export function StabilityAxis({ from, to, halfWidthSeconds }: {
  from: number; to: number; halfWidthSeconds: number;
}): ReactElement {
  const half = halfWidthSeconds;
  const wide = half > 21600;
  const mid = (from + to) / 2;
  const tickSeconds = half <= 300 ? 60 : half <= 900 ? 300 : half <= 3600 ? 600 : 3600;
  const minor: number[] = [];
  for (let s = tickSeconds; s < half; s += tickSeconds) {
    minor.push(0.5 - s / (2 * half), 0.5 + s / (2 * half));
  }
  return (
    <GraduatedAxis major={[0, 0.5, 1]} minor={minor}>
      <div className="ins-axis">
        <span style={{ left: "0%" }}>{timeText(from, { withDate: wide })}</span>
        <span style={{ left: "50%" }}>{timeText(mid)} stated</span>
        <span className="ins-axis__end" style={{ left: "100%" }}>{timeText(to, { withDate: wide })}</span>
      </div>
    </GraduatedAxis>
  );
}

/** A run's label where a narrow track has room for it, and nothing elsewhere. */
const fits = (label: string, share: number): string => (share * 260 >= 12 + label.length * 5.5 ? label : "");

/** One fact across the window: a run per value, named where it fits. The
 *  changes between the runs can be selected. */
function FactTrack({ fact, scan, picked, onPick }: {
  fact: StabilityFact; scan: StabilityScan; picked: string | null; onPick: (id: string) => void;
}): ReactElement {
  const at = (jd: number): number => (jd - scan.from) / (scan.to - scan.from);
  return (
    <div className="ins-row">
      <span className="ins-row__label">{factLabel(fact)}</span>
      <MarkTrack
        label={`Changes of ${factLabel(fact)}`} picked={picked} onPick={onPick}
        marks={changesOf([fact]).map((c) => ({
          id: changeId(c), at: at(c.jd), className: "mark--change",
          label: `${timeText(c.jd, { seconds: true })} UT, ${valueLabel(fact.kind, c.from)} to ${valueLabel(fact.kind, c.to)}`,
        }))}
      >
        {fact.segments.map((s) => (
          <span
            key={s.from} className="track-run" data-stated={s.value === fact.value ? "" : undefined}
            style={{ left: `${(at(s.from) * 100).toFixed(2)}%`, width: `${((at(s.to) - at(s.from)) * 100).toFixed(2)}%` }}
          >
            {fits(trackLabel(fact.kind, s.value), at(s.to) - at(s.from))}
          </span>
        ))}
        <i className="track-stated" />
      </MarkTrack>
    </div>
  );
}

/** How far the time may be off, as a scale of five steps. */
function WindowScale({ value, onChange }: {
  value: StabilityQuery["window"]; onChange: (id: StabilityQuery["window"]) => void;
}): ReactElement {
  const id = useId();
  const at = STABILITY_WINDOWS.findIndex((w) => w.id === value);
  const text = (i: number): string => STABILITY_WINDOWS[i].label.replace(/^.*± /, "");
  return (
    <Field label="Time may be off by" htmlFor={id}>
      <output className="tool-scale__value" htmlFor={id}>{text(at)} either way</output>
      <input
        id={id} type="range" className="tool-scale" min={0} max={STABILITY_WINDOWS.length - 1} step={1} value={at}
        aria-valuetext={`${text(at)} either way`}
        onChange={(e) => onChange(STABILITY_WINDOWS[Number(e.target.value)].id)}
      />
      <div className="tool-scale__ends" aria-hidden="true">
        <span>{text(0)}</span><span>{text(STABILITY_WINDOWS.length - 1)}</span>
      </div>
    </Field>
  );
}

export function ChartStability({ engine, initial = null, wheelTheme, renderCode }: ChartStabilityProps): ReactElement {
  const state = useToolState<StabilityQuery, string>(READER);
  const { query, edit } = state;
  const [all, setAll] = useState(false);
  const live = useLiveResult<StabilityQuery, StabilityScan>({
    query, ok: queryOk(query), whole: state.whole,
    initial: initial ? { query: STABILITY_EXAMPLES[0].query, result: initial } : null,
    compute: (q, ctx) => scanStability(engine, q, {
      cancelled: ctx.cancelled,
      onProgress: (s) => ctx.progress((s.jdDone - s.from) / (s.to - s.from)),
    }),
  });

  const shown = live.done?.query ?? query;
  const scan = live.done?.result ?? null;
  const facts = scan?.facts ?? [];
  const changing = useMemo(() => facts.filter((f) => !f.stable), [facts]);
  const changes = useMemo(() => changesOf(facts), [facts]);
  const wheel = useMemo(() => windowWheel(engine, shown), [engine, shown]);
  const picked = changes.find((c) => changeId(c) === state.selection) ?? null;
  const code = useMemo(() => codeTabs(stabilityCode(query, live.stale ? null : scan)), [query, scan, live.stale]);
  const wide = halfWidthOf(shown) > 21600;
  const groups = STABILITY_KINDS.map((kind) => ({
    kind,
    held: facts.filter((f) => f.kind === kind && f.stable),
    total: facts.filter((f) => f.kind === kind).length,
  })).filter((g) => g.total > 0);

  const setDate = (value: string): void => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (m && Number(m[1]) > 0) edit({ ...query, year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) });
  };
  const setTime = (value: string): void => {
    const m = /^(\d{2}):(\d{2})/.exec(value);
    if (m) edit({ ...query, hour: Number(m[1]), minute: Number(m[2]) });
  };
  const dateId = useId();
  const timeId = useId();
  const place = query.place;
  const changed = (place && query.houseSystem !== "placidus" ? 1 : 0) + (query.zodiac !== "tropical" ? 1 : 0);

  return (
    <Tool
      title="Uncertain Time"
      question="What survives if the birth time is off?"
      examples={STABILITY_EXAMPLES} exampleId={state.exampleId} onExample={state.open} onReset={state.reset}
      link={state.link} live={live} renderCode={renderCode} code={code}
      summary={`${statedText(query)}, ${place ? placeName(STABILITY_PLACES, place) : "no place"}, off by up to ${widthText(query)}`}
      answer={scan ? stabilityAnswer(shown, scan) : "Checking the chart"}
      inputs={(
        <>
          <WindowScale value={query.window} onChange={(window) => edit({ ...query, window })} />
          <Field label="Date" htmlFor={dateId}>
            <input
              id={dateId} type="date" required min="0001-01-01" max="9999-12-31"
              value={`${String(query.year).padStart(4, "0")}-${pad2(query.month)}-${pad2(query.day)}`}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Stated time, UT" htmlFor={timeId}>
            <input
              id={timeId} type="time" required value={`${pad2(query.hour)}:${pad2(query.minute)}`}
              onChange={(e) => setTime(e.target.value)}
            />
          </Field>
          {place && <PlaceFields places={STABILITY_PLACES} value={place} onChange={(p) => edit({ ...query, place: p })} />}
          <label className="tool-check">
            <input
              type="checkbox" checked={place !== null}
              onChange={(e) => edit({
                ...query,
                place: e.target.checked ? { lat: STABILITY_PLACES[0].lat, lonEast: STABILITY_PLACES[0].lonEast } : null,
              })}
            />
            Birthplace is known
          </label>
          {!place && <p className="help">Without a place there are no angles, houses, or sect.</p>}
          <MoreOptions changed={changed}>
            {place && (
              <SelectField<HouseSystem>
                label="Houses" value={query.houseSystem}
                options={HOUSE_SYSTEMS.map((h) => ({ id: h, label: houseLabel(h) }))}
                onChange={(houseSystem) => edit({ ...query, houseSystem })}
              />
            )}
            <SelectField<Zodiac>
              label="Zodiac" value={query.zodiac} options={STABILITY_ZODIACS}
              onChange={(zodiac) => edit({ ...query, zodiac })}
            />
          </MoreOptions>
        </>
      )}
      figure={(
        <div className="stability-figure">
          <div className="ins-tracks ins-tracks--facts">
            {scan && changing.slice(0, all ? undefined : FIRST_TRACKS).map((f) => (
              <FactTrack
                key={`${f.kind}:${f.subject}`} fact={f} scan={scan}
                picked={picked ? changeId(picked) : null} onPick={state.select}
              />
            ))}
            {scan && changing.length === 0 && <p>Nothing in this chart changes in that time.</p>}
            {scan && changing.length > 0 && (
              <>
                <div className="ins-row">
                  <span />
                  <StabilityAxis from={scan.from} to={scan.to} halfWidthSeconds={halfWidthOf(shown)} />
                </div>
                {changing.length > FIRST_TRACKS && (
                  <button type="button" className="btn btn-secondary btn-sm tool-showmore" onClick={() => setAll(!all)}>
                    {all ? "Show fewer" : `Show all ${changing.length} that change`}
                  </button>
                )}
                <ul className="key">
                  <li><i className="key-swatch key-swatch--band" />Same as at the stated time</li>
                  <li><i className="key-swatch" />Different</li>
                </ul>
                <FigCaption>
                  {picked
                    ? `At ${timeText(picked.jd, { seconds: true, withDate: wide })} UT, ${factLabel(picked.fact)} goes from ${valueLabel(picked.fact.kind, picked.from)} to ${valueLabel(picked.fact.kind, picked.to)}.`
                    : `Each bar is a fact that changes within ${widthText(shown)} of the stated time; select a change to read when.`}
                </FigCaption>
              </>
            )}
          </div>
          <div className="stability-wheel">
            <Measured max={460}>
              {(w) => (
                <ChartWheel
                  chart={wheel.chart} size={w} theme={wheelTheme && { ...wheelTheme, labelScale: labelScaleFor(w) }}
                  labels={w < 420 ? "active" : "full"}
                  layers={wheel.placed ? undefined : { houses: false, axes: false }}
                  uncertainty={{ samples: wheel.samples }}
                />
              )}
            </Measured>
            <FigCaption>
              Arcs show how far each body{wheel.placed ? " and angle" : ""} moves, heavier with a square where the
              sign changes. {crossingText(wheel)}
            </FigCaption>
          </div>
        </div>
      )}
      details={(
        <DetailTabs
          tabs={[
            {
              id: "changes", title: "When facts change",
              content: changes.length === 0
                ? <p>{scan ? "Nothing in this chart changes in that time." : "Checking the chart."}</p>
                : (
                  <PickTable
                    label="When facts change" rows={changes} rowId={changeId} picked={picked ? changeId(picked) : null}
                    onPick={(c) => state.select(changeId(c))}
                    columns={[
                      { head: "Time, UT", cell: (c) => timeText(c.jd, { seconds: true, withDate: wide }) },
                      { head: "Fact", cell: (c) => factLabel(c.fact) },
                      { head: "Change", cell: (c) => `${valueLabel(c.fact.kind, c.from)} to ${valueLabel(c.fact.kind, c.to)}` },
                    ]}
                  />
                ),
            },
            {
              id: "holds", title: "What holds",
              content: (
                <PickTable
                  label="What holds" rows={groups} rowId={(g) => g.kind}
                  columns={[
                    { head: "Kind", cell: (g) => kindLabel(g.kind) },
                    { head: "Hold", number: true, cell: (g) => `${g.held.length} of ${g.total}` },
                    {
                      head: "Values at the stated time",
                      cell: (g) => (g.held.length === 0 ? "None" : g.held.map((f) => (
                        g.kind === "aspect"
                          ? `${f.subject.split("-").map(subjectLabel).join(" ")} ${valueLabel(f.kind, f.value)}`
                          : g.kind === "sect"
                            ? valueLabel(f.kind, f.value)
                            : `${subjectLabel(f.subject)} ${valueLabel(f.kind, f.value)}`
                      )).join(", ")),
                    },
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
              The scan casts the chart every two minutes across the time you allow. It checks six kinds of
              fact: the signs of the Ascendant and Midheaven, day or night birth, and each body&apos;s sign,
              house, direction, and aspects.
            </p>
          ),
        },
        {
          title: "Accuracy",
          body: <p>When a fact differs between two samples, the scan closes in on the moment of change to about one second.</p>,
        },
        {
          title: "Limits",
          body: (
            <p>
              A change that reverses within two minutes can be missed, and an uncertain birthplace is not
              modelled. An aspect is either within its standard orb or not, so one that only tightens counts
              as holding. Dates are in the Gregorian calendar.
            </p>
          ),
        },
      ]}
      next={[
        { href: "/docs/uncertain-time", title: "Uncertain times", line: "The six kinds of fact, and the call that checks them." },
        { href: "/instruments/sky-dating", title: "Sky Dating", line: "When did the sky look like this?" },
        { href: "/instruments/first-visibility", title: "First Visibility", line: "When does it vanish and return?" },
      ]}
    />
  );
}
