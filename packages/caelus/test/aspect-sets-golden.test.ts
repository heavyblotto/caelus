/**
 * Aspect-set golden: the TS port must reproduce the Python reference on the same
 * specs (aspect-sets-golden.json). Numbers compared with tolerance; structure
 * and order exact.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay } from "../src/core.js";
import { Engine, type Chart } from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { when } from "../src/query.js";
import {
  aspectCooccurrence, aspectPattern, aspectSimilarity, aspectStats, filterAspects,
  matchAspects, natalAspectSet, rankAspectSets, searchAspectSets, searchSimilarAspects,
  skyLayer, synastryAspectSet, transitAspectSet, type AspectSet,
} from "../src/aspect-sets.js";

const here = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(readFileSync(join(here, "../../test/aspect-sets-golden.json"), "utf8"));
const eng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));

const jd = (d: number[]) => julianDay(d[0], d[1], d[2], d[3] ?? 0, d[4] ?? 0, 0);
const charts: Record<string, Chart> = {};
for (const [name, [d, lat, lon]] of Object.entries(G.charts as Record<string, [number[], number, number]>)) {
  charts[name] = eng.chart(d[0], d[1], d[2], d[3], d[4], 0, lat, lon);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function build(s: any): AspectSet {
  const cs = s.charts.map((n: string) => charts[n]);
  const opts = { ...s.opts, id: s.charts.join("+") };
  if (s.kind === "natal") return natalAspectSet(cs[0], opts);
  if (s.kind === "transit") return transitAspectSet(cs[0], skyLayer(eng, jd(s.jd)), opts);
  return synastryAspectSet(cs[0], cs[1], opts);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function compute(c: any): unknown {
  const fixed = Object.fromEntries(
    Object.entries((c.fixed ?? {}) as Record<string, string>).map(([k, n]) => [k, charts[n]]));
  switch (c.type) {
    case "set": return build(c.set);
    case "filter": return filterAspects(build(c.set), c.clause);
    case "match": return matchAspects(build(c.set), c.clauses, c.limit);
    case "search": return searchAspectSets(c.sets.map(build), c.clauses);
    case "similar": return aspectSimilarity(build(c.a), build(c.b), c.opts);
    case "rank": {
      const sets: AspectSet[] = c.sets.map(build);
      return rankAspectSets(build(c.target), sets, {
        limit: c.limit, background: c.background ? aspectStats(sets) : undefined,
      });
    }
    case "stats": return aspectStats(c.sets.map(build), c.groupBy);
    case "cooccurrence": return aspectCooccurrence(c.sets.map(build));
    case "when":
      return when(eng, aspectPattern(c.clauses, { fixed, ...c.opts }), jd(c.start), jd(c.end));
    case "similarDates":
      return searchSimilarAspects(eng, build(c.target), {
        fixed, start: jd(c.start), end: jd(c.end), step: c.step, limit: c.limit, minGap: c.minGap, ...c.opts,
      });
    default: throw new Error(`unknown case type ${c.type}`);
  }
}

let checks = 0;
let failures = 0;
let worst = 0;

function cmp(id: string, got: unknown, want: unknown, tol: number): void {
  if (want !== null && typeof want === "object") {
    const g = (got ?? {}) as Record<string, unknown>;
    const w = want as Record<string, unknown>;
    checks++;
    if (Object.keys(g).sort().join() !== Object.keys(w).sort().join()) {
      failures++;
      console.error(`FAIL ${id}: keys ${Object.keys(g)} vs ${Object.keys(w)}`);
      return;
    }
    for (const k of Object.keys(w)) cmp(`${id}.${k}`, g[k], w[k], tol);
    return;
  }
  checks++;
  let ok = got === want;
  if (typeof want === "number" && typeof got === "number") {
    const d = Math.abs(got - want);
    worst = Math.max(worst, d);
    ok = d <= tol;
  }
  if (!ok) {
    failures++;
    console.error(`FAIL ${id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
  }
}

for (const c of G.cases) {
  // Interval edges are found by root polishing, so they carry its tolerance (days).
  cmp(c.id, compute(c.spec), c.result, c.spec.type === "when" ? 1e-6 : 1e-9);
}

console.log(`\n${checks} checks, ${failures} failures`);
console.log(`worst numeric diff: ${worst.toExponential(2)}`);
process.exit(failures ? 1 : 0);
