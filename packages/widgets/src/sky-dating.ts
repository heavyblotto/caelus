/**
 * caelus-widgets — sky dating, the logic half.
 *
 * The instrument asks one question: on which dates did a described sky
 * occur? The engine answers it with `dateSky`. This module is everything
 * around that call that is not React: turning the form's state into
 * constraints, running the search in slices so a page can draw progress,
 * stitching the slices back together, and formatting what comes out.
 *
 * The host passes an `Engine`, so the same code runs on the embedded tier in
 * a browser and on the full packs in Node. A host that publishes the binary
 * packs can also pass a {@link PackSource}; {@link PackStore} then fetches the
 * packs one query needs, through the engine's verifying loader, and builds an
 * engine on them. The interactive component lives in sky-dating-widget.tsx.
 */
import {
  calendarDate, dateSky, Engine, fetchPacks, julianDay, mergePacks, selectPacks, SIGNS,
  type DateSkyResult, type EngineData, type HeliacalKind, type LoadedPack,
  type PackManifest, type PackManifestEntry, type SkyConstraint, type Zodiac,
} from "caelus";

import { inRange, mcpCall, readPlace, shortEra, type CodeBundle, type ToolExample } from "./tool-core.js";

/** The bodies the form offers, slowest first, with their glyphs. */
export const SKY_BODIES = [
  { id: "saturn", label: "Saturn", glyph: "♄" },
  { id: "jupiter", label: "Jupiter", glyph: "♃" },
  { id: "mars", label: "Mars", glyph: "♂︎" },
  { id: "sun", label: "Sun", glyph: "☉" },
  { id: "venus", label: "Venus", glyph: "♀︎" },
  { id: "mercury", label: "Mercury", glyph: "☿" },
  { id: "moon", label: "Moon", glyph: "☽" },
] as const;

export type SkyBodyId = (typeof SKY_BODIES)[number]["id"];

/** Lunar phases as eight 45° arcs of the Moon's elongation from the Sun. */
export const SKY_PHASES = [
  { id: "new", label: "New", from: 337.5, to: 22.5 },
  { id: "waxing_crescent", label: "Waxing crescent", from: 22.5, to: 67.5 },
  { id: "first_quarter", label: "First quarter", from: 67.5, to: 112.5 },
  { id: "waxing_gibbous", label: "Waxing gibbous", from: 112.5, to: 157.5 },
  { id: "full", label: "Full", from: 157.5, to: 202.5 },
  { id: "waning_gibbous", label: "Waning gibbous", from: 202.5, to: 247.5 },
  { id: "last_quarter", label: "Last quarter", from: 247.5, to: 292.5 },
  { id: "waning_crescent", label: "Waning crescent", from: 292.5, to: 337.5 },
] as const;

export type SkyPhaseId = (typeof SKY_PHASES)[number]["id"];

/** A first or last visibility as the form holds it: the event `heliacal`
 *  finds for a target and kind at one place. */
export interface SkyVisibilityQuery {
  /** A planet id, `"moon"`, or a catalog star name. */
  target: string;
  kind: HeliacalKind;
  /** Where the observer stood. East longitude is positive. */
  place: { lat: number; lonEast: number };
  /** Days to widen the event's window of dates on each side. */
  within: number;
}

/** The "within" values the form offers, in days. */
export const SKY_WITHIN = [0, 1, 3, 7, 14] as const;

/** The longest span, in years, the form searches for a visibility with no
 *  position beside it. Each event in the range is one `heliacal` search, so
 *  a longer span needs a position to prune it first. */
export const VISIBILITY_ALONE_YEARS = 100;

/** What the form holds. A body with no entry is unconstrained. */
export interface SkyQuery {
  /** Sign index 0–11 per body. */
  signs: Partial<Record<SkyBodyId, number>>;
  phase: SkyPhaseId | null;
  zodiac: Zodiac;
  /** Degrees added to both sides of every sign. */
  pad: number;
  /** Astronomical years, both inclusive: year 0 is 1 BCE. */
  startYear: number;
  endYear: number;
  /** A first or last visibility that must fall in the window. Absent when
   *  the form's visibility block is off. */
  visibility?: SkyVisibilityQuery;
}

/** The widest span the form accepts, in astronomical years. */
export const SKY_SPAN = { from: -2998, to: 2998 } as const;

/** The zodiacs the form offers. */
export const SKY_ZODIACS: ReadonlyArray<{ id: Zodiac; label: string }> = [
  { id: "tropical", label: "Tropical" },
  { id: "sidereal:fagan_bradley", label: "Sidereal, Fagan-Bradley" },
  { id: "sidereal:lahiri", label: "Sidereal, Lahiri" },
];

/** A query from an untrusted value, such as a shared link, or null. */
export function readSkyQuery(v: unknown): SkyQuery | null {
  if (!v || typeof v !== "object") return null;
  const { signs: rawSigns, phase, zodiac, pad, startYear, endYear, visibility: rawVis } = v as Record<string, unknown>;
  if (!rawSigns || typeof rawSigns !== "object") return null;
  const signs: SkyQuery["signs"] = {};
  for (const b of SKY_BODIES) {
    const s = (rawSigns as Record<string, unknown>)[b.id];
    if (s === undefined) continue;
    if (!Number.isInteger(s) || !inRange(s, 0, 11)) return null;
    signs[b.id] = s as number;
  }
  if (phase !== null && !SKY_PHASES.some((p) => p.id === phase)) return null;
  if (!SKY_ZODIACS.some((z) => z.id === zodiac) || !inRange(pad, 0, 15)) return null;
  if (!Number.isInteger(startYear) || !Number.isInteger(endYear)) return null;
  const q = { signs, phase, zodiac, pad, startYear, endYear } as SkyQuery;
  if (rawVis !== undefined) {
    if (!rawVis || typeof rawVis !== "object") return null;
    const { target, kind, place: at, within } = rawVis as Record<string, unknown>;
    const place = readPlace(at);
    if (!place || typeof target !== "string" || typeof kind !== "string") return null;
    if (target.length > 40 || !/^[a-z_]+$/.test(kind) || !inRange(within, 0, 60)) return null;
    q.visibility = { target, kind: kind as HeliacalKind, place, within: within as number };
  }
  return skyQueryOk(q) ? q : null;
}

/** Whether a query can be run. */
export function skyQueryOk(q: SkyQuery): boolean {
  return q.startYear >= SKY_SPAN.from && q.endYear <= SKY_SPAN.to && q.endYear >= q.startYear
    && buildConstraints(q).length > 0 && visibilityIssue(q) === null;
}

/** Milliseconds a year of searching takes on the embedded tier, by the body
 *  the search starts from. A slow body leaves little to look through. */
const COST = { saturn: 1.5, jupiter: 1.5, mars: 2, sun: 1, venus: 5, mercury: 6.5, moon: 10 } as const;

/** About how long a query takes, in milliseconds. */
export function searchCost(q: SkyQuery): number {
  const first = SKY_BODIES.find((b) => q.signs[b.id] !== undefined);
  return (q.endYear - q.startYear + 1) * (first ? COST[first.id] : q.phase ? 20 : 60);
}

/** The longest search that runs on every edit, in milliseconds. */
export const SKY_LIVE_COST = 2000;

/** The first day the Gregorian calendar was in use: 15 October 1582. */
export const GREGORIAN_START_JD = 2299160.5;

/** The Julian Day at 0h UT on 1 January of an astronomical year, in the
 *  calendar that was in use (Julian through 1582). */
export function jdOfYear(year: number): number {
  return julianDay(year, 1, 1, 0, 0, 0, year < 1583 ? "julian" : "gregorian");
}

/** The form's state as `dateSky` constraints, in the form's own order. */
export function buildConstraints(q: SkyQuery): SkyConstraint[] {
  const out: SkyConstraint[] = [];
  for (const b of SKY_BODIES) {
    const sign = q.signs[b.id];
    if (sign !== undefined) out.push({ body: b.id, sign: SIGNS[sign] });
  }
  if (q.phase) {
    const p = SKY_PHASES.find((x) => x.id === q.phase)!;
    out.push({ elongation: ["moon", "sun"], from: p.from, to: p.to });
  }
  if (q.visibility) {
    const v = q.visibility;
    const visibility = { target: v.target, kind: v.kind, lat: v.place.lat, lonEast: v.place.lonEast };
    out.push(v.within > 0 ? { visibility, within: v.within } : { visibility });
  }
  return out;
}

/** How many position constraints a query sets: signs and the phase. */
export function positionCount(q: SkyQuery): number {
  let n = q.phase ? 1 : 0;
  for (const b of SKY_BODIES) if (q.signs[b.id] !== undefined) n++;
  return n;
}

/**
 * Why a query's visibility cannot be run, or null when it can (or when the
 * query has none). The place must be on the globe, and a visibility with no
 * position beside it is searched one event at a time, so its span is capped
 * at {@link VISIBILITY_ALONE_YEARS} years.
 */
export function visibilityIssue(q: SkyQuery): string | null {
  const v = q.visibility;
  if (!v) return null;
  const { lat, lonEast } = v.place;
  if (!Number.isFinite(lat) || !Number.isFinite(lonEast) || Math.abs(lat) > 90 || Math.abs(lonEast) > 180) {
    return "The place of the visibility must be on the globe.";
  }
  if (!(v.within >= 0)) return "The days around the visibility cannot be negative.";
  if (positionCount(q) === 0 && q.endYear - q.startYear + 1 > VISIBILITY_ALONE_YEARS) {
    return `A visibility with no position beside it is found one event at a time. `
      + `Set a sign or a phase, or shorten the span to ${VISIBILITY_ALONE_YEARS} years or less.`;
  }
  return null;
}

const raised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A visibility as words: `Venus evening first`, or in full
 * `Venus evening first at Babylon, within 3 days`. `places` names the
 * places the host knows; any other is given by its coordinates.
 */
export function visibilityText(
  v: SkyVisibilityQuery, full = false,
  places: ReadonlyArray<{ label: string; lat: number; lonEast: number }> = [],
): string {
  const head = `${raised(v.target)} ${v.kind.replace(/_/g, " ")}`;
  if (!full) return head;
  const named = places.find((p) => p.lat === v.place.lat && p.lonEast === v.place.lonEast);
  const where = named ? named.label : `${v.place.lat}, ${v.place.lonEast}`;
  const within = v.within > 0 ? `, within ${v.within} ${v.within === 1 ? "day" : "days"}` : "";
  return `${head} at ${where}${within}`;
}

/** The signs the seven bodies occupy at an instant, as a query's `signs`. */
export function signsAt(
  engine: Engine, jdUt: number, zodiac: Zodiac = "tropical",
): Record<SkyBodyId, number> {
  const out = {} as Record<SkyBodyId, number>;
  for (const b of SKY_BODIES) {
    out[b.id] = Math.floor(engine.longitude(b.id, jdUt, { zodiac }) / 30) % 12;
  }
  return out;
}

/** One constraint's track on the timeline. */
export interface SkyStage {
  /** Index into the constraints passed to the search. */
  constraint: number;
  label: string;
  /** Windows left after this constraint, merged across slices. */
  spans: Array<[number, number]>;
  days: number;
}

/**
 * A stage's label for display. A position keeps the engine's label with its
 * first letter raised (`Saturn in Cancer`). A visibility stage is named from
 * the query, because the engine's label (`venus evening_first at 32.54,
 * 44.42`) is written for a log line.
 */
export function stageText(
  stage: SkyStage, q: SkyQuery, full = false,
  places: ReadonlyArray<{ label: string; lat: number; lonEast: number }> = [],
): string {
  const c = buildConstraints(q)[stage.constraint];
  if (c && "visibility" in c && q.visibility) return visibilityText(q.visibility, full, places);
  return raised(stage.label);
}

/** The state of a search, complete or partway. */
export interface SkySearch {
  jdStart: number;
  jdEnd: number;
  /** How far the search has run, as a Julian Day. */
  jdDone: number;
  /** Constraints in scan order, slowest first. */
  stages: SkyStage[];
  /** The last stage's spans: the windows in which everything held. */
  windows: Array<[number, number]>;
  done: boolean;
}

/** Join spans that meet end to start, which is how a window cut by a slice
 *  boundary comes back. The input must be in time order. */
export function mergeSpans(spans: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [s, e] of spans) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

/** Fold one slice's result into the running search. */
export function foldSlice(
  acc: SkySearch, res: DateSkyResult, sliceEnd: number,
): SkySearch {
  const stages = res.funnel.map((f, i) => {
    const prev = acc.stages[i];
    const spans = mergeSpans([...(prev?.spans ?? []), ...(f.spans ?? [])]);
    let days = 0;
    for (const [s, e] of spans) days += e - s;
    return { constraint: f.constraint, label: f.label, spans, days };
  });
  const last = stages[stages.length - 1];
  return {
    jdStart: acc.jdStart, jdEnd: acc.jdEnd, jdDone: sliceEnd,
    stages, windows: last ? last.spans : [],
    done: sliceEnd >= acc.jdEnd,
  };
}

/** Options for {@link searchSky}. */
export interface SearchSkyOptions {
  /** Years per slice. Smaller slices report progress more often. Defaults
   *  to 250, to 25 when the query has a visibility beside its positions, and
   *  to 5 when the visibility stands alone, since each event found is a
   *  search of its own and a slice cannot be interrupted. */
  sliceYears?: number;
  /** Called after every slice with the search so far. */
  onProgress?: (search: SkySearch) => void;
  /** Return true to abandon the search; checked between slices. */
  cancelled?: () => boolean;
  /** How to yield between slices. Defaults to a zero-delay timer, which
   *  lets a browser paint. */
  yieldFn?: () => Promise<void>;
}

/**
 * Run a sky-dating search in slices, yielding between them. Resolves with the
 * finished search, or with the partial one if it was cancelled.
 */
export async function searchSky(
  engine: Engine, q: SkyQuery, opts: SearchSkyOptions = {},
): Promise<SkySearch> {
  const constraints = buildConstraints(q);
  const jdStart = jdOfYear(q.startYear);
  const jdEnd = jdOfYear(q.endYear + 1);
  let acc: SkySearch = {
    jdStart, jdEnd, jdDone: jdStart, stages: [], windows: [], done: false,
  };
  if (constraints.length === 0 || !(jdEnd > jdStart)) return { ...acc, done: true };
  const fallback = !q.visibility ? 250 : positionCount(q) > 0 ? 25 : 5;
  const sliceDays = (opts.sliceYears ?? fallback) * 365.25;
  const pause = opts.yieldFn
    ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  for (let a = jdStart; a < jdEnd; a += sliceDays) {
    if (opts.cancelled?.()) return acc;
    const b = Math.min(a + sliceDays, jdEnd);
    const res = dateSky(engine, constraints, a, b, {
      zodiac: q.zodiac, pad: q.pad, keepStages: true, maxWindows: 100000,
    });
    acc = foldSlice(acc, res, b);
    opts.onProgress?.(acc);
    await pause();
  }
  return acc;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A year as text: `76 CE`, `410 BCE`. */
export function eraYear(year: number): string {
  return year > 0 ? `${year} CE` : `${1 - year} BCE`;
}

/** A Julian Day as a dated stamp in the calendar that was in use. */
export function stampOf(jd: number): {
  calendar: "julian" | "gregorian"; year: number; month: number; day: number;
  ut: string; text: string;
} {
  const calendar = jd < GREGORIAN_START_JD ? "julian" as const : "gregorian" as const;
  // half a minute forward and floor: rounds to the minute without printing 24:00
  const d = calendarDate(jd + 0.5 / 1440, calendar);
  const minutes = Math.min(1439, Math.floor(d.hour * 60));
  const pad2 = (n: number): string => String(n).padStart(2, "0");
  return {
    calendar, year: d.year, month: d.month, day: d.day,
    ut: `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`,
    text: `${d.day} ${MONTHS[d.month - 1]} ${eraYear(d.year)}`,
  };
}

/** A window as one line: `24 to 26 Jan 76 CE`, or both dates in full when
 *  it crosses a month. */
export function windowText(start: number, end: number): string {
  const a = stampOf(start);
  const b = stampOf(end);
  if (a.year === b.year && a.month === b.month) {
    return a.day === b.day ? a.text : `${a.day} to ${b.text}`;
  }
  return `${a.text} to ${b.text}`;
}

/**
 * A window as dates for the table. A visibility holds on whole local days at
 * its place, so with one set the dates are the days at that place: a window
 * that opens at local midnight on the 18th is `18 to 20 Jul`, although that
 * midnight is the evening of the 17th in UT for a place east of Greenwich.
 * Without a visibility the dates are UT, as {@link windowText} gives them.
 */
export function windowDates(start: number, end: number, q: SkyQuery): string {
  if (!q.visibility) return windowText(start, end);
  const shift = q.visibility.place.lonEast / 360;
  // a window that closes at local midnight ends on the day before
  return windowText(start + shift, Math.max(start + shift, end + shift - 1 / 1440));
}

/** The answer in one sentence. */
export function skyAnswer(q: SkyQuery, search: SkySearch): string {
  const { windows } = search;
  const year = (y: number): string => shortEra(eraYear(y));
  const span = q.startYear === q.endYear
    ? `in ${year(q.startYear)}` : `from ${year(q.startYear)} to ${year(q.endYear)}`;
  if (windows.length === 0) return `No date ${span} fits`;
  const date = shortEra(windowDates(windows[0][0], windows[0][1], q));
  if (windows.length === 1) return `Only ${date} fits, ${span}`;
  return `${windows.length.toLocaleString("en-US")} dates fit ${span}, the first on ${date}`;
}

/** A stable name for a window, for keys and shared links. */
export const windowId = (w: readonly [number, number]): string => `w${w[0].toFixed(2)}`;

/** A step that puts at most five labels across a range. */
function niceStep(range: number): number {
  for (const s of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]) {
    if (range / s <= 5) return s;
  }
  return 5000;
}

/** The scale of years under the funnel: labels at both ends and at round
 *  years between them, and short ticks at a fifth of the labelled step (a
 *  half for two years, a quarter year for one). Years before 1 CE are round
 *  in BCE terms. Positions run from 0 to 1. */
export function yearScale(startYear: number, endYear: number): {
  labels: Array<{ year: number; at: number }>; minor: number[];
} {
  const jd0 = jdOfYear(startYear);
  const jd1 = jdOfYear(endYear + 1);
  const at = (y: number): number => {
    const whole = Math.floor(y);
    const a = jdOfYear(whole);
    const jd = y === whole ? a : a + (y - whole) * (jdOfYear(whole + 1) - a);
    return (jd - jd0) / (jd1 - jd0);
  };
  const step = niceStep(endYear - startYear);
  const labels = [{ year: startYear, at: 0 }];
  const add = (year: number): void => {
    const x = at(year);
    // clear of the labels at the two ends
    if (year > startYear && year < endYear && x > 0.12 && x < 0.88 && !labels.some((l) => l.year === year)) {
      labels.push({ year, at: x });
    }
  };
  for (let n = Math.ceil((1 - endYear) / step) * step; 1 - n >= startYear; n += step) if (n >= step) add(1 - n);
  for (let y = step; y <= endYear; y += step) add(y);
  if (startYear < -step / 2 && endYear > step / 2) add(1);
  labels.sort((a, b) => a.year - b.year);
  if (endYear > startYear) labels.push({ year: endYear, at: 1 });

  const sub = step >= 5 ? step / 5 : step === 2 ? 1 : 0.25;
  const minor: number[] = [];
  for (let y = sub; y <= endYear + 1 && minor.length < 400; y += sub) if (y >= startYear) minor.push(at(y));
  for (let n = sub; 1 - n >= startYear && minor.length < 400; n += sub) if (1 - n <= endYear + 1) minor.push(at(1 - n));
  return { labels, minor };
}

/** A longitude as degrees and minutes within its sign: `19°36′`. */
export function signDegree(lon: number): string {
  const within = ((lon % 30) + 30) % 30;
  let deg = Math.floor(within);
  let min = Math.round((within - deg) * 60);
  if (min === 60) { deg += 1; min = 0; }
  return `${deg}°${String(min).padStart(2, "0")}′`;
}

/** The three-letter abbreviation the tables use for a sign. */
export function signAbbr(index: number): string {
  return SIGNS[index].slice(0, 3);
}

/** Which data a search ran on: the tier bundled with the page, or the full
 *  packs fetched for the query. */
export type SkyTier = "embedded" | "full";

/** The part of a fetch `Response` the pack store reads. */
export interface PackResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  body?: ReadableStream<Uint8Array> | null;
}

/** Where a host publishes the binary packs, and how to fetch from there. */
export interface PackSource {
  /** URL of the manifest written by `scripts/build-pack-manifest.mjs`. Pack
   *  files are fetched relative to it. */
  manifestUrl: string;
  /** The host's fetch. The widget calls it for the manifest and for the
   *  packs a query needs, and for nothing else. */
  fetch: (url: string) => Promise<PackResponse>;
}

/** How far a pack download has come. */
export interface PackLoadProgress {
  packsDone: number;
  packsTotal: number;
  bytesDone: number;
  bytesTotal: number;
}

/** The bodies a query constrains. A lunar phase is an angle between the Moon
 *  and the Sun, so it brings in both. A visibility brings in the Sun and its
 *  target when that is a planet or the Moon; a star comes from the catalog
 *  in the base data, and the moonlight term reads the Moon from whatever
 *  tier the engine already has. */
export function queryBodies(q: SkyQuery): string[] {
  const bodies = new Set<string>();
  for (const b of SKY_BODIES) if (q.signs[b.id] !== undefined) bodies.add(b.id);
  if (q.phase) { bodies.add("moon"); bodies.add("sun"); }
  if (q.visibility) {
    bodies.add("sun");
    if (SKY_BODIES.some((b) => b.id === q.visibility!.target)) bodies.add(q.visibility.target);
  }
  return [...bodies];
}

/** The packs one query needs: its bodies, the Earth for the Sun and the
 *  planets, and only the eras its years touch. */
export function packsForQuery(manifest: PackManifest, q: SkyQuery): PackManifestEntry[] {
  return selectPacks(manifest, {
    bodies: queryBodies(q), fromYear: q.startYear, toYear: q.endYear + 1,
  });
}

/** The total size of some packs, in bytes. */
export function packBytes(entries: readonly PackManifestEntry[]): number {
  return entries.reduce((sum, e) => sum + e.bytes, 0);
}

/** A byte count as megabytes: `4.2 MB`. */
export function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/**
 * Fetches packs on demand and builds engines on them.
 *
 * One store serves a page. It reads the manifest once, keeps every pack it
 * has verified and decoded, and downloads only what a query still lacks. The
 * engine's loader checks each pack against the manifest's SHA-256 before
 * decoding it, so a pack that was altered in transit is refused.
 */
export class PackStore {
  private manifestPromise: Promise<PackManifest> | null = null;
  private readonly loaded = new Map<string, LoadedPack>();
  private readonly engines = new Map<string, Engine>();

  constructor(private readonly source: PackSource, private readonly base: EngineData) {}

  /** The manifest, fetched on first use. A failed fetch is retried next time. */
  manifest(): Promise<PackManifest> {
    this.manifestPromise ??= this.source.fetch(this.source.manifestUrl).then(async (res) => {
      if (!res.ok) throw new Error(`the pack manifest returned HTTP ${res.status}`);
      return await res.json() as PackManifest;
    }).catch((err) => {
      this.manifestPromise = null;
      throw err;
    });
    return this.manifestPromise;
  }

  /** The entries not yet downloaded. */
  missing(entries: readonly PackManifestEntry[]): PackManifestEntry[] {
    return entries.filter((e) => !this.loaded.has(e.file));
  }

  /**
   * An engine on the base data plus the given packs, downloading the ones
   * not already held. Progress counts received bytes across the downloads.
   */
  async engineFor(
    manifest: PackManifest, entries: readonly PackManifestEntry[],
    onProgress?: (p: PackLoadProgress) => void,
  ): Promise<Engine> {
    const key = entries.map((e) => e.file).sort().join("|");
    const ready = this.engines.get(key);
    if (ready) return ready;

    const todo = this.missing(entries);
    const state: PackLoadProgress = {
      packsDone: 0, packsTotal: todo.length, bytesDone: 0, bytesTotal: packBytes(todo),
    };
    const report = (): void => onProgress?.({ ...state });
    const dir = this.source.manifestUrl.slice(0, this.source.manifestUrl.lastIndexOf("/") + 1);
    report();
    const fresh = await fetchPacks(manifest, todo, async (file) => {
      const res = await this.source.fetch(dir + file);
      if (!res.ok) throw new Error(`${file} returned HTTP ${res.status}`);
      return readBytes(res, (n) => { state.bytesDone += n; report(); });
    }, { onProgress: () => { state.packsDone++; report(); } });
    for (const pack of fresh) this.loaded.set(pack.entry.file, pack);

    const engine = new Engine(mergePacks(this.base, entries.map((e) => this.loaded.get(e.file)!)));
    this.engines.set(key, engine);
    return engine;
  }
}

/** A response's bytes, read as a stream where the host provides one so the
 *  caller hears about each chunk. */
async function readBytes(res: PackResponse, onChunk: (bytes: number) => void): Promise<Uint8Array> {
  if (!res.body) {
    const all = new Uint8Array(await res.arrayBuffer());
    onChunk(all.length);
    return all;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
    onChunk(value.length);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  return all;
}

/**
 * The call that reproduces a query, as source text for the code tile. On the
 * full tier it shows the pack loader in front of the search.
 */
export function callSource(q: SkyQuery, tier: SkyTier = "embedded", manifestUrl = "/data/packs/manifest.json"): string {
  const lines = buildConstraints(q).map((c) => {
    if ("elongation" in c && "from" in c) {
      return `  { elongation: ["moon", "sun"], from: ${c.from}, to: ${c.to} },`;
    }
    if ("body" in c && "sign" in c) return `  { body: "${c.body}", sign: "${c.sign}" },`;
    if ("visibility" in c) {
      const v = c.visibility;
      const inner = `{ target: "${v.target}", kind: "${v.kind}", lat: ${v.lat}, lonEast: ${v.lonEast} }`;
      return c.within ? `  { visibility: ${inner}, within: ${c.within} },` : `  { visibility: ${inner} },`;
    }
    return "";
  });
  const jd = (y: number): string =>
    y < 1583 ? `julianDay(${y}, 1, 1, 0, 0, 0, "julian")` : `julianDay(${y}, 1, 1)`;
  const opts: string[] = [];
  if (q.zodiac !== "tropical") opts.push(`zodiac: "${q.zodiac}"`);
  if (q.pad) opts.push(`pad: ${q.pad}`);
  const optText = opts.length ? `, { ${opts.join(", ")} }` : "";
  const dir = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1);
  const setup = tier === "full"
    ? [
      "import {",
      "  Engine, dateSky, julianDay, calendarDate, loadPacks, selectPacks,",
      "} from \"caelus\";",
      "import { embeddedData } from \"caelus/data-embedded\";",
      "",
      `const base = "${dir}";`,
      `const manifest = await (await fetch(base + "${manifestUrl.slice(dir.length)}")).json();`,
      "const packs = selectPacks(manifest, {",
      `  bodies: [${queryBodies(q).map((b) => `"${b}"`).join(", ")}],`,
      `  fromYear: ${q.startYear}, toYear: ${q.endYear + 1},`,
      "});",
      "// each pack is checked against the manifest's SHA-256 before it is used",
      "const data = await loadPacks(embeddedData, manifest, packs,",
      "  async (file) => (await fetch(base + file)).arrayBuffer());",
      "const engine = new Engine(data);",
    ]
    : [
      "import { Engine, dateSky, julianDay, calendarDate } from \"caelus\";",
      "import { embeddedData } from \"caelus/data-embedded\";",
      "",
      "const engine = new Engine(embeddedData);",
    ];
  return [
    ...setup,
    "",
    "const { windows, funnel } = dateSky(engine, [",
    ...lines,
    `], ${jd(q.startYear)}, ${jd(q.endYear + 1)}${optText});`,
    "",
    `windows.map((w) => calendarDate(w.start, "${q.endYear < 1583 ? "julian" : "gregorian"}"));`,
  ].join("\n");
}

/** The code for the present inputs. */
export function skyCode(
  q: SkyQuery, search: SkySearch | null, tier: SkyTier = "embedded", manifestUrl?: string,
): CodeBundle {
  const constraints = buildConstraints(q);
  // The same constraints, spelled for Python and for the MCP server.
  const spelled = (lon: string, within: string): Array<Record<string, unknown>> => constraints.map((c) => {
    if (!("visibility" in c)) return { ...c } as Record<string, unknown>;
    const { target, kind, lat, lonEast } = c.visibility;
    return { visibility: { target, kind, lat, [lon]: lonEast }, ...(c.within ? { [within]: c.within } : {}) };
  });
  const jd = (y: number): string => `julian_day(${y}, 1, 1${y < 1583 ? ", calendar=\"julian\"" : ""})`;
  return {
    ts: callSource(q, tier, manifestUrl),
    python: [
      "from astroengine import Engine",
      "from astroengine.core import julian_day",
      "from astroengine.datesky import date_sky",
      "",
      "engine = Engine()",
      "constraints = [",
      ...spelled("lon_east", "within").map((c) => `    ${JSON.stringify(c).replace(/([:,])(?=\S)/g, "$1 ")},`),
      "]",
      `result = date_sky(engine, constraints, ${jd(q.startYear)},`,
      `                  ${jd(q.endYear + 1)}, zodiac="${q.zodiac}"${q.pad ? `, pad=${q.pad}` : ""})`,
      "print(result[\"windows\"])",
    ].join("\n"),
    mcp: mcpCall("date_sky", {
      constraints: spelled("lon", "within_days"),
      start_year: q.startYear, end_year: q.endYear, zodiac: q.zodiac, pad: q.pad,
    }),
    json: {
      startYear: q.startYear, endYear: q.endYear, zodiac: q.zodiac, pad: q.pad, constraints,
      count: search?.windows.length ?? null,
      windows: (search?.windows ?? []).slice(0, 20).map(([start, end]) => ({
        dates: windowDates(start, end, q), start: Number(start.toFixed(5)), end: Number(end.toFixed(5)),
      })),
    },
  };
}

/** Named starting points for the form. */
export interface SkyPreset {
  id: string;
  label: string;
  /** One sentence on what the preset is and where its positions come from. */
  note: string;
  query: SkyQuery;
}

const sign = (name: string): number => SIGNS.indexOf(name);

/** The two historical horoscopes the engine's tests date, and the guide's
 *  example of an event beside a position, as presets. */
export const SKY_PRESETS: SkyPreset[] = [
  {
    id: "hadrian",
    label: "Horoscope of Hadrian",
    note: "Planetary signs recorded by Hephaestio of Thebes and dated by Neugebauer "
      + "and Van Hoesen to January 24, 76 CE. Because the ancient zodiac was offset "
      + "a few degrees relative to tropical longitudes, each sign is padded by 6°.",
    query: {
      signs: {
        saturn: sign("Capricorn"), jupiter: sign("Aquarius"), mars: sign("Pisces"),
        sun: sign("Aquarius"), venus: sign("Pisces"), mercury: sign("Capricorn"),
        moon: sign("Aquarius"),
      },
      phase: null, zodiac: "tropical", pad: 6, startYear: -2998, endYear: 2998,
    },
  },
  {
    id: "babylon",
    label: "Babylonian tablet, four planets",
    note: "The four planetary signs quoted from the oldest surviving Babylonian "
      + "horoscope tablet, dated by A. Sachs to April 29, 410 BCE. That is within the second of the three dates.",
    query: {
      signs: {
        saturn: sign("Cancer"), jupiter: sign("Pisces"), mars: sign("Gemini"),
        venus: sign("Taurus"),
      },
      phase: null, zodiac: "tropical", pad: 0, startYear: -800, endYear: -1,
    },
  },
  {
    id: "venus",
    label: "Venus first seen in the evening, Jupiter in Leo",
    note: "An example of a record that gives an event and one position: Venus "
      + "first seen in the evening at Babylon while Jupiter was in Leo, "
      + "searched from 650 to 600 BCE. Four dates fit.",
    query: {
      signs: { jupiter: sign("Leo") },
      phase: null, zodiac: "tropical", pad: 0, startYear: -649, endYear: -599,
      visibility: {
        target: "venus", kind: "evening_first",
        place: { lat: 32.54, lonEast: 44.42 }, within: 0,
      },
    },
  },
];

const EXAMPLE_LABEL: Record<string, string> = {
  babylon: "Babylonian tablet", hadrian: "Horoscope of Hadrian", venus: "Venus in the evening, Jupiter in Leo",
};

/** The presets as the tool's examples, the quickest search first. */
export const SKY_EXAMPLES: Array<ToolExample<SkyQuery>> = ["babylon", "hadrian", "venus"].map((id) => ({
  id, label: EXAMPLE_LABEL[id], query: SKY_PRESETS.find((p) => p.id === id)!.query,
}));
