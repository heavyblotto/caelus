/**
 * World Almanac: the pure TypeScript model, its worlds, and the deterministic Planetory 0.2.0 moon reverse-mapping.
 *
 * Zero DOM or Three.js dependencies so this module runs identically in Node
 * unit tests, Next.js / Astro SSR, and the browser island.
 *
 * Frame conventions verified in
 * lab/experiments/exp-planet-renderer-spike/REPORT.md:
 *   - Caelus ecliptic J2000 (+Z north) -> Three.js (+Y north):
 *       eclToThree([x, y, z]) = [x, z, -y]   (det = +1)
 *       threeToEcl([x, y, z]) = [x, -z, y]
 *   - Planet-local site normal for Caelus geographic (latDeg, lonEastDeg):
 *       [cos(lat)*cos(lonEast), sin(lat), -cos(lat)*sin(lonEast)]
 *     (lon_renderer = -lonEast because Planetory's atan2(z, x) is west-positive.)
 *   - Companion plane = [0, -1, 0] flips Planetory's circular moons to prograde
 *     orbits in Caelus's right-handed ecliptic frame.
 */
import {
  AU_KM,
  DEG,
  Engine,
  J2000,
  deriveKeplerPeriodDays,
  diagnoseSyntheticSystem,
  equilibriumTide,
  skyClimate,
  sunEclipseFraction,
  tideSeries,
  topocentricWorldAzAlt,
  validateWorldFrame,
  worldAlmanac,
  worldApparentDirection,
  worldMoonEmitters,
  worldSurfaceFrameEcl,
  worldTimeToJde,
  type EngineData,
  type EquilibriumTide,
  type SkyClimate,
  type SyntheticBody,
  type SyntheticSystem,
  type TideSeries,
  type WorldAlmanac,
  type WorldFrame,
} from "caelus";
import { inRange, readPlace, type CodeBundle, type ToolExample } from "caelus-widgets/tool-core";
import type { WorldDemoPreset } from "./astrobotany-worlds";
import { seasonsAndStarsPack, type SeasonsStarsPack } from "./world-exports";

const PLANETORY_MOON_SALT = 0x27d4eb2f;
const PLANETORY_PLANET_RADIUS = 10;
const PLANETORY_MOON_RADIUS_MIN = 0.04;
const PLANETORY_MOON_RADIUS_RANGE = 0.055;
const PLANETORY_MOON_ORBIT_MIN = 2.6;
const PLANETORY_MOON_ORBIT_RANGE = 0.8;
const PLANETORY_MOON_ORBIT_SPACING = 1.4;
const PLANETORY_MOON_BODY_CLEARANCE = 0.2;
const PLANETORY_MOON_ORBIT_SECONDS = 1120;
const PLANETORY_MOON_ORBIT_REFERENCE = 3;

export type Vec3Tuple = readonly [number, number, number];

export interface PlanetoryWorldDescriptor {
  readonly kind: "continents" | "steppe" | "islands";
  readonly style: string;
  readonly seed: number;
  readonly moons: number;
  readonly moonSize: number;
  readonly moonDistance: number;
  readonly axisTilt: number;
  readonly cloudCover: number;
  readonly airDensity: number;
  readonly ambient: number;
}

export interface AlmanacQuickSite {
  readonly id: string;
  readonly label: string;
  readonly lat: number;
  readonly lonEast: number;
  readonly note: string;
}

export interface ReverseMappedMoon {
  readonly id: string;
  readonly label: string;
  readonly aRadii: number;
  readonly aKm: number;
  readonly rMoonKm: number;
  readonly incDeg: number;
  readonly nodeDeg: number;
  readonly m0Deg: number;
  readonly periodSec: number;
  readonly periodDays: number;
  readonly secPerDay: number;
  readonly retrograde: boolean;
}

export interface WorldAlmanacPreset {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly planetName: string;
  readonly highlight: string;
  readonly summary: string;
  readonly planetory: PlanetoryWorldDescriptor;
  readonly companionPlane: Vec3Tuple;
  readonly defaultSite: AlmanacQuickSite;
  readonly quickSites: readonly AlmanacQuickSite[];
  readonly startJd: number;
  readonly spanDays: number;
  readonly tideSpanDays: number;
  readonly yearDays: number;
  readonly dayDays: number;
  readonly secPerDay: number;
  readonly maxSecPerDayRelSpread: number;
  readonly starId: string;
  readonly starTempK: number;
  readonly planetId: string;
  readonly obliquityDeg: number;
  readonly moons: readonly ReverseMappedMoon[];
  readonly system: SyntheticSystem;
  readonly world: WorldFrame;
}

export interface PlanetoryPoseEcl {
  readonly sunEcl: Vec3Tuple;
  readonly upEcl: Vec3Tuple;
  readonly eastEcl: Vec3Tuple;
  readonly northEcl: Vec3Tuple;
  readonly clockSec: number;
}

export interface AlmanacMoonInstant {
  readonly id: string;
  readonly label: string;
  readonly altitudeDeg: number;
  readonly azimuthDeg: number;
  readonly illum: number;
  readonly phaseAngleDeg: number;
  readonly aboveHorizon: boolean;
}

export interface AlmanacInstant {
  readonly jd: number;
  readonly clockSec: number;
  readonly pose: PlanetoryPoseEcl;
  readonly sunAltitudeDeg: number;
  readonly sunAzimuthDeg: number;
  readonly sunAboveHorizon: boolean;
  readonly eclipseFraction: number;
  readonly tide: EquilibriumTide;
  readonly moons: readonly AlmanacMoonInstant[];
}

export interface WorldAlmanacSnapshot {
  readonly almanac: WorldAlmanac;
  readonly tides: TideSeries;
  readonly climate: SkyClimate;
  readonly diagnosis: { readonly valid: boolean; readonly issues: readonly string[] };
}

/** Right-handed Caelus ecliptic J2000 (+Z north) -> Three.js (+Y north). */
export function eclToThreeTuple(v: Vec3Tuple): [number, number, number] {
  return [v[0], v[2], -v[1]];
}

/** Inverse right-handed rotation from Three.js (+Y north) -> Caelus ecliptic J2000 (+Z north). */
export function threeToEclTuple(v: Vec3Tuple): [number, number, number] {
  return [v[0], -v[2], v[1]];
}

/**
 * Planet-local unit normal in Planetory/Three.js (+Y north, +X prime meridian,
 * -Z 90 deg East) for Caelus geographic coordinates (latDeg, lonEastDeg).
 * Negates lonEast (lon_renderer = -lonEast) to match Planetory's west-positive
 * atan2(z, x) convention.
 */
export function caelusSiteToPlanetoryLocalTuple(
  latDeg: number,
  lonEastDeg: number,
): [number, number, number] {
  const lat = latDeg * DEG;
  const lon = lonEastDeg * DEG;
  const cLat = Math.cos(lat);
  return [cLat * Math.cos(lon), Math.sin(lat), -cLat * Math.sin(lon)];
}

/** Planetory's deterministic FNV-1a + murmur mix (`dist/generator/noise.js`). */
function planetorySeedFor(seed: number, label: string): number {
  let value = seed >>> 0;
  for (let i = 0; i < label.length; i++) {
    value = Math.imul(value ^ label.charCodeAt(i), 16777619) >>> 0;
  }
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

/** Planetory's deterministic LCG moon stream (`dist/companions.js`). */
function planetorySeededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function applyQuat(
  vx: number,
  vy: number,
  vz: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): [number, number, number] {
  const ix = qw * vx + qy * vz - qz * vy;
  const iy = qw * vy + qz * vx - qx * vz;
  const iz = qw * vz + qx * vy - qy * vx;
  const iw = -qx * vx - qy * vy - qz * vz;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function mulQuat(
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
): [number, number, number, number] {
  return [
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/**
 * Pure TypeScript replica of Planetory 0.2.0's deterministic companion orbit
 * builder (`resolve.js`, `companions.js`, `system.js`), reverse-mapped into
 * Caelus KeplerBody elements and exact `secPerDay` clock lock.
 */
export function reverseMapPlanetoryMoons(opts: {
  readonly planetory: PlanetoryWorldDescriptor;
  readonly companionPlane: Vec3Tuple;
  readonly parentId: string;
  readonly moonIds: readonly string[];
  readonly moonLabels: readonly string[];
  readonly planetRadiusKm: number;
  readonly planetGmKm3S2: number;
  readonly moonDensityRatio?: number;
  readonly epochJd?: number;
}): {
  readonly bodies: SyntheticBody[];
  readonly moons: ReverseMappedMoon[];
  readonly secPerDay: number;
  readonly maxSecPerDayRelSpread: number;
} {
  const {
    planetory,
    companionPlane,
    parentId,
    moonIds,
    moonLabels,
    planetRadiusKm,
    planetGmKm3S2,
    moonDensityRatio = 0.6,
    epochJd = J2000,
  } = opts;

  const seed = planetory.seed;
  const randomAxis = planetorySeedFor(seed, "world-v1:axis") / 4294967296;
  const axisTilt = planetory.axisTilt * DEG;
  const axisLongitude = randomAxis * Math.PI * 2;

  // Planetory equator rotation: Euler ZXY with (x = axisTilt, y = 0, z = axisLongitude)
  const cz = Math.cos(axisLongitude * 0.5);
  const sz = Math.sin(axisLongitude * 0.5);
  const cx = Math.cos(axisTilt * 0.5);
  const sx = Math.sin(axisTilt * 0.5);
  let qx = cz * sx;
  let qy = sz * sx;
  let qz = sz * cx;
  let qw = cz * cx;

  // Tilt equator normal onto companionPlane using Three.js setFromUnitVectors math
  const toward = applyQuat(0, 1, 0, qx, qy, qz, qw);
  const nLen = Math.hypot(companionPlane[0], companionPlane[1], companionPlane[2]);
  const target: Vec3Tuple = [
    companionPlane[0] / nLen,
    companionPlane[1] / nLen,
    companionPlane[2] / nLen,
  ];
  const r = toward[0] * target[0] + toward[1] * target[1] + toward[2] * target[2] + 1;
  let px: number;
  let py: number;
  let pz: number;
  let pw: number;
  if (r < Number.EPSILON) {
    if (Math.abs(toward[0]) > Math.abs(toward[2])) {
      px = -toward[1];
      py = toward[0];
      pz = 0;
      pw = 0;
    } else {
      px = 0;
      py = -toward[2];
      pz = toward[1];
      pw = 0;
    }
  } else {
    px = toward[1] * target[2] - toward[2] * target[1];
    py = toward[2] * target[0] - toward[0] * target[2];
    pz = toward[0] * target[1] - toward[1] * target[0];
    pw = r;
  }
  const pLen = Math.hypot(px, py, pz, pw);
  px /= pLen;
  py /= pLen;
  pz /= pLen;
  pw /= pLen;
  [qx, qy, qz, qw] = mulQuat(px, py, pz, pw, qx, qy, qz, qw);

  const rand = planetorySeededRandom((seed ^ PLANETORY_MOON_SALT) >>> 0);
  const dtSeconds = 5.0;
  const bodies: SyntheticBody[] = [];
  const moons: ReverseMappedMoon[] = [];
  const secPerDaySamples: number[] = [];

  let innerReach = 0;
  for (let i = 0; i < planetory.moons; i++) {
    const rScene =
      PLANETORY_PLANET_RADIUS *
      (PLANETORY_MOON_RADIUS_MIN + rand() * PLANETORY_MOON_RADIUS_RANGE) *
      planetory.moonSize;
    // Consume the two color-stream draws (shade + temperature) to stay in lockstep with moonLayout()
    rand();
    rand();
    const orbitRadius = Math.max(
      PLANETORY_PLANET_RADIUS *
        (PLANETORY_MOON_ORBIT_MIN + i * PLANETORY_MOON_ORBIT_SPACING + rand() * PLANETORY_MOON_ORBIT_RANGE) *
        planetory.moonDistance,
      Math.max(PLANETORY_PLANET_RADIUS, innerReach) + rScene + PLANETORY_PLANET_RADIUS * PLANETORY_MOON_BODY_CLEARANCE,
    );
    const speed =
      ((Math.PI * 2) / PLANETORY_MOON_ORBIT_SECONDS) *
      Math.pow(orbitRadius / PLANETORY_PLANET_RADIUS / PLANETORY_MOON_ORBIT_REFERENCE, -1.5);
    const phase = rand() * Math.PI * 2;
    innerReach = orbitRadius + rScene;

    const p0Three = applyQuat(
      Math.cos(phase) * orbitRadius,
      0,
      Math.sin(phase) * orbitRadius,
      qx,
      qy,
      qz,
      qw,
    );
    const p1Three = applyQuat(
      Math.cos(phase + dtSeconds * speed) * orbitRadius,
      0,
      Math.sin(phase + dtSeconds * speed) * orbitRadius,
      qx,
      qy,
      qz,
      qw,
    );
    const p0Ecl = threeToEclTuple(p0Three);
    const p1Ecl = threeToEclTuple(p1Three);

    const r0 = Math.hypot(p0Ecl[0], p0Ecl[1], p0Ecl[2]);
    const r1 = Math.hypot(p1Ecl[0], p1Ecl[1], p1Ecl[2]);
    const u0: Vec3Tuple = [p0Ecl[0] / r0, p0Ecl[1] / r0, p0Ecl[2] / r0];
    const u1: Vec3Tuple = [p1Ecl[0] / r1, p1Ecl[1] / r1, p1Ecl[2] / r1];

    const cx2 = u0[1] * u1[2] - u0[2] * u1[1];
    const cy2 = u0[2] * u1[0] - u0[0] * u1[2];
    const cz2 = u0[0] * u1[1] - u0[1] * u1[0];
    const sinDt = Math.hypot(cx2, cy2, cz2);
    const cosDt = u0[0] * u1[0] + u0[1] * u1[1] + u0[2] * u1[2];
    const omegaRadSec = Math.atan2(sinDt, cosDt) / dtSeconds;
    const periodSec = (2 * Math.PI) / omegaRadSec;

    const hHat: Vec3Tuple = [cx2 / sinDt, cy2 / sinDt, cz2 / sinDt];
    const incRad = Math.acos(Math.max(-1, Math.min(1, hHat[2])));
    const incDeg = incRad / DEG;

    let nodeDeg = 0;
    let m0Deg = 0;
    if (Math.abs(Math.sin(incRad)) > 1e-6) {
      const nx = -hHat[1];
      const ny = hHat[0];
      const nl = Math.hypot(nx, ny);
      const eNode: Vec3Tuple = [nx / nl, ny / nl, 0];
      const ePerp: Vec3Tuple = [
        hHat[1] * eNode[2] - hHat[2] * eNode[1],
        hHat[2] * eNode[0] - hHat[0] * eNode[2],
        hHat[0] * eNode[1] - hHat[1] * eNode[0],
      ];
      nodeDeg = Math.atan2(eNode[1], eNode[0]) / DEG;
      const cosU = u0[0] * eNode[0] + u0[1] * eNode[1] + u0[2] * eNode[2];
      const sinU = u0[0] * ePerp[0] + u0[1] * ePerp[1] + u0[2] * ePerp[2];
      m0Deg = Math.atan2(sinU, cosU) / DEG;
    } else if (hHat[2] >= 0) {
      nodeDeg = 0;
      m0Deg = Math.atan2(u0[1], u0[0]) / DEG;
    } else {
      nodeDeg = 0;
      m0Deg = Math.atan2(-u0[1], u0[0]) / DEG;
    }

    const normNode = ((nodeDeg % 360) + 360) % 360;
    const normM0 = ((m0Deg % 360) + 360) % 360;

    const aRadii = r0 / PLANETORY_PLANET_RADIUS;
    const aKm = aRadii * planetRadiusKm;
    const rMoonKm = (rScene / PLANETORY_PLANET_RADIUS) * planetRadiusKm;
    const moonGm = planetGmKm3S2 * Math.pow(rMoonKm / planetRadiusKm, 3) * moonDensityRatio;
    const periodDays = deriveKeplerPeriodDays(aKm / AU_KM, planetGmKm3S2);
    const secPerDay = periodSec / periodDays;
    secPerDaySamples.push(secPerDay);

    const id = moonIds[i] ?? `moon_${i + 1}`;
    const label = moonLabels[i] ?? `Moon ${i + 1}`;

    bodies.push({
      id,
      mode: "kepler",
      parentId,
      aKm,
      e: 0.0,
      i: incDeg,
      node: normNode,
      peri: 0.0,
      M0: normM0,
      periodDays,
      epoch: epochJd,
      referencePlane: "system",
      physical: {
        radiusKm: rMoonKm,
        gmKm3S2: moonGm,
        albedo: 0.14,
      },
    });

    moons.push({
      id,
      label,
      aRadii,
      aKm,
      rMoonKm,
      incDeg,
      nodeDeg: normNode,
      m0Deg: normM0,
      periodSec,
      periodDays,
      secPerDay,
      retrograde: hHat[2] < 0,
    });
  }

  const secPerDay = secPerDaySamples.length
    ? secPerDaySamples.reduce((a, b) => a + b, 0) / secPerDaySamples.length
    : 1.0;
  const maxSecPerDayRelSpread =
    secPerDaySamples.length > 1
      ? (Math.max(...secPerDaySamples) - Math.min(...secPerDaySamples)) / secPerDay
      : 0.0;

  return { bodies, moons, secPerDay, maxSecPerDayRelSpread };
}

function buildPreset(cfg: {
  id: string;
  label: string;
  shortLabel: string;
  planetName: string;
  highlight: string;
  summary: string;
  planetory: PlanetoryWorldDescriptor;
  starId: string;
  starTempK: number;
  planetId: string;
  moonIds: readonly string[];
  moonLabels: readonly string[];
  obliquityDeg: number;
  orbitAu?: number;
  eccentricity?: number;
  M0?: number;
  startJd: number;
  spanDays?: number;
  tideSpanDays?: number;
  defaultSite: AlmanacQuickSite;
  quickSites: readonly AlmanacQuickSite[];
}): WorldAlmanacPreset {
  const planetRadiusKm = 6371.0;
  const planetGmKm3S2 = 398600.4418;
  const starRadiusKm = 696340.0;
  const starGmKm3S2 = 1.3271244e11;
  const orbitAu = cfg.orbitAu ?? 1.0;
  const yearDays = deriveKeplerPeriodDays(orbitAu, starGmKm3S2 + planetGmKm3S2);
  const companionPlane: Vec3Tuple = [0, -1, 0];

  const mapped = reverseMapPlanetoryMoons({
    planetory: cfg.planetory,
    companionPlane,
    parentId: cfg.planetId,
    moonIds: cfg.moonIds,
    moonLabels: cfg.moonLabels,
    planetRadiusKm,
    planetGmKm3S2,
  });

  const system: SyntheticSystem = {
    id: `caelus-${cfg.id}`,
    observer: cfg.planetId,
    bodies: [
      {
        id: cfg.starId,
        mode: "barycenter",
        physical: {
          radiusKm: starRadiusKm,
          gmKm3S2: starGmKm3S2,
          luminositySolar: 1.0,
          effectiveTempK: cfg.starTempK,
        },
      },
      {
        id: cfg.planetId,
        mode: "kepler",
        parentId: cfg.starId,
        a: orbitAu,
        e: cfg.eccentricity ?? 0.02,
        i: 0.0,
        node: 0.0,
        peri: 0.0,
        M0: cfg.M0 ?? 35.0,
        periodDays: yearDays,
        epoch: J2000,
        physical: {
          radiusKm: planetRadiusKm,
          gmKm3S2: planetGmKm3S2,
        },
        spinOrientation: {
          obliquityDeg: cfg.obliquityDeg,
          equinoxLonDeg: 0.0,
        },
      },
      ...mapped.bodies,
    ],
  };

  const world: WorldFrame = {
    id: cfg.id.replace(/-/g, "_"),
    observerBodyId: cfg.planetId,
    ellipsoid: {
      equatorialRadiusKm: planetRadiusKm,
      flattening: 0.00335281,
    },
    orientation: {
      mode: "authored_obliquity",
      obliquityDeg: cfg.obliquityDeg,
      equinoxLonDeg: 0.0,
      epochJd: J2000,
      primeMeridianDeg: 18.0,
      rotationPeriodDays: 1.0,
    },
    timescale: "linear_t",
    atmosphere: {
      model: "earth_saemundsson",
      pressureHpa: 1013.25,
      tempC: 15,
    },
    emitters: {
      suns: [cfg.starId],
      moons: [...cfg.moonIds],
    },
  };

  return {
    id: cfg.id,
    label: cfg.label,
    shortLabel: cfg.shortLabel,
    planetName: cfg.planetName,
    highlight: cfg.highlight,
    summary: cfg.summary,
    planetory: cfg.planetory,
    companionPlane,
    defaultSite: cfg.defaultSite,
    quickSites: cfg.quickSites,
    startJd: cfg.startJd,
    spanDays: cfg.spanDays ?? 5,
    tideSpanDays: cfg.tideSpanDays ?? 3,
    yearDays,
    dayDays: 1.0,
    secPerDay: mapped.secPerDay,
    maxSecPerDayRelSpread: mapped.maxSecPerDayRelSpread,
    starId: cfg.starId,
    starTempK: cfg.starTempK,
    planetId: cfg.planetId,
    obliquityDeg: cfg.obliquityDeg,
    moons: mapped.moons,
    system,
    world,
  };
}

export const WORLD_ALMANAC_PRESETS: readonly WorldAlmanacPreset[] = [
  buildPreset({
    id: "eclipse-triad",
    label: "Aurelia (3-moon eclipses)",
    shortLabel: "3-moon eclipses",
    planetName: "Aurelia",
    highlight: "16 total solar eclipses in 5 days across three prograde moons",
    summary:
      "Aurelia spins nearly upright at a 2° axial tilt beneath three close moons: Kestrel, Vesper, and Cinder. Total solar eclipses occur frequently near the equator, while all three moons combine to drive the tides.",
    planetory: {
      kind: "continents",
      style: "wild",
      seed: 1337,
      moons: 3,
      moonSize: 1.45,
      moonDistance: 1.0,
      axisTilt: 2,
      cloudCover: 0.22,
      airDensity: 0.85,
      ambient: 0.24,
    },
    starId: "sol_triad",
    starTempK: 5778,
    planetId: "aurelia",
    moonIds: ["kestrel", "vesper", "cinder"],
    moonLabels: ["Kestrel", "Vesper", "Cinder"],
    obliquityDeg: 2.0,
    M0: 35.0,
    startJd: J2000 + 80,
    defaultSite: {
      id: "equator-east",
      label: "Equatorial ridge",
      lat: 0,
      lonEast: 15,
      note: "Sits directly in the path of total eclipses from all three moons.",
    },
    quickSites: [
      {
        id: "equator-east",
        label: "Equatorial ridge",
        lat: 0,
        lonEast: 15,
        note: "Sits directly in the path of total eclipses from all three moons.",
      },
      {
        id: "tropics-west",
        label: "Western basin",
        lat: 8,
        lonEast: -45,
        note: "Far enough from the equator that eclipses here are only partial.",
      },
      {
        id: "south-coast",
        label: "Southern shelf",
        lat: -10,
        lonEast: 110,
        note: "Lies south of the moons' shadow paths, so no eclipses reach the ground here.",
      },
      {
        id: "high-north",
        label: "Boreal rim",
        lat: 62,
        lonEast: 15,
        note: "At this latitude, the Sun and moons stay low along the southern horizon.",
      },
    ],
  }),
  buildPreset({
    id: "extreme-seasons",
    label: "Hyperborea (42° obliquity)",
    shortLabel: "42° extreme seasons",
    planetName: "Hyperborea",
    highlight: "42° axial tilt, creating midnight sun above 48° north and polar night below 48° south",
    summary:
      "Hyperborea has a 42° axial tilt and opens at its northern summer solstice. Traveling from north to south shifts from continuous midnight sun through long summer days into unbroken polar night.",
    planetory: {
      kind: "steppe",
      style: "khaki",
      seed: 4207,
      moons: 1,
      moonSize: 1.15,
      moonDistance: 1.15,
      axisTilt: 42,
      cloudCover: 0.18,
      airDensity: 0.75,
      ambient: 0.24,
    },
    starId: "sol_boreal",
    starTempK: 5520,
    planetId: "hyperborea",
    moonIds: ["rime"],
    moonLabels: ["Rime"],
    obliquityDeg: 42.0,
    M0: 270.0,
    startJd: J2000,
    defaultSite: {
      id: "polar-day",
      label: "Boreal cap",
      lat: 54,
      lonEast: 10,
      note: "The Sun never sets here during the northern summer solstice.",
    },
    quickSites: [
      {
        id: "polar-day",
        label: "Boreal cap",
        lat: 54,
        lonEast: 10,
        note: "Inside the 48° polar circle, where the Sun stays above the horizon all day.",
      },
      {
        id: "long-summer",
        label: "Steppe belt",
        lat: 34,
        lonEast: 10,
        note: "Experiences more than 16 hours of daylight during the solstice.",
      },
      {
        id: "equator",
        label: "Equatorial divide",
        lat: 0,
        lonEast: 10,
        note: "Gets 12 hours of daylight, with the noon Sun sitting 42° north of zenith.",
      },
      {
        id: "polar-night",
        label: "Austral ice",
        lat: -54,
        lonEast: 10,
        note: "The Sun remains below the horizon for the entire day.",
      },
    ],
  }),
  buildPreset({
    id: "tidal-archipelago",
    label: "Pelagis (2-moon tides)",
    shortLabel: "2-moon tidal beat",
    planetName: "Pelagis",
    highlight: "Tides from two moons, Tethys and Nereid, reinforce and cancel in strong spring-neap beats",
    summary:
      "Pelagis is an island world with a 14° axial tilt and two massive, close moons named Tethys and Nereid. Their gravitational pulls reinforce into large spring tides when they align and partially cancel when they sit at right angles.",
    planetory: {
      kind: "islands",
      style: "sunny",
      seed: 2809,
      moons: 2,
      moonSize: 1.65,
      moonDistance: 1.0,
      axisTilt: 14,
      cloudCover: 0.2,
      airDensity: 0.85,
      ambient: 0.24,
    },
    starId: "sol_pelagis",
    starTempK: 5900,
    planetId: "pelagis",
    moonIds: ["tethys", "nereid"],
    moonLabels: ["Tethys", "Nereid"],
    obliquityDeg: 14.0,
    M0: 0.0,
    startJd: J2000 + 2,
    defaultSite: {
      id: "tidal-atoll",
      label: "Tidal atoll",
      lat: 2,
      lonEast: -35,
      note: "Experiences the largest tidal swings on the planet, along with eclipses from both moons.",
    },
    quickSites: [
      {
        id: "tidal-atoll",
        label: "Tidal atoll",
        lat: 2,
        lonEast: -35,
        note: "Experiences the largest tidal swings on the planet, along with eclipses from both moons.",
      },
      {
        id: "north-reef",
        label: "Northern reef",
        lat: 28,
        lonEast: -35,
        note: "The two daily high tides reach noticeably different heights at this latitude.",
      },
      {
        id: "antipode",
        label: "Eastern sea",
        lat: -4,
        lonEast: 145,
        note: "Located on the opposite side of the planet from the tidal atoll.",
      },
      {
        id: "high-sea",
        label: "Subpolar strait",
        lat: 58,
        lonEast: -35,
        note: "High latitude produces much smaller tidal swings near the pole.",
      },
    ],
  }),
];

export function getWorldAlmanacPreset(id: string): WorldAlmanacPreset {
  return WORLD_ALMANAC_PRESETS.find((p) => p.id === id) ?? WORLD_ALMANAC_PRESETS[0];
}

export function buildAlmanacEngine(data: EngineData, preset: WorldAlmanacPreset): Engine {
  return new Engine(data).withWorld(preset.world, preset.system);
}

export function diagnoseAlmanacPreset(
  preset: WorldAlmanacPreset,
): { readonly valid: boolean; readonly issues: readonly string[] } {
  const sysDiag = diagnoseSyntheticSystem(preset.system);
  const worldDiag = validateWorldFrame(preset.world, { system: preset.system });
  return {
    valid: sysDiag.valid && worldDiag.valid,
    issues: [...sysDiag.issues, ...worldDiag.issues].map((i) =>
      typeof i === "string" ? i : `${i.code}: ${i.message}`,
    ),
  };
}

export function computeWorldPoseEcl(
  engine: Engine,
  sunId: string,
  jdUt: number,
  clockSec: number,
): PlanetoryPoseEcl {
  const jde = worldTimeToJde(engine.world, jdUt);
  const frame = worldSurfaceFrameEcl(engine.world, jde, 0, 0, 0, engine.worldSystem);
  const app = worldApparentDirection(engine, sunId, jdUt);
  return {
    sunEcl: [app.uApp[0], app.uApp[1], app.uApp[2]],
    upEcl: [frame.upEcl[0], frame.upEcl[1], frame.upEcl[2]],
    eastEcl: [frame.eastEcl[0], frame.eastEcl[1], frame.eastEcl[2]],
    northEcl: [frame.northEcl[0], frame.northEcl[1], frame.northEcl[2]],
    clockSec,
  };
}

/**
 * Compare Planetory's live sampled t=0 moon positions (in Caelus ecliptic J2000)
 * against the reverse-mapped Caelus SyntheticSystem at J2000. Returns the
 * maximum angular discrepancy in degrees, or null if no moons are present.
 */
export function verifyLiveMoonAlignmentDeg(
  engine: Engine,
  preset: WorldAlmanacPreset,
  sampledMoonsEcl: readonly Vec3Tuple[],
): number | null {
  if (!sampledMoonsEcl.length || !preset.moons.length) return null;
  const sPlanet = engine.inertialState6(preset.planetId, J2000);
  let maxErr = 0;
  const n = Math.min(sampledMoonsEcl.length, preset.moons.length);
  for (let i = 0; i < n; i++) {
    const pLive = sampledMoonsEcl[i];
    const rLive = Math.hypot(pLive[0], pLive[1], pLive[2]);
    if (!(rLive > 0)) continue;
    const uLive: Vec3Tuple = [pLive[0] / rLive, pLive[1] / rLive, pLive[2] / rLive];

    const sMoon = engine.inertialState6(preset.moons[i].id, J2000);
    const dx = sMoon[0] - sPlanet[0];
    const dy = sMoon[1] - sPlanet[1];
    const dz = sMoon[2] - sPlanet[2];
    const rC = Math.hypot(dx, dy, dz);
    if (!(rC > 0)) continue;
    const dot = Math.max(-1, Math.min(1, (uLive[0] * dx + uLive[1] * dy + uLive[2] * dz) / rC));
    const errDeg = Math.acos(dot) / DEG;
    if (errDeg > maxErr) maxErr = errDeg;
  }
  return maxErr;
}

export function computeAlmanacSnapshot(
  engine: Engine,
  preset: WorldAlmanacPreset,
  lat: number,
  lonEast: number,
): WorldAlmanacSnapshot {
  const almanac = worldAlmanac(engine, lat, lonEast, preset.startJd, preset.startJd + preset.spanDays, {
    includeTides: true,
  });
  const tides = tideSeries(engine, lat, lonEast, preset.startJd, preset.startJd + preset.tideSpanDays, {
    samplesPerDay: 40,
  });
  const climate = skyClimate(engine, lat, lonEast, {
    bins: 24,
    samplesPerDay: 12,
  });
  const diagnosis = diagnoseAlmanacPreset(preset);
  return { almanac, tides, climate, diagnosis };
}

export function evaluateAlmanacInstant(
  engine: Engine,
  preset: WorldAlmanacPreset,
  jdUt: number,
  lat: number,
  lonEast: number,
): AlmanacInstant {
  const clockSec = (jdUt - J2000) * preset.secPerDay;
  const pose = computeWorldPoseEcl(engine, preset.starId, jdUt, clockSec);
  const sunTopo = topocentricWorldAzAlt(engine, preset.starId, jdUt, lat, lonEast);
  const eclipseFraction = sunEclipseFraction(engine, preset.starId, jdUt, lat, lonEast);
  const tide = equilibriumTide(engine, jdUt, lat, lonEast);
  const moonSnaps = worldMoonEmitters(engine, jdUt, lat, lonEast);
  const labelById = new Map(preset.moons.map((m) => [m.id, m.label]));

  return {
    jd: jdUt,
    clockSec,
    pose,
    sunAltitudeDeg: sunTopo.altitudeApparentDeg,
    sunAzimuthDeg: sunTopo.azimuthDeg,
    sunAboveHorizon: sunTopo.altitudeApparentDeg > 0,
    eclipseFraction,
    tide,
    moons: moonSnaps.map((m) => ({
      id: m.id,
      label: labelById.get(m.id) ?? m.id,
      altitudeDeg: m.altitudeApparentDeg,
      azimuthDeg: m.azimuthDeg,
      illum: m.illum,
      phaseAngleDeg: m.phaseAngleDeg,
      aboveHorizon: m.aboveHorizon,
    })),
  };
}

/**
 * Generate a Foundry VTT "Seasons & Stars" calendar JSON pack from the active
 * World Almanac preset by delegating to the shared `seasonsAndStarsPack()`.
 */
export function buildWorldAlmanacSeasonsPack(
  preset: WorldAlmanacPreset,
  engine: Engine,
  lat = preset.defaultSite.lat,
  lonEast = preset.defaultSite.lonEast,
): SeasonsStarsPack {
  const adapted: WorldDemoPreset = {
    id: preset.id,
    label: preset.label,
    shortLabel: preset.shortLabel,
    planetName: preset.planetName,
    highlight: preset.highlight,
    summary: preset.summary,
    lat,
    lon: lonEast,
    elevationM: 0,
    defaultSeed: preset.planetory.seed,
    startJd: preset.startJd,
    defaultRateDaysPerSec: 0.04,
    yearDays: preset.yearDays,
    dayDays: preset.dayDays,
    sunTempsK: { [preset.starId]: preset.starTempK },
    eclipsePair: preset.moons[0] ? [preset.starId, preset.moons[0].id] : undefined,
    system: preset.system,
    world: preset.world,
  };
  return seasonsAndStarsPack(adapted, engine);
}

/** Format a Julian Date relative to `startJd` as `Day N, HH:MM`. */
export function formatAlmanacDayTime(jdUt: number, startJd: number, solarDayDays = 1.0): string {
  const relDays = (jdUt - startJd) / Math.max(1e-6, solarDayDays);
  const dayNum = Math.floor(relDays) + 1;
  const frac = ((relDays % 1) + 1) % 1;
  const totalMins = Math.round(frac * 24 * 60) % (24 * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `Day ${dayNum}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Format time-of-day only (`HH:MM`) within a local solar day. */
export function formatLocalClock(jdUt: number, startJd: number, solarDayDays = 1.0): string {
  const relDays = (jdUt - startJd) / Math.max(1e-6, solarDayDays);
  const frac = ((relDays % 1) + 1) % 1;
  const totalMins = Math.round(frac * 24 * 60) % (24 * 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatHorizonRegime(regime: string): string {
  switch (regime) {
    case "diurnal_cycle":
      return "Rises and sets";
    case "circumpolar_day":
      return "Up all day";
    case "circumpolar_night":
      return "Down all day";
    case "tidally_locked_day":
      return "Always day";
    case "tidally_locked_night":
      return "Always night";
    default:
      return regime.replace(/_/g, " ");
  }
}

export function formatCoordPair(lat: number, lonEast: number): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lonEast >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(1)}° ${ns}, ${Math.abs(lonEast).toFixed(1)}° ${ew}`;
}

// ------------------------------------------------------------- the instrument

/** What the reader entered: a world, and a place on it. */
export interface AlmanacQuery {
  world: string;
  lat: number;
  lonEast: number;
}

const EXAMPLE_LABEL: Record<string, string> = {
  "eclipse-triad": "Aurelia (three moons)",
  "extreme-seasons": "Hyperborea (42° tilt)",
  "tidal-archipelago": "Pelagis (two-moon tides)",
};

export const ALMANAC_EXAMPLES: Array<ToolExample<AlmanacQuery>> = WORLD_ALMANAC_PRESETS.map((p) => ({
  id: p.id,
  label: EXAMPLE_LABEL[p.id],
  query: { world: p.id, lat: p.defaultSite.lat, lonEast: p.defaultSite.lonEast },
}));

/** A query from an untrusted value, such as a shared link, or null. */
export function readAlmanacQuery(v: unknown): AlmanacQuery | null {
  const place = readPlace(v);
  const world = (v as { world?: unknown } | null)?.world;
  if (!place || !WORLD_ALMANAC_PRESETS.some((p) => p.id === world)) return null;
  return { world: world as string, lat: place.lat, lonEast: place.lonEast };
}

/** A moment from a shared link. The view clamps it to the world's own days. */
export const readAlmanacMoment = (v: unknown): number | null => (inRange(v, J2000 - 1e4, J2000 + 1e4) ? v : null);

/** The moment the globe opens on: the first eclipse, the highest tide of
 *  the daytime, or noon, so the place is on the lit side. */
export function openingMoment(preset: WorldAlmanacPreset, snapshot: WorldAlmanacSnapshot): number {
  const { days, eclipses } = snapshot.almanac;
  if (preset.id === "eclipse-triad" && eclipses.length > 0) return eclipses[0].peakT;
  const lit = (t: number): boolean => days.some(({ suns: [sun] }) => sun?.rise != null && sun.set != null && t > sun.rise && t < sun.set);
  const highs = snapshot.tides.extrema.filter((e) => e.kind === "high" && lit(e.t));
  if (preset.id === "tidal-archipelago" && highs.length > 0) {
    return highs.reduce((a, b) => (b.relative > a.relative ? b : a)).t;
  }
  return preset.startJd + 0.5 * preset.dayDays;
}

/** The answer in one sentence. */
export function almanacAnswer(preset: WorldAlmanacPreset, snapshot: WorldAlmanacSnapshot): string {
  const { days, eclipses } = snapshot.almanac;
  const span = `in ${days.length} days`;
  const every = (regime: string): boolean => days.every((d) => d.suns[0]?.horizonRegime === regime);
  if (every("circumpolar_day")) return `Midnight sun: the Sun stays above the horizon for all ${days.length} days`;
  if (every("circumpolar_night")) return `Polar night: the Sun stays below the horizon for all ${days.length} days`;
  const total = eclipses.filter((e) => e.maxFraction >= 0.99).length;
  const tide = preset.id === "tidal-archipelago" && snapshot.tides.rangeM !== null
    ? `tides swing by ${Math.round(snapshot.tides.rangeM)} m` : null;
  const count = eclipses.length;
  const cover = total === count ? "total " : "";
  const sky = count > 0
    ? `${count} ${cover}solar ${count === 1 ? "eclipse" : "eclipses"} ${span}`
    : `${((days.reduce((a, d) => a + d.daylightFraction, 0) / days.length) * 24).toFixed(1)} hours of daily daylight with no eclipses ${span}`;
  return `${sky}${tide ? `, and ${tide}` : ""}`;
}

/** Plain data as a Python literal. */
const pyText = (v: unknown): string =>
  JSON.stringify(v, null, 4).replace(/: (true|false|null)\b/g, (_, w: string) =>
    `: ${w === "true" ? "True" : w === "false" ? "False" : "None"}`);

/** The code for the present world and place. The MCP server has no tool for
 *  a world of one's own, so there is no call to show for it. */
export function almanacCodeBundle(
  preset: WorldAlmanacPreset,
  lat: number,
  lonEast: number,
  snapshot: WorldAlmanacSnapshot,
): CodeBundle {
  const startOffset = Number((preset.startJd - J2000).toFixed(2));
  const endOffset = Number((preset.startJd - J2000 + preset.spanDays).toFixed(2));
  const tideEndOffset = Number((preset.startJd - J2000 + preset.tideSpanDays).toFixed(2));

  const ts = [
    `import { Engine, J2000, worldAlmanac, tideSeries, skyClimate } from "caelus";`,
    `import { embeddedData } from "caelus/data-embedded";`,
    ``,
    `// ${preset.planetName}, with moon orbits reverse-mapped from the 3D globe seed.`,
    `const system = ${JSON.stringify(preset.system, null, 2)};`,
    `const world = ${JSON.stringify(preset.world, null, 2)};`,
    ``,
    `const engine = new Engine(embeddedData).withWorld(world, system);`,
    `const almanac = worldAlmanac(engine, ${lat.toFixed(1)}, ${lonEast.toFixed(1)}, J2000 + ${startOffset}, J2000 + ${endOffset});`,
    `const tides = tideSeries(engine, ${lat.toFixed(1)}, ${lonEast.toFixed(1)}, J2000 + ${startOffset}, J2000 + ${tideEndOffset}, { samplesPerDay: 40 });`,
    `const climate = skyClimate(engine, ${lat.toFixed(1)}, ${lonEast.toFixed(1)}, { bins: 24, samplesPerDay: 12 });`,
  ].join("\n");

  const python = [
    `from astroengine import Engine`,
    `from astroengine.core import J2000`,
    `from astroengine.almanac import world_almanac`,
    `from astroengine.tide import tide_series`,
    `from astroengine.climate import sky_climate`,
    ``,
    `# ${preset.planetName}, with moon orbits reverse-mapped from the 3D globe seed.`,
    `system = ${pyText(preset.system)}`,
    `world = ${pyText(preset.world)}`,
    ``,
    `engine = Engine().with_world(world, system)`,
    `almanac = world_almanac(engine, ${lat.toFixed(1)}, ${lonEast.toFixed(1)}, J2000 + ${startOffset}, J2000 + ${endOffset})`,
    `tides = tide_series(engine, ${lat.toFixed(1)}, ${lonEast.toFixed(1)}, J2000 + ${startOffset}, J2000 + ${tideEndOffset}, samples_per_day=40)`,
    `climate = sky_climate(engine, ${lat.toFixed(1)}, ${lonEast.toFixed(1)}, bins=24, samples_per_day=12)`,
  ].join("\n");

  const json = () => ({
    preset: preset.id,
    planetName: preset.planetName,
    site: { lat: Number(lat.toFixed(2)), lonEast: Number(lonEast.toFixed(2)) },
    planetorySeed: preset.planetory.seed,
    secPerDay: Number(preset.secPerDay.toFixed(4)),
    moons: preset.moons.map((m) => ({
      id: m.id,
      aRadii: Number(m.aRadii.toFixed(3)),
      rMoonKm: Number(m.rMoonKm.toFixed(1)),
      periodDays: Number(m.periodDays.toFixed(4)),
      incDeg: Number(m.incDeg.toFixed(4)),
    })),
    days: snapshot.almanac.days.map((d) => ({
      day: d.dayIndex + 1,
      regime: d.suns[0]?.horizonRegime ?? "diurnal_cycle",
      daylightHours: Number((d.daylightFraction * 24).toFixed(2)),
      sunriseJd: d.suns[0]?.rise ? Number(d.suns[0].rise.toFixed(5)) : null,
      sunsetJd: d.suns[0]?.set ? Number(d.suns[0].set.toFixed(5)) : null,
    })),
    eclipseCount: snapshot.almanac.eclipses.length,
    eclipses: snapshot.almanac.eclipses.slice(0, 12).map((e) => ({
      moonId: e.moonId,
      peakJd: Number(e.peakT.toFixed(6)),
      durationMinutes: Number(e.durationMinutes.toFixed(2)),
      maxFraction: Number(e.maxFraction.toFixed(4)),
    })),
    tideSummary: {
      bodies: snapshot.tides.bodies,
      rangeRelative: Number(snapshot.tides.rangeRelative.toFixed(2)),
      rangeM: snapshot.tides.rangeM !== null ? Number(snapshot.tides.rangeM.toFixed(2)) : null,
      extremaCount: snapshot.tides.extrema.length,
    },
    climateSummary: {
      insolationMean: Number(snapshot.climate.insolation.mean.toFixed(3)),
      seasonality: Number(snapshot.climate.insolation.seasonality.toFixed(3)),
      photoperiodMin: Number(snapshot.climate.photoperiod.min.toFixed(3)),
      photoperiodMax: Number(snapshot.climate.photoperiod.max.toFixed(3)),
      eclipseLossFraction: Number(snapshot.climate.eclipse.lossFraction.toFixed(4)),
    },
  });

  return { ts, python, json: json() };
}
