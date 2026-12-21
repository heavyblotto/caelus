/**
 * Cross-runtime parity for skyClimate() and its helpers.
 *
 * Replays packages/caelus/test/sky-climate-golden.json, exported from the
 * Python reference by python/export_sky_climate_golden.py, against the frozen
 * world inputs in packages/caelus/test/fixtures/sky-climate-worlds.json.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Engine } from "../src/chart.js";
import {
  discOverlapFraction,
  skyClimate,
  skyClimateWindowDays,
  sunEclipseFraction,
} from "../src/climate.js";
import { loadNodeData } from "../src/node-loader.js";
import type { SyntheticSystem } from "../src/synthetic.js";
import {
  MARS_SYNTHETIC_MOONS,
  MARS_WORLD_FRAME,
  type WorldFrame,
  resolveBodyEffectiveTempK,
  resolveBodyGmKm3S2,
} from "../src/world.js";

const here = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(readFileSync(join(here, "../../test/sky-climate-golden.json"), "utf8"));
const WORLDS: { id: string; world: WorldFrame; system: SyntheticSystem }[] = JSON.parse(
  readFileSync(join(here, "../../test/fixtures/sky-climate-worlds.json"), "utf8"),
);
const eng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));

let checks = 0;
let failures = 0;
let worstRel = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cmp(id: string, got: any, want: any, tol = 1e-9): void {
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      checks++; failures++;
      console.error(`FAIL ${id}: length ${got?.length} vs ${want.length}`);
      return;
    }
    for (let i = 0; i < want.length; i++) cmp(`${id}[${i}]`, got[i], want[i], tol);
  } else if (want !== null && typeof want === "object") {
    for (const k of Object.keys(want)) cmp(`${id}.${k}`, got?.[k], want[k], tol);
  } else if (typeof want === "number") {
    checks++;
    const rel = Math.abs(got - want) / Math.max(1.0, Math.abs(want));
    if (rel > worstRel) worstRel = rel;
    if (typeof got !== "number" || !(rel <= tol)) {
      failures++;
      console.error(`FAIL ${id}: ${got} vs ${want} (rel ${rel}, tol ${tol})`);
    }
  } else {
    checks++;
    if (got !== want) {
      failures++;
      console.error(`FAIL ${id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
    }
  }
}

function engineFor(ref: string): Engine {
  if (ref === "earth") return eng;
  if (ref === "mars") return eng.withWorld(MARS_WORLD_FRAME, MARS_SYNTHETIC_MOONS);
  const w = WORLDS.find((x) => x.id === ref);
  if (!w) throw new Error(`unknown worldRef ${ref}`);
  return eng.withWorld(w.world, w.system);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
for (const c of G.cases as any[]) {
  if (c.type === "overlap") {
    const got = (c.args as [number, number, number][]).map((a) => discOverlapFraction(...a));
    cmp(c.id, got, c.result, 1e-14);
    continue;
  }
  const e = engineFor(c.worldRef);
  cmp(c.id, skyClimate(e, c.lat, c.lon, c.opts), c.result);
  if (c.resolved) {
    const r = c.resolved;
    for (const b of Object.keys(r.tempK)) cmp(`${c.id}.tempK.${b}`, resolveBodyEffectiveTempK(e, b), r.tempK[b]);
    for (const b of Object.keys(r.gm)) cmp(`${c.id}.gm.${b}`, resolveBodyGmKm3S2(e, b), r.gm[b]);
    cmp(`${c.id}.windowFor7d`, skyClimateWindowDays(e, 7.0), r.windowFor7d);
    cmp(`${c.id}.windowFor40d`, skyClimateWindowDays(e, 40.0), r.windowFor40d);
    for (const s of Object.keys(r.eclipse)) {
      const got = (r.eclipseTs as number[]).map((t) =>
        sunEclipseFraction(e, s, t, c.lat, c.lon, c.opts.elevationM ?? 0.0));
      cmp(`${c.id}.eclipse.${s}`, got, r.eclipse[s]);
    }
  }
}

// Option validation mirrors the reference's ValueError cases.
const bad: [string, () => unknown][] = [
  ["bins 0", () => skyClimate(eng, 0, 0, { bins: 0 })],
  ["bins 2.5", () => skyClimate(eng, 0, 0, { bins: 2.5 })],
  ["samplesPerDay 0", () => skyClimate(eng, 0, 0, { samplesPerDay: 0 })],
  ["spanDays 0", () => skyClimate(eng, 0, 0, { spanDays: 0 })],
  ["spanDays NaN", () => skyClimate(eng, 0, 0, { spanDays: NaN })],
  ["windowDays -1", () => skyClimate(eng, 0, 0, { windowDays: -1 })],
];
for (const [name, fn] of bad) {
  checks++;
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = err instanceof RangeError;
  }
  if (!threw) {
    failures++;
    console.error(`FAIL expected RangeError for ${name}`);
  }
}

console.log(`\nsky-climate: ${checks} checks, ${failures} failures`);
console.log(`worst relative TS/Python diff: ${worstRel.toExponential(2)}`);
process.exit(failures ? 1 : 0);
