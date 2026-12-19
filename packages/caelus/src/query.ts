/**
 * astroengine query -- declarative time queries ("when is ...?").
 *
 * The engine answers "where is the body?"; this answers "when is the
 * configuration true?" over a time range. A predicate is a continuous
 * "margin" function, true exactly where margin >= 0 (e.g. aspect-within-orb
 * -> orb minus angular distance from exact). A boolean combination is then
 * itself a margin -- AND = min of the parts, OR = max, NOT = negation -- so
 * any query reduces to one continuous function and `when()` returns the
 * intervals where it is true using a Nyquist-bounded coarse scan, bracketed
 * Brent/golden-section extremum rescue for grazing peaks and dips (`notOf()`
 * dropouts), and Illinois regula-falsi + bisection root polishing.
 *
 *   when(engine, allOf(aspect("saturn", "square", natalMoon),
 *                      notRetrograde("mercury"),
 *                      inSign("venus", "Taurus")), jdStart, jdEnd)
 *
 * Mirrors the Python reference (astroengine/query.py); the golden fixtures
 * pin the two implementations together.
 */
import { DEG, mod } from "./core.js";
import { Engine, BodyId, SIGNS, Zodiac } from "./chart.js";
import type { TwilightStage } from "./skyview.js";
import { AU_KM } from "./synthetic.js";
import {
  collectHierarchyPeriodsDays,
  isEarthBuiltinWorld,
  resolveBodyRadiusKm,
  topocentricWorldAzAlt,
  worldEffectiveDepressionDeg,
  worldRotationPeriodDays,
  worldTopocentricSeparationDeg,
  worldTwilightThresholds,
} from "./world.js";

export const QUERY_ASPECTS: Record<string, number> = {
  conjunction: 0, semisextile: 30, sextile: 60, square: 90,
  trine: 120, quincunx: 150, opposition: 180,
};

const TWILIGHT_STAGE_SET = new Set<string>([
  "day", "civil", "nautical", "astronomical", "night",
]);

const FAST = new Set<string>([
  "moon", "mean_node", "true_node", "mean_lilith", "true_lilith",
]);

const CGOLD = 0.3819660112501051; // (3 - sqrt(5)) / 2

export type Interval = [number, number];

/** Margin function (true where >= 0) carrying the bodies and world-spin metadata it depends on. */
export interface Predicate {
  (engine: Engine, t: number): number;
  bodies: Set<string>;
  /** True when the predicate depends on planetary rotation / local horizon. */
  usesWorldSpin?: boolean;
  /** True when the predicate depends on `engine.world.emitters.suns`. */
  usesWorldSuns?: boolean;
  /** Optional analytic time derivative `dm/dt` (per day) for direct extremum bracketing. */
  deriv?: (engine: Engine, t: number) => number;
}

function wrap180(d: number): number {
  return mod(d + 180, 360) - 180;
}

function mk(
  fn: (e: Engine, t: number) => number,
  bodies: Set<string>,
  meta?: {
    usesWorldSpin?: boolean;
    usesWorldSuns?: boolean;
    deriv?: (e: Engine, t: number) => number;
  },
): Predicate {
  const p = fn as Predicate;
  p.bodies = bodies;
  if (meta?.usesWorldSpin !== undefined) p.usesWorldSpin = meta.usesWorldSpin;
  if (meta?.usesWorldSuns !== undefined) p.usesWorldSuns = meta.usesWorldSuns;
  if (meta?.deriv !== undefined) p.deriv = meta.deriv;
  return p;
}

// ---------------------------------------------------------------- predicates
/**
 * A {@link Predicate} that holds while `body` is within `orb` degrees of an
 * exact aspect to `target`. Feed it to {@link when} to find the time windows,
 * or compose it with {@link allOf}/{@link anyOf}.
 *
 * @param body The transiting body.
 * @param kind Aspect name, e.g. `"conjunction"`, `"square"`, `"trine"`,
 *   `"opposition"`, `"sextile"`.
 * @param target The aspect target: a fixed ecliptic longitude in degrees (e.g.
 *   a natal point) or another body id (a mutual aspect).
 * @param orb Half-width of the window in degrees. Defaults to `1.0`.
 * @param zodiac Zodiac for the longitudes. Defaults to tropical.
 * @returns A predicate, true while within orb of the exact aspect.
 * @throws Error if `kind` is not a known aspect.
 * @example
 * ```ts
 * const natalSun = 79.3;
 * when(engine, aspect("saturn", "square", natalSun, 1), jd0, jd1); // Saturn squares
 * ```
 */
export function aspect(
  body: BodyId, kind: string, target: number | BodyId,
  orb = 1.0, zodiac: Zodiac = "tropical",
): Predicate {
  const ang = QUERY_ASPECTS[kind];
  if (ang === undefined) throw new Error(`unknown aspect ${kind}`);
  const isLon = typeof target === "number";
  const bodies = new Set<string>([body]);
  if (!isLon) bodies.add(target as string);
  return mk((engine, t) => {
    const lon = engine.longitude(body, t, { zodiac });
    const tl = isLon
      ? (target as number)
      : engine.longitude(target as BodyId, t, { zodiac });
    const sep = lon - tl;
    return orb - Math.min(Math.abs(wrap180(sep - ang)), Math.abs(wrap180(sep + ang)));
  }, bodies, { usesWorldSpin: false, usesWorldSuns: false });
}

/** True while `body` is in `sign` (index 0=Aries..11=Pisces, or name). */
export function inSign(
  body: BodyId, sign: number | string, zodiac: Zodiac = "tropical",
): Predicate {
  const idx = typeof sign === "number" ? sign : SIGNS.indexOf(sign);
  if (idx < 0) throw new Error(`unknown sign ${sign}`);
  const lo = idx * 30;
  return mk((engine, t) => {
    const d = mod(engine.longitude(body, t, { zodiac }) - lo, 360);
    // signed distance to the nearest 30-deg band edge, positive inside
    return d <= 30 ? Math.min(d, 30 - d) : -Math.min(d - 30, 360 - d);
  }, new Set([body]), { usesWorldSpin: false, usesWorldSuns: false });
}

/** True while `body` is in apparent retrograde motion. */
export function retrograde(body: BodyId, zodiac: Zodiac = "tropical"): Predicate {
  const h = 0.25;
  return mk((engine, t) => {
    const l0 = engine.longitude(body, t - h, { zodiac });
    const l1 = engine.longitude(body, t + h, { zodiac });
    return -wrap180(l1 - l0) / (2 * h); // >= 0 when moving backwards
  }, new Set([body]), { usesWorldSpin: false, usesWorldSuns: false });
}

/** True while `body` is direct or stationary. */
export function notRetrograde(body: BodyId, zodiac: Zodiac = "tropical"): Predicate {
  return notOf(retrograde(body, zodiac));
}

/**
 * True while `body` stands at or above apparent altitude `altDeg` (deg) as
 * seen from `(lat, lon, elevationM)` on `engine.world`.
 */
export function aboveHorizon(
  body: BodyId, lat: number, lon: number, altDeg = 0.0, elevationM = 0.0,
): Predicate {
  return mk((engine, t) => {
    const res = topocentricWorldAzAlt(engine, body, t, lat, lon, { elevationM });
    return res.altitudeApparentDeg - altDeg;
  }, new Set([body]), { usesWorldSpin: true, usesWorldSuns: false });
}

/**
 * True while the composite twilight stage on `engine.world` at
 * `(lat, lon, elevationM)` equals `stage` (`"day"`, `"civil"`, `"nautical"`,
 * `"astronomical"`, or `"night"`). On airless worlds (`atmosphere: null`),
 * `"civil"`, `"nautical"`, and `"astronomical"` are always false.
 */
export function inTwilight(
  stage: TwilightStage, lat: number, lon: number, elevationM = 0.0,
): Predicate {
  if (!TWILIGHT_STAGE_SET.has(stage)) {
    throw new RangeError(
      `unknown twilight stage ${JSON.stringify(stage)} (expected day, civil, nautical, astronomical, or night)`,
    );
  }
  return mk((engine, t) => {
    const thresholds = worldTwilightThresholds(engine.world, elevationM);
    if (thresholds === null) {
      if (stage === "civil" || stage === "nautical" || stage === "astronomical") {
        return -1.0;
      }
      const dEff = worldEffectiveDepressionDeg(engine, t, lat, lon, { elevationM });
      return stage === "day" ? -dEff : dEff;
    }
    const dEff = worldEffectiveDepressionDeg(engine, t, lat, lon, { elevationM });
    const dC = -thresholds.civilDeg;
    const dN = -thresholds.nauticalDeg;
    const dA = -thresholds.astronomicalDeg;
    if (stage === "day") return -dEff;
    if (stage === "civil") return Math.min(dEff, dC - dEff);
    if (stage === "nautical") return Math.min(dEff - dC, dN - dEff);
    if (stage === "astronomical") return Math.min(dEff - dN, dA - dEff);
    return dEff - dA;
  }, new Set(), { usesWorldSpin: true, usesWorldSuns: true });
}

/**
 * True while `occulterId` overlaps the apparent disc of `sunId` in front of it
 * while `sunId` is above the horizon at `(lat, lon, elevationM)` on `engine.world`.
 */
export function inEclipse(
  sunId: BodyId, occulterId: BodyId, lat: number, lon: number, elevationM = 0.0,
): Predicate {
  return mk((engine, t) => {
    const [sepDeg, altAppSun, distSun, distOcc] = worldTopocentricSeparationDeg(
      engine, sunId, occulterId, t, lat, lon, elevationM,
    );
    const rSunKm = resolveBodyRadiusKm(engine, sunId);
    const rOccKm = resolveBodyRadiusKm(engine, occulterId);
    const rSunDeg = rSunKm !== null && rSunKm > 0.0 && distSun > 0.0
      ? Math.asin(Math.min(1.0, rSunKm / (distSun * AU_KM))) / DEG
      : 0.0;
    const rOccDeg = rOccKm !== null && rOccKm > 0.0 && distOcc > 0.0
      ? Math.asin(Math.min(1.0, rOccKm / (distOcc * AU_KM))) / DEG
      : 0.0;
    const overlapDeg = rSunDeg + rOccDeg - sepDeg;
    const sunAboveDeg = altAppSun + rSunDeg;
    const depthDeg = distSun > 0.0 ? ((distSun - distOcc) / distSun) * 180.0 : -180.0;
    return Math.min(overlapDeg, sunAboveDeg, depthDeg);
  }, new Set([sunId, occulterId]), { usesWorldSpin: true, usesWorldSuns: false });
}

// --------------------------------------------------------------- combinators
function combine(op: (xs: number[]) => number, preds: Predicate[]): Predicate {
  const bodies = new Set<string>();
  // undefined = unknown (a caller-built predicate with only `.bodies`): it must
  // scan exactly as it would alone, so unknown propagates instead of becoming true.
  let usesSpin: boolean | undefined = false;
  let usesSuns = false;
  for (const p of preds) {
    for (const b of p.bodies) bodies.add(b);
    if (p.usesWorldSpin) usesSpin = true;
    else if (p.usesWorldSpin === undefined && usesSpin === false) usesSpin = undefined;
    if (p.usesWorldSuns) usesSuns = true;
  }
  return mk((engine, t) => op(preds.map((p) => p(engine, t))), bodies, {
    usesWorldSpin: usesSpin,
    usesWorldSuns: usesSuns,
  });
}

/** True where every predicate is true (interval intersection). */
export function allOf(...preds: Predicate[]): Predicate {
  return combine((xs) => Math.min(...xs), preds);
}

/** True where any predicate is true (interval union). */
export function anyOf(...preds: Predicate[]): Predicate {
  return combine((xs) => Math.max(...xs), preds);
}

/** True where `pred` is false (interval complement). */
export function notOf(pred: Predicate): Predicate {
  return mk((engine, t) => -pred(engine, t), new Set(pred.bodies), {
    usesWorldSpin: pred.usesWorldSpin,
    usesWorldSuns: pred.usesWorldSuns,
    deriv: pred.deriv ? (engine, t) => -pred.deriv!(engine, t) : undefined,
  });
}

// --------------------------------------------------------------- solver
/** Illinois regula-falsi with periodic bisection fallback on an opposite-sign bracket. */
function polishRoot(
  f: (t: number) => number,
  loIn: number,
  hiIn: number,
  floIn: number,
  fhiIn: number,
  tol = 1e-9,
): number {
  let lo = loIn;
  let hi = hiIn;
  let flo = floIn;
  let fhi = fhiIn;
  if (flo === 0.0) return lo;
  if (fhi === 0.0) return hi;
  let floS = flo;
  let fhiS = fhi;
  let side = 0;
  for (let it = 0; it < 60; it++) {
    if (hi - lo <= tol) break;
    let mid: number;
    if (it > 0 && it % 8 === 0) {
      mid = 0.5 * (lo + hi);
    } else {
      const denom = fhiS - floS;
      mid = denom !== 0.0 ? lo - (floS * (hi - lo)) / denom : 0.5 * (lo + hi);
      if (!(mid > lo && mid < hi)) mid = 0.5 * (lo + hi);
    }
    if (mid <= lo || mid >= hi) break;
    const fm = f(mid);
    if (fm === 0.0) return mid;
    if ((flo < 0.0) === (fm < 0.0)) {
      lo = mid;
      flo = fm;
      floS = fm;
      if (side === -1) fhiS *= 0.5;
      side = -1;
    } else {
      hi = mid;
      fhi = fm;
      fhiS = fm;
      if (side === 1) floS *= 0.5;
      side = 1;
    }
  }
  return 0.5 * (lo + hi);
}

/**
 * Bounded Brent / golden-section extremum rescue on `[a, b]` seeking a sign
 * crossing (`isPeak`: `f(u) >= 0`; `!isPeak`: `f(u) < 0`), minimizing
 * `h(t) = isPeak ? -f(t) : f(t)`.
 */
function brentCrossing(
  f: (t: number) => number,
  a: number,
  ya: number,
  b: number,
  yb: number,
  xSeed: number | null,
  ySeed: number | null,
  isPeak: boolean,
  tol: number,
): [number, number] | null {
  let lo = a;
  let hi = b;
  let hLo = isPeak ? -ya : ya;
  let hHi = isPeak ? -yb : yb;

  let x: number;
  let fx: number;
  if (xSeed !== null && ySeed !== null && xSeed > lo && xSeed < hi) {
    x = xSeed;
    fx = isPeak ? -ySeed : ySeed;
  } else {
    x = hLo <= hHi ? lo + CGOLD * (hi - lo) : hi - CGOLD * (hi - lo);
    const yx = f(x);
    if ((isPeak && yx >= 0.0) || (!isPeak && yx < 0.0)) return [x, yx];
    fx = isPeak ? -yx : yx;
  }

  let w = x;
  let v = x;
  let fw = fx;
  let fv = fx;
  let d = 0.0;
  let e = 0.0;

  for (let iter = 0; iter < 48; iter++) {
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
        e = (x > xm || (x === xm && hLo < hHi)) ? lo - x : hi - x;
        d = CGOLD * e;
      } else {
        d = p / q;
        const uTry = x + d;
        if (uTry - lo < tol2 || hi - uTry < tol2) {
          d = xm >= x ? tol1 : -tol1;
        }
      }
    } else {
      e = (x > xm || (x === xm && hLo < hHi)) ? lo - x : hi - x;
      d = CGOLD * e;
    }

    let u = Math.abs(d) >= tol1 ? x + d : x + (d >= 0.0 ? tol1 : -tol1);
    if (!(u > lo && u < hi)) {
      u = xm;
      if (!(u > lo && u < hi)) break;
    }

    const yu = f(u);
    if ((isPeak && yu >= 0.0) || (!isPeak && yu < 0.0)) return [u, yu];
    const fu = isPeak ? -yu : yu;

    if (fu <= fx) {
      if (u >= x) {
        lo = x;
        hLo = fx;
      } else {
        hi = x;
        hHi = fx;
      }
      v = w; fv = fw;
      w = x; fw = fx;
      x = u; fx = fu;
    } else {
      if (u < x) {
        lo = u;
        hLo = fu;
      } else {
        hi = u;
        hHi = fu;
      }
      if (fu <= fw || w === x) {
        v = w; fv = fw;
        w = u; fw = fu;
      } else if (fu <= fv || v === x || v === w) {
        v = u; fv = fu;
      }
    }
  }
  return null;
}

function nyquistDefaultStep(engine: Engine, predicate: Predicate): number {
  let fast = false;
  for (const b of predicate.bodies) if (FAST.has(b)) fast = true;
  const legacy = fast ? 0.125 : 1.0;

  const w = engine.world;
  const earthBuiltin = isEarthBuiltinWorld(w);
  const periods: number[] = [];

  if (predicate.usesWorldSpin === true || (predicate.usesWorldSpin === undefined && !earthBuiltin)) {
    const pRot = worldRotationPeriodDays(w, engine.worldSystem);
    if (pRot !== null && pRot > 0.0) periods.push(pRot);
  }

  const checkBodies = new Set<string>(predicate.bodies);
  if (predicate.usesWorldSuns) {
    for (const sid of w.emitters.suns) checkBodies.add(sid);
  }
  if (!earthBuiltin) checkBodies.add(w.observerBodyId);

  for (const bid of checkBodies) {
    for (const p of collectHierarchyPeriodsDays(engine, bid)) periods.push(p);
  }

  if (periods.length > 0) {
    let pMin = periods[0];
    for (let i = 1; i < periods.length; i++) {
      if (periods[i] < pMin) pMin = periods[i];
    }
    const nyquist = pMin / 16.0;
    if (nyquist < legacy) return nyquist;
  }
  return legacy;
}

export interface WhenOptions { step?: number; maxIntervals?: number }

/**
 * Solve for the time intervals within `[jdStart, jdEnd]` (UT Julian Days or
 * linear world days) where a {@link Predicate} holds. Predicates compose from
 * {@link aspect}, {@link inSign}, {@link retrograde}, {@link notRetrograde},
 * {@link aboveHorizon}, {@link inTwilight}, {@link inEclipse}, and the
 * {@link allOf}/{@link anyOf}/{@link notOf} combinators.
 *
 * Returned intervals are sorted and disjoint; endpoints touching the range
 * bounds are clamped. The default scan step is Nyquist-bounded by
 * `min(legacyStep, min(|P_rot|, min_i |P_orb,i|) / 16)` across active bodies
 * and the bound `WorldFrame`, with bracketed Brent/golden-section peak and dip
 * rescue and Illinois regula-falsi root polishing so grazing transits and
 * `notOf()` dropouts are never missed.
 *
 * @param engine The engine used to evaluate positions.
 * @param predicate A celestial or world-frame predicate.
 * @param jdStart Start of the search window (UT JD or linear world days).
 * @param jdEnd End of the search window (UT JD or linear world days).
 * @param opts `step` (scan resolution in days) and `maxIntervals`.
 * @returns Sorted, disjoint `[start, end]` intervals where the predicate holds.
 * @example
 * ```ts
 * const windows = when(
 *   engine,
 *   allOf(inSign("venus", "Taurus"), notRetrograde("mercury")),
 *   julianDay(2025, 1, 1), julianDay(2026, 1, 1),
 * );
 * ```
 */
export function when(
  engine: Engine, predicate: Predicate,
  jdStart: number, jdEnd: number, opts: WhenOptions = {},
): Interval[] {
  if (jdEnd < jdStart) return [];
  const step = opts.step !== undefined ? opts.step : nyquistDefaultStep(engine, predicate);
  if (!(Number.isFinite(step) && step > 0.0)) {
    throw new RangeError(`step must be positive and finite, got ${step}`);
  }
  const maxIntervals = opts.maxIntervals ?? 500;
  const f = (t: number): number => predicate(engine, t);
  const derivFn = predicate.deriv;
  const hasDeriv = derivFn !== undefined;

  const intervals: Interval[] = [];
  const t0 = jdStart;
  const y0 = f(t0);
  let openStart: number | null = y0 >= 0.0 ? t0 : null;

  if (jdEnd === jdStart) {
    return openStart !== null && maxIntervals > 0 ? [[jdStart, jdEnd]] : [];
  }

  const span = jdEnd - jdStart;
  const nSteps = Math.max(1, Math.ceil(span / step));
  const brentTol = Math.max(1e-9, Math.min(5e-6, (span / nSteps) * 1e-4));

  const emitCrossing = (tEdge: number, enteringTrue: boolean): void => {
    if (enteringTrue) {
      if (openStart === null) openStart = tEdge;
    } else if (openStart !== null && intervals.length < maxIntervals) {
      intervals.push([openStart, tEdge]);
      openStart = null;
    }
  };

  const rescueBracket = (
    a: number, ya: number, b: number, yb: number,
    xSeed: number | null, ySeed: number | null, isPeak: boolean,
  ): boolean => {
    if (intervals.length >= maxIntervals) return false;
    const hit = brentCrossing(f, a, ya, b, yb, xSeed, ySeed, isPeak, brentTol);
    if (hit === null) return false;
    const [tStar, yStar] = hit;
    let loA = a; let loYa = ya;
    let hiB = b; let hiYb = yb;
    if (xSeed !== null && ySeed !== null && xSeed > a && xSeed < b) {
      if (tStar < xSeed) {
        hiB = xSeed; hiYb = ySeed;
      } else {
        loA = xSeed; loYa = ySeed;
      }
    }
    const r1 = polishRoot(f, loA, tStar, loYa, yStar);
    const r2 = polishRoot(f, tStar, hiB, yStar, hiYb);
    if (isPeak) {
      emitCrossing(r1, true);
      emitCrossing(r2, false);
    } else {
      emitCrossing(r1, false);
      emitCrossing(r2, true);
    }
    return true;
  };

  let tPrev2: number | null = null;
  let yPrev2: number | null = null;
  let tPrev1 = t0;
  let yPrev1 = y0;
  let dPrev1 = hasDeriv ? derivFn!(engine, t0) : 0.0;
  let rescuedRightOf = -Infinity;

  for (let i = 1; i <= nSteps && intervals.length < maxIntervals; i++) {
    const tCur = i === nSteps ? jdEnd : jdStart + (span * i) / nSteps;
    const yCur = f(tCur);
    const dCur = hasDeriv ? derivFn!(engine, tCur) : 0.0;

    if ((yPrev1 < 0.0) !== (yCur < 0.0)) {
      const edge = polishRoot(f, tPrev1, tCur, yPrev1, yCur);
      emitCrossing(edge, yCur >= 0.0);
    } else if (hasDeriv) {
      if (yPrev1 < 0.0 && yCur < 0.0 && dPrev1 > 0.0 && dCur < 0.0) {
        rescueBracket(tPrev1, yPrev1, tCur, yCur, null, null, true);
      } else if (yPrev1 >= 0.0 && yCur >= 0.0 && dPrev1 < 0.0 && dCur > 0.0) {
        rescueBracket(tPrev1, yPrev1, tCur, yCur, null, null, false);
      }
    } else {
      // Left boundary bracket [t_0, t_1]
      if (i === 1) {
        if (yPrev1 < 0.0 && yCur < 0.0) {
          if (yPrev1 > yCur) {
            if (rescueBracket(tPrev1, yPrev1, tCur, yCur, null, null, true)) {
              rescuedRightOf = tCur;
            }
          } else if (yPrev1 === yCur) {
            const tm = 0.5 * (tPrev1 + tCur);
            const ym = f(tm);
            if (ym >= 0.0) {
              emitCrossing(polishRoot(f, tPrev1, tm, yPrev1, ym), true);
              emitCrossing(polishRoot(f, tm, tCur, ym, yCur), false);
              rescuedRightOf = tCur;
            } else if (ym > yPrev1) {
              if (rescueBracket(tPrev1, yPrev1, tCur, yCur, tm, ym, true)) {
                rescuedRightOf = tCur;
              }
            }
          }
        } else if (yPrev1 >= 0.0 && yCur >= 0.0) {
          if (yPrev1 < yCur) {
            if (rescueBracket(tPrev1, yPrev1, tCur, yCur, null, null, false)) {
              rescuedRightOf = tCur;
            }
          } else if (yPrev1 === yCur) {
            const tm = 0.5 * (tPrev1 + tCur);
            const ym = f(tm);
            if (ym < 0.0) {
              emitCrossing(polishRoot(f, tPrev1, tm, yPrev1, ym), false);
              emitCrossing(polishRoot(f, tm, tCur, ym, yCur), true);
              rescuedRightOf = tCur;
            } else if (ym < yPrev1) {
              if (rescueBracket(tPrev1, yPrev1, tCur, yCur, tm, ym, false)) {
                rescuedRightOf = tCur;
              }
            }
          }
        }
      }

      // Interior 3-point bracket [t_{i-2}, t_{i-1}, t_i]
      if (i >= 2 && tPrev2 !== null && yPrev2 !== null && tPrev1 > rescuedRightOf) {
        if (yPrev2 < 0.0 && yPrev1 < 0.0 && yCur < 0.0
          && yPrev1 > yPrev2 && yPrev1 >= yCur) {
          if (rescueBracket(tPrev2, yPrev2, tCur, yCur, tPrev1, yPrev1, true)) {
            rescuedRightOf = tCur;
          }
        } else if (yPrev2 >= 0.0 && yPrev1 >= 0.0 && yCur >= 0.0
          && yPrev1 < yPrev2 && yPrev1 <= yCur) {
          if (rescueBracket(tPrev2, yPrev2, tCur, yCur, tPrev1, yPrev1, false)) {
            rescuedRightOf = tCur;
          }
        }
      }

      // Right boundary bracket [t_{N-1}, t_N]
      if (i === nSteps && tCur > rescuedRightOf) {
        if (yPrev1 < 0.0 && yCur < 0.0) {
          if (yCur > yPrev1) {
            rescueBracket(tPrev1, yPrev1, tCur, yCur, null, null, true);
          } else if (yCur === yPrev1 && i > 1) {
            const tm = 0.5 * (tPrev1 + tCur);
            const ym = f(tm);
            if (ym >= 0.0) {
              emitCrossing(polishRoot(f, tPrev1, tm, yPrev1, ym), true);
              emitCrossing(polishRoot(f, tm, tCur, ym, yCur), false);
            } else if (ym > yPrev1) {
              rescueBracket(tPrev1, yPrev1, tCur, yCur, tm, ym, true);
            }
          }
        } else if (yPrev1 >= 0.0 && yCur >= 0.0) {
          if (yCur < yPrev1) {
            rescueBracket(tPrev1, yPrev1, tCur, yCur, null, null, false);
          } else if (yCur === yPrev1 && i > 1) {
            const tm = 0.5 * (tPrev1 + tCur);
            const ym = f(tm);
            if (ym < 0.0) {
              emitCrossing(polishRoot(f, tPrev1, tm, yPrev1, ym), false);
              emitCrossing(polishRoot(f, tm, tCur, ym, yCur), true);
            } else if (ym < yPrev1) {
              rescueBracket(tPrev1, yPrev1, tCur, yCur, tm, ym, false);
            }
          }
        }
      }
    }

    tPrev2 = tPrev1;
    yPrev2 = yPrev1;
    tPrev1 = tCur;
    yPrev1 = yCur;
    dPrev1 = dCur;
  }

  if (openStart !== null && intervals.length < maxIntervals) {
    intervals.push([openStart, jdEnd]);
  }
  return intervals;
}
