/**
 * caelus synthetic ephemeris -- imaginary and hierarchical celestial systems.
 *
 * Mirror of the Python reference (python/astroengine/synthetic.py), pinned by
 * synthetic-golden.json and synthetic-v27-golden.json.
 *
 * Five additive body modes:
 *  - **placement** -- a fixed longitude on a distant sphere (parity with
 *    `compileForm`; direction fixed and parallax-free).
 *  - **periodic** -- uniform angular motion with default Kepler radius
 *    `a = periodDays^(2/3)` or explicit `a` / `aKm`, optional `parentId` and
 *    `referencePlane`.
 *  - **kepler** -- constant Keplerian elements solved via deterministic cubic
 *    Halley iteration (`a` in AU or `aKm` in km, optional `periodDays` derived
 *    from parent GM, optional `parentId` and `referencePlane`).
 *  - **barycenter** -- virtual reference frame node (static at parent origin or
 *    orbiting parent via optional Kepler elements).
 *  - **binary_pair** -- closed-form two-body binary around a virtual barycenter
 *    node (`id`) yielding primary (`primary.id`) and secondary (`secondary.id`)
 *    6D inertial states with exact barycenter conservation.
 *
 * Determinism is non-negotiable: every export is a pure function of
 * `(system, t)`. Zero runtime dependencies and zero I/O.
 */
import {
  ARCSEC, DEG, J2000, mod, KeplerOrbit, XyzSource, KeplerElements, State6,
} from "./core.js";

const TWO_PI = 2.0 * Math.PI;
const SECONDS_PER_DAY = 86400.0;

/** IAU 2012 exact astronomical unit in kilometers. */
export const AU_KM = 149_597_870.7;

/** Speed of light in AU/day (`299792.458 * 86400 / AU_KM`). */
export const LIGHT_SPEED_AU_PER_DAY = 173.14463267424034;

/** IAU 2015 / DE441 nominal GM constants (km^3/s^2) for built-in Solar System bodies. */
export const STANDARD_GM_KM3_S2: Readonly<Record<string, number>> = {
  sun: 132_712_440_041.27942,
  mercury: 22_031.868551,
  venus: 324_858.592000,
  earth: 398_600.435507,
  moon: 4_902.800118,
  mars: 42_828.375816,
  jupiter: 126_712_764.100000,
  saturn: 37_940_584.841800,
  uranus: 5_794_556.400000,
  neptune: 6_836_527.100580,
  pluto: 975.500000,
};

/** Equatorial radii (km) for built-in Solar System bodies. */
export const STANDARD_RADIUS_KM: Readonly<Record<string, number>> = {
  sun: 696_000.0,
  mercury: 2_439.7,
  venus: 6_051.8,
  earth: 6_378.137,
  moon: 1_737.4,
  mars: 3_396.19,
  jupiter: 71_492.0,
  saturn: 60_268.0,
  uranus: 25_559.0,
  neptune: 24_764.0,
  pluto: 1_188.3,
};

const STANDARD_SOLAR_ORBIT: Readonly<Record<string, readonly [number, number]>> = {
  mercury: [0.387099, 0.20563],
  venus: [0.723332, 0.00677],
  earth: [1.000000, 0.01671],
  mars: [1.523679, 0.09340],
  jupiter: [5.204400, 0.04890],
  saturn: [9.582600, 0.05650],
  uranus: [19.218400, 0.04638],
  neptune: [30.110387, 0.00946],
  pluto: [39.482000, 0.24880],
};

const STANDARD_SPIN_ORIENTATION: Readonly<Record<string, BodySpinOrientation>> = {
  earth: { obliquityDeg: 23.43929111, equinoxLonDeg: 0.0 },
  mars: { obliquityDeg: 26.718, equinoxLonDeg: 262.908 },
};

/** Built-in Solar System body ids recognized as external hierarchical parents. */
export const SOLAR_SYSTEM_BODIES: ReadonlySet<string> = /* @__PURE__ */ new Set(
  /* @__PURE__ */ Object.keys(STANDARD_GM_KM3_S2),
);

const ZERO_STATE6: State6 = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0];

// ---------------------------------------------------------------- public types

/** Reference plane for a child body's orbital elements. */
export type ReferencePlane = "system" | "parent_equator";

/** Physical properties of a body for Kepler-3rd-law, Roche, Hill, and surface diagnostics. */
export interface BodyPhysicalProps {
  readonly radiusKm: number;
  readonly gmKm3S2?: number;
  readonly albedo?: number;
  readonly luminositySolar?: number;
  readonly effectiveTempK?: number;
}

/** Spin-axis orientation of a parent body used by `referencePlane: "parent_equator"`. */
export interface BodySpinOrientation {
  readonly obliquityDeg: number;
  readonly equinoxLonDeg?: number;
  readonly precessionArcsecPerYr?: number;
  readonly epochJd?: number;
}

/** Kepler orbital elements accepted by `kepler`, `binary_pair`, and `barycenter.orbit`. */
export interface SyntheticOrbitSpec {
  readonly a?: number;
  readonly aKm?: number;
  readonly e: number;
  readonly i: number;
  readonly node: number;
  readonly peri: number;
  readonly M0: number;
  readonly periodDays?: number;
  readonly epoch?: number;
  readonly referencePlane?: ReferencePlane;
}

/** Fixed longitude on a distant sphere (parity with `compileForm`). */
export interface SyntheticPlacementBody {
  readonly id: string;
  readonly mode: "placement";
  readonly lonDeg: number;
  readonly parentId?: string;
}

/** Uniform angular motion: `lon(t) = phaseDeg + 360*(t - epoch)/periodDays`. */
export interface SyntheticPeriodicBody {
  readonly id: string;
  readonly mode: "periodic";
  readonly periodDays: number;
  readonly phaseDeg: number;
  readonly epoch?: number;
  readonly parentId?: string;
  readonly referencePlane?: ReferencePlane;
  readonly a?: number;
  readonly aKm?: number;
  readonly physical?: BodyPhysicalProps;
  readonly spinOrientation?: BodySpinOrientation;
}

/** Constant Keplerian elements solved via deterministic cubic Halley iteration. */
export interface SyntheticKeplerBody extends SyntheticOrbitSpec {
  readonly id: string;
  readonly mode: "kepler";
  readonly parentId?: string;
  readonly physical?: BodyPhysicalProps;
  readonly spinOrientation?: BodySpinOrientation;
}

/** Virtual barycenter node (static at parent origin or orbiting parent). */
export interface SyntheticBarycenterBody {
  readonly id: string;
  readonly mode: "barycenter";
  readonly parentId?: string;
  readonly orbit?: SyntheticOrbitSpec;
  readonly physical?: BodyPhysicalProps;
}

/** Member component of a closed-form `binary_pair` node. */
export interface BinaryPairMember {
  readonly id: string;
  readonly physical: BodyPhysicalProps;
  readonly spinOrientation?: BodySpinOrientation;
}

/** Closed-form two-body binary pair around virtual barycenter `id`. */
export interface SyntheticBinaryPairBody extends SyntheticOrbitSpec {
  readonly id: string;
  readonly mode: "binary_pair";
  readonly parentId?: string;
  readonly secondaryMassFraction: number;
  readonly primary: BinaryPairMember;
  readonly secondary: BinaryPairMember;
}

/** A single authored body (flat or hierarchical). */
export type SyntheticBody =
  | SyntheticPlacementBody
  | SyntheticPeriodicBody
  | SyntheticKeplerBody
  | SyntheticBarycenterBody
  | SyntheticBinaryPairBody;

/** Render attributes for a synthetic body in SkyView frames. */
export interface SyntheticRender {
  /** Apparent angular diameter in degrees (the Moon is ~0.5 deg). */
  sizeDeg?: number;
  /** Apparent visual magnitude (smaller is brighter; Sirius is ~-1.5). */
  magnitude?: number;
  /** A colour hint, e.g. a CSS colour or evocative name ("pale gold"). */
  color?: string;
}

/** An authored celestial system (flat or hierarchical). */
export interface SyntheticSystem {
  id: string;
  bodies: readonly SyntheticBody[];
  /** Body id of the vantage point for world-frame `syntheticPositions`. */
  observer?: string;
  /** Render attributes keyed by body id. */
  render?: Record<string, SyntheticRender>;
}

/** A body's position at one instant, in degrees and system length units. */
export interface SyntheticPosition {
  /** Ecliptic longitude in degrees, `[0, 360)`. */
  lonDeg: number;
  /** Ecliptic latitude in degrees. */
  latDeg: number;
  /** Distance from the vantage point, in the system's length units (AU). */
  r: number;
}

/** Legacy v0.26 diagnosis shape (`impossible`/`problems`). */
export interface SyntheticDiagnosis {
  /** `true` when at least one problem makes the system ill-defined. */
  impossible: boolean;
  /** One human-readable line per problem (empty when the system is sound). */
  problems: string[];
}

/** Machine-readable diagnostic codes for hierarchical systems and world frames. */
export type WorldIssueCode =
  | "duplicate_body_id"
  | "cycle_in_hierarchy"
  | "unknown_parent_id"
  | "missing_parent_spin"
  | "unknown_observer_body"
  | "unknown_emitter_body"
  | "invalid_orbit_scale"
  | "inside_parent_surface"
  | "roche_limit_breach"
  | "hill_sphere_escape"
  | "invalid_eccentricity"
  | "kepler_third_law_mismatch"
  | "super_refractive_trapping";

/** One structured diagnostic entry emitted by {@link diagnoseSyntheticSystem}. */
export interface WorldIssue {
  readonly code: WorldIssueCode;
  readonly severity: "fatal" | "warning";
  readonly targetId: string;
  readonly message: string;
  readonly residual?: number;
}

/** Structured diagnosis returned by {@link diagnoseSyntheticSystem}. */
export interface WorldDiagnosis {
  readonly valid: boolean;
  readonly issues: readonly WorldIssue[];
}

/** Options for {@link diagnoseSyntheticSystem}. */
export interface DiagnoseSyntheticOptions {
  readonly knownExternalBodies?: Iterable<string>;
  readonly allowSolarSystemParents?: boolean;
  readonly observerBodyId?: string;
  readonly emitterIds?: readonly string[];
}

/** Callback supplying 6D inertial states for external parents (e.g. `"earth"`, `"mars"`). */
export type ExternalState6Fn = (id: string, tDays: number) => State6 | null | undefined;

/** Pluggable position-over-time source returned by {@link syntheticEphemeris}. */
export interface BodyPositionSource extends SyntheticDiagnosis {
  bodies(): string[];
  longitude(id: string, t: number): number;
  position(id: string, t: number): SyntheticPosition & { speed: number; retrograde: boolean };
}

// ------------------------------------------------------------------ 6D math

function isFiniteNum(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

function wrapPi(angleRad: number): number {
  return mod(angleRad + Math.PI, TWO_PI) - Math.PI;
}

/**
 * Deterministic cubic Halley solver for Kepler's equation `E - e*sin(E) = M`.
 * Wraps `meanAnomalyRad` into `[-pi, pi)` and converges to `<= 1e-15` for all
 * elliptic eccentricities `e in [0, 1)`.
 */
export function solveKeplerHalley(meanAnomalyRad: number, e: number): number {
  if (!(isFiniteNum(e) && e >= 0.0 && e < 1.0)) {
    throw new RangeError(`eccentricity out of elliptic bounds [0, 1): ${e}`);
  }
  const m = wrapPi(meanAnomalyRad);
  if (e === 0.0) return m;
  const s = Math.sin(m) >= 0.0 ? 1.0 : -1.0;
  let ecc = m + 0.85 * e * s;
  for (let k = 0; k < 7; k++) {
    const sinE = Math.sin(ecc);
    const cosE = Math.cos(ecc);
    const f = ecc - e * sinE - m;
    if (Math.abs(f) <= 1e-15) break;
    const fp = 1.0 - e * cosE;
    const fpp = e * sinE;
    const denom = 2.0 * fp * fp - f * fpp;
    const delta = (2.0 * f * fp) / denom;
    ecc -= delta;
    if (Math.abs(delta) <= 1e-15) break;
  }
  return ecc;
}

/** Two-body Keplerian orbital period in days from `aAu` (AU) and `muKm3S2 = G(M1 + M2)`. */
export function deriveKeplerPeriodDays(aAu: number, muKm3S2: number): number {
  const aKm = aAu * AU_KM;
  return (TWO_PI / SECONDS_PER_DAY) * Math.sqrt((aKm * aKm * aKm) / muKm3S2);
}

/** Closed-form parent-relative 6D state `[x, y, z, vx, vy, vz]` in AU and AU/day. */
export function keplerRelativeState6(
  aAu: number, e: number, iDeg: number, nodeDeg: number, periDeg: number,
  m0Deg: number, periodDays: number, epochJd: number, jd: number,
): State6 {
  const n = TWO_PI / periodDays;
  const m = m0Deg * DEG + n * (jd - epochJd);
  const ecc = solveKeplerHalley(m, e);

  const cosE = Math.cos(ecc);
  const sinE = Math.sin(ecc);
  const root1me2 = Math.sqrt(1.0 - e * e);
  const b = aAu * root1me2;
  const denom = 1.0 - e * cosE;

  const xp = aAu * (cosE - e);
  const yp = b * sinE;
  const vxp = -(n * aAu * sinE) / denom;
  const vyp = (n * b * cosE) / denom;

  const om = nodeDeg * DEG;
  const w = periDeg * DEG;
  const inc = iDeg * DEG;

  const cosOm = Math.cos(om); const sinOm = Math.sin(om);
  const cosW = Math.cos(w); const sinW = Math.sin(w);
  const cosI = Math.cos(inc); const sinI = Math.sin(inc);

  const px = cosOm * cosW - sinOm * sinW * cosI;
  const py = sinOm * cosW + cosOm * sinW * cosI;
  const pz = sinW * sinI;

  const qx = -cosOm * sinW - sinOm * cosW * cosI;
  const qy = -sinOm * sinW + cosOm * cosW * cosI;
  const qz = cosW * sinI;

  return [
    px * xp + qx * yp,
    py * xp + qy * yp,
    pz * xp + qz * yp,
    px * vxp + qx * vyp,
    py * vxp + qy * vyp,
    pz * vxp + qz * vyp,
  ];
}

/**
 * Inertial 6D states `[primary, secondary]` around `baryState`.
 * Conserves `(1 - q) * S_A + q * S_B === baryState` identically.
 */
export function binaryPairStates6(
  baryState: State6, aAu: number, e: number, iDeg: number, nodeDeg: number,
  periDeg: number, m0Deg: number, periodDays: number, epochJd: number,
  secondaryMassFraction: number, jd: number,
): [State6, State6] {
  const q = secondaryMassFraction;
  if (!(isFiniteNum(q) && q > 0.0 && q < 1.0)) {
    throw new RangeError(`secondaryMassFraction must be in (0, 1): ${q}`);
  }
  const rel = keplerRelativeState6(
    aAu, e, iDeg, nodeDeg, periDeg, m0Deg, periodDays, epochJd, jd,
  );
  const oneMQ = 1.0 - q;
  const primary: State6 = [
    baryState[0] - q * rel[0],
    baryState[1] - q * rel[1],
    baryState[2] - q * rel[2],
    baryState[3] - q * rel[3],
    baryState[4] - q * rel[4],
    baryState[5] - q * rel[5],
  ];
  const secondary: State6 = [
    baryState[0] + oneMQ * rel[0],
    baryState[1] + oneMQ * rel[1],
    baryState[2] + oneMQ * rel[2],
    baryState[3] + oneMQ * rel[3],
    baryState[4] + oneMQ * rel[4],
    baryState[5] + oneMQ * rel[5],
  ];
  return [primary, secondary];
}

/**
 * Explicit equatorial-to-system rotation (docs/v0.27-world-frame-spec.md 3.3):
 * maps North Spin Pole `(0, 0, 1)_eq -> (0, +sin(eps), +cos(eps))_sys` at `equinoxLonDeg = 0`.
 */
export function rotateEquatorialToSystem(
  v: readonly [number, number, number], obliquityDeg: number, equinoxLonDeg = 0.0,
): [number, number, number] {
  const eps = obliquityDeg * DEG;
  const lam0 = equinoxLonDeg * DEG;
  const ce = Math.cos(eps); const se = Math.sin(eps);
  const cl = Math.cos(lam0); const sl = Math.sin(lam0);
  const x1 = v[0];
  const y1 = v[1] * ce + v[2] * se;
  const z1 = -v[1] * se + v[2] * ce;
  return [x1 * cl - y1 * sl, x1 * sl + y1 * cl, z1];
}

/**
 * Rotate a parent-relative 6D state from the parent's equatorial plane into
 * system inertial coordinates, including `dR/dt * r` for spin precession.
 */
export function rotateState6EquatorialToSystem(
  relState6: State6, obliquityDeg: number, equinoxLonDeg = 0.0,
  precessionArcsecPerYr = 0.0, epochJd = J2000, t = J2000,
): State6 {
  const lamDotRadDay = (precessionArcsecPerYr * ARCSEC) / 365.25;
  const lamDeg = equinoxLonDeg + (precessionArcsecPerYr / 3600.0) * ((t - epochJd) / 365.25);
  const rRot = rotateEquatorialToSystem([relState6[0], relState6[1], relState6[2]], obliquityDeg, lamDeg);
  const vRot = rotateEquatorialToSystem([relState6[3], relState6[4], relState6[5]], obliquityDeg, lamDeg);
  return [
    rRot[0],
    rRot[1],
    rRot[2],
    vRot[0] - lamDotRadDay * rRot[1],
    vRot[1] + lamDotRadDay * rRot[0],
    vRot[2],
  ];
}

// ------------------------------------------------------------ system helpers

type RegistryRole = "node" | "binary_primary" | "binary_secondary";
type RegistryEntry = { node: SyntheticBody; role: RegistryRole };

function collectNodeRegistry(sys: SyntheticSystem): {
  reg: Map<string, RegistryEntry>;
  orderedIds: string[];
  duplicates: string[];
} {
  const reg = new Map<string, RegistryEntry>();
  const orderedIds: string[] = [];
  const duplicates: string[] = [];
  for (const b of sys.bodies) {
    if (reg.has(b.id)) {
      duplicates.push(b.id);
    } else {
      reg.set(b.id, { node: b, role: "node" });
      orderedIds.push(b.id);
    }
    if (b.mode === "binary_pair") {
      const subs: Array<[RegistryRole, BinaryPairMember | undefined]> = [
        ["binary_primary", b.primary],
        ["binary_secondary", b.secondary],
      ];
      for (const [role, sub] of subs) {
        if (sub && sub.id) {
          if (reg.has(sub.id)) {
            duplicates.push(sub.id);
          } else {
            reg.set(sub.id, { node: b, role });
            orderedIds.push(sub.id);
          }
        }
      }
    }
  }
  return { reg, orderedIds, duplicates };
}

function resolveGmKm3S2(bodyId: string, reg: Map<string, RegistryEntry>): number | undefined {
  const entry = reg.get(bodyId);
  if (entry) {
    const { node, role } = entry;
    if (node.mode === "binary_pair") {
      if (role === "binary_primary") return node.primary.physical?.gmKm3S2;
      if (role === "binary_secondary") return node.secondary.physical?.gmKm3S2;
      const pGm = node.primary.physical?.gmKm3S2;
      const sGm = node.secondary.physical?.gmKm3S2;
      return isFiniteNum(pGm) && isFiniteNum(sGm) ? pGm + sGm : undefined;
    }
    if (node.mode === "placement") return undefined;
    return node.physical?.gmKm3S2;
  }
  return STANDARD_GM_KM3_S2[bodyId];
}

function resolveRadiusKm(bodyId: string, reg: Map<string, RegistryEntry>): number | undefined {
  const entry = reg.get(bodyId);
  if (entry) {
    const { node, role } = entry;
    if (node.mode === "binary_pair") {
      if (role === "binary_primary") return node.primary.physical?.radiusKm;
      if (role === "binary_secondary") return node.secondary.physical?.radiusKm;
      return undefined;
    }
    if (node.mode === "barycenter" || node.mode === "placement") return undefined;
    return node.physical?.radiusKm;
  }
  return STANDARD_RADIUS_KM[bodyId];
}

function resolveSpinOrientation(
  bodyId: string, reg: Map<string, RegistryEntry>,
): BodySpinOrientation | undefined {
  const entry = reg.get(bodyId);
  if (entry) {
    const { node, role } = entry;
    if (node.mode === "binary_pair") {
      if (role === "binary_primary") return node.primary.spinOrientation;
      if (role === "binary_secondary") return node.secondary.spinOrientation;
      return undefined;
    }
    if (node.mode === "kepler" || node.mode === "periodic") return node.spinOrientation;
    return undefined;
  }
  return STANDARD_SPIN_ORIENTATION[bodyId];
}

function isVirtualNode(bodyId: string, reg: Map<string, RegistryEntry>): boolean {
  const entry = reg.get(bodyId);
  if (!entry) return false;
  return entry.role === "node" && (entry.node.mode === "barycenter" || entry.node.mode === "binary_pair");
}

function extractAAu(spec: { a?: number; aKm?: number }): [number | null, "both" | "neither" | "nonpositive" | null] {
  const hasA = spec.a !== undefined && spec.a !== null;
  const hasAKm = spec.aKm !== undefined && spec.aKm !== null;
  if (hasA && hasAKm) return [null, "both"];
  if (!hasA && !hasAKm) return [null, "neither"];
  const val = hasA ? spec.a! : spec.aKm! / AU_KM;
  if (!(isFiniteNum(val) && val > 0.0)) return [null, "nonpositive"];
  return [val, null];
}

function topoOrder(sys: SyntheticSystem): { order: SyntheticBody[]; cycleIds: string[] } {
  const nodes = sys.bodies;
  const idToIdx = new Map<string, number>();
  for (let idx = 0; idx < nodes.length; idx++) {
    const b = nodes[idx];
    if (!idToIdx.has(b.id)) idToIdx.set(b.id, idx);
    if (b.mode === "binary_pair") {
      if (b.primary?.id && !idToIdx.has(b.primary.id)) idToIdx.set(b.primary.id, idx);
      if (b.secondary?.id && !idToIdx.has(b.secondary.id)) idToIdx.set(b.secondary.id, idx);
    }
  }

  const n = nodes.length;
  const indeg = new Array<number>(n).fill(0);
  const children: number[][] = Array.from({ length: n }, () => []);
  for (let idx = 0; idx < n; idx++) {
    const pid = nodes[idx].parentId;
    if (pid !== undefined && idToIdx.has(pid)) {
      const pidx = idToIdx.get(pid)!;
      if (pidx === idx) {
        indeg[idx] += 1;
      } else {
        children[pidx].push(idx);
        indeg[idx] += 1;
      }
    }
  }

  const queue: number[] = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) queue.push(i);
  const order: SyntheticBody[] = [];
  let qHead = 0;
  while (qHead < queue.length) {
    const cur = queue[qHead++];
    order.push(nodes[cur]);
    for (const ch of children[cur]) {
      indeg[ch] -= 1;
      if (indeg[ch] === 0) queue.push(ch);
    }
  }

  const cycleIds: string[] = [];
  for (let i = 0; i < n; i++) if (indeg[i] > 0) cycleIds.push(nodes[i].id);
  return { order, cycleIds };
}

function usesV27Features(sys: SyntheticSystem): boolean {
  for (const b of sys.bodies) {
    if (b.mode === "barycenter" || b.mode === "binary_pair") return true;
    if (b.parentId !== undefined) return true;
    if ((b.mode === "kepler" || b.mode === "periodic") && b.referencePlane === "parent_equator") return true;
    if ((b.mode === "kepler" || b.mode === "periodic") && b.aKm !== undefined) return true;
    if (b.mode === "periodic" && b.a !== undefined) return true;
    if (b.mode === "kepler" && b.periodDays === undefined) return true;
  }
  return false;
}

// ---------------------------------------------------------------- diagnostics

type AddIssueFn = (
  code: WorldIssueCode, severity: "fatal" | "warning", targetId: string,
  message: string, residual?: number,
) => void;

function checkKeplerSpec(
  bid: string,
  spec: SyntheticOrbitSpec & { primary?: BinaryPairMember; secondary?: BinaryPairMember },
  pid: string | undefined,
  childPhys: BodyPhysicalProps | undefined,
  reg: Map<string, RegistryEntry>,
  add: AddIssueFn,
  isBinary: boolean,
): void {
  const [aAu, aErr] = extractAAu(spec);
  if (aErr === "both") {
    add("invalid_orbit_scale", "fatal", bid,
      `body '${bid}': specify either 'a' (AU) or 'aKm' (km), not both`);
  } else if (aErr === "neither") {
    add("invalid_orbit_scale", "fatal", bid,
      `body '${bid}': must specify either 'a' (AU) or 'aKm' (km)`);
  } else if (aErr === "nonpositive") {
    const raw = spec.a !== undefined ? spec.a : spec.aKm;
    add("invalid_orbit_scale", "fatal", bid,
      `body '${bid}': semi-major axis must be > 0 (got ${raw})`);
  }

  const e = spec.e;
  const eOk = isFiniteNum(e) && e >= 0.0 && e < 1.0;
  if (!eOk) {
    add("invalid_eccentricity", "fatal", bid,
      `body '${bid}': e must be in [0, 1) (got ${e})`);
  }

  let mu: number | undefined;
  let rA: number | undefined;
  let rB: number | undefined;
  if (isBinary) {
    const gmA = spec.primary?.physical?.gmKm3S2;
    const gmB = spec.secondary?.physical?.gmKm3S2;
    mu = isFiniteNum(gmA) && isFiniteNum(gmB) ? gmA + gmB : undefined;
    rA = spec.primary?.physical?.radiusKm;
    rB = spec.secondary?.physical?.radiusKm;
  } else {
    const gmP = pid !== undefined ? resolveGmKm3S2(pid, reg) : undefined;
    const gmC = childPhys?.gmKm3S2;
    mu = isFiniteNum(gmP) ? gmP + (isFiniteNum(gmC) ? gmC : 0.0) : undefined;
    rA = pid !== undefined && !isVirtualNode(pid, reg) ? resolveRadiusKm(pid, reg) : undefined;
    rB = childPhys?.radiusKm;
  }

  const period = spec.periodDays;
  if (period !== undefined) {
    if (!(isFiniteNum(period) && period > 0.0)) {
      add("invalid_orbit_scale", "fatal", bid,
        `body '${bid}': periodDays must be > 0 (got ${period})`);
    } else if (aAu !== null && isFiniteNum(mu) && mu > 0.0) {
      const pKep = deriveKeplerPeriodDays(aAu, mu);
      const relDiff = Math.abs(period - pKep) / pKep;
      if (relDiff > 0.02) {
        add("kepler_third_law_mismatch", "warning", bid,
          `body '${bid}': periodDays ${period} differs from Kepler 3rd law (${pKep.toFixed(4)} d) by ${(relDiff * 100).toFixed(1)}%`,
          relDiff);
      }
    }
  } else if (!(isFiniteNum(mu) && mu > 0.0)) {
    add("invalid_orbit_scale", "fatal", bid,
      `body '${bid}': periodDays omitted and parent GM is unavailable to derive it`);
  }

  if (aAu === null || !eOk) return;

  const aKm = aAu * AU_KM;
  const periKm = aKm * (1.0 - e);
  const apoKm = aKm * (1.0 + e);

  let collided = false;
  if (isFiniteNum(rA) && rA > 0.0) {
    const minSep = rA + (isFiniteNum(rB) && rB > 0.0 ? rB : 0.0);
    if (periKm <= minSep) {
      collided = true;
      add("inside_parent_surface", "fatal", bid,
        `body '${bid}': periapsis ${periKm.toFixed(1)} km <= contact radius ${minSep.toFixed(1)} km`,
        periKm / minSep);
    }
  }

  if (isBinary || pid === undefined || isVirtualNode(pid, reg)) return;

  const childLum = childPhys?.luminositySolar ?? 0.0;
  if (!collided && childLum === 0.0 && isFiniteNum(rA) && rA > 0.0) {
    const gmP = resolveGmKm3S2(pid, reg);
    const gmC = childPhys?.gmKm3S2;
    const dRoche = (isFiniteNum(gmP) && isFiniteNum(gmC) && gmC > 0.0 && isFiniteNum(rB) && rB > 0.0)
      ? 2.44 * rB * Math.cbrt(gmP / gmC)
      : 2.44 * rA;
    if (periKm < dRoche) {
      add("roche_limit_breach", "warning", bid,
        `body '${bid}': periapsis ${periKm.toFixed(1)} km is inside fluid Roche limit ${dRoche.toFixed(1)} km`,
        periKm / dRoche);
    }
  }

  const gmP = resolveGmKm3S2(pid, reg);
  if (isFiniteNum(gmP) && gmP > 0.0) {
    let gpGm: number | undefined;
    let parentPeriKm: number | undefined;
    const parentEntry = reg.get(pid);
    if (parentEntry) {
      const { node: pnode, role: prole } = parentEntry;
      if (prole === "node" && pnode.mode === "kepler") {
        const [pAAu, pErr] = extractAAu(pnode);
        const pE = pnode.e ?? 0.0;
        if (pErr === null && pAAu !== null && isFiniteNum(pE) && pE >= 0.0 && pE < 1.0) {
          parentPeriKm = pAAu * AU_KM * (1.0 - pE);
          const gpid = pnode.parentId;
          gpGm = gpid !== undefined ? resolveGmKm3S2(gpid, reg) : STANDARD_GM_KM3_S2.sun;
        }
      }
    } else if (pid in STANDARD_SOLAR_ORBIT) {
      const [pAAu, pE] = STANDARD_SOLAR_ORBIT[pid];
      parentPeriKm = pAAu * AU_KM * (1.0 - pE);
      gpGm = STANDARD_GM_KM3_S2.sun;
    }

    if (parentPeriKm !== undefined && isFiniteNum(gpGm) && gpGm > 0.0) {
      const rHill = parentPeriKm * Math.cbrt(gmP / (3.0 * gpGm));
      if (apoKm > rHill) {
        add("hill_sphere_escape", "warning", bid,
          `body '${bid}': apoapsis ${apoKm.toFixed(1)} km exceeds parent Hill radius ${rHill.toFixed(1)} km`,
          apoKm / rHill);
      }
    }
  }
}

/**
 * Structured topological and physical diagnosis of a flat or hierarchical
 * {@link SyntheticSystem}. Checks duplicate ids, dangling parents, hierarchy
 * cycles, observer/emitter presence, eccentricity, orbit scale, Kepler 3rd-law
 * consistency, surface collision, fluid Roche limit, and Hill-sphere escape.
 */
export function diagnoseSyntheticSystem(
  sys: SyntheticSystem, opts: DiagnoseSyntheticOptions = {},
): WorldDiagnosis {
  const issues: WorldIssue[] = [];
  const { reg, duplicates } = collectNodeRegistry(sys);

  const external = new Set<string>(opts.knownExternalBodies ?? []);
  if (opts.allowSolarSystemParents ?? true) {
    for (const b of SOLAR_SYSTEM_BODIES) external.add(b);
  }

  const add: AddIssueFn = (code, severity, targetId, message, residual) => {
    const item: WorldIssue = residual !== undefined
      ? { code, severity, targetId, message, residual }
      : { code, severity, targetId, message };
    issues.push(item);
  };

  for (const dup of duplicates) {
    add("duplicate_body_id", "fatal", dup, `duplicate body id '${dup}'`);
  }

  for (const b of sys.bodies) {
    const pid = b.parentId;
    if (pid !== undefined && !reg.has(pid) && !external.has(pid)) {
      add("unknown_parent_id", "fatal", b.id,
        `body '${b.id}': parentId '${pid}' is not defined in system or external bodies`);
    }
    const plane = b.mode === "barycenter"
      ? b.orbit?.referencePlane
      : b.mode === "placement" ? undefined : b.referencePlane;
    if (plane === "parent_equator" && (pid === undefined || !resolveSpinOrientation(pid, reg))) {
      add("missing_parent_spin", "warning", b.id,
        `body '${b.id}': referencePlane 'parent_equator' has no effect because `
        + `parent '${pid}' has no spinOrientation (orbit stays in the system plane)`);
    }
  }

  const { cycleIds } = topoOrder(sys);
  for (const cid of cycleIds) {
    add("cycle_in_hierarchy", "fatal", cid,
      `body '${cid}' participates in or depends on a parentId cycle`);
  }

  const obsId = opts.observerBodyId ?? sys.observer;
  if (obsId !== undefined && !reg.has(obsId) && !external.has(obsId)) {
    add("unknown_observer_body", "fatal", obsId,
      `observer '${obsId}' is not a body in the system`);
  }

  if (opts.emitterIds) {
    for (const eid of opts.emitterIds) {
      if (!reg.has(eid) && !external.has(eid)) {
        add("unknown_emitter_body", "fatal", eid,
          `emitter '${eid}' is not defined in system or external bodies`);
      }
    }
  }

  for (const b of sys.bodies) {
    if (b.mode === "periodic") {
      if (!(isFiniteNum(b.periodDays) && b.periodDays > 0.0)) {
        add("invalid_orbit_scale", "fatal", b.id,
          `body '${b.id}': periodDays must be > 0 (got ${b.periodDays})`);
      }
      if (b.a !== undefined || b.aKm !== undefined) {
        const [, aErr] = extractAAu(b);
        if (aErr !== null) {
          add("invalid_orbit_scale", "fatal", b.id,
            `body '${b.id}': invalid orbital scale (${aErr})`);
        }
      }
      continue;
    }
    if (b.mode === "placement") continue;
    if (b.mode === "barycenter") {
      if (b.orbit) {
        checkKeplerSpec(b.id, b.orbit, b.parentId, b.physical, reg, add, false);
      }
      continue;
    }
    if (b.mode === "binary_pair") {
      const q = b.secondaryMassFraction;
      if (!(isFiniteNum(q) && q > 0.0 && q < 1.0)) {
        add("invalid_orbit_scale", "fatal", b.id,
          `binary_pair '${b.id}': secondaryMassFraction must be in (0, 1) (got ${q})`);
      }
      checkKeplerSpec(b.id, b, undefined, undefined, reg, add, true);
      continue;
    }
    checkKeplerSpec(b.id, b, b.parentId, b.physical, reg, add, false);
  }

  const valid = !issues.some((i) => i.severity === "fatal");
  return { valid, issues };
}

/**
 * Check an authored system for ill-defined inputs (backwards-compatible v0.26
 * signature and exact messages for legacy cases, extended for v0.27 nodes).
 */
export function validateSyntheticSystem(sys: SyntheticSystem): SyntheticDiagnosis {
  const problems: string[] = [];
  const seen = new Set<string>();
  const { reg } = collectNodeRegistry(sys);

  for (const b of sys.bodies) {
    if (seen.has(b.id)) problems.push(`duplicate body id '${b.id}'`);
    seen.add(b.id);
    if (b.mode === "periodic" && !(b.periodDays > 0)) {
      problems.push(`body '${b.id}': periodDays must be > 0 (got ${b.periodDays})`);
    } else if (b.mode === "kepler") {
      if (b.periodDays !== undefined) {
        if (!(b.periodDays > 0)) {
          problems.push(`body '${b.id}': periodDays must be > 0 (got ${b.periodDays})`);
        }
      } else {
        const gmP = b.parentId !== undefined ? resolveGmKm3S2(b.parentId, reg) : undefined;
        if (!(isFiniteNum(gmP) && gmP > 0)) {
          problems.push(`body '${b.id}': periodDays omitted and parent GM is unavailable`);
        }
      }
      const [, aErr] = extractAAu(b);
      if (aErr === "nonpositive" && b.a !== undefined) {
        problems.push(`body '${b.id}': a must be > 0 (got ${b.a})`);
      } else if (aErr !== null) {
        problems.push(`body '${b.id}': invalid orbital scale (${aErr})`);
      }
      if (!(b.e >= 0 && b.e < 1)) {
        problems.push(`body '${b.id}': e must be in [0, 1) (got ${b.e})`);
      }
    } else if (b.mode === "binary_pair") {
      for (const sub of [b.primary, b.secondary]) {
        if (sub?.id) {
          if (seen.has(sub.id)) problems.push(`duplicate body id '${sub.id}'`);
          seen.add(sub.id);
        }
      }
      const q = b.secondaryMassFraction;
      if (!(isFiniteNum(q) && q > 0 && q < 1)) {
        problems.push(`body '${b.id}': secondaryMassFraction must be in (0, 1) (got ${q})`);
      }
      const [, aErr] = extractAAu(b);
      if (aErr !== null) problems.push(`body '${b.id}': invalid orbital scale (${aErr})`);
      if (!(b.e >= 0 && b.e < 1)) {
        problems.push(`body '${b.id}': e must be in [0, 1) (got ${b.e})`);
      }
    }
  }

  for (const b of sys.bodies) {
    if (b.parentId !== undefined && !seen.has(b.parentId) && !SOLAR_SYSTEM_BODIES.has(b.parentId)) {
      problems.push(`body '${b.id}': unknown parentId '${b.parentId}'`);
    }
  }
  const { cycleIds } = topoOrder(sys);
  for (const cid of cycleIds) {
    problems.push(`body '${cid}': cycle in parentId hierarchy`);
  }

  if (sys.observer !== undefined && !seen.has(sys.observer)) {
    problems.push(`observer '${sys.observer}' is not a body in the system`);
  }
  return { impossible: problems.length > 0, problems };
}

// --------------------------------------------------------------- DAG evaluator

function resolveNodePeriod(
  spec: SyntheticOrbitSpec & { primary?: BinaryPairMember; secondary?: BinaryPairMember },
  pid: string | undefined,
  childPhys: BodyPhysicalProps | undefined,
  reg: Map<string, RegistryEntry>,
  isBinary: boolean,
): number {
  if (spec.periodDays !== undefined) return spec.periodDays;
  const [aAu, aErr] = extractAAu(spec);
  if (aErr !== null || aAu === null) {
    throw new Error(`cannot derive periodDays without valid a/aKm (${aErr})`);
  }
  let mu: number;
  if (isBinary) {
    const gmA = spec.primary?.physical?.gmKm3S2;
    const gmB = spec.secondary?.physical?.gmKm3S2;
    if (!(isFiniteNum(gmA) && isFiniteNum(gmB))) {
      throw new Error("cannot derive binary_pair periodDays without primary and secondary GM");
    }
    mu = gmA + gmB;
  } else {
    const gmP = pid !== undefined ? resolveGmKm3S2(pid, reg) : undefined;
    if (!(isFiniteNum(gmP) && gmP > 0.0)) {
      throw new Error(`cannot derive periodDays without parent GM for parentId='${pid}'`);
    }
    const gmC = childPhys?.gmKm3S2;
    mu = gmP + (isFiniteNum(gmC) ? gmC : 0.0);
  }
  return deriveKeplerPeriodDays(aAu, mu);
}

function applyParentPlane(
  relState6: State6,
  refPlane: ReferencePlane | undefined,
  pid: string | undefined,
  reg: Map<string, RegistryEntry>,
  tDays: number,
): State6 {
  if (refPlane !== "parent_equator" || pid === undefined) return relState6;
  const spin = resolveSpinOrientation(pid, reg);
  if (!spin) return relState6;
  return rotateState6EquatorialToSystem(
    relState6,
    spin.obliquityDeg ?? 0.0,
    spin.equinoxLonDeg ?? 0.0,
    spin.precessionArcsecPerYr ?? 0.0,
    spin.epochJd ?? J2000,
    tDays,
  );
}

function addState6(a: State6, b: State6): State6 {
  return [
    a[0] + b[0], a[1] + b[1], a[2] + b[2],
    a[3] + b[3], a[4] + b[4], a[5] + b[5],
  ];
}

/**
 * Evaluate every node in a flat or hierarchical {@link SyntheticSystem} to its
 * 6D inertial state `[x, y, z, vx, vy, vz]` in system ecliptic J2000 (AU, AU/day).
 *
 * When a node references an external `parentId` (e.g. `"earth"` or `"mars"`),
 * `externalStateFn(parentId, tDays)` supplies the parent's 6D inertial state.
 *
 * When `originId` is given, that node (or external parent) is pinned to
 * `ZERO_STATE6` while preserving the full node registry (spin orientations and
 * masses), so descendants of `originId` evaluate directly relative to it
 * without heliocentric floating-point cancellation.
 */
export function evaluateSyntheticSystem6(
  sys: SyntheticSystem,
  tDays: number,
  externalStateFn?: ExternalState6Fn,
  originId?: string,
): Record<string, State6> {
  const { reg } = collectNodeRegistry(sys);
  const { order, cycleIds } = topoOrder(sys);
  if (cycleIds.length > 0) {
    throw new Error(`cycle in SyntheticSystem hierarchy involving [${cycleIds.join(", ")}]`);
  }

  const states: Record<string, State6> = {};

  const parentState = (pid: string | undefined): State6 => {
    if (pid === undefined) return ZERO_STATE6;
    if (originId !== undefined && pid === originId) return ZERO_STATE6;
    if (pid in states) return states[pid];
    if (externalStateFn) {
      const ext = externalStateFn(pid, tDays);
      if (ext) return ext;
    }
    throw new Error(`unknown parentId '${pid}'`);
  };

  for (const b of order) {
    if (originId !== undefined && b.id === originId && b.mode !== "binary_pair") {
      states[b.id] = ZERO_STATE6;
      continue;
    }
    const pState = parentState(b.parentId);

    if (b.mode === "placement") {
      const R = 1e9;
      const lam = b.lonDeg * DEG;
      states[b.id] = [R * Math.cos(lam), R * Math.sin(lam), 0.0, 0.0, 0.0, 0.0];
      continue;
    }

    if (b.mode === "barycenter") {
      if (!b.orbit) {
        states[b.id] = pState;
      } else {
        const orb = b.orbit;
        const [aAu, aErr] = extractAAu(orb);
        if (aErr !== null || aAu === null) {
          throw new Error(`barycenter '${b.id}': invalid orbit scale (${aErr})`);
        }
        const period = resolveNodePeriod(orb, b.parentId, b.physical, reg, false);
        let rel = keplerRelativeState6(
          aAu, orb.e, orb.i, orb.node, orb.peri, orb.M0, period, orb.epoch ?? 0.0, tDays,
        );
        rel = applyParentPlane(rel, orb.referencePlane, b.parentId, reg, tDays);
        states[b.id] = addState6(pState, rel);
      }
      continue;
    }

    if (b.mode === "periodic") {
      const period = b.periodDays;
      let aAu: number;
      if (b.a !== undefined || b.aKm !== undefined) {
        const [resolved, aErr] = extractAAu(b);
        if (aErr !== null || resolved === null) {
          throw new Error(`periodic '${b.id}': invalid orbit scale (${aErr})`);
        }
        aAu = resolved;
      } else {
        aAu = Math.cbrt(period * period);
      }
      let rel = keplerRelativeState6(
        aAu, 0.0, 0.0, 0.0, 0.0, b.phaseDeg, period, b.epoch ?? 0.0, tDays,
      );
      rel = applyParentPlane(rel, b.referencePlane, b.parentId, reg, tDays);
      states[b.id] = addState6(pState, rel);
      continue;
    }

    if (b.mode === "kepler") {
      const [aAu, aErr] = extractAAu(b);
      if (aErr !== null || aAu === null) {
        throw new Error(`kepler '${b.id}': invalid orbit scale (${aErr})`);
      }
      const period = resolveNodePeriod(b, b.parentId, b.physical, reg, false);
      let rel = keplerRelativeState6(
        aAu, b.e, b.i, b.node, b.peri, b.M0, period, b.epoch ?? 0.0, tDays,
      );
      rel = applyParentPlane(rel, b.referencePlane, b.parentId, reg, tDays);
      states[b.id] = addState6(pState, rel);
      continue;
    }

    if (b.mode === "binary_pair") {
      const [aAu, aErr] = extractAAu(b);
      if (aErr !== null || aAu === null) {
        throw new Error(`binary_pair '${b.id}': invalid orbit scale (${aErr})`);
      }
      const period = resolveNodePeriod(b, b.parentId, undefined, reg, true);
      let rel = keplerRelativeState6(
        aAu, b.e, b.i, b.node, b.peri, b.M0, period, b.epoch ?? 0.0, tDays,
      );
      rel = applyParentPlane(rel, b.referencePlane, b.parentId, reg, tDays);
      const q = b.secondaryMassFraction;
      if (!(isFiniteNum(q) && q > 0.0 && q < 1.0)) {
        throw new RangeError(`binary_pair '${b.id}': secondaryMassFraction must be in (0, 1)`);
      }
      const oneMQ = 1.0 - q;
      const primId = b.primary.id;
      const secId = b.secondary.id;
      const effP = originId !== undefined && b.id === originId ? ZERO_STATE6 : pState;
      if (originId !== undefined && primId === originId) {
        states[primId] = ZERO_STATE6;
        states[b.id] = [
          q * rel[0], q * rel[1], q * rel[2],
          q * rel[3], q * rel[4], q * rel[5],
        ];
        states[secId] = rel;
      } else if (originId !== undefined && secId === originId) {
        states[secId] = ZERO_STATE6;
        states[b.id] = [
          -oneMQ * rel[0], -oneMQ * rel[1], -oneMQ * rel[2],
          -oneMQ * rel[3], -oneMQ * rel[4], -oneMQ * rel[5],
        ];
        states[primId] = [
          -rel[0], -rel[1], -rel[2], -rel[3], -rel[4], -rel[5],
        ];
      } else {
        states[b.id] = effP;
        states[primId] = [
          effP[0] - q * rel[0], effP[1] - q * rel[1], effP[2] - q * rel[2],
          effP[3] - q * rel[3], effP[4] - q * rel[4], effP[5] - q * rel[5],
        ];
        states[secId] = [
          effP[0] + oneMQ * rel[0], effP[1] + oneMQ * rel[1], effP[2] + oneMQ * rel[2],
          effP[3] + oneMQ * rel[3], effP[4] + oneMQ * rel[4], effP[5] + oneMQ * rel[5],
        ];
      }
      continue;
    }
  }

  return states;
}

// -------------------------------------------------------------------- sources

/**
 * Heliocentric xyz source for one standalone flat authored body.
 * For hierarchical systems, use {@link syntheticSources} or
 * {@link evaluateSyntheticSystem6}.
 */
export function bodySource(body: SyntheticBody): XyzSource {
  if (body.mode === "placement") {
    const R = 1e9;
    const lam = body.lonDeg * DEG;
    const v: [number, number, number] = [R * Math.cos(lam), R * Math.sin(lam), 0.0];
    const zero: [number, number, number] = [0.0, 0.0, 0.0];
    return { xyz: () => v, xyzVel: () => [v, zero] };
  }
  if (body.mode === "periodic") {
    const els: KeplerElements = {
      a: Math.cbrt(body.periodDays * body.periodDays),
      e: 0, i: 0, node: 0, peri: 0,
      M0: body.phaseDeg * DEG, n: TWO_PI / body.periodDays,
    };
    return new KeplerOrbit(els, body.epoch ?? 0);
  }
  if (body.mode === "kepler") {
    const aAu = body.a !== undefined
      ? body.a
      : body.aKm !== undefined
        ? body.aKm / AU_KM
        : NaN;
    const n = body.periodDays ? TWO_PI / body.periodDays : NaN;
    const els: KeplerElements = {
      a: aAu, e: body.e, i: body.i * DEG, node: body.node * DEG,
      peri: body.peri * DEG, M0: body.M0 * DEG, n,
    };
    return new KeplerOrbit(els, body.epoch ?? 0);
  }
  throw new Error(`bodySource requires a standalone flat body (got mode='${body.mode}')`);
}

/**
 * Build the inertial {@link XyzSource} (with analytic `xyzVel`) for every body
 * in a flat or hierarchical system, keyed by id.
 */
export function syntheticSources(
  sys: SyntheticSystem, externalStateFn?: ExternalState6Fn,
): Record<string, XyzSource> {
  if (!usesV27Features(sys)) {
    const out: Record<string, XyzSource> = {};
    for (const b of sys.bodies) out[b.id] = bodySource(b);
    return out;
  }
  const { orderedIds } = collectNodeRegistry(sys);
  const out: Record<string, XyzSource> = {};
  for (const id of orderedIds) {
    out[id] = {
      xyz: (t: number): [number, number, number] => {
        const s = evaluateSyntheticSystem6(sys, t, externalStateFn)[id];
        return [s[0], s[1], s[2]];
      },
      xyzVel: (t: number): [[number, number, number], [number, number, number]] => {
        const s = evaluateSyntheticSystem6(sys, t, externalStateFn)[id];
        return [[s[0], s[1], s[2]], [s[3], s[4], s[5]]];
      },
    };
  }
  return out;
}

function vecToPos(v: [number, number, number]): SyntheticPosition {
  // sqrt of the dot product, not Math.hypot: JS's hypot is not correctly
  // rounded (V8), Python's is, and the golden pins the two bit-for-bit.
  const r = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return {
    lonDeg: mod(Math.atan2(v[1], v[0]) / DEG, 360),
    latDeg: r === 0 ? 0 : Math.asin(v[2] / r) / DEG,
    r,
  };
}

// ------------------------------------------------------------------- contract

/**
 * Positions of every body at one instant (flat or hierarchical). Pure in `(sys, t)`.
 */
export function syntheticPositions(
  sys: SyntheticSystem, tDays: number, externalStateFn?: ExternalState6Fn,
): Record<string, SyntheticPosition> {
  if (!usesV27Features(sys)) {
    const sources = syntheticSources(sys);
    const obs = sys.observer ? sources[sys.observer]?.xyz(tDays) ?? null : null;
    const out: Record<string, SyntheticPosition> = {};
    for (const b of sys.bodies) {
      const v = sources[b.id].xyz(tDays);
      if (obs && sys.observer !== b.id) {
        out[b.id] = vecToPos([v[0] - obs[0], v[1] - obs[1], v[2] - obs[2]]);
      } else {
        out[b.id] = vecToPos(v);
      }
    }
    return out;
  }

  const states = evaluateSyntheticSystem6(sys, tDays, externalStateFn);
  const obs = sys.observer ? states[sys.observer] ?? null : null;
  const out: Record<string, SyntheticPosition> = {};
  for (const [id, s] of Object.entries(states)) {
    if (obs && sys.observer !== id) {
      out[id] = vecToPos([s[0] - obs[0], s[1] - obs[1], s[2] - obs[2]]);
    } else {
      out[id] = vecToPos([s[0], s[1], s[2]]);
    }
  }
  return out;
}

/**
 * A {@link BodyPositionSource} over an authored flat or hierarchical system.
 */
export function syntheticEphemeris(
  sys: SyntheticSystem, externalStateFn?: ExternalState6Fn,
): BodyPositionSource {
  const { impossible, problems } = validateSyntheticSystem(sys);
  const hierarchical = usesV27Features(sys);
  const sources = hierarchical ? null : syntheticSources(sys);
  const ids = hierarchical ? collectNodeRegistry(sys).orderedIds : sys.bodies.map((b) => b.id);

  const apparent = (id: string, t: number): SyntheticPosition => {
    if (!hierarchical) {
      const v = sources![id].xyz(t);
      if (sys.observer && sys.observer !== id) {
        const o = sources![sys.observer].xyz(t);
        return vecToPos([v[0] - o[0], v[1] - o[1], v[2] - o[2]]);
      }
      return vecToPos(v);
    }
    const states = evaluateSyntheticSystem6(sys, t, externalStateFn);
    const s = states[id];
    if (sys.observer && sys.observer !== id && sys.observer in states) {
      const o = states[sys.observer];
      return vecToPos([s[0] - o[0], s[1] - o[1], s[2] - o[2]]);
    }
    return vecToPos([s[0], s[1], s[2]]);
  };

  return {
    impossible, problems,
    bodies: () => [...ids],
    longitude: (id, t) => apparent(id, t).lonDeg,
    position: (id, t) => {
      const p = apparent(id, t);
      const h = 0.05; // days; central difference, matching Engine.position
      const l0 = apparent(id, t - h).lonDeg;
      const l1 = apparent(id, t + h).lonDeg;
      const speed = (mod(l1 - l0 + 540, 360) - 180) / (2 * h);
      return { ...p, speed, retrograde: speed < 0 };
    },
  };
}

// ---------------------------------------------------------- engine integration

/** Minimal Engine seam consumed by {@link registerSyntheticSystem}. */
export interface SourceRegistrar {
  registerSource(id: string, source: XyzSource): unknown;
  registerRender?(id: string, render: SyntheticRender): unknown;
  registerSyntheticSystemRecord?(sys: SyntheticSystem): unknown;
  inertialState6?(body: string, jde: number): State6;
}

/**
 * Register a flat or hierarchical system's bodies on a real {@link Engine}.
 * Hierarchical bodies whose `parentId` references a real Solar System body
 * (such as `"earth"` or `"mars"`) compose automatically with `engine.inertialState6`.
 */
export function registerSyntheticSystem(
  engine: SourceRegistrar, sys: SyntheticSystem,
): string[] {
  const extFn: ExternalState6Fn | undefined = engine.inertialState6
    ? (id, t) => engine.inertialState6!(id, t)
    : undefined;
  const sources = syntheticSources(sys, extFn);
  const ids = Object.keys(sources);
  for (const id of ids) {
    engine.registerSource(id, sources[id]);
    const render = sys.render?.[id];
    if (render) engine.registerRender?.(id, render);
  }
  engine.registerSyntheticSystemRecord?.(sys);
  return ids;
}

/** Authored SkyView appearance for a body id, or `undefined` when absent. */
export function syntheticRender(
  sys: SyntheticSystem, id: string,
): SyntheticRender | undefined {
  return sys.render?.[id];
}
