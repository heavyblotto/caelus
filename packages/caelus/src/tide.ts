/**
 * Time-resolved Newtonian quadrupole equilibrium tides.
 *
 * Computes instantaneous summed equilibrium tidal potential and height across
 * gravitating suns, moons, or custom bodies at any surface site on
 * `engine.world` (Earth or synthetic WorldFrame), and detects refined local
 * high/low tide extrema via bracketed Brent minimization.
 *
 * Gravity does not refract: zenith angles are computed geometrically from the
 * observer's outward surface normal and center-to-center body vectors in the
 * ecliptic J2000 inertial frame.
 *
 * Mirror of python/astroengine/tide.py.
 */
import {
  DEG,
  eclDateToEclJ2000,
  jdTT,
  mod,
  nutation,
  trueObliquity,
} from "./core.js";
import type { Engine } from "./chart.js";
import { EARTH_MOON_TIDE_S2 } from "./climate.js";
import { gast } from "./houses.js";
import { AU_KM } from "./synthetic.js";
import {
  isEarthBuiltinWorld,
  resolveBodyGmKm3S2,
  resolveBodyPeriodDays,
  worldRotationPeriodDays,
  worldSurfaceFrameEcl,
  worldSynodicDayDays,
  worldTimeToJde,
} from "./world.js";

const TWO_PI = 2.0 * Math.PI;
const CGOLD = 0.3819660112501051; // (3 - sqrt(5)) / 2

/** Options for {@link equilibriumTide}. */
export interface EquilibriumTideOptions {
  /** Custom list of gravitating body ids. Defaults to all gravitating suns and moons in `engine.world.emitters`. */
  readonly bodies?: readonly string[];
  /** Signed observer elevation above datum in meters. Defaults to `0`. */
  readonly elevationM?: number;
}

/** One perturbing body's instantaneous quadrupole equilibrium tide contribution. */
export interface EquilibriumTideBody {
  readonly id: string;
  /** Instantaneous tidal potential relative to sublunar Moon at Earth (`+1.0` at sublunar 384,400 km, `-0.5` at 90 deg zenith). */
  readonly relative: number;
  /** Equilibrium water height in meters, or `null` if observer body GM is unknown. */
  readonly heightM: number | null;
  /** Geocentric zenith angle (deg, `0..180`) from the site's outward surface normal. */
  readonly zenithDeg: number;
  /** Center-to-center distance from observer body to perturbing body (km). */
  readonly distanceKm: number;
}

/** Instantaneous summed quadrupole equilibrium tide at a surface site. */
export interface EquilibriumTide {
  readonly worldId: string;
  readonly t: number;
  readonly lat: number;
  readonly lonEast: number;
  /** Summed relative tidal potential across all gravitating bodies. */
  readonly relative: number;
  /** Summed equilibrium water height in meters, or `null` if observer body GM is unknown. */
  readonly heightM: number | null;
  readonly bodies: readonly EquilibriumTideBody[];
}

/** One sampled point in a {@link TideSeries}. */
export interface TideSample {
  readonly t: number;
  readonly relative: number;
  readonly heightM: number | null;
}

/** Classification of a local tidal extremum. */
export type TideExtremumKind = "high" | "low";

/** A refined local high or low tide extremum from {@link tideSeries}. */
export interface TideExtremum {
  readonly t: number;
  readonly kind: TideExtremumKind;
  readonly relative: number;
  readonly heightM: number | null;
}

/** Options for {@link tideSeries}. */
export interface TideSeriesOptions {
  /** Custom list of gravitating body ids. Defaults to all gravitating suns and moons in `engine.world.emitters`. */
  readonly bodies?: readonly string[];
  /** Signed observer elevation above datum in meters. Defaults to `0`. */
  readonly elevationM?: number;
  /** Explicit sampling step in days. Overrides `samplesPerDay` and the automatic Nyquist-safe step. */
  readonly stepDays?: number;
  /** Target samples per local solar day (used when `stepDays` is omitted). */
  readonly samplesPerDay?: number;
}

/** Time-resolved equilibrium tide series with refined high/low extrema. */
export interface TideSeries {
  readonly worldId: string;
  readonly lat: number;
  readonly lonEast: number;
  readonly startT: number;
  readonly endT: number;
  readonly bodies: readonly string[];
  readonly samples: readonly TideSample[];
  readonly extrema: readonly TideExtremum[];
  readonly minRelative: number;
  readonly maxRelative: number;
  readonly rangeRelative: number;
  readonly rangeM: number | null;
}

function clamp1(x: number): number {
  if (x > 1.0) return 1.0;
  if (x < -1.0) return -1.0;
  return x;
}

function resolveTideBodies(
  engine: Engine,
  bodies?: readonly string[],
): Array<[string, number]> {
  const w = engine.world;
  const obsBody = w.observerBodyId;
  const raw = bodies !== undefined
    ? [...bodies]
    : [...(w.emitters?.suns ?? []), ...(w.emitters?.moons ?? [])];
  const out: Array<[string, number]> = [];
  const seen = new Set<string>();
  for (const bid of raw) {
    if (bid === obsBody || seen.has(bid)) continue;
    const gm = resolveBodyGmKm3S2(engine, bid);
    if (gm !== null && gm > 0.0) {
      seen.add(bid);
      out.push([bid, gm]);
    }
  }
  return out;
}

function observerHeightScaleM(engine: Engine): number | null {
  const w = engine.world;
  const gmObs = resolveBodyGmKm3S2(engine, w.observerBodyId);
  if (gmObs === null || !(gmObs > 0.0)) return null;
  const rEqKm = w.ellipsoid.equatorialRadiusKm;
  if (!(Number.isFinite(rEqKm) && rEqKm > 0.0)) return null;
  const r2 = rEqKm * rEqKm;
  const r4 = r2 * r2;
  return 1000.0 * (r4 / gmObs) * EARTH_MOON_TIDE_S2;
}

function surfaceNormalEclJ2000(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM = 0.0,
): [number, [number, number, number]] {
  const w = engine.world;
  let jde: number;
  let up: [number, number, number];
  if (isEarthBuiltinWorld(w)) {
    jde = jdTT(t);
    const lst = mod(gast(engine.data, t) + lonEastDeg * DEG, TWO_PI);
    const phi = latDeg * DEG;
    const cPhi = Math.cos(phi);
    const ux = cPhi * Math.cos(lst);
    const uy = cPhi * Math.sin(lst);
    const uz = Math.sin(phi);
    const eps = trueObliquity(engine.data, jde);
    const ce = Math.cos(eps);
    const se = Math.sin(eps);
    const ex = ux;
    const ey = uy * ce + uz * se;
    const ez = -uy * se + uz * ce;
    const [dpsi] = nutation(engine.data, jde);
    const cd = Math.cos(dpsi);
    const sd = Math.sin(dpsi);
    const mx = ex * cd + ey * sd;
    const my = -ex * sd + ey * cd;
    const mz = ez;
    up = eclDateToEclJ2000([mx, my, mz], jde);
  } else {
    jde = worldTimeToJde(w, t);
    const frame = worldSurfaceFrameEcl(
      w, jde, latDeg, lonEastDeg, elevationM, engine.worldSystem,
    );
    up = frame.upEcl;
  }

  const norm = Math.sqrt(up[0] * up[0] + up[1] * up[1] + up[2] * up[2]);
  if (norm > 0.0) {
    return [jde, [up[0] / norm, up[1] / norm, up[2] / norm]];
  }
  return [jde, up];
}

function validateSite(latDeg: number, lonEastDeg: number, elevationM: number): void {
  if (!(Number.isFinite(latDeg) && latDeg >= -90.0 && latDeg <= 90.0)) {
    throw new RangeError(`tide: latDeg must be finite in [-90, 90], got ${latDeg}`);
  }
  if (!Number.isFinite(lonEastDeg)) {
    throw new RangeError(`tide: lonEastDeg must be finite, got ${lonEastDeg}`);
  }
  if (!Number.isFinite(elevationM)) {
    throw new RangeError(`tide: elevationM must be finite, got ${elevationM}`);
  }
}

function evalTideTotalRelative(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM: number,
  active: readonly [string, number][],
): number {
  if (active.length === 0) return 0.0;
  const obsBody = engine.world.observerBodyId;
  const [jde, up] = surfaceNormalEclJ2000(engine, t, latDeg, lonEastDeg, elevationM);
  const so = engine.inertialState6(obsBody, jde);
  let total = 0.0;
  for (const [bid, gm] of active) {
    const sb = engine.inertialState6(bid, jde);
    const dx = sb[0] - so[0];
    const dy = sb[1] - so[1];
    const dz = sb[2] - so[2];
    const dAu = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const dKm = dAu * AU_KM;
    if (dKm <= 0.0) continue;
    const cosZ = clamp1((dx * up[0] + dy * up[1] + dz * up[2]) / dAu);
    const p2 = 0.5 * (3.0 * cosZ * cosZ - 1.0);
    total += (gm / (dKm * dKm * dKm) / EARTH_MOON_TIDE_S2) * p2;
  }
  return total;
}

function brentMinimize(
  f: (t: number) => number,
  a: number,
  b: number,
  xSeed: number,
  fxSeed: number,
  tol: number,
): [number, number] {
  let lo = a;
  let hi = b;
  let x = xSeed;
  let w = xSeed;
  let v = xSeed;
  let fx = fxSeed;
  let fw = fxSeed;
  let fv = fxSeed;
  let d = 0.0;
  let e = 0.0;

  for (let iter = 0; iter < 64; iter++) {
    const xm = 0.5 * (lo + hi);
    const tol1 = tol;
    const tol2 = 2.0 * tol1;
    if (Math.abs(x - xm) <= tol2 - 0.5 * (hi - lo)) break;

    if (Math.abs(e) > tol1) {
      const r = (x - w) * (fx - fv);
      let q = (x - v) * (fx - fw);
      let p = (x - v) * q - (x - w) * r;
      q = 2.0 * (q - r);
      if (q > 0.0) p = -p;
      q = Math.abs(q);
      const etemp = e;
      e = d;
      if (Math.abs(p) >= Math.abs(0.5 * q * etemp) || p <= q * (lo - x) || p >= q * (hi - x)) {
        e = x >= xm ? lo - x : hi - x;
        d = CGOLD * e;
      } else {
        d = p / q;
        const uTry = x + d;
        if (uTry - lo < tol2 || hi - uTry < tol2) {
          d = xm >= x ? tol1 : -tol1;
        }
      }
    } else {
      e = x >= xm ? lo - x : hi - x;
      d = CGOLD * e;
    }

    let u = Math.abs(d) >= tol1 ? x + d : x + (d >= 0.0 ? tol1 : -tol1);
    if (!(u > lo && u < hi)) {
      u = xm;
      if (!(u > lo && u < hi)) break;
    }

    const fu = f(u);
    if (fu <= fx) {
      if (u >= x) lo = x;
      else hi = x;
      v = w; fv = fw;
      w = x; fw = fx;
      x = u; fx = fu;
    } else {
      if (u < x) lo = u;
      else hi = u;
      if (fu <= fw || w === x) {
        v = w; fv = fw;
        w = u; fw = fu;
      } else if (fu <= fv || v === x || v === w) {
        v = u; fv = fu;
      }
    }
  }
  return [x, fx];
}

/**
 * Instantaneous summed Newtonian quadrupole equilibrium tidal potential and
 * equilibrium water height at a surface site on `engine.world`.
 *
 * For each gravitating body `j !== observerBodyId` with `GM_j > 0`:
 * - `relative = (GM_j / d_km^3 / EARTH_MOON_TIDE_S2) * 0.5 * (3 * cos^2(z) - 1)`
 * - `heightM = (R_eq^4 / GM_obs) * (GM_j / d^3) * 0.5 * (3 * cos^2(z) - 1) * 1000`
 *
 * Returns `heightM: null` when the observer body's GM is unknown.
 */
export function equilibriumTide(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  opts: EquilibriumTideOptions = {},
): EquilibriumTide {
  const elevationM = opts.elevationM ?? 0.0;
  if (!Number.isFinite(t)) {
    throw new RangeError(`equilibriumTide: t must be finite, got ${t}`);
  }
  validateSite(latDeg, lonEastDeg, elevationM);

  const w = engine.world;
  const obsBody = w.observerBodyId;
  const active = resolveTideBodies(engine, opts.bodies);
  const heightScale = observerHeightScaleM(engine);

  const [jde, up] = surfaceNormalEclJ2000(engine, t, latDeg, lonEastDeg, elevationM);
  const so = active.length > 0 ? engine.inertialState6(obsBody, jde) : null;

  const breakdown: EquilibriumTideBody[] = [];
  let totalRel = 0.0;
  for (const [bid, gm] of active) {
    const sb = engine.inertialState6(bid, jde);
    const dx = sb[0] - so![0];
    const dy = sb[1] - so![1];
    const dz = sb[2] - so![2];
    const dAu = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const dKm = dAu * AU_KM;
    if (dKm <= 0.0) continue;
    const cosZ = clamp1((dx * up[0] + dy * up[1] + dz * up[2]) / dAu);
    const zenithDeg = Math.acos(cosZ) / DEG;
    const p2 = 0.5 * (3.0 * cosZ * cosZ - 1.0);
    const rel = (gm / (dKm * dKm * dKm) / EARTH_MOON_TIDE_S2) * p2;
    const hM = heightScale !== null ? rel * heightScale : null;
    breakdown.push({
      id: bid,
      relative: rel,
      heightM: hM,
      zenithDeg,
      distanceKm: dKm,
    });
    totalRel += rel;
  }

  return {
    worldId: w.id,
    t,
    lat: latDeg,
    lonEast: lonEastDeg,
    relative: totalRel,
    heightM: heightScale !== null ? totalRel * heightScale : null,
    bodies: breakdown,
  };
}

/**
 * Sample {@link equilibriumTide} across `[startT, endT]` and detect all local
 * high and low tide extrema refined via bracketed Brent minimization.
 */
export function tideSeries(
  engine: Engine,
  latDeg: number,
  lonEastDeg: number,
  startT: number,
  endT: number,
  opts: TideSeriesOptions = {},
): TideSeries {
  const elevationM = opts.elevationM ?? 0.0;
  if (!(Number.isFinite(startT) && Number.isFinite(endT) && endT >= startT)) {
    throw new RangeError(
      `tideSeries: startT and endT must be finite with endT >= startT (got ${startT}, ${endT})`,
    );
  }
  validateSite(latDeg, lonEastDeg, elevationM);
  if (opts.stepDays !== undefined && !(Number.isFinite(opts.stepDays) && opts.stepDays > 0.0)) {
    throw new RangeError(`tideSeries: stepDays must be finite and > 0, got ${opts.stepDays}`);
  }
  if (opts.samplesPerDay !== undefined
    && !(Number.isFinite(opts.samplesPerDay) && opts.samplesPerDay > 0.0)) {
    throw new RangeError(
      `tideSeries: samplesPerDay must be finite and > 0, got ${opts.samplesPerDay}`,
    );
  }

  const w = engine.world;
  const active = resolveTideBodies(engine, opts.bodies);
  const activeIds = active.map(([bid]) => bid);
  const heightScale = observerHeightScaleM(engine);

  const evalRel = (ti: number): number =>
    evalTideTotalRelative(engine, ti, latDeg, lonEastDeg, elevationM, active);

  const span = endT - startT;
  if (span === 0.0) {
    const y0 = evalRel(startT);
    const h0 = heightScale !== null ? y0 * heightScale : null;
    return {
      worldId: w.id,
      lat: latDeg,
      lonEast: lonEastDeg,
      startT,
      endT,
      bodies: activeIds,
      samples: [{ t: startT, relative: y0, heightM: h0 }],
      extrema: [],
      minRelative: y0,
      maxRelative: y0,
      rangeRelative: 0.0,
      rangeM: heightScale !== null ? 0.0 : null,
    };
  }

  let step: number;
  if (opts.stepDays !== undefined) {
    step = opts.stepDays;
  } else if (opts.samplesPerDay !== undefined) {
    const solarDay = worldSynodicDayDays(engine);
    step = (solarDay > 0.0 ? solarDay : 1.0) / opts.samplesPerDay;
  } else {
    const pRot = worldRotationPeriodDays(w, engine.worldSystem) ?? 1.0;
    let maxRate = 1.0 / pRot;
    for (const bid of activeIds) {
      const pOrb = resolveBodyPeriodDays(engine, bid);
      if (pOrb !== null && pOrb > 0.0) {
        const rate = 1.0 / pRot + 1.0 / pOrb;
        if (rate > maxRate) maxRate = rate;
      }
    }
    const pChar = maxRate > 0.0 ? 1.0 / maxRate : pRot;
    step = Math.max(1e-6, pChar / 48.0);
  }

  const nSteps = Math.max(2, Math.ceil(span / step));
  const ts: number[] = [];
  const ys: number[] = [];
  const samples: TideSample[] = [];
  for (let i = 0; i <= nSteps; i++) {
    const ti = i === nSteps ? endT : startT + (span * i) / nSteps;
    const yi = evalRel(ti);
    ts.push(ti);
    ys.push(yi);
    samples.push({
      t: ti,
      relative: yi,
      heightM: heightScale !== null ? yi * heightScale : null,
    });
  }

  const brentTol = Math.max(1e-8, Math.min(1e-7, (span / nSteps) * 1e-4));
  const extrema: TideExtremum[] = [];
  let i = 1;
  while (i < nSteps) {
    if (ys[i] > ys[i - 1] && ys[i] >= ys[i + 1]) {
      let j = i;
      while (j + 1 < nSteps && ys[j + 1] === ys[i]) j++;
      if (ys[j + 1] < ys[i]) {
        const a = ts[i - 1];
        const b = ts[j + 1];
        const xSeed = 0.5 * (ts[i] + ts[j]);
        const fSeed = i === j ? -ys[i] : -evalRel(xSeed);
        const [tStar, negVal] = brentMinimize(
          (u) => -evalRel(u), a, b, xSeed, fSeed, brentTol,
        );
        const val = -negVal;
        extrema.push({
          t: tStar,
          kind: "high",
          relative: val,
          heightM: heightScale !== null ? val * heightScale : null,
        });
      }
      i = j + 1;
      continue;
    }

    if (ys[i] < ys[i - 1] && ys[i] <= ys[i + 1]) {
      let j = i;
      while (j + 1 < nSteps && ys[j + 1] === ys[i]) j++;
      if (ys[j + 1] > ys[i]) {
        const a = ts[i - 1];
        const b = ts[j + 1];
        const xSeed = 0.5 * (ts[i] + ts[j]);
        const fSeed = i === j ? ys[i] : evalRel(xSeed);
        const [tStar, val] = brentMinimize(evalRel, a, b, xSeed, fSeed, brentTol);
        extrema.push({
          t: tStar,
          kind: "low",
          relative: val,
          heightM: heightScale !== null ? val * heightScale : null,
        });
      }
      i = j + 1;
      continue;
    }

    i++;
  }

  let minRel = ys[0];
  let maxRel = ys[0];
  for (let k = 1; k < ys.length; k++) {
    if (ys[k] < minRel) minRel = ys[k];
    if (ys[k] > maxRel) maxRel = ys[k];
  }
  for (const ex of extrema) {
    if (ex.relative < minRel) minRel = ex.relative;
    if (ex.relative > maxRel) maxRel = ex.relative;
  }
  const rangeRel = maxRel - minRel;

  return {
    worldId: w.id,
    lat: latDeg,
    lonEast: lonEastDeg,
    startT,
    endT,
    bodies: activeIds,
    samples,
    extrema,
    minRelative: minRel,
    maxRelative: maxRel,
    rangeRelative: rangeRel,
    rangeM: heightScale !== null ? rangeRel * heightScale : null,
  };
}
