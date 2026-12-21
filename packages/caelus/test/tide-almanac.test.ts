/**
 * Cross-runtime parity & physics verification for equilibriumTide(),
 * tideSeries(), and worldAlmanac().
 *
 * Replays packages/caelus/test/tide-almanac-golden.json, exported from the
 * Python reference by python/export_tide_almanac_golden.py, and directly
 * checks physical invariants (Earth Moon-only peak-to-trough ~0.535 m,
 * Moon+Sun spring/neap ratio ~2.6-2.8x, arXiv:physics/0701301 two-moon
 * three-high-tide world, eclipse detection, and option validation).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { worldAlmanac } from "../src/almanac.js";
import { Engine } from "../src/chart.js";
import { J2000, julianDay } from "../src/core.js";
import { loadNodeData } from "../src/node-loader.js";
import type { SyntheticSystem } from "../src/synthetic.js";
import { equilibriumTide, tideSeries } from "../src/tide.js";
import {
  LUNA_VACUUM_FRAME,
  MARS_SYNTHETIC_MOONS,
  MARS_WORLD_FRAME,
  validateWorldFrame,
  type WorldFrame,
} from "../src/world.js";

const here = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(readFileSync(join(here, "../../test/tide-almanac-golden.json"), "utf8"));
const DEMO_WORLDS: { id: string; world: WorldFrame; system: SyntheticSystem }[] = JSON.parse(
  readFileSync(join(here, "../../test/fixtures/sky-climate-worlds.json"), "utf8"),
);
const CUSTOM_WORLDS: Record<string, { world: WorldFrame; system: SyntheticSystem }> = G.customWorlds;
const eng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));

let checks = 0;
let failures = 0;
let worstTideRelDiff = 0;
let worstTimeDiffDays = 0;
let worstGeneralRelDiff = 0;

function ok(label: string, cond: boolean, detail = ""): void {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${label} ${detail}`);
  }
}

function near(label: string, got: number, want: number, tol: number): void {
  ok(label, Math.abs(got - want) <= tol, `got ${got}, want ${want} +/- ${tol}`);
}

const TIME_KEYS = new Set(["t", "startT", "endT", "peakT", "tStart", "tEnd", "tMid", "rise", "set"]);
const TIDE_REL_KEYS = new Set(["relative", "minRelative", "maxRelative", "rangeRelative"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cmp(id: string, got: any, want: any, key = ""): void {
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      checks++; failures++;
      console.error(`FAIL ${id}: length ${got?.length} vs ${want.length}`);
      return;
    }
    const itemKey = key === "rises" || key === "sets" ? "t" : key;
    for (let i = 0; i < want.length; i++) cmp(`${id}[${i}]`, got[i], want[i], itemKey);
  } else if (want !== null && typeof want === "object") {
    for (const k of Object.keys(want)) cmp(`${id}.${k}`, got?.[k], want[k], k);
  } else if (typeof want === "number") {
    checks++;
    if (typeof got !== "number" || !Number.isFinite(got)) {
      failures++;
      console.error(`FAIL ${id}: non-finite ${got} vs ${want}`);
      return;
    }
    const absDiff = Math.abs(got - want);
    if (TIME_KEYS.has(key)) {
      if (absDiff > worstTimeDiffDays) worstTimeDiffDays = absDiff;
      if (!(absDiff <= 1e-6)) {
        failures++;
        console.error(`FAIL ${id}: time diff ${absDiff} days (got ${got} vs ${want})`);
      }
    } else if (TIDE_REL_KEYS.has(key)) {
      if (absDiff > worstTideRelDiff) worstTideRelDiff = absDiff;
      const tol = 1e-9 * Math.max(1.0, Math.abs(want));
      if (!(absDiff <= tol)) {
        failures++;
        console.error(`FAIL ${id}: tide diff ${absDiff} (got ${got} vs ${want}, tol ${tol})`);
      }
    } else if (key === "durationMinutes") {
      // 1e-6 days = 1.44e-3 minutes
      if (!(absDiff <= 1.5e-3)) {
        failures++;
        console.error(`FAIL ${id}: durationMinutes diff ${absDiff} (got ${got} vs ${want})`);
      }
    } else {
      const rel = absDiff / Math.max(1.0, Math.abs(want));
      if (rel > worstGeneralRelDiff) worstGeneralRelDiff = rel;
      const tol = key === "maxFraction" || key === "daylightFraction" || key === "aboveHorizonFraction"
        ? 1e-6
        : 1e-9;
      if (!(rel <= tol)) {
        failures++;
        console.error(`FAIL ${id}: ${got} vs ${want} (rel ${rel}, tol ${tol})`);
      }
    }
  } else {
    checks++;
    if (got !== want) {
      failures++;
      console.error(`FAIL ${id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
    }
  }
}

const MARS_MOONS_WORLD: WorldFrame = {
  ...MARS_WORLD_FRAME,
  emitters: {
    ...MARS_WORLD_FRAME.emitters,
    moons: ["phobos", "deimos"],
  },
};

function engineFor(ref: string): Engine {
  if (ref === "earth") return eng;
  if (ref === "mars_moons") return eng.withWorld(MARS_MOONS_WORLD, MARS_SYNTHETIC_MOONS);
  if (ref === "luna") return eng.withWorld(LUNA_VACUUM_FRAME);
  if (CUSTOM_WORLDS[ref]) {
    const cw = CUSTOM_WORLDS[ref];
    return eng.withWorld(cw.world, cw.system);
  }
  const dw = DEMO_WORLDS.find((x) => x.id === ref);
  if (!dw) throw new Error(`unknown worldRef ${ref}`);
  return eng.withWorld(dw.world, dw.system);
}

// ---- 1. Golden parity replay across all Python reference cases
// eslint-disable-next-line @typescript-eslint/no-explicit-any
for (const c of G.cases as any[]) {
  const e = engineFor(c.worldRef);
  if (c.type === "equilibriumTide") {
    cmp(c.id, equilibriumTide(e, c.t, c.lat, c.lon, c.opts), c.result);
  } else if (c.type === "tideSeries") {
    cmp(c.id, tideSeries(e, c.lat, c.lon, c.startT, c.endT, c.opts), c.result);
  } else if (c.type === "worldAlmanac") {
    cmp(c.id, worldAlmanac(e, c.lat, c.lon, c.startT, c.endT, c.opts), c.result);
  } else {
    throw new Error(`unknown case type ${c.type}`);
  }
}

// ---- 2. Direct TypeScript physics checks
// 2a. Earth Moon-only sublunar ~0.357 m and peak-to-trough ~0.535 m
const eRef = engineFor("terra_ref");
const sub = equilibriumTide(eRef, J2000, 0.0, 0.0);
const quad = equilibriumTide(eRef, J2000, 0.0, 90.0);
near("TS analytic sublunar relative === 1.0", sub.relative, 1.0, 1e-12);
near("TS analytic quadrature relative === -0.5", quad.relative, -0.5, 1e-12);
near("TS analytic sublunar heightM ~ 0.358 m", sub.heightM!, 0.358377, 1e-3);
near("TS analytic peak-to-trough ~ 0.538 m", sub.heightM! - quad.heightM!, 0.537566, 1e-3);

const tsEarthMoon = tideSeries(eng, 0.0, 0.0, J2000 + 353.0, J2000 + 354.05, { bodies: ["moon"] });
near("TS real Earth Moon-only peak-to-trough ~ 0.535 m", tsEarthMoon.rangeM!, 0.535, 0.015);

// 2b. Earth Moon+Sun spring/neap amplitude ratio (~2.6-2.8x)
const tsSpring = tideSeries(eng, 0.0, 0.0, 2451580.04 - 0.52, 2451580.04 + 0.52);
const tsNeap = tideSeries(eng, 0.0, 0.0, 2451571.83 - 0.52, 2451571.83 + 0.52);
const springNeapRatio = tsSpring.rangeM! / tsNeap.rangeM!;
ok(`TS Earth spring/neap ratio in 2.55..2.85 (${springNeapRatio.toFixed(3)})`,
  springNeapRatio >= 2.55 && springNeapRatio <= 2.85);

// 2c. Published two-moon three-high-tide phenomenon (arXiv:physics/0701301)
const twoMoonDef = CUSTOM_WORLDS.pelagia_two_moons;
const diag2m = validateWorldFrame(twoMoonDef.world, { system: twoMoonDef.system });
ok("TS two-moon world valid with zero issues", diag2m.valid && diag2m.issues.length === 0);
const e2m = engineFor("pelagia_two_moons");
const ts2m = tideSeries(e2m, 0.0, 0.0, J2000, J2000 + 1.0, { bodies: ["luna_inner", "luna_outer"] });
const highs2m = ts2m.extrema.filter((x) => x.kind === "high");
const lows2m = ts2m.extrema.filter((x) => x.kind === "low");
ok("TS two-moon: 3 distinct high tides in 1 rotation", highs2m.length === 3, `got ${highs2m.length}`);
ok("TS two-moon: 3 distinct low tides in 1 rotation", lows2m.length === 3, `got ${lows2m.length}`);

// 2d. Unknown observer GM returns null heightM / rangeM
const eUgm = engineFor("mist_world");
const eqUgm = equilibriumTide(eUgm, J2000, 0.0, 0.0);
ok("TS unknown GM: heightM is null", eqUgm.heightM === null && eqUgm.bodies[0].heightM === null);
const tsUgm = tideSeries(eUgm, 0.0, 0.0, J2000, J2000 + 1.0);
ok("TS unknown GM: rangeM is null", tsUgm.rangeM === null);

// 2e. Earth 2024-04-08 total solar eclipse via worldAlmanac
const tEcl = julianDay(2024, 4, 8, 0, 0, 0);
const almEcl = worldAlmanac(eng, 23.2494, -106.4111, tEcl, tEcl + 2.0);
ok("TS almanac 2024-04-08: 2 days & 1 total eclipse",
  almEcl.days.length === 2 && almEcl.eclipses.length === 1 && almEcl.eclipses[0].maxFraction > 0.9999);

// ---- 3. Option validation mirrors Python ValueError cases
const bad: Array<[string, () => unknown]> = [
  ["eq lat 95", () => equilibriumTide(eng, J2000, 95, 0)],
  ["eq NaN t", () => equilibriumTide(eng, NaN, 0, 0)],
  ["series end < start", () => tideSeries(eng, 0, 0, J2000 + 1, J2000)],
  ["series stepDays 0", () => tideSeries(eng, 0, 0, J2000, J2000 + 1, { stepDays: 0 })],
  ["series samplesPerDay -4", () => tideSeries(eng, 0, 0, J2000, J2000 + 1, { samplesPerDay: -4 })],
  ["almanac end <= start", () => worldAlmanac(eng, 0, 0, J2000, J2000)],
  ["almanac lat -91", () => worldAlmanac(eng, -91, 0, J2000, J2000 + 1)],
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

console.log(`\ntide-almanac: ${checks} checks, ${failures} failures`);
console.log(`worst tide relative diff: ${worstTideRelDiff.toExponential(2)}`);
console.log(`worst extrema/eclipse/event time diff (days): ${worstTimeDiffDays.toExponential(2)}`);
console.log(`worst general relative diff: ${worstGeneralRelDiff.toExponential(2)}`);
process.exit(failures ? 1 : 0);
