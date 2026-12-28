/**
 * astroengine aspect sets -- one model for the aspects within and between
 * charts, with filtering, pattern matching, similarity, and aggregates over it.
 *
 * An aspect set is the list of aspects among one or more named charts: a natal
 * chart alone, a natal chart with a transiting sky, or two charts in synastry.
 * Every aspect records which chart each end belongs to, so the same functions
 * work on all three.
 *
 * Unlike {@link chartFeatures}, which compares positions, aspect similarity
 * does not change when a whole chart is rotated around the zodiac.
 *
 * Pure geometry; no interpretation. Orbs are not rounded here. Port of the
 * Python reference `astroengine.aspect_sets`, pinned by `aspect-sets-golden`.
 */
import { mod } from "./core.js";
import {
  ASPECTS, BODIES, DEFAULT_ORBS, NOT_ASPECTABLE,
  type BodyId, type Engine, type Zodiac,
} from "./chart.js";
import { aspectPhase, separation, type AspectPhase } from "./electional.js";
import type { Predicate } from "./query.js";
import { rankMoments, type RankedMoment } from "./scan.js";

/** Default orb cap, in degrees, for aspects between a chart and a transiting sky. */
export const TRANSIT_ORB = 3;
/** Default orb cap, in degrees, for aspects between two charts in synastry. */
export const SYNASTRY_ORB = 4;

const ASPECTABLE = BODIES.filter((b) => !NOT_ASPECTABLE.has(b)) as BodyId[];
const FLOOR = -360;
/** Default ceiling on the work of one match, in clause-to-aspect comparisons. */
const MATCH_STEPS = 5_000_000;
/** The same ceiling for one evaluation of a time pattern. */
const PATTERN_STEPS = 500_000;

function tooOpen(): Error {
  return new Error("pattern has too many combinations; name charts or bodies, "
    + "or join the clauses with variables");
}

/** A chart as one layer of an {@link AspectSet}. A {@link Chart} is a valid
 *  layer, and so is a plain map of longitudes. */
export interface AspectLayer {
  bodies: { [id: string]: { lon: number; speed?: number } | undefined };
  /** Read only when `"asc"` or `"mc"` is named in `bodies`. */
  angles?: { asc: number; mc: number };
  /** Layers that state a zodiac must agree on it. */
  zodiac?: Zodiac;
}

/** One aspect in an {@link AspectSet}. Aspects have no direction: which end is
 *  `a` follows the order of the charts and bodies. */
export interface AspectEdge {
  /** Name of the chart the first point belongs to. */
  chartA: string;
  a: string;
  /** Name of the chart the second point belongs to. */
  chartB: string;
  b: string;
  aspect: string;
  /** Distance from exact in degrees, not rounded. */
  orb: number;
  /** Null when neither chart's motion counts, as in synastry. */
  phase: AspectPhase | null;
  /** Closeness in `[0, 1]`: `1` exact, `0` at the orb limit. */
  strength: number;
}

/** The aspects among one or more named charts. */
export interface AspectSet {
  /** Your label for the set, repeated in search and ranking results. */
  id: string | null;
  charts: string[];
  aspects: AspectEdge[];
}

/** Which aspects count, shared by set building and time search. */
export interface AspectPolicy {
  /** Points to use. Defaults to the planets and Chiron. Name `"asc"`, `"mc"`,
   *  or `"true_node"` here to include them. */
  bodies?: string[];
  /** A custom aspect table (name to angle). Replaces the five major aspects and
   *  reads `orbs` for its own names only. */
  aspects?: Record<string, number>;
  /** Orb overrides in degrees, merged over {@link DEFAULT_ORBS}. */
  orbs?: Record<string, number>;
  /** Cap on the orb of aspects between different charts. */
  crossOrb?: number;
  /** Chart pairs to compare. A chart paired with itself means its own aspects.
   *  Defaults to every pair. */
  pairs?: Array<[string, string]>;
}

export interface AspectSetOptions extends AspectPolicy {
  /** Charts whose motion gives aspects between charts a phase. Defaults to none. */
  moving?: string[];
  id?: string;
}

/**
 * A point or group of points: `"sun"` (in any chart), `"natal.sun"`,
 * `"natal.*"`, or `"*"`. In patterns, `"?x"` and `"natal.?x"` are variables.
 * An array matches any of its entries and cannot contain variables.
 */
export type AspectSelector = string | string[];

/** A condition on one aspect. `a` and `b` may match either way round. */
export interface AspectClause {
  a?: AspectSelector;
  b?: AspectSelector;
  aspect?: string | string[];
  /** Largest orb to accept, in degrees. */
  maxOrb?: number;
  phase?: AspectPhase | AspectPhase[];
  /** The clause holds when no aspect fits it. */
  absent?: boolean;
}

/** One way a pattern holds in a set. */
export interface AspectPatternMatch {
  /** Variable name to point, e.g. `{ x: "natal.sun" }`. */
  bindings: Record<string, string>;
  /** One aspect per clause that is not `absent`, in clause order. */
  aspects: AspectEdge[];
}

// ----------------------------------------------------------------- building
type OrbRow = [name: string, angle: number, orb: number];
type Point = [body: string, lon: number, speed: number | null];

const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function orbTable(p: AspectPolicy): OrbRow[] {
  const limits = p.aspects ? p.orbs ?? {} : { ...DEFAULT_ORBS, ...p.orbs };
  return Object.entries(p.aspects ?? ASPECTS)
    .filter(([n]) => limits[n] !== undefined)
    .map(([n, angle]) => [n, angle, limits[n]]);
}

const isAngle = (b: string): b is "asc" | "mc" => b === "asc" || b === "mc";

function layerPoints(layer: AspectLayer, bodies?: string[]): Point[] {
  const names = bodies ?? Object.keys(layer.bodies).filter((b) => !NOT_ASPECTABLE.has(b));
  const out: Point[] = [];
  for (const b of names) {
    const p = layer.bodies[b];
    if (p) out.push([b, mod(p.lon, 360), p.speed ?? null]);
    else if (isAngle(b) && layer.angles) out.push([b, mod(layer.angles[b], 360), null]);
  }
  return out;
}

function checkNames(names: string[]): void {
  for (const n of names) {
    if (!n || n.includes(".") || n.startsWith("?") || n === "*") {
      throw new Error(`invalid chart name ${JSON.stringify(n)}`);
    }
  }
}

function sharedZodiac(layers: Record<string, AspectLayer>, also?: Zodiac): Zodiac | undefined {
  const found = new Set<Zodiac>(also ? [also] : []);
  for (const l of Object.values(layers)) if (l.zodiac) found.add(l.zodiac);
  if (found.size > 1) {
    throw new Error(`charts use different zodiacs: ${[...found].sort().join(", ")}`);
  }
  return [...found][0];
}

type PairTest = (a: string, b: string) => boolean;

function pairTest(pairs: Array<[string, string]> | undefined, names: string[]): PairTest {
  if (!pairs) return () => true;
  for (const n of pairs.flat()) {
    if (!names.includes(n)) throw new Error(`unknown chart ${JSON.stringify(n)}`);
  }
  return (a, b) => pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

/**
 * The aspects within and between named charts. {@link natalAspectSet},
 * {@link transitAspectSet}, and {@link synastryAspectSet} cover the usual cases;
 * use this for others, such as natal, progressed, and transiting together.
 *
 * @param layers Chart name to chart. Names cannot contain a dot.
 * @param opts Bodies, aspects, orbs, and which charts to compare.
 */
export function aspectSet(
  layers: Record<string, AspectLayer>, opts: AspectSetOptions = {},
): AspectSet {
  const charts = Object.keys(layers);
  checkNames(charts);
  sharedZodiac(layers);
  const allowed = pairTest(opts.pairs, charts);
  const table = orbTable(opts);
  const moves = (c: string) => opts.moving?.includes(c) ?? false;
  const points = charts.flatMap((c) =>
    layerPoints(layers[c], opts.bodies).map((p) => [c, ...p] as [string, ...Point]));
  const aspects: AspectEdge[] = [];
  for (let i = 0; i < points.length; i++) {
    const [chartA, a, lonA, speedA] = points[i];
    for (let j = i + 1; j < points.length; j++) {
      const [chartB, b, lonB, speedB] = points[j];
      if (!allowed(chartA, chartB)) continue;
      const cross = chartA !== chartB;
      let va = speedA;
      let vb = speedB;
      if (cross) {
        const counts = moves(chartA) || moves(chartB);
        va = !counts ? null : moves(chartA) ? speedA : 0;
        vb = !counts ? null : moves(chartB) ? speedB : 0;
      }
      const sep = separation(lonA, lonB);
      for (const [aspect, angle, orbLimit] of table) {
        const limit = cross ? Math.min(orbLimit, opts.crossOrb ?? Infinity) : orbLimit;
        const orb = Math.abs(sep - angle);
        if (orb > limit) continue;
        aspects.push({
          chartA, a, chartB, b, aspect, orb,
          phase: va === null || vb === null ? null : aspectPhase(lonA, va, lonB, vb, angle),
          strength: limit > 0 ? 1 - orb / limit : 1,
        });
      }
    }
  }
  return { id: opts.id ?? null, charts, aspects };
}

/** The aspects within one chart, which is named `"natal"`. */
export function natalAspectSet(chart: AspectLayer, opts: AspectSetOptions = {}): AspectSet {
  return aspectSet({ natal: chart }, opts);
}

/**
 * The aspects of a natal chart, of a transiting sky, and between the two. The
 * charts are named `"natal"` and `"transit"`, and aspects between them are
 * capped at {@link TRANSIT_ORB}.
 *
 * @param natal The natal chart.
 * @param transit The transiting sky, from {@link skyLayer} or a full chart.
 */
export function transitAspectSet(
  natal: AspectLayer, transit: AspectLayer, opts: AspectSetOptions = {},
): AspectSet {
  return aspectSet({ natal, transit }, { crossOrb: TRANSIT_ORB, moving: ["transit"], ...opts });
}

/**
 * The aspects between two charts, named `"a"` and `"b"`, capped at
 * {@link SYNASTRY_ORB}. Pass `pairs` to include each chart's own aspects.
 */
export function synastryAspectSet(
  a: AspectLayer, b: AspectLayer, opts: AspectSetOptions = {},
): AspectSet {
  return aspectSet({ a, b }, { crossOrb: SYNASTRY_ORB, pairs: [["a", "b"]], ...opts });
}

/** The sky at an instant as an {@link AspectLayer}, without houses or a location. */
export function skyLayer(
  engine: Engine, jdUt: number, opts: { bodies?: string[]; zodiac?: Zodiac } = {},
): AspectLayer {
  const zodiac = opts.zodiac ?? "tropical";
  const bodies: AspectLayer["bodies"] = {};
  for (const b of opts.bodies ?? ASPECTABLE) {
    const { lon, speed } = engine.position(b, jdUt, { zodiac });
    bodies[b] = { lon, speed };
  }
  return { bodies, zodiac };
}

// ---------------------------------------------------------------- selecting
interface Sel { chart: string | null; body: string | null; variable: string | null }
type Binding = Record<string, string>;

function parseOne(sel: string, charts: string[]): Sel {
  const dot = sel.indexOf(".");
  let chart = dot < 0 ? null : sel.slice(0, dot);
  const rest = dot < 0 ? sel : sel.slice(dot + 1);
  if (chart === "*") chart = null;
  if (!rest || (chart !== null && !charts.includes(chart))) {
    throw new Error(`unknown chart in selector ${JSON.stringify(sel)}`);
  }
  if (rest.startsWith("?")) {
    if (rest.length === 1) throw new Error(`unnamed variable in selector ${JSON.stringify(sel)}`);
    return { chart, body: null, variable: rest.slice(1) };
  }
  return { chart, body: rest === "*" ? null : rest, variable: null };
}

function parse(sel: AspectSelector | undefined, charts: string[]): Sel[] {
  if (sel === undefined) return [{ chart: null, body: null, variable: null }];
  if (typeof sel === "string") return [parseOne(sel, charts)];
  const out = sel.map((s) => parseOne(s, charts));
  if (out.some((s) => s.variable !== null)) {
    throw new Error("a list of selectors cannot contain a variable");
  }
  return out;
}

/** The binding extended so that a selector accepts this point, or null.
 *  Different variables always stand for different points. */
function bind(sels: Sel[], chart: string, body: string, binding: Binding): Binding | null {
  for (const s of sels) {
    if ((s.chart !== null && s.chart !== chart) || (s.body !== null && s.body !== body)) continue;
    if (s.variable === null) return binding;
    const ref = `${chart}.${body}`;
    if (Object.hasOwn(binding, s.variable)) {
      if (binding[s.variable] === ref) return binding;
    } else if (!Object.values(binding).includes(ref)) {
      return { ...binding, [s.variable]: ref };
    }
  }
  return null;
}

const variablesOf = (q: Compiled): string[] =>
  [...q.a, ...q.b].flatMap((s) => (s.variable === null ? [] : [s.variable]));

/** Clauses ordered so that each shares as many variables as it can with those
 *  before it. The result is the same; the search is much smaller. */
function connectedFirst<T extends { q: Compiled }>(clauses: T[]): T[] {
  const left = [...clauses];
  const out: T[] = [];
  const known = new Set<string>();
  while (left.length) {
    const shared = left.map((c) => variablesOf(c.q).filter((v) => known.has(v)).length);
    const [next] = left.splice(shared.indexOf(Math.max(...shared)), 1);
    for (const v of variablesOf(next.q)) known.add(v);
    out.push(next);
  }
  return out;
}

interface Compiled {
  a: Sel[];
  b: Sel[];
  aspect: string[] | null;
  phase: string[] | null;
  maxOrb: number;
  absent: boolean;
}

function compile(c: AspectClause, charts: string[]): Compiled {
  const list = (v?: string | string[]) => (v === undefined ? null : typeof v === "string" ? [v] : v);
  return {
    a: parse(c.a, charts), b: parse(c.b, charts),
    aspect: list(c.aspect), phase: list(c.phase),
    maxOrb: c.maxOrb ?? Infinity, absent: c.absent ?? false,
  };
}

const sameBinding = (x: Binding, y: Binding): boolean => {
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k]);
};

/** Each way a compiled clause fits an aspect, trying both orientations. */
function edgeBindings(q: Compiled, e: AspectEdge, binding: Binding): Binding[] {
  if (q.aspect && !q.aspect.includes(e.aspect)) return [];
  if (q.phase && (e.phase === null || !q.phase.includes(e.phase))) return [];
  if (e.orb > q.maxOrb) return [];
  const first = bind(q.a, e.chartA, e.a, binding);
  const one = first && bind(q.b, e.chartB, e.b, first);
  const second = bind(q.a, e.chartB, e.b, binding);
  const two = second && bind(q.b, e.chartA, e.a, second);
  const out: Binding[] = [];
  if (one) out.push(one);
  if (two && !(one && sameBinding(one, two))) out.push(two);
  return out;
}

/**
 * The aspects in a set that meet one clause.
 *
 * @example
 * ```ts
 * // applying transits to the natal Sun or Moon, within a degree
 * filterAspects(set, {
 *   a: "transit.*", b: ["natal.sun", "natal.moon"], phase: "applying", maxOrb: 1,
 * });
 * ```
 */
export function filterAspects(set: AspectSet, clause: AspectClause): AspectEdge[] {
  const q = compile(clause, set.charts);
  return set.aspects.filter((e) => edgeBindings(q, e, {}).length > 0);
}

/**
 * Every way a list of clauses can hold together in one set. A variable such as
 * `"?x"` stands for the same point in every clause, and different variables
 * stand for different points. Matches that use the same aspects are reported once.
 *
 * @param set The set to search.
 * @param clauses The conditions, all of which must hold.
 * @param limit Stop after this many matches.
 * @param maxSteps Throw after this many comparisons, so that a pattern whose
 *   clauses match almost anything cannot run for a very long time.
 * @example
 * ```ts
 * // a natal opposition that a transiting body squares from the middle
 * matchAspects(set, [
 *   { a: "natal.?a", b: "natal.?b", aspect: "opposition" },
 *   { a: "transit.?t", b: "natal.?a", aspect: "square" },
 *   { a: "transit.?t", b: "natal.?b", aspect: "square" },
 * ]);
 * ```
 */
export function matchAspects(
  set: AspectSet, clauses: AspectClause[], limit = Infinity, maxSteps = MATCH_STEPS,
): AspectPatternMatch[] {
  if (!clauses.length) throw new Error("match needs at least one clause");
  const compiled = clauses.map((c) => compile(c, set.charts));
  const wanted = compiled.filter((q) => !q.absent);
  const unwanted = compiled.filter((q) => q.absent);
  const edges = set.aspects;
  const out: AspectPatternMatch[] = [];
  const seen = new Set<string>();
  let steps = 0;
  const walk = (i: number, binding: Binding, used: number[]): void => {
    if (out.length >= limit) return;
    if (i === wanted.length) {
      const key = [...new Set(used)].sort((x, y) => x - y).join();
      if (seen.has(key)
        || unwanted.some((q) => edges.some((e) => edgeBindings(q, e, binding).length > 0))) return;
      seen.add(key);
      out.push({ bindings: binding, aspects: used.map((k) => edges[k]) });
      return;
    }
    steps += edges.length;
    if (steps > maxSteps) throw tooOpen();
    edges.forEach((e, k) => {
      for (const got of edgeBindings(wanted[i], e, binding)) walk(i + 1, got, [...used, k]);
    });
  };
  walk(0, {}, []);
  return out;
}

export interface AspectSearchHit {
  /** Position of the set in the collection. */
  index: number;
  id: string | null;
  matches: AspectPatternMatch[];
}

/** The sets in a collection where a pattern holds, with every match in each. */
export function searchAspectSets(sets: AspectSet[], clauses: AspectClause[]): AspectSearchHit[] {
  return sets
    .map((s, index) => ({ index, id: s.id, matches: matchAspects(s, clauses) }))
    .filter((h) => h.matches.length > 0);
}

// --------------------------------------------------------------- similarity
function pairKey(chartA: string, a: string, chartB: string, b: string): string {
  return [`${chartA}.${a}`, `${chartB}.${b}`].sort(byCode).join("|");
}

/** An aspect's identity without its orb, e.g. `"natal.moon|natal.sun|trine"`.
 *  The two points are sorted, so the order of the ends does not matter. */
export function aspectKey(e: Pick<AspectEdge, "chartA" | "a" | "chartB" | "b" | "aspect">): string {
  return `${pairKey(e.chartA, e.a, e.chartB, e.b)}|${e.aspect}`;
}

export interface AspectSimilarityOptions {
  /** Per-body multiplier. An aspect's weight is the product of its two ends. */
  weights?: Record<string, number>;
  /** Statistics from {@link aspectStats} over a comparison group. Each aspect is
   *  scaled by its rarity there, `ln((count + 1) / (sets + 1))`, so an aspect
   *  that every chart in the group shares counts for nothing. */
  background?: AspectStats;
  /** Also compare with `b`'s two charts exchanged and keep the better score.
   *  Use it for synastry, where which person is `"a"` is arbitrary. */
  eitherWay?: boolean;
}

export interface AspectSimilarity {
  /** `0` when nothing is shared, `1` when the sets are the same. */
  score: number;
  /** True when the exchanged comparison scored higher. The keys below then use
   *  the exchanged names. */
  swapped: boolean;
  /** Keys of the aspects in both sets. */
  shared: string[];
  onlyA: string[];
  onlyB: string[];
}

type Vector = Map<string, [strength: number, weight: number]>;

function rarityOf(bg?: AspectStats): ((key: string) => number) | null {
  if (!bg) return null;
  if (bg.groupBy !== "aspect") throw new Error('background must be aspectStats grouped by "aspect"');
  const sets = new Map(bg.rows.map((r) => [r.key, r.sets]));
  return (key) => Math.log((bg.count + 1) / ((sets.get(key) ?? 0) + 1));
}

function score(va: Vector, vb: Vector): number {
  let dot = 0, na = 0, nb = 0;
  for (const [key, [s, w]] of va) {
    na += w * s * s;
    const other = vb.get(key);
    if (other) dot += w * s * other[0];
  }
  for (const [s, w] of vb.values()) nb += w * s * s;
  if (na <= 0 || nb <= 0) return 0;
  return Math.min(1, dot / (Math.sqrt(na) * Math.sqrt(nb)));
}

/**
 * How alike two aspect sets are, and which aspects they share. The score is the
 * cosine similarity of the two lists of aspect strengths, so a tight aspect
 * counts for more than a wide one. Build both sets with the same options.
 *
 * Charts from the same years share the aspects between slow planets, which can
 * dominate the score. Pass `background` to discount them.
 */
export function aspectSimilarity(
  a: AspectSet, b: AspectSet, opts: AspectSimilarityOptions = {},
): AspectSimilarity {
  const rarity = rarityOf(opts.background);
  const vector = (set: AspectSet, rename: Record<string, string> = {}): Vector => {
    const out: Vector = new Map();
    for (const e of set.aspects) {
      const key = aspectKey({
        ...e, chartA: rename[e.chartA] ?? e.chartA, chartB: rename[e.chartB] ?? e.chartB,
      });
      const w = (opts.weights?.[e.a] ?? 1) * (opts.weights?.[e.b] ?? 1);
      out.set(key, [e.strength, rarity ? w * rarity(key) : w]);
    }
    return out;
  };
  const va = vector(a);
  let vb = vector(b);
  let best = score(va, vb);
  let swapped = false;
  if (opts.eitherWay) {
    if (b.charts.length !== 2) throw new Error("eitherWay needs a set of exactly two charts");
    const [x, y] = b.charts;
    const other = vector(b, { [x]: y, [y]: x });
    const s = score(va, other);
    if (s > best) [vb, best, swapped] = [other, s, true];
  }
  return {
    score: best, swapped,
    shared: [...va.keys()].filter((k) => vb.has(k)).sort(byCode),
    onlyA: [...va.keys()].filter((k) => !vb.has(k)).sort(byCode),
    onlyB: [...vb.keys()].filter((k) => !va.has(k)).sort(byCode),
  };
}

export interface RankAspectSetsOptions extends AspectSimilarityOptions {
  limit?: number;
  minScore?: number;
}

export interface RankedAspectSet extends AspectSimilarity {
  /** Position of the set in the collection. */
  index: number;
  id: string | null;
}

/** A collection ordered by similarity to `target`, best first. Ties keep
 *  collection order. */
export function rankAspectSets(
  target: AspectSet, sets: AspectSet[], opts: RankAspectSetsOptions = {},
): RankedAspectSet[] {
  return sets
    .map((s, index) => ({ index, id: s.id, ...aspectSimilarity(target, s, opts) }))
    .filter((r) => r.score >= (opts.minScore ?? -Infinity))
    .sort((x, y) => y.score - x.score || x.index - y.index)
    .slice(0, opts.limit ?? Infinity);
}

// --------------------------------------------------------------- aggregates
/** What a row of {@link aspectStats} counts: two points and the aspect, two
 *  points, the aspect alone, or one point. */
export type AspectGrouping = "aspect" | "pair" | "kind" | "point";

export interface AspectStatsRow {
  key: string;
  /** How many sets contain it. */
  sets: number;
  /** `sets` as a share of the collection. */
  frequency: number;
  /** How many times it occurs, counting repeats within a set. */
  total: number;
  meanOrb: number;
  meanStrength: number;
}

export interface AspectStats {
  /** Number of sets in the collection. */
  count: number;
  groupBy: AspectGrouping;
  /** Sorted by `sets`, then `total`, then key. */
  rows: AspectStatsRow[];
}

function groupKeys(e: AspectEdge, groupBy: AspectGrouping): string[] {
  switch (groupBy) {
    case "aspect": return [aspectKey(e)];
    case "pair": return [pairKey(e.chartA, e.a, e.chartB, e.b)];
    case "kind": return [e.aspect];
    case "point": return [`${e.chartA}.${e.a}`, `${e.chartB}.${e.b}`];
    default: throw new Error(`unknown grouping ${JSON.stringify(groupBy)}`);
  }
}

/** How often aspects occur in a collection, and how tight they are on average. */
export function aspectStats(sets: AspectSet[], groupBy: AspectGrouping = "aspect"): AspectStats {
  const acc = new Map<string, { sets: number; total: number; orb: number; strength: number; last: number }>();
  sets.forEach((s, i) => {
    for (const e of s.aspects) {
      for (const key of groupKeys(e, groupBy)) {
        let r = acc.get(key);
        if (!r) acc.set(key, r = { sets: 0, total: 0, orb: 0, strength: 0, last: -1 });
        if (r.last !== i) {
          r.sets++;
          r.last = i;
        }
        r.total++;
        r.orb += e.orb;
        r.strength += e.strength;
      }
    }
  });
  const rows = [...acc].map(([key, r]) => ({
    key, sets: r.sets, frequency: r.sets / sets.length, total: r.total,
    meanOrb: r.orb / r.total, meanStrength: r.strength / r.total,
  }));
  rows.sort((x, y) => y.sets - x.sets || y.total - x.total || byCode(x.key, y.key));
  return { count: sets.length, groupBy, rows };
}

export interface AspectCooccurrence {
  /** Key of the first aspect. See {@link aspectKey}. */
  a: string;
  b: string;
  /** How many sets contain both. */
  sets: number;
  /** How many would contain both if the two were independent. */
  expected: number;
  /** `sets / expected`. */
  lift: number;
}

/**
 * Which aspects occur together in a collection. Aspects that share a point are
 * not independent, and neither are those of slow bodies in charts from the same
 * years, so a high `lift` alone does not show a meaningful association.
 *
 * @param sets The collection.
 * @param minSets Leave out pairs found together in fewer sets than this.
 */
export function aspectCooccurrence(sets: AspectSet[], minSets = 2): AspectCooccurrence[] {
  const single = new Map<string, number>();
  const both = new Map<string, Map<string, number>>();
  for (const s of sets) {
    const keys = [...new Set(s.aspects.map(aspectKey))].sort(byCode);
    keys.forEach((k, i) => {
      single.set(k, (single.get(k) ?? 0) + 1);
      let row = both.get(k);
      if (!row) both.set(k, row = new Map());
      for (const m of keys.slice(i + 1)) row.set(m, (row.get(m) ?? 0) + 1);
    });
  }
  const rows: AspectCooccurrence[] = [];
  for (const [a, row] of both) {
    for (const [b, n] of row) {
      if (n < minSets) continue;
      const expected = (single.get(a)! * single.get(b)!) / sets.length;
      rows.push({ a, b, sets: n, expected, lift: n / expected });
    }
  }
  return rows.sort((x, y) =>
    y.sets - x.sets || y.lift - x.lift || byCode(x.a, y.a) || byCode(x.b, y.b));
}

// ---------------------------------------------------------------- over time
export interface AspectTimeOptions extends AspectPolicy {
  /** Name to chart, for charts that do not change, such as a natal chart. */
  fixed?: Record<string, AspectLayer>;
  /** Name of the sky at the time being tested. Defaults to `"transit"`. */
  moving?: string;
  /** Bodies of the moving sky, when they differ from `bodies`. Leaving out the
   *  Moon here keeps a search fast without dropping the natal Moon. */
  movingBodies?: string[];
  /** Defaults to the fixed charts' zodiac, or tropical without any. */
  zodiac?: Zodiac;
}

function timeLayers(opts: AspectTimeOptions) {
  const given = opts.fixed ?? {};
  const moving = opts.moving ?? "transit";
  if (Object.hasOwn(given, moving)) {
    throw new Error(`chart ${JSON.stringify(moving)} is both fixed and moving`);
  }
  const names = [...Object.keys(given), moving];
  checkNames(names);
  const zodiac = sharedZodiac(given, opts.zodiac) ?? "tropical";
  const sky = (opts.movingBodies ?? opts.bodies ?? ASPECTABLE).filter((b) => !isAngle(b));
  // The fixed charts reduced to their selected points.
  const fixed: Record<string, { bodies: Record<string, { lon: number }> }> = {};
  for (const [name, layer] of Object.entries(given)) {
    fixed[name] = { bodies: Object.fromEntries(
      layerPoints(layer, opts.bodies).map(([b, lon]) => [b, { lon }])) };
  }
  return { fixed, moving, names, zodiac, sky, crossOrb: opts.crossOrb ?? TRANSIT_ORB };
}

/**
 * The clauses of {@link matchAspects} as a {@link Predicate} for {@link when},
 * so a pattern can be searched over time and combined with {@link allOf} or
 * {@link inSign}. It holds exactly when `matchAspects` would find a match at
 * that instant under the same options. `phase` is not supported.
 *
 * Name the transiting bodies when you can. A pattern that could involve the
 * Moon has to be sampled much more finely.
 *
 * @example
 * ```ts
 * // when does one slow planet join a natal planet while another squares it?
 * when(engine, aspectPattern([
 *   { a: "transit.?x", b: "natal.?p", aspect: "conjunction" },
 *   { a: "transit.?y", b: "natal.?p", aspect: "square" },
 * ], { fixed: { natal }, bodies: ["jupiter", "saturn", "uranus"] }), start, end);
 * ```
 */
export function aspectPattern(clauses: AspectClause[], opts: AspectTimeOptions = {}): Predicate {
  if (!clauses.length) throw new Error("pattern needs at least one clause");
  const { fixed, moving, names, zodiac, sky, crossOrb } = timeLayers(opts);
  const allowed = pairTest(opts.pairs, names);
  const table = orbTable(opts);
  const points: Array<{ chart: string; body: string; lon: number | null }> = [
    ...Object.entries(fixed).flatMap(([chart, layer]) =>
      Object.entries(layer.bodies).map(([body, p]) => ({ chart, body, lon: p.lon }))),
    ...sky.map((body) => ({ chart: moving, body, lon: null })),
  ];
  const bindPair = (q: Compiled, i: number, j: number, binding: Binding): Binding | null => {
    const got = bind(q.a, points[i].chart, points[i].body, binding);
    return got && bind(q.b, points[j].chart, points[j].body, got);
  };
  const needed = new Set<number>();
  const compiled = clauses.map((c) => {
    const q = compile(c, names);
    if (q.phase) throw new Error("phase cannot be used in a time pattern");
    const candidates: Array<[number, number]> = [];
    points.forEach((p, i) => points.forEach((r, j) => {
      if (i !== j && allowed(p.chart, r.chart)
        && bindPair(q, i, j, {})) {
        candidates.push([i, j]);
        needed.add(i).add(j);
      }
    }));
    const limits = (cap: number): Array<[number, number]> => table
      .filter(([name]) => !q.aspect || q.aspect.includes(name))
      .map(([, angle, orb]) => [angle, Math.min(orb, cap, q.maxOrb)]);
    return { q, candidates, within: limits(Infinity), across: limits(crossOrb) };
  });
  type Clause = (typeof compiled)[number];
  const wanted = connectedFirst(compiled.filter((c) => !c.q.absent));
  const unwanted = compiled.filter((c) => c.q.absent);
  const live = [...needed].filter((k) => points[k].lon === null);

  const margins = (c: Clause, lons: number[]): Array<[number, number, number]> =>
    c.candidates.map(([i, j]): [number, number, number] => {
      const sep = separation(lons[i], lons[j]);
      let best = FLOOR;
      for (const [angle, orb] of points[i].chart === points[j].chart ? c.within : c.across) {
        best = Math.max(best, orb - Math.abs(sep - angle));
      }
      return [best, i, j];
    }).sort((x, y) => y[0] - x[0]);
  const possible = wanted.every((c) => c.candidates.length > 0);

  const predicate = ((engine: Engine, t: number): number => {
    if (!possible) return FLOOR;
    const lons = points.map((p) => p.lon ?? 0);
    for (const k of live) lons[k] = engine.longitude(points[k].body, t, { zodiac });
    const yes = wanted.map((c) => margins(c, lons));
    const no = unwanted.map((c) => margins(c, lons));
    let best = FLOOR;
    let steps = 0;
    // Branch and bound over the bindings: candidates are in descending order,
    // so a clause can stop at the first that cannot improve.
    const walk = (n: number, binding: Binding, cur: number): void => {
      if (n === wanted.length) {
        unwanted.forEach((c, k) => {
          const hit = no[k].find(([, i, j]) => bindPair(c.q, i, j, binding) !== null);
          if (hit) cur = Math.min(cur, -hit[0]);
        });
        best = Math.max(best, cur);
        return;
      }
      for (const [m, i, j] of yes[n]) {
        if (Math.min(cur, m) <= best) break;
        if (++steps > PATTERN_STEPS) throw tooOpen();
        const got = bindPair(wanted[n].q, i, j, binding);
        if (got) walk(n + 1, got, Math.min(cur, m));
      }
    };
    walk(0, {}, -FLOOR);
    return best;
  }) as Predicate;
  predicate.bodies = new Set(live.map((k) => points[k].body));
  predicate.usesWorldSpin = false;
  predicate.usesWorldSuns = false;
  return predicate;
}

export interface SimilarAspectsOptions extends AspectTimeOptions, AspectSimilarityOptions {
  /** First instant, UT Julian Day. */
  start: number;
  /** Last instant, UT Julian Day. */
  end: number;
  /** Days between samples. */
  step: number;
  limit?: number;
  /** Least number of days between results, so that one long match does not fill
   *  the list. Defaults to `0`. */
  minGap?: number;
}

/**
 * The instants in a date range whose aspects are most like a target's, best
 * first. Build `target` with the same chart names, bodies, and orbs. By default
 * only aspects that involve the moving sky are compared, because those within
 * the fixed charts never change.
 *
 * @example
 * ```ts
 * // when do transits to this chart next look like they did on `jd`?
 * const target = transitAspectSet(natal, skyLayer(engine, jd));
 * searchSimilarAspects(engine, target, {
 *   fixed: { natal }, start, end, step: 1, limit: 5, minGap: 30,
 * });
 * ```
 */
export function searchSimilarAspects(
  engine: Engine, target: AspectSet, opts: SimilarAspectsOptions,
): RankedMoment[] {
  const { fixed, moving, names, zodiac, sky, crossOrb } = timeLayers(opts);
  const pairs = opts.pairs ?? names.map((n): [string, string] => [n, moving]);
  const allowed = pairTest(pairs, names);
  const every = [...new Set([...Object.values(fixed).flatMap((l) => Object.keys(l.bodies)), ...sky])];
  const wanted = { ...target, aspects: target.aspects.filter((e) => allowed(e.chartA, e.chartB)) };
  const moments = rankMoments({ start: opts.start, end: opts.end, step: opts.step }, (jd) => {
    const bodies: AspectLayer["bodies"] = {};
    for (const b of sky) bodies[b] = { lon: engine.longitude(b, jd, { zodiac }) };
    const here = aspectSet({ ...fixed, [moving]: { bodies } }, {
      bodies: every, aspects: opts.aspects, orbs: opts.orbs, crossOrb, pairs,
    });
    return aspectSimilarity(wanted, here, opts).score;
  });
  const minGap = opts.minGap ?? 0;
  const out: RankedMoment[] = [];
  for (const m of moments) {
    if (out.length >= (opts.limit ?? Infinity)) break;
    if (out.every((o) => Math.abs(m.jd - o.jd) >= minGap)) out.push(m);
  }
  return out;
}
