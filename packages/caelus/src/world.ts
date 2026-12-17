/**
 * caelus world -- WorldFrame, dual-mode planetary orientation
 * (`earth_builtin` | `authored_obliquity` | `iau_icrf`), exact spherical-
 * exponential (`erfcx`) refraction, and planetocentric topocentric coordinates.
 *
 * Mirror of the Python reference (`python/astroengine/world.py`).
 * Zero runtime dependencies and zero I/O.
 */
import {
  ARCSEC, DEG, J2000, mod, equatorial, jdTT, trueObliquity, State6,
} from "./core.js";
import {
  azAlt as earthAzAlt,
  refractApparentToTrue as earthRefractAppToTrue,
  refractTrueToApparent as earthRefractTrueToApp,
} from "./pheno.js";
import type { TwilightStage } from "./skyview.js";
import type { BodyId, Engine, Observer } from "./chart.js";
import {
  AU_KM,
  LIGHT_SPEED_AU_PER_DAY,
  SOLAR_SYSTEM_BODIES,
  STANDARD_GM_KM3_S2,
  SyntheticSystem,
  WorldDiagnosis,
  WorldIssue,
  WorldIssueCode,
  deriveKeplerPeriodDays,
  diagnoseSyntheticSystem,
  evaluateSyntheticSystem6,
  rotateEquatorialToSystem,
} from "./synthetic.js";

const TWO_PI = 2.0 * Math.PI;

/** Caelus J2000 ICRF-to-ecliptic obliquity (84381.448 arcsec, radians). */
export const EPS0_FRAME_RAD = 84381.448 * ARCSEC;

const COS_EPS0 = Math.cos(EPS0_FRAME_RAD);
const SIN_EPS0 = Math.sin(EPS0_FRAME_RAD);
const SQRT_PI = Math.sqrt(Math.PI);
const INV_SQRT_PI = 0.56418958354775628694807945156077;
const TWO_MINUS_SQRT2 = 2.0 - Math.sqrt(2.0);

/** Below-horizon smooth C1 Hermite taper width (degrees) for `exponential_erfcx`. */
const BELOW_HORIZON_RAMP_DEG = 3.0;

// ---------------------------------------------------------------- public types

/** Reference oblate spheroid (equatorial radius in km and flattening `f = (a - c) / a`). */
export interface WorldEllipsoid {
  readonly equatorialRadiusKm: number;
  readonly flattening: number;
}

/** One periodic nutation/precession term for `iau_icrf` pole or prime meridian. */
export interface IauPeriodicTerm {
  readonly ampDeg: number;
  readonly phaseDeg: number;
  /** Rate in deg/century for `alphaTerms`/`deltaTerms`, or deg/day for `wTerms`. */
  readonly rateDeg: number;
}

/** Explicit orbital parameters for a tidally locked observer body when not derived from a bound SyntheticSystem. */
export interface TidalOrbitParams {
  readonly nodeDeg?: number;
  readonly periDeg?: number;
  readonly m0Deg?: number;
  readonly periodDays: number;
  readonly epochJd?: number;
}

/** Discriminated orientation model for a {@link WorldFrame}. */
export type WorldOrientation =
  | { readonly mode: "earth_builtin" }
  | {
    readonly mode: "authored_obliquity";
    readonly obliquityDeg: number;
    readonly equinoxLonDeg?: number;
    readonly precessionArcsecPerYr?: number;
    readonly epochJd?: number;
    readonly primeMeridianDeg?: number;
    readonly rotationPeriodDays: number | "tidally_locked";
    readonly tidalOrbit?: TidalOrbitParams;
  }
  | {
    readonly mode: "iau_icrf";
    readonly epochJd?: number;
    readonly alpha0Deg: number;
    readonly alphaDotDegPerCy?: number;
    readonly delta0Deg: number;
    readonly deltaDotDegPerCy?: number;
    readonly w0Deg: number;
    readonly wDotDegPerDay: number;
    readonly w2DegPerDay2?: number;
    readonly alphaTerms?: readonly IauPeriodicTerm[];
    readonly deltaTerms?: readonly IauPeriodicTerm[];
    readonly wTerms?: readonly IauPeriodicTerm[];
  };

/** Timescale policy for a {@link WorldFrame}. */
export type WorldTimescale = "earth_ut_tt" | "linear_t";

/** Explicit twilight solar depression thresholds (negative degrees). */
export interface WorldTwilightThresholds {
  readonly civilDeg: number;
  readonly nauticalDeg: number;
  readonly astronomicalDeg: number;
}

/** Atmospheric refraction & scattering model for a {@link WorldFrame} (`null` means vacuum). */
export type WorldAtmosphere =
  | {
    readonly model: "earth_saemundsson";
    readonly pressureHpa?: number;
    readonly tempC?: number;
    readonly scaleHeightKm?: number;
    readonly zenithExtinctionMag?: number;
    readonly twilight?: WorldTwilightThresholds;
  }
  | {
    readonly model: "exponential_erfcx";
    readonly datumPressureHpa: number;
    readonly datumTempK: number;
    readonly refractivityStp: number;
    readonly scaleHeightKm: number;
    readonly zenithExtinctionMag?: number;
    readonly twilight?: WorldTwilightThresholds;
  };

/** Active light emitters and visible planets for a {@link WorldFrame}. */
export interface WorldEmitters {
  readonly suns: readonly string[];
  readonly moons: readonly string[];
  readonly planets?: readonly string[];
}

/** Complete observer world definition bound via {@link Engine.withWorld}. */
export interface WorldFrame {
  readonly id: string;
  readonly observerBodyId: string;
  readonly ellipsoid: WorldEllipsoid;
  readonly orientation: WorldOrientation;
  readonly timescale: WorldTimescale;
  readonly atmosphere: WorldAtmosphere | null;
  readonly emitters: WorldEmitters;
}

/** Diurnal horizon regime for multi-sun / polar / tidally locked worlds. */
export type HorizonRegime =
  | "diurnal_cycle"
  | "circumpolar_day"
  | "circumpolar_night"
  | "tidally_locked_day"
  | "tidally_locked_night";

/** Per-sun topocentric emitter summary for multi-sun `sceneGeometry`. */
export interface SceneEmitterBody {
  readonly id: string;
  readonly azimuthDeg: number;
  readonly altitudeTrueDeg: number;
  readonly altitudeApparentDeg: number;
  readonly distanceAu: number;
  readonly angularDiameterDeg: number;
  readonly fluxWeight: number;
  readonly aboveHorizon: boolean;
  readonly twilightStage: TwilightStage;
}

/** Per-moon topocentric summary for multi-moon `sceneGeometry`. */
export interface SceneMoonBody {
  readonly id: string;
  readonly azimuthDeg: number;
  readonly altitudeTrueDeg: number;
  readonly altitudeApparentDeg: number;
  readonly distanceAu: number;
  readonly angularDiameterDeg: number;
  readonly illum: number;
  readonly phaseAngleDeg: number;
  readonly aboveHorizon: boolean;
}

/** Multi-body diurnal and twilight summary with typed-null polar/tidal regimes. */
export interface MultiBodyDiurnalSummary {
  readonly horizonRegime: HorizonRegime;
  readonly stage: TwilightStage;
  readonly nextStage: TwilightStage | null;
  readonly minutesToNextTwilight: number | null;
  readonly effectiveDepressionDeg: number;
  readonly suns: readonly SceneEmitterBody[];
  readonly moons: readonly SceneMoonBody[];
}

/** Options for world refraction helpers. */
export interface WorldRefractOptions {
  /** Signed observer elevation above datum in meters (e.g. `-2500` for Jezero Crater). */
  readonly elevationM?: number;
}

/** Options for {@link topocentricWorldAzAlt}. */
export interface WorldTopocentricOptions {
  /** Signed observer elevation above datum in meters. Defaults to `0`. */
  readonly elevationM?: number;
  /** Include geometric horizon dip (`-acos(a_w / (a_w + h_m/1000))`) in `horizonDipDeg`. Defaults to `false`. */
  readonly includeDip?: boolean;
  /** Override `engine.world`. */
  readonly world?: WorldFrame;
  /** Override bound SyntheticSystem (used for tidally locked observer orbit lookup). */
  readonly system?: SyntheticSystem | null;
}

/** Topocentric sky geometry returned by {@link topocentricWorldAzAlt}. */
export interface WorldTopocentricResult {
  readonly azimuthDeg: number;
  readonly altitudeTrueDeg: number;
  readonly altitudeApparentDeg: number;
  readonly refractionDeg: number;
  readonly horizonDipDeg: number;
  readonly distanceAu: number;
  readonly raDeg: number;
  readonly decDeg: number;
  readonly lonDeg: number;
  readonly latDeg: number;
}

/** Options for {@link validateWorldFrame}. */
export interface ValidateWorldOptions {
  readonly system?: SyntheticSystem;
  readonly knownExternalBodies?: Iterable<string>;
  readonly allowSolarSystemParents?: boolean;
  readonly elevationM?: number;
}

/** Internal observer surface basis in ecliptic J2000 coordinates (AU, AU/day). */
export interface WorldSurfaceFrame {
  readonly rSurfEcl: [number, number, number];
  readonly vSurfEcl: [number, number, number];
  readonly eastEcl: [number, number, number];
  readonly northEcl: [number, number, number];
  readonly upEcl: [number, number, number];
  readonly eqXEcl: [number, number, number];
  readonly eqYEcl: [number, number, number];
  readonly eqZEcl: [number, number, number];
  readonly wRad: number;
  readonly wDotRadDay: number;
}

/** Internal apparent place result for non-Earth WorldFrame evaluation. */
export interface WorldApparentResult {
  readonly uApp: [number, number, number];
  readonly dist: number;
  readonly lonRad: number;
  readonly latRad: number;
  readonly raRad: number;
  readonly decRad: number;
  readonly frame: WorldSurfaceFrame | null;
}

// ------------------------------------------------------------------ Cody erfcx
// Cody (1969), "Rational Chebyshev Approximations for the Error Function",
// Math. Comp. 23, 631-637. Pure IEEE-754 double arithmetic, < 1.5e-15 relative
// error on [0, inf), zero overflow for large x, exact parity with Python.
const ERFCX_A_P = [
  3.16112374387056560e00,
  1.13864154151050156e02,
  3.77485237685302021e02,
  3.20937758913846947e03,
  1.85777706184603153e-1,
] as const;
const ERFCX_A_Q = [
  2.36012909523441209e01,
  2.44024637934444173e02,
  1.28261652607737228e03,
  2.84423683343917062e03,
] as const;
const ERFCX_C_P = [
  5.64188496988670089e-1,
  8.88314979438837594e0,
  6.61191906371416295e1,
  2.98635138197400131e2,
  8.81952221241769090e2,
  1.71204761263407058e3,
  2.05107837782607147e3,
  1.23033935479799725e3,
  2.15311535474403846e-8,
] as const;
const ERFCX_C_Q = [
  1.57449261107098347e1,
  1.17693950891312499e2,
  5.37181101862009858e2,
  1.62138957456669019e3,
  3.29079923573345963e3,
  4.36261909014324716e3,
  3.43936767414372164e3,
  1.23033935480374942e3,
] as const;
const ERFCX_D_P = [
  3.05326634961232344e-1,
  3.60344899949804439e-1,
  1.25781726111229246e-1,
  1.60837851487422766e-2,
  6.58749161529837803e-4,
  1.63153871373020978e-2,
] as const;
const ERFCX_D_Q = [
  2.56852019228982242e0,
  1.87295284992346047e0,
  5.27905102951428412e-1,
  6.05183413124413191e-2,
  2.33520497626869185e-3,
] as const;

/**
 * Scaled complementary error function `exp(x^2) * erfc(x)` using Cody's (1969)
 * rational Chebyshev approximation. Overflow-safe for arbitrarily large `x > 0`
 * with `< 1.5e-15` relative error and bit-parity with Python.
 */
export function erfcx(x: number): number {
  if (x < 0.0) {
    return 2.0 * Math.exp(x * x) - erfcx(-x);
  }
  if (x < 0.46875) {
    const z = x * x;
    let xnum = ERFCX_A_P[4] * z;
    let xden = z;
    for (let i = 0; i < 3; i++) {
      xnum = (xnum + ERFCX_A_P[i]) * z;
      xden = (xden + ERFCX_A_Q[i]) * z;
    }
    const erfVal = (x * (xnum + ERFCX_A_P[3])) / (xden + ERFCX_A_Q[3]);
    return Math.exp(z) * (1.0 - erfVal);
  }
  if (x <= 4.0) {
    let xnum = ERFCX_C_P[8] * x;
    let xden = x;
    for (let i = 0; i < 7; i++) {
      xnum = (xnum + ERFCX_C_P[i]) * x;
      xden = (xden + ERFCX_C_Q[i]) * x;
    }
    return (xnum + ERFCX_C_P[7]) / (xden + ERFCX_C_Q[7]);
  }
  const z = 1.0 / (x * x);
  let xnum = ERFCX_D_P[5] * z;
  let xden = z;
  for (let i = 0; i < 4; i++) {
    xnum = (xnum + ERFCX_D_P[i]) * z;
    xden = (xden + ERFCX_D_Q[i]) * z;
  }
  return (INV_SQRT_PI - (z * (xnum + ERFCX_D_P[4])) / (xden + ERFCX_D_Q[4])) / x;
}

// --------------------------------------------------------------- frame helpers

function isFiniteNum(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

function clamp1(x: number): number {
  if (x > 1.0) return 1.0;
  if (x < -1.0) return -1.0;
  return x;
}

function dot3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** True when `world` delegates identically to Caelus's v0.26 Earth pipeline. */
export function isEarthBuiltinWorld(world: WorldFrame | null | undefined): boolean {
  if (!world) return true;
  return (
    world.orientation.mode === "earth_builtin"
    && world.observerBodyId === "earth"
    && world.timescale === "earth_ut_tt"
  );
}

/** Convert caller time `t` (JD UT or linear days) to dynamical time `jde`. */
export function worldTimeToJde(world: WorldFrame, t: number): number {
  return world.timescale === "linear_t" ? t : jdTT(t);
}

/** Rotate a 3-vector from ICRF equatorial J2000 to Caelus ecliptic J2000 (`EPS0_FRAME_RAD`). */
export function icrfToEclJ2000(
  v: readonly [number, number, number],
): [number, number, number] {
  return [
    v[0],
    v[1] * COS_EPS0 + v[2] * SIN_EPS0,
    -v[1] * SIN_EPS0 + v[2] * COS_EPS0,
  ];
}

/** Exact inverse of {@link icrfToEclJ2000}: ecliptic J2000 to ICRF equatorial J2000. */
export function eclJ2000ToIcrf(
  v: readonly [number, number, number],
): [number, number, number] {
  return [
    v[0],
    v[1] * COS_EPS0 - v[2] * SIN_EPS0,
    v[1] * SIN_EPS0 + v[2] * COS_EPS0,
  ];
}

// ------------------------------------------------------------------ refraction

/**
 * Geometric horizon depression angle in degrees (`<= 0`) for an elevated
 * observer (`elevationM > 0`). Returns `0.0` when `elevationM <= 0`.
 */
export function horizonDipDeg(world: WorldFrame, elevationM = 0.0): number {
  if (!(elevationM > 0.0)) return 0.0;
  const aW = world.ellipsoid.equatorialRadiusKm;
  const ratio = aW / (aW + elevationM / 1000.0);
  return -Math.acos(clamp1(ratio)) / DEG;
}

interface ErfcxParams {
  kappa: number;
  eta: number;
  beta: number;
  etaEff: number;
  s2: number;
  r0Deg: number;
  y1p: number;
}

function erfcxAtmParams(world: WorldFrame, elevationM: number): ErfcxParams {
  const atm = world.atmosphere;
  if (!atm || atm.model !== "exponential_erfcx") {
    throw new Error("erfcxAtmParams requires an exponential_erfcx atmosphere");
  }
  const aW = world.ellipsoid.equatorialRadiusKm;
  const pLoc = atm.datumPressureHpa * Math.exp(-elevationM / (1000.0 * atm.scaleHeightKm));
  const kappa = atm.refractivityStp * (pLoc / 1013.25) * (273.15 / atm.datumTempK);
  const eta = atm.scaleHeightKm / aW;
  const beta = kappa / eta;
  if (beta >= 1.0) {
    throw new RangeError(
      `super_refractive_trapping: beta=${beta.toFixed(4)} >= 1.0 `
      + "(rays curve faster than planet surface)",
    );
  }
  const etaEff = eta * (1.0 - TWO_MINUS_SQRT2 * beta);
  const s2 = Math.sqrt(2.0 * etaEff);
  const r0Rad = kappa * (SQRT_PI / s2); // erfcx(0) === 1.0
  const r0Deg = r0Rad / DEG;
  const betaEff = kappa / etaEff;
  const y1p = -betaEff / (1.0 + betaEff);
  return { kappa, eta, beta, etaEff, s2, r0Deg, y1p };
}

function erfcxRAppAndDeriv(
  hAppRad: number, kappa: number, s2: number,
): [number, number] {
  const sh = Math.sin(hAppRad);
  const ch = Math.cos(hAppRad);
  const u = sh / s2;
  const eVal = erfcx(u);
  const pref = kappa * (SQRT_PI / s2);
  const rRad = pref * ch * eVal;
  const drDh = (kappa / s2) * (
    SQRT_PI * eVal * ((2.0 * ch * ch) / (s2 * s2) - 1.0) * sh
    - (2.0 * ch * ch) / s2
  );
  return [rRad, drDh];
}

/**
 * Convert apparent altitude (deg) to true geometric altitude (deg) under
 * `world.atmosphere`. Airless worlds (`atmosphere: null`) return the input
 * identically (`0.0` refraction); `earth_saemundsson` delegates to Bennett;
 * `exponential_erfcx` evaluates the spherical-exponential `erfcx` integral
 * with exact reciprocity through the below-horizon C1 Hermite taper.
 */
export function refractWorldApparentToTrue(
  altAppDeg: number, world: WorldFrame, opts: WorldRefractOptions = {},
): number {
  const atm = world.atmosphere;
  if (atm === null) return altAppDeg;
  if (atm.model === "earth_saemundsson") {
    return earthRefractAppToTrue(altAppDeg, atm.pressureHpa ?? 1013.25, atm.tempC ?? 15.0);
  }
  const elevationM = opts.elevationM ?? 0.0;
  const { kappa, s2, r0Deg, y1p } = erfcxAtmParams(world, elevationM);

  if (altAppDeg >= 0.0) {
    const hRad = altAppDeg * DEG;
    const sh = Math.sin(hRad);
    const ch = Math.cos(hRad);
    const rRad = kappa * ch * (SQRT_PI / s2) * erfcx(sh / s2);
    return altAppDeg - rRad / DEG;
  }

  const hMin = -r0Deg - BELOW_HORIZON_RAMP_DEG;
  if (altAppDeg <= hMin) return altAppDeg;

  const w = BELOW_HORIZON_RAMP_DEG;
  let hG = hMin + ((altAppDeg - hMin) / (w + r0Deg)) * w;
  for (let iter = 0; iter < 8; iter++) {
    let u = (hG - hMin) / w;
    if (u < 0.0) u = 0.0;
    else if (u > 1.0) u = 1.0;
    const u2 = u * u;
    const u3 = u2 * u;
    const dh = (3.0 * u2 - 2.0 * u3) * r0Deg + (u3 - u2) * (w * y1p);
    const dhDu = (6.0 * u - 6.0 * u2) * r0Deg + (3.0 * u2 - 2.0 * u) * (w * y1p);
    const f = hG + dh - altAppDeg;
    const fp = 1.0 + dhDu / w;
    const step = f / fp;
    hG -= step;
    if (Math.abs(step) <= 1e-13) break;
  }
  return hG;
}

/**
 * Convert true geometric altitude (deg) to apparent altitude (deg) under
 * `world.atmosphere`. Airless worlds (`atmosphere: null`) return the input
 * identically (`0.0` refraction); `earth_saemundsson` delegates to Saemundsson
 * for Gate G1 Earth identity; `exponential_erfcx` inverts `R_app(h_app)` to
 * `< 1e-15` rad above `-R0` and tapers smoothly with a C1 cubic Hermite ramp
 * over `[-R0 - 3 deg, -R0]`.
 */
export function refractWorldTrueToApparent(
  altGeomDeg: number, world: WorldFrame, opts: WorldRefractOptions = {},
): number {
  const atm = world.atmosphere;
  if (atm === null) return altGeomDeg;
  if (atm.model === "earth_saemundsson") {
    return earthRefractTrueToApp(altGeomDeg, atm.pressureHpa ?? 1013.25, atm.tempC ?? 15.0);
  }
  const elevationM = opts.elevationM ?? 0.0;
  const { kappa, s2, r0Deg, y1p } = erfcxAtmParams(world, elevationM);

  if (altGeomDeg >= -r0Deg) {
    const hGeomRad = altGeomDeg * DEG;
    const hSeed = hGeomRad > 0.0 ? hGeomRad : 0.0;
    const [rSeed] = erfcxRAppAndDeriv(hSeed, kappa, s2);
    let hApp = hGeomRad + rSeed;
    if (hApp < 0.0) hApp = 0.0;
    for (let iter = 0; iter < 6; iter++) {
      const [rVal, drDh] = erfcxRAppAndDeriv(hApp, kappa, s2);
      const f = hApp - rVal - hGeomRad;
      const fp = 1.0 - drDh;
      const step = f / fp;
      hApp -= step;
      if (hApp < 0.0) hApp = 0.0;
      if (Math.abs(step) <= 1e-15) break;
    }
    return hApp / DEG;
  }

  const hMin = -r0Deg - BELOW_HORIZON_RAMP_DEG;
  if (altGeomDeg <= hMin) return altGeomDeg;

  const w = BELOW_HORIZON_RAMP_DEG;
  const u = (altGeomDeg - hMin) / w;
  const u2 = u * u;
  const u3 = u2 * u;
  const dh = (3.0 * u2 - 2.0 * u3) * r0Deg + (u3 - u2) * (w * y1p);
  return altGeomDeg + dh;
}

/**
 * True geometric altitude threshold (deg) of the visible horizon
 * (`-R_0 + dip` when `includeDip` is true and `elevationM > 0`).
 */
export function worldHorizonAltitudeDeg(
  world: WorldFrame,
  opts: { elevationM?: number; includeDip?: boolean } = {},
): number {
  const elevationM = opts.elevationM ?? 0.0;
  const dip = opts.includeDip ? horizonDipDeg(world, elevationM) : 0.0;
  const atm = world.atmosphere;
  if (atm === null) return dip;
  if (atm.model === "earth_saemundsson") {
    const p = atm.pressureHpa ?? 1013.25;
    const tc = atm.tempC ?? 15.0;
    const scale = (p / 1010.0) * (283.0 / (273.0 + tc));
    return -(34.076 / 60.0) * scale + dip;
  }
  const { r0Deg } = erfcxAtmParams(world, elevationM);
  return -r0Deg + dip;
}

// ----------------------------------------------------------- orientation & ENU

function resolveSystemGm(bodyId: string, system: SyntheticSystem): number | undefined {
  for (const b of system.bodies) {
    if (b.id === bodyId) {
      if (b.mode === "binary_pair") {
        const gA = b.primary.physical?.gmKm3S2;
        const gB = b.secondary.physical?.gmKm3S2;
        return isFiniteNum(gA) && isFiniteNum(gB) ? gA + gB : undefined;
      }
      if (b.mode === "placement") return undefined;
      return b.physical?.gmKm3S2;
    }
    if (b.mode === "binary_pair") {
      if (b.primary.id === bodyId) return b.primary.physical?.gmKm3S2;
      if (b.secondary.id === bodyId) return b.secondary.physical?.gmKm3S2;
    }
  }
  return STANDARD_GM_KM3_S2[bodyId];
}

function resolveTidalOrbit(
  world: WorldFrame, system: SyntheticSystem | null | undefined,
): [number, number, number, number, number, number] {
  const ori = world.orientation;
  if (ori.mode !== "authored_obliquity") {
    throw new Error("resolveTidalOrbit requires authored_obliquity orientation");
  }
  if (ori.tidalOrbit) {
    return [
      ori.tidalOrbit.nodeDeg ?? 0.0,
      ori.tidalOrbit.periDeg ?? 0.0,
      ori.tidalOrbit.m0Deg ?? 0.0,
      ori.tidalOrbit.periodDays,
      ori.tidalOrbit.epochJd ?? ori.epochJd ?? J2000,
      Math.PI,
    ];
  }
  if (!system) {
    throw new RangeError(
      `world '${world.id}': rotationPeriodDays='tidally_locked' requires `
      + "either orientation.tidalOrbit or a bound SyntheticSystem containing observerBodyId",
    );
  }
  const obsId = world.observerBodyId;
  for (const b of system.bodies) {
    if (b.id === obsId) {
      if (b.mode === "kepler") {
        let period = b.periodDays;
        if (period === undefined) {
          const aAu = b.a !== undefined ? b.a : b.aKm !== undefined ? b.aKm / AU_KM : NaN;
          const gmP = b.parentId !== undefined ? resolveSystemGm(b.parentId, system) : undefined;
          const gmC = b.physical?.gmKm3S2;
          if (!(isFiniteNum(aAu) && aAu > 0 && isFiniteNum(gmP) && gmP > 0)) {
            throw new RangeError(
              `world '${world.id}': cannot derive tidally locked orbital period for '${obsId}'`,
            );
          }
          period = deriveKeplerPeriodDays(aAu, gmP + (isFiniteNum(gmC) ? gmC : 0.0));
        }
        return [b.node, b.peri, b.M0, period, b.epoch ?? 0.0, Math.PI];
      }
      if (b.mode === "periodic") {
        return [0.0, 0.0, b.phaseDeg, b.periodDays, b.epoch ?? 0.0, Math.PI];
      }
      throw new RangeError(
        `world '${world.id}': cannot derive tidal-lock spin from observer node mode '${b.mode}'`,
      );
    }
    if (b.mode === "binary_pair" && (b.primary.id === obsId || b.secondary.id === obsId)) {
      let period = b.periodDays;
      if (period === undefined) {
        const aAu = b.a !== undefined ? b.a : b.aKm !== undefined ? b.aKm / AU_KM : NaN;
        const gA = b.primary.physical?.gmKm3S2;
        const gB = b.secondary.physical?.gmKm3S2;
        if (!(isFiniteNum(aAu) && aAu > 0 && isFiniteNum(gA) && isFiniteNum(gB))) {
          throw new RangeError(
            `world '${world.id}': cannot derive binary_pair orbital period for '${obsId}'`,
          );
        }
        period = deriveKeplerPeriodDays(aAu, gA + gB);
      }
      const shift = b.primary.id === obsId ? 0.0 : Math.PI;
      return [b.node, b.peri, b.M0, period, b.epoch ?? 0.0, shift];
    }
  }
  throw new RangeError(
    `world '${world.id}': tidally locked observerBodyId '${obsId}' not found in bound SyntheticSystem`,
  );
}

function geodeticRadiiAu(
  world: WorldFrame, phiRad: number, elevationM: number,
): [number, number] {
  const aW = world.ellipsoid.equatorialRadiusKm;
  const fW = world.ellipsoid.flattening;
  const e2 = fW * (2.0 - fW);
  const sPhi = Math.sin(phiRad);
  const cPhi = Math.cos(phiRad);
  const nKm = aW / Math.sqrt(1.0 - e2 * sPhi * sPhi);
  const hKm = elevationM / 1000.0;
  const rhoPar = ((nKm + hKm) * cPhi) / AU_KM;
  const rhoPerp = ((nKm * (1.0 - e2) + hKm) * sPhi) / AU_KM;
  return [rhoPar, rhoPerp];
}

/**
 * Evaluate IAU ICRF pole and prime meridian
 * `[alphaRad, deltaRad, wRad, alphaDotRadDay, deltaDotRadDay, wDotRadDay]` at `jde`.
 */
export function evaluateIauPoleAndW(
  orientation: Extract<WorldOrientation, { mode: "iau_icrf" }>,
  jde: number,
): [number, number, number, number, number, number] {
  const epochJd = orientation.epochJd ?? J2000;
  const d = jde - epochJd;
  const tCy = d / 36525.0;
  const invCy = 1.0 / 36525.0;

  let alphaDeg = orientation.alpha0Deg + (orientation.alphaDotDegPerCy ?? 0.0) * tCy;
  let alphaDotDegD = (orientation.alphaDotDegPerCy ?? 0.0) * invCy;
  if (orientation.alphaTerms) {
    for (const term of orientation.alphaTerms) {
      const ang = (term.phaseDeg + term.rateDeg * tCy) * DEG;
      alphaDeg += term.ampDeg * Math.sin(ang);
      alphaDotDegD += term.ampDeg * Math.cos(ang) * (term.rateDeg * invCy * DEG);
    }
  }

  let deltaDeg = orientation.delta0Deg + (orientation.deltaDotDegPerCy ?? 0.0) * tCy;
  let deltaDotDegD = (orientation.deltaDotDegPerCy ?? 0.0) * invCy;
  if (orientation.deltaTerms) {
    for (const term of orientation.deltaTerms) {
      const ang = (term.phaseDeg + term.rateDeg * tCy) * DEG;
      deltaDeg += term.ampDeg * Math.cos(ang);
      deltaDotDegD -= term.ampDeg * Math.sin(ang) * (term.rateDeg * invCy * DEG);
    }
  }

  const w2 = orientation.w2DegPerDay2 ?? 0.0;
  const wDotBase = orientation.wDotDegPerDay;
  let wDeg = orientation.w0Deg + wDotBase * d + w2 * d * d;
  let wDotDegD = wDotBase + 2.0 * w2 * d;
  if (orientation.wTerms) {
    for (const term of orientation.wTerms) {
      const ang = (term.phaseDeg + term.rateDeg * d) * DEG;
      wDeg += term.ampDeg * Math.sin(ang);
      wDotDegD += term.ampDeg * Math.cos(ang) * (term.rateDeg * DEG);
    }
  }

  return [
    alphaDeg * DEG,
    deltaDeg * DEG,
    wDeg * DEG,
    alphaDotDegD * DEG,
    deltaDotDegD * DEG,
    wDotDegD * DEG,
  ];
}

/**
 * Compute observer surface offset, velocity, local ENU basis, and body
 * equatorial basis in system ecliptic J2000 coordinates (AU, AU/day).
 */
export function worldSurfaceFrameEcl(
  world: WorldFrame,
  jde: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM = 0.0,
  system?: SyntheticSystem | null,
): WorldSurfaceFrame {
  const ori = world.orientation;
  const phi = latDeg * DEG;
  const lam = lonEastDeg * DEG;
  const sPhi = Math.sin(phi);
  const cPhi = Math.cos(phi);
  const [rhoPar, rhoPerp] = geodeticRadiiAu(world, phi, elevationM);

  if (ori.mode === "authored_obliquity") {
    const epsDeg = ori.obliquityDeg;
    const lam0Deg = ori.equinoxLonDeg ?? 0.0;
    const precAsYr = ori.precessionArcsecPerYr ?? 0.0;
    const epochJd = ori.epochJd ?? J2000;
    const w0Deg = ori.primeMeridianDeg ?? 0.0;

    const lamEqDeg = lam0Deg + (precAsYr / 3600.0) * ((jde - epochJd) / 365.25);
    const lamDotRadDay = (precAsYr * ARCSEC) / 365.25;

    let wRad: number;
    let wDot: number;
    if (ori.rotationPeriodDays === "tidally_locked") {
      const [nodeD, periD, m0D, pOrb, epOrb, shift] = resolveTidalOrbit(world, system);
      wDot = TWO_PI / pOrb;
      wRad = w0Deg * DEG + (nodeD + periD + m0D) * DEG + wDot * (jde - epOrb) + shift;
    } else {
      const pRot = ori.rotationPeriodDays;
      if (pRot === 0.0) throw new RangeError("rotationPeriodDays cannot be 0");
      wDot = TWO_PI / pRot;
      wRad = w0Deg * DEG + wDot * (jde - epochJd);
    }

    const theta = wRad + lam;
    const cTh = Math.cos(theta);
    const sTh = Math.sin(theta);

    const eEq: [number, number, number] = [-sTh, cTh, 0.0];
    const nEq: [number, number, number] = [-sPhi * cTh, -sPhi * sTh, cPhi];
    const uEq: [number, number, number] = [cPhi * cTh, cPhi * sTh, sPhi];
    const rEq: [number, number, number] = [rhoPar * cTh, rhoPar * sTh, rhoPerp];
    const vEq: [number, number, number] = [-wDot * rhoPar * sTh, wDot * rhoPar * cTh, 0.0];

    const rEcl = rotateEquatorialToSystem(rEq, epsDeg, lamEqDeg);
    const vRot = rotateEquatorialToSystem(vEq, epsDeg, lamEqDeg);
    const vEcl: [number, number, number] = [
      vRot[0] - lamDotRadDay * rEcl[1],
      vRot[1] + lamDotRadDay * rEcl[0],
      vRot[2],
    ];
    return {
      rSurfEcl: rEcl,
      vSurfEcl: vEcl,
      eastEcl: rotateEquatorialToSystem(eEq, epsDeg, lamEqDeg),
      northEcl: rotateEquatorialToSystem(nEq, epsDeg, lamEqDeg),
      upEcl: rotateEquatorialToSystem(uEq, epsDeg, lamEqDeg),
      eqXEcl: rotateEquatorialToSystem([1.0, 0.0, 0.0], epsDeg, lamEqDeg),
      eqYEcl: rotateEquatorialToSystem([0.0, 1.0, 0.0], epsDeg, lamEqDeg),
      eqZEcl: rotateEquatorialToSystem([0.0, 0.0, 1.0], epsDeg, lamEqDeg),
      wRad,
      wDotRadDay: wDot,
    };
  }

  if (ori.mode === "iau_icrf") {
    const [alpha, delta, wRad, alphaDot, deltaDot, wDot] = evaluateIauPoleAndW(ori, jde);
    const sa = Math.sin(alpha); const ca = Math.cos(alpha);
    const sd = Math.sin(delta); const cd = Math.cos(delta);

    const xQ: [number, number, number] = [-sa, ca, 0.0];
    const zP: [number, number, number] = [cd * ca, cd * sa, sd];
    const yQ: [number, number, number] = [-sd * ca, -sd * sa, cd];

    const theta = wRad + lam;
    const cTh = Math.cos(theta);
    const sTh = Math.sin(theta);

    const uMer: [number, number, number] = [
      cTh * xQ[0] + sTh * yQ[0],
      cTh * xQ[1] + sTh * yQ[1],
      cTh * xQ[2] + sTh * yQ[2],
    ];
    const eIcrf: [number, number, number] = [
      -sTh * xQ[0] + cTh * yQ[0],
      -sTh * xQ[1] + cTh * yQ[1],
      -sTh * xQ[2] + cTh * yQ[2],
    ];
    const nIcrf: [number, number, number] = [
      -sPhi * uMer[0] + cPhi * zP[0],
      -sPhi * uMer[1] + cPhi * zP[1],
      -sPhi * uMer[2] + cPhi * zP[2],
    ];
    const uIcrf: [number, number, number] = [
      cPhi * uMer[0] + sPhi * zP[0],
      cPhi * uMer[1] + sPhi * zP[1],
      cPhi * uMer[2] + sPhi * zP[2],
    ];
    const rIcrf: [number, number, number] = [
      rhoPar * uMer[0] + rhoPerp * zP[0],
      rhoPar * uMer[1] + rhoPerp * zP[1],
      rhoPar * uMer[2] + rhoPerp * zP[2],
    ];

    const dxQ: [number, number, number] = [-ca * alphaDot, -sa * alphaDot, 0.0];
    const dzP: [number, number, number] = [
      -cd * sa * alphaDot - sd * ca * deltaDot,
      cd * ca * alphaDot - sd * sa * deltaDot,
      cd * deltaDot,
    ];
    const dyQ: [number, number, number] = [
      sd * sa * alphaDot - cd * ca * deltaDot,
      -sd * ca * alphaDot - cd * sa * deltaDot,
      -sd * deltaDot,
    ];
    const vIcrf: [number, number, number] = [
      rhoPar * (wDot * eIcrf[0] + cTh * dxQ[0] + sTh * dyQ[0]) + rhoPerp * dzP[0],
      rhoPar * (wDot * eIcrf[1] + cTh * dxQ[1] + sTh * dyQ[1]) + rhoPerp * dzP[1],
      rhoPar * (wDot * eIcrf[2] + cTh * dxQ[2] + sTh * dyQ[2]) + rhoPerp * dzP[2],
    ];

    return {
      rSurfEcl: icrfToEclJ2000(rIcrf),
      vSurfEcl: icrfToEclJ2000(vIcrf),
      eastEcl: icrfToEclJ2000(eIcrf),
      northEcl: icrfToEclJ2000(nIcrf),
      upEcl: icrfToEclJ2000(uIcrf),
      eqXEcl: icrfToEclJ2000(xQ),
      eqYEcl: icrfToEclJ2000(yQ),
      eqZEcl: icrfToEclJ2000(zP),
      wRad,
      wDotRadDay: wDot,
    };
  }

  throw new Error(`worldSurfaceFrameEcl does not handle orientation mode '${ori.mode}'`);
}

function worldEquatorialBasisEcl(
  ori: Extract<WorldOrientation, { mode: "authored_obliquity" }>,
  jde: number,
): [[number, number, number], [number, number, number], [number, number, number]] {
  const epsDeg = ori.obliquityDeg;
  const lam0Deg = ori.equinoxLonDeg ?? 0.0;
  const precAsYr = ori.precessionArcsecPerYr ?? 0.0;
  const epochJd = ori.epochJd ?? J2000;
  const lamEqDeg = lam0Deg + (precAsYr / 3600.0) * ((jde - epochJd) / 365.25);
  return [
    rotateEquatorialToSystem([1.0, 0.0, 0.0], epsDeg, lamEqDeg),
    rotateEquatorialToSystem([0.0, 1.0, 0.0], epsDeg, lamEqDeg),
    rotateEquatorialToSystem([0.0, 0.0, 1.0], epsDeg, lamEqDeg),
  ];
}

function isDescendantOf(
  sys: SyntheticSystem | null | undefined, bodyId: string, ancestorId: string,
): boolean {
  if (!sys) return false;
  const byId = new Map<string, { parentId: string | undefined; isPlacement: boolean }>();
  for (const b of sys.bodies) {
    byId.set(b.id, { parentId: b.parentId, isPlacement: b.mode === "placement" });
    if (b.mode === "binary_pair") {
      byId.set(b.primary.id, { parentId: b.parentId, isPlacement: false });
      byId.set(b.secondary.id, { parentId: b.parentId, isPlacement: false });
    }
  }
  let cur: string | undefined = bodyId;
  const seen = new Set<string>();
  while (cur !== undefined && !seen.has(cur)) {
    seen.add(cur);
    const entry = byId.get(cur);
    if (!entry || entry.isPlacement) return false;
    const pid = entry.parentId;
    if (pid === ancestorId) return true;
    cur = pid;
  }
  return false;
}

function relativeState6InSystem(
  sys: SyntheticSystem,
  bodyId: string,
  ancestorId: string,
  tDays: number,
  engine: Engine,
): State6 {
  return evaluateSyntheticSystem6(
    sys,
    tDays,
    (pid, t) => engine.inertialState6(pid, t),
    ancestorId,
  )[bodyId];
}

/**
 * Compute apparent light-time + relativistic velocity-aberration direction,
 * distance (AU), ecliptic J2000 (lon, lat), equatorial (ra, dec), and optional
 * topocentric ENU frame for a non-Earth WorldFrame.
 */
export function worldApparentDirection(
  engine: Engine,
  body: BodyId,
  t: number,
  opts: {
    world?: WorldFrame;
    observer?: Observer | null;
    system?: SyntheticSystem | null;
  } = {},
): WorldApparentResult {
  const w = opts.world ?? engine.world;
  const sysBound = opts.system !== undefined ? opts.system : engine.worldSystem;
  const obsBody = w.observerBodyId;
  if (body === obsBody) {
    throw new RangeError(`cannot observe body '${body}' from observerBodyId '${obsBody}'`);
  }

  const jde = worldTimeToJde(w, t);
  const sObsBody = engine.inertialState6(obsBody, jde);

  let frame: WorldSurfaceFrame | null = null;
  let rsX = 0.0; let rsY = 0.0; let rsZ = 0.0;
  let rObsX: number; let rObsY: number; let rObsZ: number;
  let vObsX: number; let vObsY: number; let vObsZ: number;

  if (opts.observer) {
    const obs = opts.observer;
    frame = worldSurfaceFrameEcl(w, jde, obs.lat, obs.lonEast, obs.altM ?? 0.0, sysBound);
    const rs = frame.rSurfEcl;
    const vs = frame.vSurfEcl;
    rsX = rs[0]; rsY = rs[1]; rsZ = rs[2];
    rObsX = sObsBody[0] + rsX; rObsY = sObsBody[1] + rsY; rObsZ = sObsBody[2] + rsZ;
    vObsX = sObsBody[3] + vs[0]; vObsY = sObsBody[4] + vs[1]; vObsZ = sObsBody[5] + vs[2];
  } else {
    rObsX = sObsBody[0]; rObsY = sObsBody[1]; rObsZ = sObsBody[2];
    vObsX = sObsBody[3]; vObsY = sObsBody[4]; vObsZ = sObsBody[5];
  }

  // Two retarded light-time iterations (docs/v0.27-world-frame-spec.md Section 3.3).
  // For local satellites descending from obsBody in a bound SyntheticSystem,
  // evaluate relative to obsBody directly + trapezoidal -0.5*(V(t)+V(t-tau))*tau
  // to eliminate heliocentric R_planet - R_planet catastrophic cancellation.
  let dx: number; let dy: number; let dz: number; let dist: number;
  if (sysBound && isDescendantOf(sysBound, body, obsBody)) {
    let rel = relativeState6InSystem(sysBound, body, obsBody, jde, engine);
    dx = rel[0] - rsX;
    dy = rel[1] - rsY;
    dz = rel[2] - rsZ;
    let tau = Math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY;
    for (let iter = 0; iter < 2; iter++) {
      const tRet = jde - tau;
      rel = relativeState6InSystem(sysBound, body, obsBody, tRet, engine);
      const sRet = engine.inertialState6(obsBody, tRet);
      const vxM = 0.5 * (sObsBody[3] + sRet[3]);
      const vyM = 0.5 * (sObsBody[4] + sRet[4]);
      const vzM = 0.5 * (sObsBody[5] + sRet[5]);
      dx = rel[0] - vxM * tau - rsX;
      dy = rel[1] - vyM * tau - rsY;
      dz = rel[2] - vzM * tau - rsZ;
      tau = Math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY;
    }
    dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  } else {
    let sTgt = engine.inertialState6(body, jde);
    dx = sTgt[0] - rObsX;
    dy = sTgt[1] - rObsY;
    dz = sTgt[2] - rObsZ;
    let tau = Math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY;

    sTgt = engine.inertialState6(body, jde - tau);
    dx = sTgt[0] - rObsX;
    dy = sTgt[1] - rObsY;
    dz = sTgt[2] - rObsZ;
    tau = Math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY;

    sTgt = engine.inertialState6(body, jde - tau);
    dx = sTgt[0] - rObsX;
    dy = sTgt[1] - rObsY;
    dz = sTgt[2] - rObsZ;
    dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  if (dist === 0.0) {
    throw new RangeError(`zero observer-target distance for body '${body}'`);
  }

  const invD = 1.0 / dist;
  const ux = dx * invD + vObsX / LIGHT_SPEED_AU_PER_DAY;
  const uy = dy * invD + vObsY / LIGHT_SPEED_AU_PER_DAY;
  const uz = dz * invD + vObsZ / LIGHT_SPEED_AU_PER_DAY;
  const un = Math.sqrt(ux * ux + uy * uy + uz * uz);
  const uApp: [number, number, number] = [ux / un, uy / un, uz / un];

  const lonRad = mod(Math.atan2(uApp[1], uApp[0]), TWO_PI);
  const latRad = Math.asin(clamp1(uApp[2]));

  let raRad: number;
  let decRad: number;
  if (w.orientation.mode === "iau_icrf") {
    const q = eclJ2000ToIcrf(uApp);
    raRad = mod(Math.atan2(q[1], q[0]), TWO_PI);
    decRad = Math.asin(clamp1(q[2]));
  } else if (w.orientation.mode === "authored_obliquity") {
    const [ex, ey, ez] = frame
      ? [frame.eqXEcl, frame.eqYEcl, frame.eqZEcl]
      : worldEquatorialBasisEcl(w.orientation, jde);
    const qx = dot3(uApp, ex);
    const qy = dot3(uApp, ey);
    const qz = dot3(uApp, ez);
    raRad = mod(Math.atan2(qy, qx), TWO_PI);
    decRad = Math.asin(clamp1(qz));
  } else {
    [raRad, decRad] = equatorial(lonRad, latRad, trueObliquity(engine.data, jde));
  }

  return { uApp, dist, lonRad, latRad, raRad, decRad, frame };
}

/**
 * Compute topocentric azimuth, geometric altitude, refracted apparent altitude,
 * horizon dip, distance, and apparent sky coordinates for `body` on `world`
 * (defaults to `engine.world`).
 */
export function topocentricWorldAzAlt(
  engine: Engine,
  body: BodyId,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  opts: WorldTopocentricOptions = {},
): WorldTopocentricResult {
  const w = opts.world ?? engine.world;
  const elevationM = opts.elevationM ?? 0.0;
  const dip = opts.includeDip ? horizonDipDeg(w, elevationM) : 0.0;

  if (isEarthBuiltinWorld(w)) {
    const pos = engine.position(body, t, {
      topocentric: true,
      observer: { lat: latDeg, lonEast: lonEastDeg, altM: elevationM },
    });
    const [azDeg, altTrue] = earthAzAlt(engine.data, pos.lon, pos.lat, t, latDeg, lonEastDeg);
    const altApp = refractWorldTrueToApparent(altTrue, w, { elevationM });
    return {
      azimuthDeg: azDeg,
      altitudeTrueDeg: altTrue,
      altitudeApparentDeg: altApp,
      refractionDeg: altApp - altTrue,
      horizonDipDeg: dip,
      distanceAu: pos.dist ?? NaN,
      raDeg: pos.ra,
      decDeg: pos.dec,
      lonDeg: pos.lon,
      latDeg: pos.lat,
    };
  }

  const res = worldApparentDirection(engine, body, t, {
    world: w,
    observer: { lat: latDeg, lonEast: lonEastDeg, altM: elevationM },
    system: opts.system,
  });
  const frame = res.frame!;
  const uE = dot3(res.uApp, frame.eastEcl);
  const uN = dot3(res.uApp, frame.northEcl);
  const uU = dot3(res.uApp, frame.upEcl);
  const azDeg = mod(Math.atan2(uE, uN) / DEG, 360.0);
  const altTrue = Math.asin(clamp1(uU)) / DEG;
  const altApp = refractWorldTrueToApparent(altTrue, w, { elevationM });
  return {
    azimuthDeg: azDeg,
    altitudeTrueDeg: altTrue,
    altitudeApparentDeg: altApp,
    refractionDeg: altApp - altTrue,
    horizonDipDeg: dip,
    distanceAu: res.dist,
    raDeg: res.raRad / DEG,
    decDeg: res.decRad / DEG,
    lonDeg: res.lonRad / DEG,
    latDeg: res.latRad / DEG,
  };
}

// ------------------------------------------------------------------ validation

/**
 * Structured {@link WorldDiagnosis} for a {@link WorldFrame} and optional
 * {@link SyntheticSystem}. Checks ellipsoid bounds, orientation parameters,
 * observer/emitter body resolution, optional system topology/physics, and
 * atmospheric super-refractive trapping (`beta >= 0.5` warning, `>= 1.0` fatal).
 */
export function validateWorldFrame(
  world: WorldFrame, opts: ValidateWorldOptions = {},
): WorldDiagnosis {
  const issues: WorldIssue[] = [];
  const add = (
    code: WorldIssueCode,
    severity: "fatal" | "warning",
    targetId: string,
    message: string,
    residual?: number,
  ): void => {
    issues.push(
      residual !== undefined
        ? { code, severity, targetId, message, residual }
        : { code, severity, targetId, message },
    );
  };

  const wid = world.id || "<world>";
  const obsId = world.observerBodyId;
  const emitterIds = [
    ...(world.emitters?.suns ?? []),
    ...(world.emitters?.moons ?? []),
    ...(world.emitters?.planets ?? []),
  ];

  if (opts.system) {
    const sysDiag = diagnoseSyntheticSystem(opts.system, {
      knownExternalBodies: opts.knownExternalBodies,
      allowSolarSystemParents: opts.allowSolarSystemParents,
      observerBodyId: obsId,
      emitterIds,
    });
    issues.push(...sysDiag.issues);
  } else {
    const external = new Set<string>(opts.knownExternalBodies ?? []);
    if (opts.allowSolarSystemParents ?? true) {
      for (const b of SOLAR_SYSTEM_BODIES) external.add(b);
    }
    if (!obsId || !external.has(obsId)) {
      add(
        "unknown_observer_body", "fatal", obsId || wid,
        `world '${wid}': observerBodyId '${obsId}' is not defined in system or external bodies`,
      );
    }
    for (const eid of emitterIds) {
      if (!external.has(eid)) {
        add(
          "unknown_emitter_body", "fatal", eid,
          `world '${wid}': emitter '${eid}' is not defined in system or external bodies`,
        );
      }
    }
  }

  const aW = world.ellipsoid?.equatorialRadiusKm;
  const fW = world.ellipsoid?.flattening ?? 0.0;
  if (!(isFiniteNum(aW) && aW > 0.0)) {
    add(
      "invalid_orbit_scale", "fatal", wid,
      `world '${wid}': ellipsoid.equatorialRadiusKm must be > 0 (got ${aW})`,
    );
  }
  if (!(isFiniteNum(fW) && fW >= 0.0 && fW < 1.0)) {
    add(
      "invalid_orbit_scale", "fatal", wid,
      `world '${wid}': ellipsoid.flattening must be in [0, 1) (got ${fW})`,
    );
  }

  const ori = world.orientation;
  if (ori.mode === "earth_builtin") {
    if (obsId !== "earth" || world.timescale !== "earth_ut_tt") {
      add(
        "invalid_orbit_scale", "fatal", wid,
        `world '${wid}': orientation.mode='earth_builtin' requires observerBodyId='earth' and timescale='earth_ut_tt'`,
      );
    }
  } else if (ori.mode === "authored_obliquity") {
    if (ori.rotationPeriodDays === "tidally_locked") {
      if (ori.tidalOrbit) {
        if (!(isFiniteNum(ori.tidalOrbit.periodDays) && ori.tidalOrbit.periodDays > 0.0)) {
          add(
            "invalid_orbit_scale", "fatal", obsId || wid,
            `world '${wid}': orientation.tidalOrbit.periodDays must be > 0 (got ${ori.tidalOrbit.periodDays})`,
          );
        }
      } else {
        try {
          resolveTidalOrbit(world, opts.system);
        } catch (err) {
          add("invalid_orbit_scale", "fatal", obsId || wid, (err as Error).message);
        }
      }
    } else if (!(isFiniteNum(ori.rotationPeriodDays) && ori.rotationPeriodDays !== 0.0)) {
      add(
        "invalid_orbit_scale", "fatal", wid,
        `world '${wid}': rotationPeriodDays must be a non-zero finite number or 'tidally_locked' (got ${ori.rotationPeriodDays})`,
      );
    }
  } else if (ori.mode === "iau_icrf") {
    const req: Array<[string, number]> = [
      ["alpha0Deg", ori.alpha0Deg],
      ["delta0Deg", ori.delta0Deg],
      ["w0Deg", ori.w0Deg],
      ["wDotDegPerDay", ori.wDotDegPerDay],
    ];
    for (const [k, v] of req) {
      if (!isFiniteNum(v)) {
        add(
          "invalid_orbit_scale", "fatal", wid,
          `world '${wid}': orientation.${k} must be finite (got ${v})`,
        );
      }
    }
  }

  const atm = world.atmosphere;
  if (atm !== null && atm.model === "exponential_erfcx") {
    const p0 = atm.datumPressureHpa;
    const t0 = atm.datumTempK;
    const dnStp = atm.refractivityStp;
    const hW = atm.scaleHeightKm;
    if (!(isFiniteNum(p0) && p0 > 0.0 && isFiniteNum(t0) && t0 > 0.0
      && isFiniteNum(dnStp) && dnStp >= 0.0 && isFiniteNum(hW) && hW > 0.0)) {
      add(
        "invalid_orbit_scale", "fatal", wid,
        `world '${wid}': exponential_erfcx atmosphere requires positive pressure/temp/scaleHeight and non-negative refractivityStp`,
      );
    } else if (isFiniteNum(aW) && aW > 0.0) {
      const elevM = opts.elevationM ?? 0.0;
      const pLoc = p0 * Math.exp(-elevM / (1000.0 * hW));
      const kappa = dnStp * (pLoc / 1013.25) * (273.15 / t0);
      const eta = hW / aW;
      const beta = kappa / eta;
      if (beta >= 1.0) {
        add(
          "super_refractive_trapping", "fatal", wid,
          `world '${wid}': atmospheric refraction parameter beta=${beta.toFixed(4)} >= 1.0 `
          + "(critical super-refractive ray trapping; weak-refraction solver invalid)",
          beta,
        );
      } else if (beta >= 0.5) {
        add(
          "super_refractive_trapping", "warning", wid,
          `world '${wid}': atmospheric refraction parameter beta=${beta.toFixed(4)} >= 0.5 `
          + "(strong ray curvature near critical trapping)",
          beta,
        );
      }
    }
  }

  return {
    valid: !issues.some((i) => i.severity === "fatal"),
    issues,
  };
}

// ------------------------------------------------------------ built-in presets

function t(ampDeg: number, phaseDeg: number, rateDeg: number): IauPeriodicTerm {
  return { ampDeg, phaseDeg, rateDeg };
}

/** Built-in Earth WorldFrame delegating identically to Caelus's v0.26 Earth pipeline (Gate G1). */
export const EARTH_WORLD_FRAME: WorldFrame = {
  id: "earth",
  observerBodyId: "earth",
  ellipsoid: {
    equatorialRadiusKm: 6378.137,
    flattening: 1.0 / 298.257223563,
  },
  orientation: {
    mode: "earth_builtin",
  },
  timescale: "earth_ut_tt",
  atmosphere: {
    model: "earth_saemundsson",
    pressureHpa: 1013.25,
    tempC: 15.0,
    scaleHeightKm: 8.4345,
    zenithExtinctionMag: 0.2,
  },
  emitters: {
    suns: ["sun"],
    moons: ["moon"],
    planets: ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"],
  },
};

/**
 * Built-in Mars WorldFrame (exact IAU 2015 / Archinal et al. 2018 pole and
 * prime meridian with periodic nutation/precession terms; CO2 exponential
 * atmosphere; `moons: []` by default). Verified `< 0.2"` vs JPL Horizons at
 * Jezero Crater (`18.38° N, 77.58° E, -2500 m`).
 */
export const MARS_WORLD_FRAME: WorldFrame = {
  id: "mars",
  observerBodyId: "mars",
  ellipsoid: {
    equatorialRadiusKm: 3396.19,
    flattening: (3396.19 - 3376.2) / 3396.19,
  },
  orientation: {
    mode: "iau_icrf",
    epochJd: J2000,
    alpha0Deg: 317.269202,
    alphaDotDegPerCy: -0.10927547,
    delta0Deg: 54.432516,
    deltaDotDegPerCy: -0.05827105,
    w0Deg: 176.049863,
    wDotDegPerDay: 350.891982443297,
    alphaTerms: [
      t(0.000068, 198.991226, 19139.4819985),
      t(0.000238, 226.292679, 38280.8511281),
      t(0.000052, 249.663391, 57420.7251593),
      t(0.000009, 266.183510, 76560.6367950),
      t(0.419057, 79.398797, 0.5042615),
    ],
    deltaTerms: [
      t(0.000051, 122.433576, 19139.9407476),
      t(0.000141, 43.058401, 38280.8753272),
      t(0.000031, 57.663379, 57420.7517205),
      t(0.000005, 79.476401, 76560.6495004),
      t(1.591274, 166.325722, 0.5042615),
    ],
    wTerms: [
      t(0.000145, 129.071773, 19140.0328244 / 36525.0),
      t(0.000157, 36.352167, 38281.0473591 / 36525.0),
      t(0.000040, 56.668646, 57420.9295360 / 36525.0),
      t(0.000001, 67.364003, 76560.2552215 / 36525.0),
      t(0.000001, 104.792680, 95700.4387578 / 36525.0),
      t(0.584542, 95.391654, 0.5042615 / 36525.0),
    ],
  },
  timescale: "earth_ut_tt",
  atmosphere: {
    model: "exponential_erfcx",
    datumPressureHpa: 6.1,
    datumTempK: 210.0,
    refractivityStp: 4.49e-4,
    scaleHeightKm: 11.1,
    zenithExtinctionMag: 0.35,
  },
  emitters: {
    suns: ["sun"],
    moons: [],
    planets: ["mercury", "venus", "earth", "jupiter", "saturn", "uranus", "neptune"],
  },
};

/**
 * Built-in airless Luna WorldFrame (`atmosphere: null`, Mean Earth / Polar Axis
 * orientation with Rambaux & Williams 2011 physical libration & free wobble
 * terms aligned to DE441 MEAN_ME; `moons: ["earth"]`). Verified `< 4.2"` vs
 * JPL Horizons at Tranquility Base (`0.674° N, 23.473° E`) with exact `0.0`
 * vacuum refraction across all altitudes.
 */
export const LUNA_VACUUM_FRAME: WorldFrame = {
  id: "luna",
  observerBodyId: "moon",
  ellipsoid: {
    equatorialRadiusKm: 1737.4,
    flattening: 0.0,
  },
  orientation: {
    mode: "iau_icrf",
    epochJd: J2000,
    alpha0Deg: 269.9947213,
    alphaDotDegPerCy: 0.0029059,
    delta0Deg: 66.5392708,
    deltaDotDegPerCy: 0.0130376,
    w0Deg: 38.3213921,
    wDotDegPerDay: 13.1763581588,
    w2DegPerDay2: -1.4e-12,
    alphaTerms: [
      t(3.8783315, 305.048375, -1935.5326649),
      t(0.1204040, 70.090296, -3871.0653297),
      t(0.0051909, 194.866977, -5806.5979946),
      t(0.0700628, 260.031156, 475263.3348668),
      t(0.0043928, 24.945667, 473327.8022019),
      t(0.0008000, 9.999668, 479134.4001965),
      t(0.0170912, 356.726703, 487269.6349816),
      t(0.0010055, 123.682414, 485334.1023168),
      t(0.0001217, 260.123302, 489205.1676465),
      t(0.0001998, 356.882302, 34063.5176754),
      t(0.0001345, 223.339183, 37934.5830051),
      t(0.0077988, 312.130688, 964468.5025132),
      t(0.0005023, 80.136957, 962532.9698484),
      t(0.0002087, 351.212629, 63863.5120299),
      t(0.0001893, 321.057024, 6003.1500574),
      t(0.0005984, 15.546245, 4067.6173926),
      t(0.0040272, 199.827808, 481748.8848389),
      t(0.0002394, 329.943664, 479813.3521741),
      t(0.0016757, 236.729657, 480784.0780186),
      t(0.0015747, 222.899663, 411399.8228369),
      t(0.0002429, 312.628634, 415270.8881666),
      t(0.0022065, 74.239924, 73934.2794799),
      t(0.0001085, 277.981672, 75869.8121447),
      t(0.0001267, 205.533830, 447202.6441815),
      t(0.0001770, 96.734723, 441199.8171914),
      t(0.0003863, 75.033640, 1441667.3700449),
    ],
    deltaTerms: [
      t(1.5416539, 125.047439, -1935.5326649),
      t(0.0239265, 250.175553, -3871.0653297),
      t(0.0008177, 15.617362, -5806.5979946),
      t(0.0278221, 79.991282, 475263.3348668),
      t(0.0008724, 204.145492, 473327.8022019),
      t(0.0008749, 133.832985, 477198.8675316),
      t(0.0003419, 10.789560, 479134.4001965),
      t(0.0067914, 176.734207, 487269.6349816),
      t(0.0002081, 305.988241, 485334.1023168),
      t(0.0002253, 235.128744, 489205.1676465),
      t(0.0030786, 131.997464, 964468.5025132),
      t(0.0001030, 263.173368, 962532.9698484),
      t(0.0001078, 204.365786, 966404.0351781),
      t(0.0002155, 215.989714, 4067.6173926),
      t(0.0016026, 19.736785, 481748.8848389),
      t(0.0006812, 56.619957, 480784.0780186),
      t(0.0006220, 42.816376, 411399.8228369),
      t(0.0008802, 255.465007, 73934.2794799),
      t(0.0001570, 264.396524, 1441667.3700449),
    ],
    wTerms: [
      t(3.5605118, 125.045841, -0.0529920),
      t(0.1208722, 250.082885, -0.1059840),
      t(0.0051567, 14.656538, -0.1589760),
      t(0.0642772, 80.023880, 13.0120010),
      t(0.0044512, 204.357684, 12.9590090),
      t(0.0046368, 315.518890, 13.0649930),
      t(0.0008461, 190.912096, 13.1179849),
      t(0.0156755, 176.794675, 13.3407155),
      t(0.0010243, 302.040278, 13.2877235),
      t(0.0003662, 77.099362, 13.3937075),
      t(0.0251778, 357.559463, 0.9856003),
      t(0.0002193, 190.792866, 0.9326083),
      t(0.0001292, 44.406891, 1.0385923),
      t(0.0071643, 131.841133, 26.4057085),
      t(0.0004945, 260.954962, 26.3527165),
      t(0.0046580, 95.968792, 0.3287146),
      t(0.0025856, 37.204970, 1.7484877),
      t(0.0018928, 233.278058, 0.1643573),
      t(0.0008067, 178.086688, 0.1113653),
      t(0.0037146, 19.903008, 13.1895656),
      t(0.0002244, 145.700638, 13.1365736),
      t(0.0015230, 57.022922, 13.1631507),
      t(0.0005783, 226.976544, 0.3408671),
      t(0.0011135, 282.007373, 11.3165053),
      t(0.0014595, 44.524599, 11.2635133),
      t(0.0002155, 139.309359, 11.3694973),
      t(0.0020728, 254.044107, 2.0242103),
      t(0.0003821, 328.527187, 2.0772022),
      t(0.0009555, 18.186531, 0.8742438),
      t(0.0001577, 59.143739, 24.3814982),
      t(0.0002403, 284.968866, 12.0793927),
      t(0.0003677, 251.865362, 39.4707014),
      t(0.0040000, 119.743000, 0.0036096),
    ],
  },
  timescale: "earth_ut_tt",
  atmosphere: null,
  emitters: {
    suns: ["sun"],
    moons: ["earth"],
    planets: ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"],
  },
};

/** Optional hierarchical Phobos & Deimos preset attached to real Mars (`parentId: "mars"`). */
export const MARS_SYNTHETIC_MOONS: SyntheticSystem = {
  id: "mars-synthetic-moons",
  bodies: [
    {
      id: "phobos",
      mode: "kepler",
      parentId: "mars",
      referencePlane: "parent_equator",
      aKm: 9376.0,
      e: 0.0151,
      i: 1.075,
      node: 164.9,
      peri: 150.1,
      M0: 92.47,
      periodDays: 0.31891023,
      epoch: J2000,
      physical: {
        radiusKm: 11.27,
        gmKm3S2: 0.0007112,
        albedo: 0.071,
      },
    },
    {
      id: "deimos",
      mode: "kepler",
      parentId: "mars",
      referencePlane: "parent_equator",
      aKm: 23458.0,
      e: 0.0002,
      i: 1.793,
      node: 24.5,
      peri: 260.7,
      M0: 327.0,
      periodDays: 1.2624407,
      epoch: J2000,
      physical: {
        radiusKm: 6.2,
        gmKm3S2: 0.0000985,
        albedo: 0.068,
      },
    },
  ],
  render: {
    phobos: { sizeDeg: 0.21, magnitude: -9.0, color: "#a89888" },
    deimos: { sizeDeg: 0.035, magnitude: -5.0, color: "#c8bba8" },
  },
};
