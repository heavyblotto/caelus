/**
 * Cross-runtime parity and physics verification for sun-by-sun binary stellar
 * eclipses in skyClimate() and sunEclipseFraction().
 *
 * Replays packages/caelus/test/binary-eclipse-climate-golden.json (exported by
 * python/export_binary_eclipse_climate_golden.py) for coplanar and
 * observed-inclination Kepler-16b (Doyle 2011) and Kepler-47c (Orosz 2019),
 * enforcing TS <-> Python parity to <= 1e-12.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Engine } from "../src/chart.js";
import { skyClimate, sunEclipseFraction, type SkyClimateOptions } from "../src/climate.js";
import { loadNodeData } from "../src/node-loader.js";
import type { SyntheticSystem } from "../src/synthetic.js";
import type { WorldFrame } from "../src/world.js";

const here = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(
  readFileSync(join(here, "../../test/binary-eclipse-climate-golden.json"), "utf8"),
) as {
  worlds: Record<string, { world: WorldFrame; system: SyntheticSystem }>;
  probes: {
    id: string;
    worldRef: string;
    t: number;
    lat: number;
    lon: number;
    elevationM: number;
    fractions: Record<string, number>;
  }[];
  climates: {
    id: string;
    worldRef: string;
    lat: number;
    lon: number;
    opts: SkyClimateOptions;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    result: any;
  }[];
};

const base = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));
const engines = new Map<string, Engine>();
for (const [id, spec] of Object.entries(G.worlds)) {
  engines.set(id, base.withWorld(spec.world, spec.system));
}

const PARITY_TOL = 1e-12;
let checks = 0;
let failures = 0;
let worstRel = 0;

function ok(label: string, cond: boolean, detail = ""): void {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${label}${detail ? `: ${detail}` : ""}`);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cmp(id: string, got: any, want: any, tol = PARITY_TOL): void {
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      checks++;
      failures++;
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

// 1. Direct sunEclipseFraction probes (<= 1e-12 TS/Python parity)
const probeResults = new Map<string, Record<string, number>>();
for (const p of G.probes) {
  const e = engines.get(p.worldRef);
  if (!e) throw new Error(`unknown worldRef ${p.worldRef}`);
  const got: Record<string, number> = {};
  for (const s of Object.keys(p.fractions)) {
    got[s] = sunEclipseFraction(e, s, p.t, p.lat, p.lon, p.elevationM);
  }
  cmp(`probe.${p.id}`, got, p.fractions);
  probeResults.set(p.id, got);
}

// Direct physics checks on Kepler-16b & Kepler-47c eclipse peaks
const k16P3 = probeResults.get("k16_prim3_peak")!;
ok(
  "Kepler-16b primary peak covers ~27.37% of Star A",
  k16P3.kepler_16a >= 0.25 && k16P3.kepler_16a <= 0.28,
  String(k16P3.kepler_16a),
);
ok("Kepler-16b primary peak: nearer Star B uneclipsed", k16P3.kepler_16b_star === 0.0);

const k16S1 = probeResults.get("k16_sec1_peak")!;
ok("Kepler-16b secondary peak: nearer Star A uneclipsed", k16S1.kepler_16a === 0.0);
ok("Kepler-16b secondary peak: Star B totally occulted", k16S1.kepler_16b_star === 1.0);

const k47P1 = probeResults.get("k47c_prim1_peak")!;
ok(
  "Kepler-47c primary peak covers ~15.54% of Star A",
  k47P1.kepler_47a >= 0.14 && k47P1.kepler_47a <= 0.17,
  String(k47P1.kepler_47a),
);
ok("Kepler-47c primary peak: nearer Star B uneclipsed", k47P1.kepler_47b_star === 0.0);

const k47S1 = probeResults.get("k47c_sec1_peak")!;
ok("Kepler-47c secondary peak: nearer Star A uneclipsed", k47S1.kepler_47a === 0.0);
ok("Kepler-47c secondary peak: Star B totally occulted", k47S1.kepler_47b_star === 1.0);

for (const pid of ["k16_quadrature", "k16_non_eclipsing_prim3", "k16_non_eclipsing_sec1", "k47c_quadrature"]) {
  const rec = probeResults.get(pid)!;
  for (const [sid, val] of Object.entries(rec)) {
    ok(`${pid}.${sid} === 0`, val === 0.0, String(val));
  }
}

// 2. Full skyClimate() parity cases (<= 1e-12 TS/Python parity)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const climateResults = new Map<string, any>();
for (const c of G.climates) {
  const e = engines.get(c.worldRef);
  if (!e) throw new Error(`unknown worldRef ${c.worldRef}`);
  const got = skyClimate(e, c.lat, c.lon, c.opts);
  cmp(`climate.${c.id}`, got, c.result);
  climateResults.set(c.id, got);
}

const c16Full = climateResults.get("kepler_16b_coplanar_full_orbit").eclipse;
ok(
  "Kepler-16b coplanar full-orbit lossFraction ~ 0.078%",
  c16Full.lossFraction > 0.0004 && c16Full.lossFraction < 0.0015,
  String(c16Full.lossFraction),
);
ok(
  "Kepler-16b coplanar full-orbit litTimeFraction > 0",
  c16Full.litTimeFraction > 0.002 && c16Full.litTimeFraction < 0.02,
  String(c16Full.litTimeFraction),
);
ok(
  "Kepler-16b coplanar full-orbit maxFraction > 0.25",
  c16Full.maxFraction > 0.25,
  String(c16Full.maxFraction),
);

const c16Def = climateResults.get("kepler_16b_coplanar_default").eclipse;
ok(
  "Kepler-16b coplanar default skyClimate reports non-zero mutual eclipse",
  c16Def.lossFraction > 0.0 && c16Def.litTimeFraction > 0.0 && c16Def.maxFraction > 0.2,
  JSON.stringify(c16Def),
);

const c16Obs = climateResults.get("kepler_16b_observed_incl_full_orbit").eclipse;
ok(
  "Kepler-16b observed inclination retains mutual eclipse loss",
  c16Obs.lossFraction > 0.0003 && c16Obs.lossFraction < 0.0015 && c16Obs.litTimeFraction > 0.0,
  JSON.stringify(c16Obs),
);

const c16None = climateResults.get("kepler_16b_non_eclipsing").eclipse;
ok(
  "Kepler-16b high-inclination control has zero eclipse loss",
  c16None.lossFraction === 0.0 && c16None.litTimeFraction === 0.0 && c16None.maxFraction === 0.0,
  JSON.stringify(c16None),
);

const c47Def = climateResults.get("kepler_47c_coplanar_default").eclipse;
ok(
  "Kepler-47c coplanar default lossFraction ~ 0.252%",
  c47Def.lossFraction > 0.0018 && c47Def.lossFraction < 0.0032,
  String(c47Def.lossFraction),
);
ok(
  "Kepler-47c coplanar default litTimeFraction ~ 4%",
  c47Def.litTimeFraction > 0.03 && c47Def.litTimeFraction < 0.06,
  String(c47Def.litTimeFraction),
);
ok(
  "Kepler-47c coplanar default maxFraction === 1.0",
  c47Def.maxFraction === 1.0,
  String(c47Def.maxFraction),
);

const c47Obs = climateResults.get("kepler_47c_observed_incl_default").eclipse;
ok(
  "Kepler-47c observed inclination retains ~0.24% eclipse loss",
  c47Obs.lossFraction > 0.0015 && c47Obs.lossFraction < 0.0032 && c47Obs.litTimeFraction > 0.02,
  JSON.stringify(c47Obs),
);

console.log(`\nbinary-eclipse-climate: ${checks} checks, ${failures} failures`);
console.log(`worst relative TS/Python diff: ${worstRel.toExponential(2)}`);
process.exit(failures ? 1 : 0);
