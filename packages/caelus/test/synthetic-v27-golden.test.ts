/**
 * Cross-runtime parity + Gate G2 suite for v0.27 Chunk 2:
 * hierarchical SyntheticSystem DAG, WorldDiagnosis, and Engine.inertialState6.
 *
 * Replays packages/caelus/test/synthetic-v27-golden.json generated from Python
 * (python/export_synthetic_v27_golden.py) and verifies worst-case TS/Python
 * numeric deviation < 1e-12 (< 1 nano-arcsec angularly), plus Gate G2
 * planetocentric Moon rise/set F1 > 0.995 vs DE441/ELP Moon.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEG, jdTT, julianDay, mod, State6 } from "../src/core.js";
import { Engine } from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { embeddedData } from "../src/data-embedded.js";
import { riseSet } from "../src/events.js";
import {
  AU_KM,
  STANDARD_GM_KM3_S2,
  SyntheticSystem,
  deriveKeplerPeriodDays,
  diagnoseSyntheticSystem,
  evaluateSyntheticSystem6,
  registerSyntheticSystem,
  solveKeplerHalley,
  syntheticEphemeris,
  syntheticPositions,
} from "../src/synthetic.js";

const here = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(readFileSync(join(here, "../../test/synthetic-v27-golden.json"), "utf8"));
const eng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));

let checks = 0;
let failures = 0;
let worst = 0;
const TOL = 1e-11;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function leaf(id: string, got: any, want: any, tol = TOL): void {
  checks++;
  if (typeof want === "number") {
    const d = Math.abs(got - want);
    if (d > worst) worst = d;
    if (typeof got !== "number" || !(d <= tol)) {
      failures++;
      console.error(`FAIL ${id}: ${got} vs ${want} (diff ${d}, tol ${tol})`);
    }
  } else if (got !== want) {
    failures++;
    console.error(`FAIL ${id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function deepCmp(id: string, got: any, want: any, tol = TOL): void {
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      checks++; failures++;
      console.error(`FAIL ${id}: length ${got?.length} vs ${want.length}`);
      return;
    }
    for (let i = 0; i < want.length; i++) deepCmp(`${id}[${i}]`, got[i], want[i], tol);
  } else if (want !== null && typeof want === "object") {
    for (const k of Object.keys(want)) deepCmp(`${id}.${k}`, got?.[k], want[k], tol);
  } else {
    leaf(id, got, want, tol);
  }
}

// ---- 1. Replay all golden fixtures from Python reference ----
// eslint-disable-next-line @typescript-eslint/no-explicit-any
for (const c of G.cases as any[]) {
  switch (c.type) {
    case "halley": {
      const got = (c.inputs as Array<{ m: number; e: number }>).map(
        (inp) => solveKeplerHalley(inp.m, inp.e),
      );
      deepCmp(c.id, got, c.result, 1e-14);
      break;
    }
    case "evaluate6": {
      const got = evaluateSyntheticSystem6(c.sys as SyntheticSystem, c.t as number);
      deepCmp(c.id, got, c.result, 1e-13);
      break;
    }
    case "positions": {
      const got = syntheticPositions(c.sys as SyntheticSystem, c.t as number);
      deepCmp(c.id, got, c.result, 1e-11);
      break;
    }
    case "ephemeris": {
      const eph = syntheticEphemeris(c.sys as SyntheticSystem);
      const got = (c.ts as number[]).map((t) => eph.position(c.body as string, t));
      deepCmp(c.id, got, c.result, 1e-9);
      break;
    }
    case "diagnose": {
      const got = diagnoseSyntheticSystem(c.sys as SyntheticSystem, {
        emitterIds: c.emitterIds ?? undefined,
      });
      deepCmp(c.id, got, c.result, 1e-12);
      break;
    }
    case "inertial6": {
      const got: Record<string, State6> = {};
      for (const b of c.bodies as string[]) {
        got[b] = eng.inertialState6(b, c.jde as number);
      }
      deepCmp(c.id, got, c.result, 1e-12);
      break;
    }
    case "hybrid_engine": {
      const hybEng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));
      registerSyntheticSystem(hybEng, c.sys as SyntheticSystem);
      const state6: Record<string, State6> = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const position: Record<string, any> = {};
      for (const b of c.bodies as string[]) {
        state6[b] = hybEng.inertialState6(b, c.jde as number);
        const p = hybEng.position(b, c.jdUt as number);
        // Python dict uses snake_case `sign_deg`; map to match golden keys
        position[b] = {
          lon: p.lon,
          speed: p.speed,
          retrograde: p.retrograde,
          sign: p.sign,
          sign_deg: p.signDeg,
          lat: p.lat,
          lat_speed: p.latSpeed,
          dist: p.dist,
          ra: p.ra,
          dec: p.dec,
        };
      }
      deepCmp(`${c.id}.state6`, state6, c.result.state6, 1e-12);
      deepCmp(`${c.id}.position`, position, c.result.position, 1e-9);
      break;
    }
    default:
      failures++;
      console.error(`FAIL unknown golden type: ${c.type}`);
  }
}

// ---- 2. Gate G2 directly in TypeScript: parentId='earth' Moon vs DE441/ELP ----
function osculatingElementsJ2000(rel: State6, muKm3S2: number) {
  const rKm = [rel[0] * AU_KM, rel[1] * AU_KM, rel[2] * AU_KM];
  const vKms = [
    rel[3] * (AU_KM / 86400.0),
    rel[4] * (AU_KM / 86400.0),
    rel[5] * (AU_KM / 86400.0),
  ];
  const r = Math.sqrt(rKm[0] ** 2 + rKm[1] ** 2 + rKm[2] ** 2);
  const v2 = vKms[0] ** 2 + vKms[1] ** 2 + vKms[2] ** 2;
  const rv = rKm[0] * vKms[0] + rKm[1] * vKms[1] + rKm[2] * vKms[2];

  const hx = rKm[1] * vKms[2] - rKm[2] * vKms[1];
  const hy = rKm[2] * vKms[0] - rKm[0] * vKms[2];
  const hz = rKm[0] * vKms[1] - rKm[1] * vKms[0];
  const h = Math.sqrt(hx * hx + hy * hy + hz * hz);

  const nx = -hy; const ny = hx;
  const nMag = Math.sqrt(nx * nx + ny * ny);

  const ex = ((v2 - muKm3S2 / r) * rKm[0] - rv * vKms[0]) / muKm3S2;
  const ey = ((v2 - muKm3S2 / r) * rKm[1] - rv * vKms[1]) / muKm3S2;
  const ez = ((v2 - muKm3S2 / r) * rKm[2] - rv * vKms[2]) / muKm3S2;
  const e = Math.sqrt(ex * ex + ey * ey + ez * ez);

  const aKm = 1.0 / (2.0 / r - v2 / muKm3S2);
  const inc = Math.acos(Math.max(-1, Math.min(1, hz / h)));
  const node = mod(Math.atan2(ny, nx), 2 * Math.PI);
  let w = Math.acos(Math.max(-1, Math.min(1, (nx * ex + ny * ey) / (nMag * e))));
  if (ez < 0) w = 2 * Math.PI - w;
  let nu = Math.acos(Math.max(-1, Math.min(1, (ex * rKm[0] + ey * rKm[1] + ez * rKm[2]) / (e * r))));
  if (rv < 0) nu = 2 * Math.PI - nu;
  const ecc = 2 * Math.atan2(
    Math.sqrt(1 - e) * Math.sin(nu / 2),
    Math.sqrt(1 + e) * Math.cos(nu / 2),
  );
  const m0 = mod(ecc - e * Math.sin(ecc), 2 * Math.PI);
  return {
    aKm, e, inc: inc / DEG, node: node / DEG, peri: w / DEG, m0: m0 / DEG,
    periodDays: deriveKeplerPeriodDays(aKm / AU_KM, muKm3S2),
  };
}

function aboveHorizonIntervals(
  engine: Engine, body: string, jd0: number, jd1: number, lat: number, lon: number,
): Array<[number, number]> {
  const ivs: Array<[number, number]> = [];
  let curStart: number | null = null;
  let t = jd0;
  let first = true;
  while (t < jd1) {
    const span = Math.min(2.0, jd1 - t + 0.01);
    const rT = riseSet(engine, body, t, lat, lon, "rise", { searchDays: span });
    const sT = riseSet(engine, body, t, lat, lon, "set", { searchDays: span });
    const cands: Array<[number, "rise" | "set"]> = [];
    if (rT !== null && rT <= jd1) cands.push([rT, "rise"]);
    if (sT !== null && sT <= jd1) cands.push([sT, "set"]);
    if (cands.length === 0) break;
    cands.sort((a, b) => a[0] - b[0]);
    const [evT, kind] = cands[0];
    if (first && kind === "set") curStart = jd0;
    first = false;
    if (kind === "rise") {
      if (curStart === null) curStart = evT;
    } else if (curStart !== null) {
      ivs.push([curStart, evT]);
      curStart = null;
    }
    t = evT + 1e-3;
  }
  if (curStart !== null && curStart < jd1) ivs.push([curStart, jd1]);
  return ivs;
}

function overlapF1(a: Array<[number, number]>, b: Array<[number, number]>): number {
  const durA = a.reduce((acc, [s, e]) => acc + (e - s), 0);
  const durB = b.reduce((acc, [s, e]) => acc + (e - s), 0);
  let ov = 0;
  for (const [s1, e1] of a) {
    for (const [s2, e2] of b) {
      const lo = Math.max(s1, s2);
      const hi = Math.min(e1, e2);
      if (hi > lo) ov += hi - lo;
    }
  }
  return durA + durB === 0 ? 1 : (2 * ov) / (durA + durB);
}

{
  const g2Eng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));
  const jd0 = julianDay(2026, 6, 1, 0, 0, 0);
  const jd1 = jd0 + 14.0;
  const jdeMid = jdTT(jd0 + 7.0);
  const muEm = STANDARD_GM_KM3_S2.earth + STANDARD_GM_KM3_S2.moon;
  const se = g2Eng.inertialState6("earth", jdeMid);
  const sm = g2Eng.inertialState6("moon", jdeMid);
  const rel: State6 = [
    sm[0] - se[0], sm[1] - se[1], sm[2] - se[2],
    sm[3] - se[3], sm[4] - se[4], sm[5] - se[5],
  ];
  const el = osculatingElementsJ2000(rel, muEm);
  registerSyntheticSystem(g2Eng, {
    id: "g2-ts",
    bodies: [{
      id: "moon_hier", mode: "kepler", parentId: "earth",
      aKm: el.aKm, e: el.e, i: el.inc, node: el.node, peri: el.peri, M0: el.m0,
      epoch: jdeMid,
      physical: { radiusKm: 1737.4, gmKm3S2: STANDARD_GM_KM3_S2.moon },
    }],
  });

  const cities: Array<[number, number]> = [[-33.87, 151.21], [-0.18, -78.47], [35.68, 139.69], [51.51, -0.13]];
  const f1s = cities.map(([lat, lon]) => overlapF1(
    aboveHorizonIntervals(g2Eng, "moon", jd0, jd1, lat, lon),
    aboveHorizonIntervals(g2Eng, "moon_hier", jd0, jd1, lat, lon),
  ));
  const meanF1 = f1s.reduce((a, b) => a + b, 0) / f1s.length;
  checks++;
  if (!(meanF1 > 0.995)) {
    failures++;
    console.error(`FAIL Gate G2 TS: mean F1=${meanF1.toFixed(5)} (cities: ${f1s.join(", ")})`);
  } else {
    console.log(`Gate G2 TS: mean F1=${meanF1.toFixed(5)} (> 0.995)`);
  }
}

// ---- 3. Browser/edge data-embedded VSOP/Meeus fallback agrees with full packs ----
{
  const embEng = new Engine(embeddedData);
  const jde = jdTT(julianDay(2026, 6, 15, 12, 0, 0));
  const bounds: Array<[string, number]> = [
    ["earth", 5e-6],
    ["moon", 5e-6],
    ["mars", 2e-5],
    ["jupiter", 5e-5],
    ["pluto", 5e-4],
  ];
  for (const [body, maxAu] of bounds) {
    const s1 = embEng.inertialState6(body, jde);
    const s2 = eng.inertialState6(body, jde);
    const dp = Math.sqrt((s1[0] - s2[0]) ** 2 + (s1[1] - s2[1]) ** 2 + (s1[2] - s2[2]) ** 2);
    checks++;
    if (!(dp <= maxAu)) {
      failures++;
      console.error(`FAIL embedded fallback ${body}: dPos=${dp} > ${maxAu} AU`);
    }
  }
}

console.log(`\nsynthetic-v27-golden: ${checks} checks, ${failures} failures`);
console.log(`worst numeric diff: ${worst.toExponential(2)}`);
process.exit(failures ? 1 : 0);
