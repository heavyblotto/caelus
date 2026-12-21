/**
 * Multi-moon, multi-sun world almanac helper.
 *
 * Builds a clean, deterministic almanac over `[startT, endT]` for any
 * {@link WorldFrame} (Earth, Mars, Luna, or arbitrary synthetic multi-sun /
 * multi-moon worlds): per-day sun rise/set/horizonRegime/daylightFraction,
 * per-day moon phase snapshots and rise/set events, all `(sun, moon)` solar
 * eclipse windows via `when(inEclipse(...))`, and optional refined equilibrium
 * tide extrema.
 *
 * Mirror of python/astroengine/almanac.py.
 */
import { DEG } from "./core.js";
import type { Engine } from "./chart.js";
import { discOverlapFraction } from "./climate.js";
import { inEclipse, when, type Interval, type Predicate } from "./query.js";
import { AU_KM } from "./synthetic.js";
import { tideSeries, type TideExtremum } from "./tide.js";
import {
  resolveBodyGmKm3S2,
  resolveBodyRadiusKm,
  topocentricWorldAzAlt,
  worldMoonEmitters,
  worldSynodicDayDays,
  worldTopocentricSeparationDeg,
  type HorizonRegime,
} from "./world.js";

const CGOLD = 0.3819660112501051; // (3 - sqrt(5)) / 2

/** Options for {@link worldAlmanac}. */
export interface WorldAlmanacOptions {
  /** Signed observer elevation above datum in meters. Defaults to `0`. */
  readonly elevationM?: number;
  /** Include refined equilibrium tide extrema when gravitating emitters have GM. Defaults to `true`. */
  readonly includeTides?: boolean;
  /** Optional custom gravitating body list forwarded to {@link tideSeries}. */
  readonly tideBodies?: readonly string[];
  /** Optional explicit sampling step (days) forwarded to {@link tideSeries}. */
  readonly tideStepDays?: number;
  /** Include geometric horizon dip when `elevationM > 0`. Defaults to `false`. */
  readonly includeDip?: boolean;
}

/** Per-sun event summary for one local solar day in a {@link WorldAlmanac}. */
export interface AlmanacSunDay {
  readonly id: string;
  /** First rise strictly inside `[startT, endT]` falling in this day, or `null`. */
  readonly rise: number | null;
  /** First set strictly inside `[startT, endT]` falling in this day, or `null`. */
  readonly set: number | null;
  /** All rises falling in this day. */
  readonly rises: readonly number[];
  /** All sets falling in this day. */
  readonly sets: readonly number[];
  readonly horizonRegime: HorizonRegime;
  /** Fraction (`0..1`) of this day this sun is above the horizon. */
  readonly daylightFraction: number;
}

/** Per-moon phase snapshot and rise/set summary for one local solar day. */
export interface AlmanacMoonDay {
  readonly id: string;
  /** Illuminated fraction (`0..1`) at day midpoint `tMid`. */
  readonly illumination: number;
  /** Phase angle (deg, `0..180`) at day midpoint `tMid`. */
  readonly phaseAngleDeg: number;
  /** Whether the moon is above the horizon at day midpoint `tMid`. */
  readonly aboveHorizon: boolean;
  /** Fraction (`0..1`) of this day this moon is above the horizon. */
  readonly aboveHorizonFraction: number;
  /** First rise falling in this day, or `null`. */
  readonly rise: number | null;
  /** First set falling in this day, or `null`. */
  readonly set: number | null;
  /** All rises falling in this day. */
  readonly rises: readonly number[];
  /** All sets falling in this day. */
  readonly sets: readonly number[];
}

/** One local solar day slice in a {@link WorldAlmanac}. */
export interface AlmanacDay {
  readonly dayIndex: number;
  readonly tStart: number;
  readonly tEnd: number;
  readonly tMid: number;
  /** Combined fraction (`0..1`) of the day at least one sun is above the horizon. */
  readonly daylightFraction: number;
  readonly suns: readonly AlmanacSunDay[];
  readonly moons: readonly AlmanacMoonDay[];
}

/** One solar eclipse window for a `(sunId, moonId)` pair. */
export interface AlmanacEclipse {
  readonly sunId: string;
  readonly moonId: string;
  readonly startT: number;
  readonly endT: number;
  readonly peakT: number;
  readonly durationMinutes: number;
  readonly maxFraction: number;
}

/** Refined equilibrium tide summary included in a {@link WorldAlmanac}. */
export interface AlmanacTides {
  readonly bodies: readonly string[];
  readonly extrema: readonly TideExtremum[];
  readonly minRelative: number;
  readonly maxRelative: number;
  readonly rangeRelative: number;
  readonly rangeM: number | null;
}

/** Deterministic multi-sun, multi-moon almanac for a {@link WorldFrame}. */
export interface WorldAlmanac {
  readonly worldId: string;
  readonly lat: number;
  readonly lonEast: number;
  readonly elevationM: number;
  readonly startT: number;
  readonly endT: number;
  readonly solarDayDays: number;
  readonly days: readonly AlmanacDay[];
  readonly eclipses: readonly AlmanacEclipse[];
  readonly tides: AlmanacTides | null;
}

function bodyAboveHorizonPredicate(
  bodyId: string,
  latDeg: number,
  lonEastDeg: number,
  elevationM: number,
  includeDip: boolean,
): Predicate {
  const fn = ((engine: Engine, t: number): number => {
    const w = engine.world;
    const res = topocentricWorldAzAlt(engine, bodyId, t, latDeg, lonEastDeg, {
      elevationM,
      includeDip,
    });
    if (w.atmosphere == null) {
      const rKm = resolveBodyRadiusKm(engine, bodyId);
      const dist = res.distanceAu;
      const sdDeg = rKm !== null && rKm > 0.0 && dist > 0.0
        ? Math.asin(Math.min(1.0, rKm / (dist * AU_KM))) / DEG
        : 0.0;
      return res.altitudeTrueDeg + sdDeg - res.horizonDipDeg;
    }
    return res.altitudeApparentDeg - res.horizonDipDeg;
  }) as Predicate;
  fn.bodies = new Set([bodyId]);
  fn.usesWorldSpin = true;
  fn.usesWorldSuns = false;
  return fn;
}

function clipIntervals(
  intervals: readonly Interval[],
  dStart: number,
  dEnd: number,
): Interval[] {
  const out: Interval[] = [];
  for (const [a, b] of intervals) {
    if (b <= dStart) continue;
    if (a >= dEnd) break;
    const lo = a > dStart ? a : dStart;
    const hi = b < dEnd ? b : dEnd;
    if (hi > lo) out.push([lo, hi]);
  }
  return out;
}

function unionLength(intervals: readonly Interval[]): number {
  if (intervals.length === 0) return 0.0;
  const ordered = [...intervals].sort((x, y) => x[0] - y[0]);
  let [curLo, curHi] = ordered[0];
  let total = 0.0;
  for (let i = 1; i < ordered.length; i++) {
    const [lo, hi] = ordered[i];
    if (lo <= curHi) {
      if (hi > curHi) curHi = hi;
    } else {
      total += curHi - curLo;
      curLo = lo;
      curHi = hi;
    }
  }
  total += curHi - curLo;
  return total;
}

function brentMin(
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

function pairEclipseFractionAndSep(
  engine: Engine,
  sunId: string,
  moonId: string,
  rSunKm: number,
  rOccKm: number,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM: number,
): [number, number] {
  const [sepDeg, , distSun, distOcc] = worldTopocentricSeparationDeg(
    engine, sunId, moonId, t, latDeg, lonEastDeg, elevationM,
  );
  if (distSun <= 0.0 || distOcc <= 0.0 || distOcc >= distSun) return [0.0, sepDeg];
  const rSunDeg = Math.asin(Math.min(1.0, rSunKm / (distSun * AU_KM))) / DEG;
  const rOccDeg = Math.asin(Math.min(1.0, rOccKm / (distOcc * AU_KM))) / DEG;
  return [discOverlapFraction(rSunDeg, rOccDeg, sepDeg), sepDeg];
}

function eclipsePeak(
  engine: Engine,
  sunId: string,
  moonId: string,
  rSunKm: number,
  rOccKm: number,
  eStart: number,
  eEnd: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM: number,
): [number, number] {
  const nGrid = 16;
  const span = eEnd - eStart;
  if (span <= 0.0) {
    const [frac] = pairEclipseFractionAndSep(
      engine, sunId, moonId, rSunKm, rOccKm, eStart, latDeg, lonEastDeg, elevationM,
    );
    return [eStart, frac];
  }

  const ts: number[] = [];
  const fracs: number[] = [];
  const seps: number[] = [];
  let bestI = 0;
  let bestSep = Infinity;
  let maxFrac = 0.0;
  for (let i = 0; i <= nGrid; i++) {
    const ti = i === nGrid ? eEnd : eStart + (span * i) / nGrid;
    const [fr, sp] = pairEclipseFractionAndSep(
      engine, sunId, moonId, rSunKm, rOccKm, ti, latDeg, lonEastDeg, elevationM,
    );
    ts.push(ti);
    fracs.push(fr);
    seps.push(sp);
    if (fr > maxFrac) maxFrac = fr;
    if (sp < bestSep) {
      bestSep = sp;
      bestI = i;
    }
  }

  if (bestI > 0 && bestI < nGrid) {
    const a = ts[bestI - 1];
    const b = ts[bestI + 1];
    const tol = Math.max(1e-8, Math.min(1e-7, (span / nGrid) * 1e-4));
    const [peakT] = brentMin(
      (u) => pairEclipseFractionAndSep(
        engine, sunId, moonId, rSunKm, rOccKm, u, latDeg, lonEastDeg, elevationM,
      )[1],
      a, b, ts[bestI], seps[bestI], tol,
    );
    const [peakFrac] = pairEclipseFractionAndSep(
      engine, sunId, moonId, rSunKm, rOccKm, peakT, latDeg, lonEastDeg, elevationM,
    );
    if (peakFrac >= maxFrac) return [peakT, peakFrac];
    let bestFI = 0;
    for (let i = 1; i < fracs.length; i++) {
      if (fracs[i] > fracs[bestFI]) bestFI = i;
    }
    return [ts[bestFI], fracs[bestFI]];
  }

  return [ts[bestI], Math.max(maxFrac, fracs[bestI])];
}

function hasGravitatingTideBody(
  engine: Engine,
  tideBodies?: readonly string[],
): boolean {
  const w = engine.world;
  const obsBody = w.observerBodyId;
  const raw = tideBodies !== undefined
    ? tideBodies
    : [...(w.emitters?.suns ?? []), ...(w.emitters?.moons ?? [])];
  for (const bid of raw) {
    if (bid === obsBody) continue;
    const gm = resolveBodyGmKm3S2(engine, bid);
    if (gm !== null && gm > 0.0) return true;
  }
  return false;
}

/**
 * Build a deterministic multi-sun, multi-moon almanac for `engine.world` over
 * `[startT, endT]`.
 */
export function worldAlmanac(
  engine: Engine,
  latDeg: number,
  lonEastDeg: number,
  startT: number,
  endT: number,
  opts: WorldAlmanacOptions = {},
): WorldAlmanac {
  const elevationM = opts.elevationM ?? 0.0;
  const includeTides = opts.includeTides ?? true;
  const includeDip = opts.includeDip ?? false;

  if (!(Number.isFinite(startT) && Number.isFinite(endT) && endT > startT)) {
    throw new RangeError(
      `worldAlmanac: startT and endT must be finite with endT > startT (got ${startT}, ${endT})`,
    );
  }
  if (!(Number.isFinite(latDeg) && latDeg >= -90.0 && latDeg <= 90.0)) {
    throw new RangeError(`worldAlmanac: latDeg must be finite in [-90, 90], got ${latDeg}`);
  }
  if (!Number.isFinite(lonEastDeg)) {
    throw new RangeError(`worldAlmanac: lonEastDeg must be finite, got ${lonEastDeg}`);
  }
  if (!Number.isFinite(elevationM)) {
    throw new RangeError(`worldAlmanac: elevationM must be finite, got ${elevationM}`);
  }

  const w = engine.world;
  const ori = w.orientation;
  const isTl = ori.mode === "authored_obliquity" && ori.rotationPeriodDays === "tidally_locked";
  const sunIds = [...(w.emitters?.suns ?? [])];
  const moonIds = [...(w.emitters?.moons ?? [])];

  let solarDay = worldSynodicDayDays(engine);
  if (!(solarDay > 0.0)) solarDay = 1.0;

  const dayBounds: Array<[number, number]> = [];
  const sliverTol = 1e-4 * solarDay;
  for (let k = 0; ; k++) {
    const dStart = startT + k * solarDay;
    if (dStart >= endT - 1e-12) break;
    if (dayBounds.length > 0 && endT - dStart < sliverTol) {
      dayBounds[dayBounds.length - 1] = [dayBounds[dayBounds.length - 1][0], endT];
      break;
    }
    const dEnd = Math.min(endT, startT + (k + 1) * solarDay);
    if (dEnd <= dStart) break;
    dayBounds.push([dStart, dEnd]);
  }

  const maxIntervals = Math.max(500, dayBounds.length * 16 + 100);

  const sunIntervals = new Map<string, Interval[]>();
  for (const sid of sunIds) {
    const pred = bodyAboveHorizonPredicate(sid, latDeg, lonEastDeg, elevationM, includeDip);
    sunIntervals.set(sid, when(engine, pred, startT, endT, { maxIntervals }));
  }

  const moonIntervals = new Map<string, Interval[]>();
  for (const mid of moonIds) {
    const pred = bodyAboveHorizonPredicate(mid, latDeg, lonEastDeg, elevationM, includeDip);
    moonIntervals.set(mid, when(engine, pred, startT, endT, { maxIntervals }));
  }

  const days: AlmanacDay[] = [];
  const nDays = dayBounds.length;
  for (let idx = 0; idx < nDays; idx++) {
    const [dStart, dEnd] = dayBounds[idx];
    const dSpan = dEnd - dStart;
    const dMid = 0.5 * (dStart + dEnd);
    const isLast = idx === nDays - 1;

    const allSunClipped: Interval[] = [];
    const daySuns: AlmanacSunDay[] = [];
    for (const sid of sunIds) {
      const ivs = sunIntervals.get(sid)!;
      const clipped = clipIntervals(ivs, dStart, dEnd);
      allSunClipped.push(...clipped);
      const upFrac = dSpan > 0.0
        ? Math.min(1.0, Math.max(0.0, unionLength(clipped) / dSpan))
        : 0.0;
      const rises: number[] = [];
      const sets: number[] = [];
      for (const [a, b] of ivs) {
        if (a > startT && a >= dStart && (isLast ? a <= dEnd : a < dEnd)) {
          rises.push(a);
        }
        if (b < endT && b >= dStart && (isLast ? b <= dEnd : b < dEnd)) {
          sets.push(b);
        }
      }
      let regime: HorizonRegime;
      if (rises.length > 0 || sets.length > 0) {
        regime = "diurnal_cycle";
      } else if (upFrac >= 0.5) {
        regime = isTl ? "tidally_locked_day" : "circumpolar_day";
      } else {
        regime = isTl ? "tidally_locked_night" : "circumpolar_night";
      }
      daySuns.push({
        id: sid,
        rise: rises.length > 0 ? rises[0] : null,
        set: sets.length > 0 ? sets[0] : null,
        rises,
        sets,
        horizonRegime: regime,
        daylightFraction: upFrac,
      });
    }

    const daylightFrac = dSpan > 0.0 && allSunClipped.length > 0
      ? Math.min(1.0, Math.max(0.0, unionLength(allSunClipped) / dSpan))
      : 0.0;

    const moonSnaps = new Map(
      moonIds.length > 0
        ? worldMoonEmitters(engine, dMid, latDeg, lonEastDeg, { elevationM, includeDip })
          .map((m) => [m.id, m] as const)
        : [],
    );
    const dayMoons: AlmanacMoonDay[] = [];
    for (const mid of moonIds) {
      const ivs = moonIntervals.get(mid)!;
      const clipped = clipIntervals(ivs, dStart, dEnd);
      const upFrac = dSpan > 0.0
        ? Math.min(1.0, Math.max(0.0, unionLength(clipped) / dSpan))
        : 0.0;
      const rises: number[] = [];
      const sets: number[] = [];
      for (const [a, b] of ivs) {
        if (a > startT && a >= dStart && (isLast ? a <= dEnd : a < dEnd)) {
          rises.push(a);
        }
        if (b < endT && b >= dStart && (isLast ? b <= dEnd : b < dEnd)) {
          sets.push(b);
        }
      }
      const snap = moonSnaps.get(mid)!;
      dayMoons.push({
        id: mid,
        illumination: snap.illum,
        phaseAngleDeg: snap.phaseAngleDeg,
        aboveHorizon: snap.aboveHorizon,
        aboveHorizonFraction: upFrac,
        rise: rises.length > 0 ? rises[0] : null,
        set: sets.length > 0 ? sets[0] : null,
        rises,
        sets,
      });
    }

    days.push({
      dayIndex: idx,
      tStart: dStart,
      tEnd: dEnd,
      tMid: dMid,
      daylightFraction: daylightFrac,
      suns: daySuns,
      moons: dayMoons,
    });
  }

  // Eclipses across all (sun, moon) pairs via when(inEclipse(...))
  const eclipses: AlmanacEclipse[] = [];
  for (const sid of sunIds) {
    const rSunKm = resolveBodyRadiusKm(engine, sid);
    if (rSunKm === null || !(rSunKm > 0.0)) continue;
    for (const mid of moonIds) {
      if (mid === sid) continue;
      const rOccKm = resolveBodyRadiusKm(engine, mid);
      if (rOccKm === null || !(rOccKm > 0.0)) continue;
      const pred = inEclipse(sid, mid, latDeg, lonEastDeg, elevationM);
      const eclIvs = when(engine, pred, startT, endT, { maxIntervals });
      for (const [eStart, eEnd] of eclIvs) {
        const [peakT, maxFraction] = eclipsePeak(
          engine, sid, mid, rSunKm, rOccKm, eStart, eEnd, latDeg, lonEastDeg, elevationM,
        );
        eclipses.push({
          sunId: sid,
          moonId: mid,
          startT: eStart,
          endT: eEnd,
          peakT,
          durationMinutes: (eEnd - eStart) * 1440.0,
          maxFraction,
        });
      }
    }
  }
  eclipses.sort((a, b) =>
    a.startT !== b.startT
      ? a.startT - b.startT
      : a.sunId !== b.sunId
        ? a.sunId.localeCompare(b.sunId)
        : a.moonId.localeCompare(b.moonId),
  );

  // Optional tide extrema from tideSeries when gravitating emitters have GM
  let tides: AlmanacTides | null = null;
  if (includeTides && hasGravitatingTideBody(engine, opts.tideBodies)) {
    const ts = tideSeries(engine, latDeg, lonEastDeg, startT, endT, {
      bodies: opts.tideBodies,
      elevationM,
      stepDays: opts.tideStepDays,
    });
    tides = {
      bodies: ts.bodies,
      extrema: ts.extrema,
      minRelative: ts.minRelative,
      maxRelative: ts.maxRelative,
      rangeRelative: ts.rangeRelative,
      rangeM: ts.rangeM,
    };
  }

  return {
    worldId: w.id,
    lat: latDeg,
    lonEast: lonEastDeg,
    elevationM,
    startT,
    endT,
    solarDayDays: solarDay,
    days,
    eclipses,
    tides,
  };
}
