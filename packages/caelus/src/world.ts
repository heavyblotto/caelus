/**
 * caelus world -- WorldFrame, dual-mode planetary orientation
 * (`earth_builtin` | `authored_obliquity` | `iau_icrf`), closed-form spherical-
 * exponential (`erfcx`) refraction, and planetocentric topocentric coordinates.
 *
 * Mirror of the Python reference (`python/astroengine/world.py`).
 * Zero runtime dependencies and zero I/O.
 */
import {
  ARCSEC, DEG, J2000, mod, equatorial, jdTT, trueObliquity, State6,
} from "./core.js";
import {
  DIAMETER_KM as PHENO_DIAMETER_KM,
  azAlt as earthAzAlt,
  refractApparentToTrue as earthRefractAppToTrue,
  refractTrueToApparent as earthRefractTrueToApp,
} from "./pheno.js";
import type { TwilightStage } from "./skyview.js";
import type { BodyId, Engine, Observer } from "./chart.js";
import {
  AU_KM,
  BodyPhysicalProps,
  LIGHT_SPEED_AU_PER_DAY,
  SOLAR_SYSTEM_BODIES,
  STANDARD_GM_KM3_S2,
  STANDARD_RADIUS_KM,
  SyntheticBody,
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
/** Ray-curvature coefficient c in eta_eff = eta * (1 - c * beta). 2 * (sqrt 2 - 1)
 *  reproduces the first-order horizon term (sqrt 2 - 1) * beta of a spherical
 *  exponential atmosphere and matches a Snell ray trace at the horizon. */
const CURVATURE_C = 2.0 * (Math.sqrt(2.0) - 1.0);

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
  const etaEff = eta * (1.0 - CURVATURE_C * beta);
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
  if (atm == null) return altAppDeg;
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
  if (atm == null) return altGeomDeg;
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
  if (atm == null) return dip;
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
      // The orbit angles are measured from the system x-axis; W is measured
      // from the equatorial x-axis at ecliptic longitude lamEq, so subtract it
      // (and its precession rate) to keep the prime meridian on the parent.
      const wInertial = TWO_PI / pOrb;
      wDot = wInertial - lamDotRadDay;
      wRad = w0Deg * DEG + (nodeD + periD + m0D) * DEG + wInertial * (jde - epOrb) + shift
        - lamEqDeg * DEG;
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
    // Honour a `world` override on an engine bound to another world.
    const eng = isEarthBuiltinWorld(engine.world) ? engine : engine.withWorld(w);
    const pos = eng.position(body, t, {
      topocentric: true,
      observer: { lat: latDeg, lonEast: lonEastDeg, altM: elevationM },
    });
    const [azDeg, altTrue] = earthAzAlt(eng.data, pos.lon, pos.lat, t, latDeg, lonEastDeg);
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

// ----------------------------------------- body metadata & multi-sun twilight

/** Built-in visual geometric albedos p_V for Solar System bodies. */
export const STANDARD_ALBEDO: Readonly<Record<string, number>> = {
  mercury: 0.142,
  venus: 0.689,
  earth: 0.367,
  moon: 0.136,
  mars: 0.170,
  jupiter: 0.538,
  saturn: 0.499,
  uranus: 0.488,
  neptune: 0.442,
  pluto: 0.520,
};

/** Built-in orbital periods (days) for Solar System bodies. */
export const STANDARD_PERIOD_DAYS: Readonly<Record<string, number>> = {
  moon: 27.321661,
  mercury: 87.9691,
  venus: 224.701,
  earth: 365.25636,
  sun: 365.25636,
  mars: 686.980,
  jupiter: 4332.589,
  saturn: 10759.22,
  uranus: 30688.5,
  neptune: 60195.0,
  pluto: 90560.0,
};

const EARTH_SIDEREAL_DAY = 0.9972695663;
const LN100 = Math.log(100.0);

function iterEngineSystems(engine: Engine): SyntheticSystem[] {
  const out: SyntheticSystem[] = [];
  const seen = new Set<SyntheticSystem>();
  if (engine.worldSystem) {
    seen.add(engine.worldSystem);
    out.push(engine.worldSystem);
  }
  const regs = engine.syntheticSystems();
  for (let i = regs.length - 1; i >= 0; i--) {
    const sys = regs[i];
    if (sys && !seen.has(sys)) {
      seen.add(sys);
      out.push(sys);
    }
  }
  return out;
}

interface FoundSyntheticNode {
  system: SyntheticSystem;
  node: SyntheticBody;
  role: "body" | "binary_primary" | "binary_secondary";
}

function findSyntheticBodyEntry(engine: Engine, bodyId: string): FoundSyntheticNode | null {
  for (const sys of iterEngineSystems(engine)) {
    for (const b of sys.bodies) {
      if (b.id === bodyId) return { system: sys, node: b, role: "body" };
      if (b.mode === "binary_pair") {
        if (b.primary.id === bodyId) return { system: sys, node: b, role: "binary_primary" };
        if (b.secondary.id === bodyId) return { system: sys, node: b, role: "binary_secondary" };
      }
    }
  }
  return null;
}

function physicalOfEntry(found: FoundSyntheticNode): BodyPhysicalProps | undefined {
  const { node, role } = found;
  if (node.mode === "binary_pair") {
    if (role === "binary_primary") return node.primary.physical;
    if (role === "binary_secondary") return node.secondary.physical;
    return undefined;
  }
  if (node.mode === "placement") return undefined;
  return node.physical;
}

/** Body equatorial radius (km) from bound SyntheticSystem physical props,
 *  built-in `STANDARD_RADIUS_KM`, or `DIAMETER_KM`; `null` when unknown. */
export function resolveBodyRadiusKm(engine: Engine, bodyId: string): number | null {
  const found = findSyntheticBodyEntry(engine, bodyId);
  if (found) {
    const phys = physicalOfEntry(found);
    if (phys && isFiniteNum(phys.radiusKm) && phys.radiusKm > 0.0) {
      return phys.radiusKm;
    }
  }
  const stdR = STANDARD_RADIUS_KM[bodyId];
  if (stdR !== undefined) return stdR;
  const diam = PHENO_DIAMETER_KM[bodyId];
  if (diam !== undefined) return 0.5 * diam;
  return null;
}

/** Stellar luminosity `L / L_sun` (defaults to `1.0` when unspecified). */
export function resolveBodyLuminositySolar(engine: Engine, bodyId: string): number {
  const found = findSyntheticBodyEntry(engine, bodyId);
  if (found) {
    const phys = physicalOfEntry(found);
    if (phys && isFiniteNum(phys.luminositySolar) && phys.luminositySolar > 0.0) {
      return phys.luminositySolar;
    }
  }
  return 1.0;
}

/** Stellar effective temperature (K) from bound SyntheticSystem physical
 *  props; the built-in Sun reports `5772`; `null` when unknown. */
export function resolveBodyEffectiveTempK(engine: Engine, bodyId: string): number | null {
  const found = findSyntheticBodyEntry(engine, bodyId);
  if (found) {
    const phys = physicalOfEntry(found);
    if (phys && isFiniteNum(phys.effectiveTempK) && phys.effectiveTempK > 0.0) {
      return phys.effectiveTempK;
    }
    return null;
  }
  if (bodyId === "sun") return 5772.0;
  return null;
}

/** Gravitational parameter `GM` (km^3/s^2) from bound SyntheticSystem physical
 *  props or `STANDARD_GM_KM3_S2`; `null` when unknown. */
export function resolveBodyGmKm3S2(engine: Engine, bodyId: string): number | null {
  const found = findSyntheticBodyEntry(engine, bodyId);
  if (found) {
    const phys = physicalOfEntry(found);
    if (phys && isFiniteNum(phys.gmKm3S2) && phys.gmKm3S2 > 0.0) {
      return phys.gmKm3S2;
    }
  }
  const std = STANDARD_GM_KM3_S2[bodyId];
  return std !== undefined ? std : null;
}

/** Visual geometric albedo `p_V` in `(0, 1]` (defaults to `0.2` when unspecified). */
export function resolveBodyAlbedo(engine: Engine, bodyId: string): number {
  const found = findSyntheticBodyEntry(engine, bodyId);
  if (found) {
    const phys = physicalOfEntry(found);
    if (phys && isFiniteNum(phys.albedo) && phys.albedo > 0.0) {
      return phys.albedo;
    }
  }
  const stdA = STANDARD_ALBEDO[bodyId];
  if (stdA !== undefined) return stdA;
  return 0.2;
}

/** Orbital period (days, `> 0`) for `bodyId` from bound synthetic systems or
 *  `STANDARD_PERIOD_DAYS`; `null` when unknown or static. */
export function resolveBodyPeriodDays(engine: Engine, bodyId: string): number | null {
  const found = findSyntheticBodyEntry(engine, bodyId);
  if (found) {
    const { system, node } = found;
    if (node.mode === "kepler") {
      if (isFiniteNum(node.periodDays) && node.periodDays !== 0.0) {
        return Math.abs(node.periodDays);
      }
      const aAu = node.a !== undefined ? node.a : node.aKm !== undefined ? node.aKm / AU_KM : NaN;
      const gmP = node.parentId !== undefined ? resolveSystemGm(node.parentId, system) : undefined;
      const gmC = node.physical?.gmKm3S2;
      if (isFiniteNum(aAu) && aAu > 0.0 && isFiniteNum(gmP) && gmP > 0.0) {
        return deriveKeplerPeriodDays(aAu, gmP + (isFiniteNum(gmC) ? gmC : 0.0));
      }
      return null;
    }
    if (node.mode === "periodic") {
      return isFiniteNum(node.periodDays) && node.periodDays !== 0.0
        ? Math.abs(node.periodDays)
        : null;
    }
    if (node.mode === "binary_pair") {
      if (isFiniteNum(node.periodDays) && node.periodDays !== 0.0) {
        return Math.abs(node.periodDays);
      }
      const aAu = node.a !== undefined ? node.a : node.aKm !== undefined ? node.aKm / AU_KM : NaN;
      const gA = node.primary.physical?.gmKm3S2;
      const gB = node.secondary.physical?.gmKm3S2;
      if (isFiniteNum(aAu) && aAu > 0.0 && isFiniteNum(gA) && isFiniteNum(gB) && gA + gB > 0.0) {
        return deriveKeplerPeriodDays(aAu, gA + gB);
      }
      return null;
    }
    if (node.mode === "barycenter" && node.orbit) {
      const orb = node.orbit;
      if (isFiniteNum(orb.periodDays) && orb.periodDays !== 0.0) {
        return Math.abs(orb.periodDays);
      }
      const aAu = orb.a !== undefined ? orb.a : orb.aKm !== undefined ? orb.aKm / AU_KM : NaN;
      const gmP = node.parentId !== undefined ? resolveSystemGm(node.parentId, system) : undefined;
      const gmC = node.physical?.gmKm3S2;
      if (isFiniteNum(aAu) && aAu > 0.0 && isFiniteNum(gmP) && gmP > 0.0) {
        return deriveKeplerPeriodDays(aAu, gmP + (isFiniteNum(gmC) ? gmC : 0.0));
      }
      return null;
    }
    return null;
  }
  const stdP = STANDARD_PERIOD_DAYS[bodyId];
  return stdP !== undefined ? stdP : null;
}

/** Collect positive orbital periods (days) for `bodyId` and its parent hierarchy. */
export function collectHierarchyPeriodsDays(engine: Engine, bodyId: string): number[] {
  const out: number[] = [];
  const seen = new Set<string>();
  let cur: string | undefined = bodyId;
  while (cur !== undefined && !seen.has(cur)) {
    seen.add(cur);
    const p = resolveBodyPeriodDays(engine, cur);
    if (p !== null && p > 0.0) out.push(p);
    const found = findSyntheticBodyEntry(engine, cur);
    if (!found) break;
    cur = found.node.parentId;
  }
  return out;
}

/** Sidereal rotation period magnitude (days, `> 0`) for `world`. */
export function worldRotationPeriodDays(
  world: WorldFrame, system?: SyntheticSystem | null,
): number | null {
  const ori = world.orientation;
  if (ori.mode === "earth_builtin") return EARTH_SIDEREAL_DAY;
  if (ori.mode === "iau_icrf") {
    const wDot = Math.abs(ori.wDotDegPerDay);
    return wDot > 0.0 ? 360.0 / wDot : null;
  }
  if (ori.mode === "authored_obliquity") {
    if (ori.rotationPeriodDays === "tidally_locked") {
      try {
        return Math.abs(resolveTidalOrbit(world, system)[3]);
      } catch {
        return null;
      }
    }
    const p = Math.abs(ori.rotationPeriodDays);
    return p > 0.0 ? p : null;
  }
  return null;
}

/**
 * Twilight solar depression thresholds (negative degrees) for `world` at
 * `elevationM`, or `null` for airless vacuum worlds (`atmosphere: null`).
 */
export function worldTwilightThresholds(
  world: WorldFrame, elevationM = 0.0,
): WorldTwilightThresholds | null {
  const atm = world.atmosphere;
  if (atm == null) return null;
  if (atm.twilight) {
    return {
      civilDeg: atm.twilight.civilDeg,
      nauticalDeg: atm.twilight.nauticalDeg,
      astronomicalDeg: atm.twilight.astronomicalDeg,
    };
  }
  if (atm.model === "earth_saemundsson") {
    return { civilDeg: -6.0, nauticalDeg: -12.0, astronomicalDeg: -18.0 };
  }
  const aW = world.ellipsoid.equatorialRadiusKm;
  const hW = atm.scaleHeightKm;
  const p0 = atm.datumPressureHpa;
  const pLoc = p0 * Math.exp(-elevationM / (1000.0 * hW));
  const sGeom = Math.sqrt((hW / aW) / (8.5 / 6378.137));
  const pRatio = Math.max(pLoc, 1e-3) / 1013.25;
  let fP = 1.0 + 0.15 * Math.log10(pRatio);
  if (fP < 0.35) fP = 0.35;
  else if (fP > 1.5) fP = 1.5;
  let scale = sGeom * fP;
  if (scale < 0.2) scale = 0.2;
  else if (scale > 4.0) scale = 4.0;
  return {
    civilDeg: -6.0 * scale,
    nauticalDeg: -12.0 * scale,
    astronomicalDeg: -18.0 * scale,
  };
}

/** Classify {@link TwilightStage} from effective depression `dEffDeg` (positive
 *  below horizon, negative above horizon) and `thresholds` (`null` = vacuum). */
export function stageFromDepression(
  dEffDeg: number, thresholds: WorldTwilightThresholds | null,
): TwilightStage {
  if (thresholds === null) return dEffDeg < 0.0 ? "day" : "night";
  if (dEffDeg < 0.0) return "day";
  if (dEffDeg < -thresholds.civilDeg) return "civil";
  if (dEffDeg < -thresholds.nauticalDeg) return "nautical";
  if (dEffDeg < -thresholds.astronomicalDeg) return "astronomical";
  return "night";
}

/**
 * Continuous, monotone, flux-weighted effective solar depression `D_eff` (deg,
 * positive below horizon) across one or more suns. Guarantees exact identity
 * for a single sun, `"day"` whenever any sun is above horizon, and `"night"`
 * if and only if all suns lie below astronomical depression.
 */
export function compositeTwilightDepression(
  depressions: readonly number[],
  fluxWeights: readonly number[],
  thresholds: WorldTwilightThresholds | null,
): number {
  const n = depressions.length;
  if (n === 0) return 90.0;
  if (n === 1) return depressions[0];

  let dMin = depressions[0];
  let wTot = 0.0;
  for (let i = 0; i < n; i++) {
    if (depressions[i] < dMin) dMin = depressions[i];
    wTot += fluxWeights[i];
  }
  const uniform = wTot <= 0.0;
  const denom = uniform ? n : wTot;

  if (dMin < 0.0) {
    let posSum = 0.0;
    for (let i = 0; i < n; i++) {
      if (depressions[i] < 0.0) {
        const w = uniform ? 1.0 : fluxWeights[i];
        posSum += w * (-depressions[i]);
      }
    }
    return -(posSum / denom);
  }

  if (thresholds === null) return dMin;

  const dA = -thresholds.astronomicalDeg;
  if (dMin >= dA) return dMin;
  if (dMin === 0.0) return 0.0;

  const dC = -thresholds.civilDeg;
  const k = Math.min(LN100 / Math.max(dC, 0.5), 20.0 / Math.max(dA, 1.0));
  const eA = Math.exp(-k * dA);
  const delta = 1.0 - eA;
  let logProd = 0.0;
  for (let i = 0; i < n; i++) {
    const d = depressions[i];
    if (d < dA) {
      const u = (Math.exp(-k * d) - eA) / delta;
      if (u >= 1.0) return 0.0;
      if (u > 0.0) {
        const w = uniform ? 1.0 : fluxWeights[i];
        logProd += (w / denom) * Math.log1p(-u);
      }
    }
  }
  const uTot = -Math.expm1(logProd);
  if (uTot <= 0.0) return dA;
  const val = -Math.log(uTot * delta + eA) / k;
  if (val < 0.0) return 0.0;
  if (val > dA) return dA;
  return val;
}

/** Lambertian-sphere visual magnitude `V` for a reflecting body on any world. */
export function worldBodyMagnitude(
  radiusKm: number | null,
  albedo: number,
  distObsAu: number,
  distSunAu: number,
  phaseAngleDeg: number,
  lumSolar = 1.0,
): number {
  if (!(radiusKm !== null && radiusKm > 0.0 && distObsAu > 0.0 && distSunAu > 0.0)) {
    return 6.0;
  }
  const aRad = Math.max(0.0, Math.min(Math.PI, phaseAngleDeg * DEG));
  let qPhase = (Math.sin(aRad) + (Math.PI - aRad) * Math.cos(aRad)) / Math.PI;
  if (qPhase < 1e-6) qPhase = 1e-6;
  const rAu = radiusKm / AU_KM;
  const fluxTerm = (albedo * (rAu * rAu) * qPhase)
    / (distSunAu * distSunAu * distObsAu * distObsAu);
  if (fluxTerm <= 0.0) return 30.0;
  return -26.74 - 2.5 * Math.log10(Math.max(lumSolar, 1e-12)) - 2.5 * Math.log10(fluxTerm);
}

/** Evaluate all suns in `engine.world.emitters.suns` topocentrically. */
export function worldSunEmitters(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  opts: { elevationM?: number; includeDip?: boolean } = {},
): {
  suns: SceneEmitterBody[];
  depressions: number[];
  fluxWeights: number[];
  thresholds: WorldTwilightThresholds | null;
  effectiveDepressionDeg: number;
  stage: TwilightStage;
} {
  const w = engine.world;
  const elevationM = opts.elevationM ?? 0.0;
  const includeDip = opts.includeDip ?? false;
  const thresholds = worldTwilightThresholds(w, elevationM);
  const isVacuum = w.atmosphere == null;
  const sunIds = w.emitters.suns;

  const suns: SceneEmitterBody[] = [];
  const depressions: number[] = [];
  const fluxWeights: number[] = [];
  for (const sid of sunIds) {
    const res = topocentricWorldAzAlt(engine, sid, t, latDeg, lonEastDeg, {
      elevationM, includeDip,
    });
    const rKm = resolveBodyRadiusKm(engine, sid);
    const dist = res.distanceAu;
    const sdDeg = rKm !== null && rKm > 0.0 && dist > 0.0
      ? Math.asin(Math.min(1.0, rKm / (dist * AU_KM))) / DEG
      : 0.0;
    const lum = resolveBodyLuminositySolar(engine, sid);
    const fluxWeight = dist > 0.0 ? lum / (dist * dist) : 0.0;
    let dep: number;
    let aboveHorizon: boolean;
    let twilightStage: TwilightStage;
    if (isVacuum) {
      const hEff = res.altitudeTrueDeg + sdDeg - res.horizonDipDeg;
      dep = -hEff;
      aboveHorizon = hEff > 0.0;
      twilightStage = aboveHorizon ? "day" : "night";
    } else {
      const hRel = res.altitudeApparentDeg - res.horizonDipDeg;
      dep = -hRel;
      aboveHorizon = hRel > 0.0;
      twilightStage = stageFromDepression(dep, thresholds);
    }
    suns.push({
      id: sid,
      azimuthDeg: res.azimuthDeg,
      altitudeTrueDeg: res.altitudeTrueDeg,
      altitudeApparentDeg: res.altitudeApparentDeg,
      distanceAu: dist,
      angularDiameterDeg: 2.0 * sdDeg,
      fluxWeight,
      aboveHorizon,
      twilightStage,
    });
    depressions.push(dep);
    fluxWeights.push(fluxWeight);
  }
  const effectiveDepressionDeg = compositeTwilightDepression(depressions, fluxWeights, thresholds);
  const stage = stageFromDepression(effectiveDepressionDeg, thresholds);
  return { suns, depressions, fluxWeights, thresholds, effectiveDepressionDeg, stage };
}

/** Composite flux-weighted effective solar depression (deg, positive below horizon). */
export function worldEffectiveDepressionDeg(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  opts: { elevationM?: number; includeDip?: boolean } = {},
): number {
  return worldSunEmitters(engine, t, latDeg, lonEastDeg, opts).effectiveDepressionDeg;
}

/** Evaluate all moons in `engine.world.emitters.moons` topocentrically with
 *  3D multi-sun phase angle and illuminated fraction. */
export function worldMoonEmitters(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  opts: { elevationM?: number; includeDip?: boolean } = {},
): SceneMoonBody[] {
  const w = engine.world;
  const elevationM = opts.elevationM ?? 0.0;
  const includeDip = opts.includeDip ?? false;
  const isVacuum = w.atmosphere == null;
  const moonIds = w.emitters.moons;
  const sunIds = w.emitters.suns;
  if (moonIds.length === 0) return [];

  const jde = worldTimeToJde(w, t);
  const obsBody = w.observerBodyId;
  const sObsBody = engine.inertialState6(obsBody, jde);
  let rObsX = sObsBody[0];
  let rObsY = sObsBody[1];
  let rObsZ = sObsBody[2];
  if (!isEarthBuiltinWorld(w)) {
    const frame = worldSurfaceFrameEcl(w, jde, latDeg, lonEastDeg, elevationM, engine.worldSystem);
    rObsX += frame.rSurfEcl[0];
    rObsY += frame.rSurfEcl[1];
    rObsZ += frame.rSurfEcl[2];
  }

  const sunStates: Array<[number, number, number, number]> = [];
  for (const sid of sunIds) {
    const ss = engine.inertialState6(sid, jde);
    sunStates.push([ss[0], ss[1], ss[2], resolveBodyLuminositySolar(engine, sid)]);
  }

  const moons: SceneMoonBody[] = [];
  for (const mid of moonIds) {
    const res = topocentricWorldAzAlt(engine, mid, t, latDeg, lonEastDeg, {
      elevationM, includeDip,
    });
    const rKm = resolveBodyRadiusKm(engine, mid);
    const dist = res.distanceAu;
    const sdDeg = rKm !== null && rKm > 0.0 && dist > 0.0
      ? Math.asin(Math.min(1.0, rKm / (dist * AU_KM))) / DEG
      : 0.0;
    const aboveHorizon = isVacuum
      ? res.altitudeTrueDeg + sdDeg - res.horizonDipDeg > 0.0
      : res.altitudeApparentDeg - res.horizonDipDeg > 0.0;

    const sMoon = engine.inertialState6(mid, jde);
    const vxO = rObsX - sMoon[0];
    const vyO = rObsY - sMoon[1];
    const vzO = rObsZ - sMoon[2];
    const dMo = Math.sqrt(vxO * vxO + vyO * vyO + vzO * vzO);

    let phaseAngleDeg = 180.0;
    let illum = 0.0;
    if (sunStates.length > 0 && dMo > 0.0) {
      let bestW = -1.0;
      let illumNum = 0.0;
      let illumDen = 0.0;
      for (const [sx, sy, sz, lum] of sunStates) {
        const vxS = sx - sMoon[0];
        const vyS = sy - sMoon[1];
        const vzS = sz - sMoon[2];
        const dMs = Math.sqrt(vxS * vxS + vyS * vyS + vzS * vzS);
        if (dMs <= 0.0) continue;
        const cosA = clamp1((vxS * vxO + vyS * vyO + vzS * vzO) / (dMs * dMo));
        const aDeg = Math.acos(cosA) / DEG;
        const il = 0.5 * (1.0 + cosA);
        const wSm = lum / (dMs * dMs);
        illumNum += wSm * il;
        illumDen += wSm;
        if (wSm > bestW) {
          bestW = wSm;
          phaseAngleDeg = aDeg;
        }
      }
      if (illumDen > 0.0) illum = illumNum / illumDen;
    }

    moons.push({
      id: mid,
      azimuthDeg: res.azimuthDeg,
      altitudeTrueDeg: res.altitudeTrueDeg,
      altitudeApparentDeg: res.altitudeApparentDeg,
      distanceAu: dist,
      angularDiameterDeg: 2.0 * sdDeg,
      illum,
      phaseAngleDeg,
      aboveHorizon,
    });
  }
  return moons;
}

/**
 * Orbital period (days) that carries the observer body around its sun: the
 * period of the first body in the observer's parent chain whose parent is a
 * sun emitter (or a binary pair holding one), else the outermost known period.
 * A moon therefore reports its planet's year, not its own month.
 */
export function observerSolarPeriodDays(engine: Engine): number | null {
  const w = engine.world;
  const suns = new Set<string>(w.emitters?.suns ?? []);
  let cur: string | undefined = w.observerBodyId;
  const seen = new Set<string>();
  let last: number | null = null;
  while (cur !== undefined && !seen.has(cur)) {
    seen.add(cur);
    const p = resolveBodyPeriodDays(engine, cur);
    const found = findSyntheticBodyEntry(engine, cur);
    if (!found) {
      if (cur === "moon") return STANDARD_PERIOD_DAYS.earth;
      return p !== null && p > 0.0 ? p : last;
    }
    if (p !== null && p > 0.0) last = p;
    const pid: string | undefined = found.node.parentId;
    if (pid === undefined) break;
    if (suns.has(pid)) break;
    const foundP = findSyntheticBodyEntry(engine, pid);
    if (foundP && foundP.node.mode === "binary_pair"
      && (suns.has(foundP.node.primary.id) || suns.has(foundP.node.secondary.id))) {
      break;
    }
    cur = pid;
  }
  return last;
}

/** Approximate local solar (synodic) day in days for `engine.world`. */
export function worldSynodicDayDays(engine: Engine): number {
  const w = engine.world;
  const ori = w.orientation;
  const pRot = worldRotationPeriodDays(w, engine.worldSystem);
  if (pRot === null) return 1.0;
  if (ori.mode === "authored_obliquity" && ori.rotationPeriodDays === "tidally_locked") {
    return pRot;
  }
  const pOrb = observerSolarPeriodDays(engine);
  if (pOrb !== null && pOrb > 1.2 * pRot) {
    const isRetro = (ori.mode === "authored_obliquity" && (ori.rotationPeriodDays as number) < 0.0)
      || (ori.mode === "iau_icrf" && ori.wDotDegPerDay < 0.0);
    const rate = isRetro ? 1.0 / pRot + 1.0 / pOrb : Math.abs(1.0 / pRot - 1.0 / pOrb);
    if (rate > 1e-9) return 1.0 / rate;
  }
  return pRot;
}

/**
 * Compute {@link MultiBodyDiurnalSummary} with typed-null `horizonRegime`,
 * multi-sun composite twilight stage, and next twilight stage transition.
 */
export function worldMultiBodyDiurnal(
  engine: Engine,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  opts: {
    elevationM?: number;
    includeDip?: boolean;
    sunsPre?: { suns: SceneEmitterBody[]; effectiveDepressionDeg: number; stage: TwilightStage };
    moonsPre?: SceneMoonBody[];
  } = {},
): MultiBodyDiurnalSummary {
  const w = engine.world;
  const elevationM = opts.elevationM ?? 0.0;
  const includeDip = opts.includeDip ?? false;
  const ori = w.orientation;
  const isTl = ori.mode === "authored_obliquity" && ori.rotationPeriodDays === "tidally_locked";
  const thresholds = worldTwilightThresholds(w, elevationM);

  let suns: SceneEmitterBody[];
  let dEff: number;
  let stage: TwilightStage;
  if (opts.sunsPre) {
    suns = opts.sunsPre.suns;
    dEff = opts.sunsPre.effectiveDepressionDeg;
    stage = opts.sunsPre.stage;
  } else {
    const ev = worldSunEmitters(engine, t, latDeg, lonEastDeg, { elevationM, includeDip });
    suns = ev.suns;
    dEff = ev.effectiveDepressionDeg;
    stage = ev.stage;
  }
  const moons = opts.moonsPre ?? worldMoonEmitters(engine, t, latDeg, lonEastDeg, {
    elevationM, includeDip,
  });

  if (suns.length === 0) {
    return {
      horizonRegime: isTl ? "tidally_locked_night" : "circumpolar_night",
      stage: "night",
      nextStage: null,
      minutesToNextTwilight: null,
      effectiveDepressionDeg: 90.0,
      suns,
      moons,
    };
  }

  const pRot = worldRotationPeriodDays(w, engine.worldSystem) ?? 1.0;
  const pSyn = worldSynodicDayDays(engine);
  const scanSpan = isTl ? 1.05 * pRot : Math.max(1.05 * pSyn, 1.15 * pRot);

  const bounds: Array<[number, TwilightStage, TwilightStage]> = thresholds === null
    ? [[0.0, "day", "night"]]
    : [
      [0.0, "day", "civil"],
      [-thresholds.civilDeg, "civil", "nautical"],
      [-thresholds.nauticalDeg, "nautical", "astronomical"],
      [-thresholds.astronomicalDeg, "astronomical", "night"],
    ];

  let nSteps = 96;
  for (const sunItem of suns) {
    const ps = resolveBodyPeriodDays(engine, sunItem.id);
    if (ps !== null && ps > 0.0) {
      const need = Math.ceil(scanSpan / (ps / 16.0));
      if (need > nSteps) nSteps = Math.min(384, need);
    }
  }

  const evalD = (tj: number): number =>
    worldEffectiveDepressionDeg(engine, tj, latDeg, lonEastDeg, { elevationM, includeDip });

  let tPrev = t;
  let dPrev = dEff;
  let bestT: number | null = null;
  let bestStage: TwilightStage | null = null;

  for (let i = 1; i <= nSteps; i++) {
    const tCur = t + (scanSpan * i) / nSteps;
    const dCur = evalD(tCur);
    for (const [thr, brighter, darker] of bounds) {
      const f0 = dPrev - thr;
      const f1 = dCur - thr;
      if ((f0 >= 0.0 && f1 < 0.0) || (f0 < 0.0 && f1 >= 0.0)) {
        let lo = tPrev;
        let hi = tCur;
        let flo = f0;
        for (let it = 0; it < 36; it++) {
          const mid = 0.5 * (lo + hi);
          if (mid <= lo || mid >= hi || hi - lo <= 1e-9) break;
          const fm = evalD(mid) - thr;
          if ((flo < 0.0) === (fm < 0.0)) {
            lo = mid;
            flo = fm;
          } else {
            hi = mid;
          }
        }
        const tc = 0.5 * (lo + hi);
        if (tc > t && (bestT === null || tc < bestT)) {
          bestT = tc;
          bestStage = f1 < f0 ? brighter : darker;
        }
      }
    }
    if (bestT !== null) break;
    tPrev = tCur;
    dPrev = dCur;
  }

  if (bestT !== null) {
    return {
      horizonRegime: "diurnal_cycle",
      stage,
      nextStage: bestStage,
      minutesToNextTwilight: (bestT - t) * 1440.0,
      effectiveDepressionDeg: dEff,
      suns,
      moons,
    };
  }

  const isDayRegime = stage === "day";
  const horizonRegime: HorizonRegime = isTl
    ? (isDayRegime ? "tidally_locked_day" : "tidally_locked_night")
    : (isDayRegime ? "circumpolar_day" : "circumpolar_night");
  return {
    horizonRegime,
    stage,
    nextStage: null,
    minutesToNextTwilight: null,
    effectiveDepressionDeg: dEff,
    suns,
    moons,
  };
}

/**
 * Exact topocentric angular separation (deg) between `bodyA` and `bodyB` via
 * chord formula (full IEEE precision down to `< 1e-14 rad`), plus
 * `[sepDeg, altAppA, distA, distB]`.
 */
export function worldTopocentricSeparationDeg(
  engine: Engine,
  bodyA: BodyId,
  bodyB: BodyId,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM = 0.0,
): [number, number, number, number] {
  const w = engine.world;
  if (isEarthBuiltinWorld(w)) {
    const ra = topocentricWorldAzAlt(engine, bodyA, t, latDeg, lonEastDeg, { elevationM });
    const rb = topocentricWorldAzAlt(engine, bodyB, t, latDeg, lonEastDeg, { elevationM });
    const ha = ra.altitudeTrueDeg * DEG;
    const aa = ra.azimuthDeg * DEG;
    const hb = rb.altitudeTrueDeg * DEG;
    const ab = rb.azimuthDeg * DEG;
    const dx = Math.cos(ha) * Math.sin(aa) - Math.cos(hb) * Math.sin(ab);
    const dy = Math.cos(ha) * Math.cos(aa) - Math.cos(hb) * Math.cos(ab);
    const dz = Math.sin(ha) - Math.sin(hb);
    const chord = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const sepDeg = (2.0 * Math.asin(Math.min(1.0, 0.5 * chord))) / DEG;
    return [sepDeg, ra.altitudeApparentDeg, ra.distanceAu, rb.distanceAu];
  }

  const obs: Observer = { lat: latDeg, lonEast: lonEastDeg, altM: elevationM };
  const da = worldApparentDirection(engine, bodyA, t, { world: w, observer: obs });
  const db = worldApparentDirection(engine, bodyB, t, { world: w, observer: obs });
  const ua = da.uApp;
  const ub = db.uApp;
  const dx = ua[0] - ub[0];
  const dy = ua[1] - ub[1];
  const dz = ua[2] - ub[2];
  const chord = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const sepDeg = (2.0 * Math.asin(Math.min(1.0, 0.5 * chord))) / DEG;
  const altTrueA = Math.asin(clamp1(dot3(ua, da.frame!.upEcl))) / DEG;
  const altAppA = refractWorldTrueToApparent(altTrueA, w, { elevationM });
  return [sepDeg, altAppA, da.dist, db.dist];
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

  const ori = world.orientation as WorldOrientation | undefined;
  const oriMode = ori?.mode;
  if (oriMode !== "earth_builtin" && oriMode !== "authored_obliquity" && oriMode !== "iau_icrf") {
    add(
      "invalid_orbit_scale", "fatal", wid,
      `world '${wid}': orientation.mode must be earth_builtin, authored_obliquity, or iau_icrf (got ${JSON.stringify(oriMode)})`,
    );
  }
  if (ori && ori.mode === "authored_obliquity" && !isFiniteNum(ori.obliquityDeg)) {
    add(
      "invalid_orbit_scale", "fatal", wid,
      `world '${wid}': orientation.obliquityDeg must be finite (got ${ori.obliquityDeg})`,
    );
  }
  if (obsId && emitterIds.includes(obsId)) {
    add(
      "unknown_emitter_body", "fatal", obsId,
      `world '${wid}': observerBodyId '${obsId}' cannot also be an emitter`,
    );
  }
  const tw = world.atmosphere?.twilight;
  if (tw !== undefined && tw !== null) {
    const tc = tw.civilDeg; const tn = tw.nauticalDeg; const ta = tw.astronomicalDeg;
    if (!(isFiniteNum(tc) && isFiniteNum(tn) && isFiniteNum(ta) && tc < 0.0 && tn < tc && ta < tn)) {
      add(
        "invalid_orbit_scale", "fatal", wid,
        `world '${wid}': atmosphere.twilight thresholds must be negative and ordered `
        + `civil > nautical > astronomical (got ${tc}, ${tn}, ${ta})`,
      );
    }
  }
  if (!ori) {
    // nothing further to check on a missing orientation
  } else if (ori.mode === "earth_builtin") {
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
  if (atm != null && atm.model === "exponential_erfcx") {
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
      { ampDeg: 0.000068, phaseDeg: 198.991226, rateDeg: 19139.4819985 },
      { ampDeg: 0.000238, phaseDeg: 226.292679, rateDeg: 38280.8511281 },
      { ampDeg: 0.000052, phaseDeg: 249.663391, rateDeg: 57420.7251593 },
      { ampDeg: 0.000009, phaseDeg: 266.183510, rateDeg: 76560.6367950 },
      { ampDeg: 0.419057, phaseDeg: 79.398797, rateDeg: 0.5042615 },
    ],
    deltaTerms: [
      { ampDeg: 0.000051, phaseDeg: 122.433576, rateDeg: 19139.9407476 },
      { ampDeg: 0.000141, phaseDeg: 43.058401, rateDeg: 38280.8753272 },
      { ampDeg: 0.000031, phaseDeg: 57.663379, rateDeg: 57420.7517205 },
      { ampDeg: 0.000005, phaseDeg: 79.476401, rateDeg: 76560.6495004 },
      { ampDeg: 1.591274, phaseDeg: 166.325722, rateDeg: 0.5042615 },
    ],
    wTerms: [
      { ampDeg: 0.000145, phaseDeg: 129.071773, rateDeg: 19140.0328244 / 36525.0 },
      { ampDeg: 0.000157, phaseDeg: 36.352167, rateDeg: 38281.0473591 / 36525.0 },
      { ampDeg: 0.000040, phaseDeg: 56.668646, rateDeg: 57420.9295360 / 36525.0 },
      { ampDeg: 0.000001, phaseDeg: 67.364003, rateDeg: 76560.2552215 / 36525.0 },
      { ampDeg: 0.000001, phaseDeg: 104.792680, rateDeg: 95700.4387578 / 36525.0 },
      { ampDeg: 0.584542, phaseDeg: 95.391654, rateDeg: 0.5042615 / 36525.0 },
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
      { ampDeg: 3.8783315, phaseDeg: 305.048375, rateDeg: -1935.5326649 },
      { ampDeg: 0.1204040, phaseDeg: 70.090296, rateDeg: -3871.0653297 },
      { ampDeg: 0.0051909, phaseDeg: 194.866977, rateDeg: -5806.5979946 },
      { ampDeg: 0.0700628, phaseDeg: 260.031156, rateDeg: 475263.3348668 },
      { ampDeg: 0.0043928, phaseDeg: 24.945667, rateDeg: 473327.8022019 },
      { ampDeg: 0.0008000, phaseDeg: 9.999668, rateDeg: 479134.4001965 },
      { ampDeg: 0.0170912, phaseDeg: 356.726703, rateDeg: 487269.6349816 },
      { ampDeg: 0.0010055, phaseDeg: 123.682414, rateDeg: 485334.1023168 },
      { ampDeg: 0.0001217, phaseDeg: 260.123302, rateDeg: 489205.1676465 },
      { ampDeg: 0.0001998, phaseDeg: 356.882302, rateDeg: 34063.5176754 },
      { ampDeg: 0.0001345, phaseDeg: 223.339183, rateDeg: 37934.5830051 },
      { ampDeg: 0.0077988, phaseDeg: 312.130688, rateDeg: 964468.5025132 },
      { ampDeg: 0.0005023, phaseDeg: 80.136957, rateDeg: 962532.9698484 },
      { ampDeg: 0.0002087, phaseDeg: 351.212629, rateDeg: 63863.5120299 },
      { ampDeg: 0.0001893, phaseDeg: 321.057024, rateDeg: 6003.1500574 },
      { ampDeg: 0.0005984, phaseDeg: 15.546245, rateDeg: 4067.6173926 },
      { ampDeg: 0.0040272, phaseDeg: 199.827808, rateDeg: 481748.8848389 },
      { ampDeg: 0.0002394, phaseDeg: 329.943664, rateDeg: 479813.3521741 },
      { ampDeg: 0.0016757, phaseDeg: 236.729657, rateDeg: 480784.0780186 },
      { ampDeg: 0.0015747, phaseDeg: 222.899663, rateDeg: 411399.8228369 },
      { ampDeg: 0.0002429, phaseDeg: 312.628634, rateDeg: 415270.8881666 },
      { ampDeg: 0.0022065, phaseDeg: 74.239924, rateDeg: 73934.2794799 },
      { ampDeg: 0.0001085, phaseDeg: 277.981672, rateDeg: 75869.8121447 },
      { ampDeg: 0.0001267, phaseDeg: 205.533830, rateDeg: 447202.6441815 },
      { ampDeg: 0.0001770, phaseDeg: 96.734723, rateDeg: 441199.8171914 },
      { ampDeg: 0.0003863, phaseDeg: 75.033640, rateDeg: 1441667.3700449 },
    ],
    deltaTerms: [
      { ampDeg: 1.5416539, phaseDeg: 125.047439, rateDeg: -1935.5326649 },
      { ampDeg: 0.0239265, phaseDeg: 250.175553, rateDeg: -3871.0653297 },
      { ampDeg: 0.0008177, phaseDeg: 15.617362, rateDeg: -5806.5979946 },
      { ampDeg: 0.0278221, phaseDeg: 79.991282, rateDeg: 475263.3348668 },
      { ampDeg: 0.0008724, phaseDeg: 204.145492, rateDeg: 473327.8022019 },
      { ampDeg: 0.0008749, phaseDeg: 133.832985, rateDeg: 477198.8675316 },
      { ampDeg: 0.0003419, phaseDeg: 10.789560, rateDeg: 479134.4001965 },
      { ampDeg: 0.0067914, phaseDeg: 176.734207, rateDeg: 487269.6349816 },
      { ampDeg: 0.0002081, phaseDeg: 305.988241, rateDeg: 485334.1023168 },
      { ampDeg: 0.0002253, phaseDeg: 235.128744, rateDeg: 489205.1676465 },
      { ampDeg: 0.0030786, phaseDeg: 131.997464, rateDeg: 964468.5025132 },
      { ampDeg: 0.0001030, phaseDeg: 263.173368, rateDeg: 962532.9698484 },
      { ampDeg: 0.0001078, phaseDeg: 204.365786, rateDeg: 966404.0351781 },
      { ampDeg: 0.0002155, phaseDeg: 215.989714, rateDeg: 4067.6173926 },
      { ampDeg: 0.0016026, phaseDeg: 19.736785, rateDeg: 481748.8848389 },
      { ampDeg: 0.0006812, phaseDeg: 56.619957, rateDeg: 480784.0780186 },
      { ampDeg: 0.0006220, phaseDeg: 42.816376, rateDeg: 411399.8228369 },
      { ampDeg: 0.0008802, phaseDeg: 255.465007, rateDeg: 73934.2794799 },
      { ampDeg: 0.0001570, phaseDeg: 264.396524, rateDeg: 1441667.3700449 },
    ],
    wTerms: [
      { ampDeg: 3.5605118, phaseDeg: 125.045841, rateDeg: -0.0529920 },
      { ampDeg: 0.1208722, phaseDeg: 250.082885, rateDeg: -0.1059840 },
      { ampDeg: 0.0051567, phaseDeg: 14.656538, rateDeg: -0.1589760 },
      { ampDeg: 0.0642772, phaseDeg: 80.023880, rateDeg: 13.0120010 },
      { ampDeg: 0.0044512, phaseDeg: 204.357684, rateDeg: 12.9590090 },
      { ampDeg: 0.0046368, phaseDeg: 315.518890, rateDeg: 13.0649930 },
      { ampDeg: 0.0008461, phaseDeg: 190.912096, rateDeg: 13.1179849 },
      { ampDeg: 0.0156755, phaseDeg: 176.794675, rateDeg: 13.3407155 },
      { ampDeg: 0.0010243, phaseDeg: 302.040278, rateDeg: 13.2877235 },
      { ampDeg: 0.0003662, phaseDeg: 77.099362, rateDeg: 13.3937075 },
      { ampDeg: 0.0251778, phaseDeg: 357.559463, rateDeg: 0.9856003 },
      { ampDeg: 0.0002193, phaseDeg: 190.792866, rateDeg: 0.9326083 },
      { ampDeg: 0.0001292, phaseDeg: 44.406891, rateDeg: 1.0385923 },
      { ampDeg: 0.0071643, phaseDeg: 131.841133, rateDeg: 26.4057085 },
      { ampDeg: 0.0004945, phaseDeg: 260.954962, rateDeg: 26.3527165 },
      { ampDeg: 0.0046580, phaseDeg: 95.968792, rateDeg: 0.3287146 },
      { ampDeg: 0.0025856, phaseDeg: 37.204970, rateDeg: 1.7484877 },
      { ampDeg: 0.0018928, phaseDeg: 233.278058, rateDeg: 0.1643573 },
      { ampDeg: 0.0008067, phaseDeg: 178.086688, rateDeg: 0.1113653 },
      { ampDeg: 0.0037146, phaseDeg: 19.903008, rateDeg: 13.1895656 },
      { ampDeg: 0.0002244, phaseDeg: 145.700638, rateDeg: 13.1365736 },
      { ampDeg: 0.0015230, phaseDeg: 57.022922, rateDeg: 13.1631507 },
      { ampDeg: 0.0005783, phaseDeg: 226.976544, rateDeg: 0.3408671 },
      { ampDeg: 0.0011135, phaseDeg: 282.007373, rateDeg: 11.3165053 },
      { ampDeg: 0.0014595, phaseDeg: 44.524599, rateDeg: 11.2635133 },
      { ampDeg: 0.0002155, phaseDeg: 139.309359, rateDeg: 11.3694973 },
      { ampDeg: 0.0020728, phaseDeg: 254.044107, rateDeg: 2.0242103 },
      { ampDeg: 0.0003821, phaseDeg: 328.527187, rateDeg: 2.0772022 },
      { ampDeg: 0.0009555, phaseDeg: 18.186531, rateDeg: 0.8742438 },
      { ampDeg: 0.0001577, phaseDeg: 59.143739, rateDeg: 24.3814982 },
      { ampDeg: 0.0002403, phaseDeg: 284.968866, rateDeg: 12.0793927 },
      { ampDeg: 0.0003677, phaseDeg: 251.865362, rateDeg: 39.4707014 },
      { ampDeg: 0.0040000, phaseDeg: 119.743000, rateDeg: 0.0036096 },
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
