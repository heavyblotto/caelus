/**
 * Caelus v0.27 WorldFrame + SyntheticSystem presets paired with AstrobotanyJS
 * planets, plus the reusable drop-in sky/eclipse/season adapter.
 *
 * Pure TypeScript, zero DOM/Three.js dependency so it runs identically in Node
 * tests, SSR, and the browser island.
 */
import {
  AU_KM,
  Engine,
  J2000,
  type EngineData,
  type HorizonRegime,
  type SceneGeometry,
  type SyntheticSystem,
  type WorldDiagnosis,
  type WorldFrame,
  deriveKeplerPeriodDays,
  diagnoseSyntheticSystem,
  inEclipse,
  resolveBodyRadiusKm,
  sceneGeometry,
  topocentricWorldAzAlt,
  validateWorldFrame,
  when,
  worldTopocentricSeparationDeg,
} from "caelus";

import type { WorldView } from "./astrobotany-runtime-types";

const DEG = Math.PI / 180;

export interface WorldDemoPreset {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly planetName: string;
  readonly highlight: string;
  readonly summary: string;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly defaultSeed: number;
  readonly startJd: number;
  readonly defaultRateDaysPerSec: number;
  readonly yearDays: number;
  readonly dayDays: number;
  readonly sunTempsK: Readonly<Record<string, number>>;
  readonly eclipsePair?: readonly [sunId: string, occulterId: string];
  readonly system: SyntheticSystem;
  readonly world: WorldFrame;
}

export interface EvaluatedEmitter {
  id: string;
  azimuthDeg: number;
  altitudeApparentDeg: number;
  angularDiameterDeg: number;
  fluxWeight: number;
  aboveHorizon: boolean;
  effectiveTempK: number;
  eclipseFraction: number;
}

export interface EvaluatedMoon {
  id: string;
  azimuthDeg: number;
  altitudeApparentDeg: number;
  angularDiameterDeg: number;
  illum: number;
  aboveHorizon: boolean;
}

export interface EvaluatedWorldSky {
  jd: number;
  scene: SceneGeometry;
  horizonRegime: HorizonRegime;
  stage: string;
  effectiveDepressionDeg: number;
  /** AstrobotanyJS season value in [0, 4): 0 Flush, 1 Bloom, 2 Spore, 3 Dormant. */
  season: number;
  seasonName: "Flush" | "Bloom" | "Spore" | "Dormant";
  /** Maximum eclipse occultation across visible suns (0..1). */
  eclipseFraction: number;
  /** Computed bioluminescence multiplier fed to AstrobotanyJS world.glow. */
  glowValue: number;
  suns: EvaluatedEmitter[];
  moons: EvaluatedMoon[];
  diagnosis: WorldDiagnosis;
}

export interface EclipseWindow {
  startJd: number;
  peakJd: number;
  endJd: number;
  durationMinutes: number;
  maxFraction: number;
}

// ------------------------------------------------------------ Preset 1: Red dwarf jungle (fast-moon eclipse)

const RED_DWARF_GM = 3.3e10; // ~0.25 M_sun
const RED_DWARF_A_AU = 0.18;
const RED_DWARF_YEAR = deriveKeplerPeriodDays(RED_DWARF_A_AU, RED_DWARF_GM);

const JUNGLE_WORLD_GM = 520_000; // ~1.3 M_earth
const CRIMSON_MOON_A_KM = 92_000;
const CRIMSON_MOON_PERIOD = deriveKeplerPeriodDays(CRIMSON_MOON_A_KM / AU_KM, JUNGLE_WORLD_GM);

const RED_DWARF_SYSTEM: SyntheticSystem = {
  id: "caelus-red-dwarf-jungle",
  observer: "jungle_world",
  bodies: [
    {
      id: "red_dwarf",
      mode: "barycenter",
      physical: {
        radiusKm: 240_000,
        gmKm3S2: RED_DWARF_GM,
        luminositySolar: 0.04,
        effectiveTempK: 3100,
      },
    },
    {
      id: "jungle_world",
      mode: "kepler",
      parentId: "red_dwarf",
      a: RED_DWARF_A_AU,
      e: 0.012,
      i: 0.0,
      node: 0.0,
      peri: 0.0,
      M0: 0.0,
      periodDays: RED_DWARF_YEAR,
      epoch: J2000,
      physical: {
        radiusKm: 6_900,
        gmKm3S2: JUNGLE_WORLD_GM,
      },
      spinOrientation: {
        obliquityDeg: 10.0,
        equinoxLonDeg: 0.0,
      },
    },
    {
      id: "crimson_moon",
      mode: "kepler",
      parentId: "jungle_world",
      aKm: CRIMSON_MOON_A_KM,
      e: 0.004,
      i: 0.08,
      node: 0.0,
      peri: 0.0,
      M0: 162.0,
      periodDays: CRIMSON_MOON_PERIOD,
      epoch: J2000,
      referencePlane: "system",
      physical: {
        radiusKm: 1_550,
        gmKm3S2: 3_200,
        albedo: 0.14,
      },
    },
  ],
};

const RED_DWARF_WORLD: WorldFrame = {
  id: "red_dwarf_jungle",
  observerBodyId: "jungle_world",
  ellipsoid: { equatorialRadiusKm: 6_900, flattening: 0.0032 },
  orientation: {
    mode: "authored_obliquity",
    obliquityDeg: 10.0,
    equinoxLonDeg: 180.0,
    epochJd: J2000,
    primeMeridianDeg: 0.0,
    rotationPeriodDays: 1.0,
  },
  timescale: "linear_t",
  atmosphere: {
    model: "exponential_erfcx",
    datumPressureHpa: 1180,
    datumTempK: 299,
    refractivityStp: 3.1e-4,
    scaleHeightKm: 7.4,
    zenithExtinctionMag: 0.24,
  },
  emitters: {
    suns: ["red_dwarf"],
    moons: ["crimson_moon"],
  },
};

// ------------------------------------------------------------ Preset 2: Ice moon (circumbinary twin suns)

const BINARY_PRIMARY_GM = 1.05e11;
const BINARY_SECONDARY_GM = 7.6e10;
const BINARY_TOTAL_GM = BINARY_PRIMARY_GM + BINARY_SECONDARY_GM;
const BINARY_A_AU = 0.14;
const BINARY_PERIOD = deriveKeplerPeriodDays(BINARY_A_AU, BINARY_TOTAL_GM);

const FROST_GIANT_A_AU = 1.45;
const FROST_GIANT_YEAR = deriveKeplerPeriodDays(FROST_GIANT_A_AU, BINARY_TOTAL_GM);
const FROST_GIANT_GM = 4.5e7;
const ICE_MOON_A_KM = 420_000;
const ICE_MOON_PERIOD = deriveKeplerPeriodDays(ICE_MOON_A_KM / AU_KM, FROST_GIANT_GM);

const ICE_MOON_SYSTEM: SyntheticSystem = {
  id: "caelus-ice-moon-binary",
  observer: "ice_moon",
  bodies: [
    {
      id: "twin_stars",
      mode: "binary_pair",
      a: BINARY_A_AU,
      e: 0.04,
      i: 1.5,
      node: 0.0,
      peri: 20.0,
      M0: 15.0,
      periodDays: BINARY_PERIOD,
      epoch: J2000,
      secondaryMassFraction: BINARY_SECONDARY_GM / BINARY_TOTAL_GM,
      primary: {
        id: "sol_gold",
        physical: {
          radiusKm: 620_000,
          gmKm3S2: BINARY_PRIMARY_GM,
          luminositySolar: 0.72,
          effectiveTempK: 5600,
        },
      },
      secondary: {
        id: "sol_amber",
        physical: {
          radiusKm: 490_000,
          gmKm3S2: BINARY_SECONDARY_GM,
          luminositySolar: 0.28,
          effectiveTempK: 3900,
        },
      },
    },
    {
      id: "frost_giant",
      mode: "kepler",
      parentId: "twin_stars",
      a: FROST_GIANT_A_AU,
      e: 0.02,
      i: 0.8,
      node: 30.0,
      peri: 0.0,
      M0: 40.0,
      periodDays: FROST_GIANT_YEAR,
      epoch: J2000,
      physical: {
        radiusKm: 42_000,
        gmKm3S2: FROST_GIANT_GM,
        albedo: 0.52,
      },
    },
    {
      id: "ice_moon",
      mode: "kepler",
      parentId: "frost_giant",
      aKm: ICE_MOON_A_KM,
      e: 0.008,
      i: 1.2,
      node: 10.0,
      peri: 0.0,
      M0: 80.0,
      periodDays: ICE_MOON_PERIOD,
      epoch: J2000,
      physical: {
        radiusKm: 2_600,
        gmKm3S2: 11_000,
      },
      spinOrientation: {
        obliquityDeg: 18.0,
        equinoxLonDeg: 0.0,
      },
    },
  ],
};

const ICE_MOON_WORLD: WorldFrame = {
  id: "ice_moon_binary",
  observerBodyId: "ice_moon",
  ellipsoid: { equatorialRadiusKm: 2_600, flattening: 0.001 },
  orientation: {
    mode: "authored_obliquity",
    obliquityDeg: 18.0,
    equinoxLonDeg: 180.0,
    epochJd: J2000,
    primeMeridianDeg: 0.0,
    rotationPeriodDays: 1.25,
  },
  timescale: "linear_t",
  atmosphere: {
    model: "exponential_erfcx",
    datumPressureHpa: 640,
    datumTempK: 214,
    refractivityStp: 2.8e-4,
    scaleHeightKm: 13.5,
    zenithExtinctionMag: 0.14,
  },
  emitters: {
    suns: ["sol_gold", "sol_amber"],
    moons: ["frost_giant"],
  },
};

// ------------------------------------------------------------ Preset 3: Blue star meadow (65 deg obliquity seasons)

const BLUE_STAR_GM = 2.65e11;
const BLUE_MEADOW_A_AU = 3.2;
const BLUE_MEADOW_YEAR = deriveKeplerPeriodDays(BLUE_MEADOW_A_AU, BLUE_STAR_GM);
const MEADOW_GM = 280_000;
const COBALT_MOON_A_KM = 195_000;
const COBALT_MOON_PERIOD = deriveKeplerPeriodDays(COBALT_MOON_A_KM / AU_KM, MEADOW_GM);

const BLUE_STAR_SYSTEM: SyntheticSystem = {
  id: "caelus-blue-star-meadow",
  observer: "meadow_world",
  bodies: [
    {
      id: "vega_prime",
      mode: "barycenter",
      physical: {
        radiusKm: 1_250_000,
        gmKm3S2: BLUE_STAR_GM,
        luminositySolar: 12.0,
        effectiveTempK: 9800,
      },
    },
    {
      id: "meadow_world",
      mode: "kepler",
      parentId: "vega_prime",
      a: BLUE_MEADOW_A_AU,
      e: 0.02,
      i: 0.0,
      node: 0.0,
      peri: 0.0,
      M0: 10.0,
      periodDays: BLUE_MEADOW_YEAR,
      epoch: J2000,
      physical: {
        radiusKm: 5_800,
        gmKm3S2: MEADOW_GM,
      },
      spinOrientation: {
        obliquityDeg: 65.0,
        equinoxLonDeg: 0.0,
      },
    },
    {
      id: "cobalt_moon",
      mode: "kepler",
      parentId: "meadow_world",
      aKm: COBALT_MOON_A_KM,
      e: 0.02,
      i: 4.5,
      node: 45.0,
      peri: 0.0,
      M0: 120.0,
      periodDays: COBALT_MOON_PERIOD,
      epoch: J2000,
      physical: {
        radiusKm: 1_400,
        gmKm3S2: 2_200,
        albedo: 0.25,
      },
    },
  ],
};

const BLUE_STAR_WORLD: WorldFrame = {
  id: "blue_star_meadow",
  observerBodyId: "meadow_world",
  ellipsoid: { equatorialRadiusKm: 5_800, flattening: 0.0028 },
  orientation: {
    mode: "authored_obliquity",
    obliquityDeg: 65.0,
    equinoxLonDeg: 0.0,
    epochJd: J2000,
    primeMeridianDeg: 0.0,
    rotationPeriodDays: 0.85,
  },
  timescale: "linear_t",
  atmosphere: {
    model: "exponential_erfcx",
    datumPressureHpa: 920,
    datumTempK: 279,
    refractivityStp: 2.9e-4,
    scaleHeightKm: 10.2,
    zenithExtinctionMag: 0.16,
  },
  emitters: {
    suns: ["vega_prime"],
    moons: ["cobalt_moon"],
  },
};

// ------------------------------------------------------------ Preset 4: Copper desert (tidally locked terminator)

const K_STAR_GM = 9.2e10;
const COPPER_A_AU = 0.56;
const COPPER_YEAR = deriveKeplerPeriodDays(COPPER_A_AU, K_STAR_GM);

const COPPER_SYSTEM: SyntheticSystem = {
  id: "caelus-copper-terminator",
  observer: "copper_world",
  bodies: [
    {
      id: "k_orange",
      mode: "barycenter",
      physical: {
        radiusKm: 540_000,
        gmKm3S2: K_STAR_GM,
        luminositySolar: 0.34,
        effectiveTempK: 4800,
      },
    },
    {
      id: "copper_world",
      mode: "kepler",
      parentId: "k_orange",
      a: COPPER_A_AU,
      e: 0.085,
      i: 0.0,
      node: 0.0,
      peri: 0.0,
      M0: 25.0,
      periodDays: COPPER_YEAR,
      epoch: J2000,
      physical: {
        radiusKm: 6_050,
        gmKm3S2: 335_000,
      },
      spinOrientation: {
        obliquityDeg: 4.0,
        equinoxLonDeg: 0.0,
      },
    },
  ],
};

const COPPER_WORLD: WorldFrame = {
  id: "copper_terminator",
  observerBodyId: "copper_world",
  ellipsoid: { equatorialRadiusKm: 6_050, flattening: 0.002 },
  orientation: {
    mode: "authored_obliquity",
    obliquityDeg: 4.0,
    equinoxLonDeg: 180.0,
    epochJd: J2000,
    primeMeridianDeg: 0.0,
    rotationPeriodDays: "tidally_locked",
  },
  timescale: "linear_t",
  atmosphere: {
    model: "exponential_erfcx",
    datumPressureHpa: 780,
    datumTempK: 318,
    refractivityStp: 2.95e-4,
    scaleHeightKm: 9.0,
    zenithExtinctionMag: 0.22,
  },
  emitters: {
    suns: ["k_orange"],
    moons: [],
  },
};

/** A world on show, with the camera's opening view, which its still in public/demos/posters has too. */
export interface DemoWorld extends WorldDemoPreset {
  readonly view: WorldView;
}

/** The first world opens Home and Games. All four open in daylight. */
export const WORLD_DEMO_PRESETS: readonly DemoWorld[] = [
  {
    id: "blue-star-seasons",
    label: "Blue star meadow",
    shortLabel: "Blue star",
    planetName: "Blue star meadow",
    highlight: "A world tilted 65 degrees under a hot blue star during midsummer, when the sun never sets.",
    summary:
      "This site sits at 54° N under a 9,800 K star. Over the course of a year, the sun swings from midnight sun to polar night, driving the local plants through four seasons.",
    lat: 54.0,
    lon: 0.0,
    elevationM: 0,
    defaultSeed: 7,
    view: { azimuthDeg: 288, distance: 16.5, height: 2.6, lookY: 3, x: -3, z: 4.6 },
    startJd: J2000 + 1095.5, // midsummer: the sun circles at 29 to 79 degrees and the half moon is up
    defaultRateDaysPerSec: 0.017, // one turn of the sky in 50 seconds
    yearDays: BLUE_MEADOW_YEAR,
    dayDays: 0.85,
    sunTempsK: { vega_prime: 9800 },
    system: BLUE_STAR_SYSTEM,
    world: BLUE_STAR_WORLD,
  },
  {
    id: "red-dwarf-eclipse",
    label: "Red dwarf jungle",
    shortLabel: "Red dwarf",
    planetName: "Red dwarf jungle",
    highlight: "A jungle planet orbiting a dim red star, where a nearby moon completely eclipses the sun for minutes at a time.",
    summary:
      "The star burns at 3,100 K while a fast moon orbits every 2.8 days. Caelus predicts each eclipse ahead of time, and the bioluminescent plants brighten whenever the sky goes dark.",
    lat: 1.5,
    lon: 0.0,
    elevationM: 0,
    defaultSeed: 4,
    view: { azimuthDeg: 20, distance: 13, height: 2.4, lookY: 3, x: 0, z: 0 },
    startJd: J2000 + 10.12, // high sun, two days before an eclipse
    defaultRateDaysPerSec: 0.0014, // about 2 minutes a second, slow enough to watch an eclipse
    yearDays: RED_DWARF_YEAR,
    dayDays: 1.0,
    sunTempsK: { red_dwarf: 3100 },
    eclipsePair: ["red_dwarf", "crimson_moon"],
    system: RED_DWARF_SYSTEM,
    world: RED_DWARF_WORLD,
  },
  {
    id: "ice-moon-binary",
    label: "Twin-sun ice moon",
    shortLabel: "Twin suns",
    planetName: "Ice moon",
    highlight: "A frozen moon orbiting a gas giant, lit by a pair of gold and amber suns.",
    summary:
      "Two suns (5,600 K and 3,900 K) orbit each other while the moon circles its host giant. Each sun casts its own light, and twilight lingers until both have dipped below the horizon.",
    lat: 24.0,
    lon: 0.0,
    elevationM: 0,
    defaultSeed: 9,
    view: { azimuthDeg: 320, distance: 14, height: 2.4, lookY: 3.2, x: 0, z: 0 },
    startJd: J2000 + 6.4, // both suns high
    defaultRateDaysPerSec: 0.006,
    yearDays: FROST_GIANT_YEAR,
    dayDays: 1.25,
    sunTempsK: { sol_gold: 5600, sol_amber: 3900 },
    system: ICE_MOON_SYSTEM,
    world: ICE_MOON_WORLD,
  },
  {
    id: "copper-terminator",
    label: "Copper desert",
    shortLabel: "Tidal lock",
    planetName: "Copper desert",
    highlight: "A tidally locked desert world that always faces its star, keeping the sun hanging low on the horizon.",
    summary:
      "Because the planet's orbit is slightly elliptical, the star sways gently across the low sky without ever rising or setting. Caelus reports the missing sunrise and sunset along with the tidal-lock reason.",
    lat: 4.0,
    lon: 74.0,
    elevationM: 0,
    defaultSeed: 5,
    view: { azimuthDeg: 200, distance: 10, height: 2.2, lookY: 2.8, x: 0, z: 0 },
    startJd: J2000 + 12.0,
    defaultRateDaysPerSec: 0.5,
    yearDays: COPPER_YEAR,
    dayDays: COPPER_YEAR,
    sunTempsK: { k_orange: 4800 },
    system: COPPER_SYSTEM,
    world: COPPER_WORLD,
  },
];

/** Create a world-bound Caelus Engine for any preset. */
export function buildWorldEngine(baseData: EngineData, preset: WorldDemoPreset): Engine {
  const base = new Engine(baseData);
  return base.withWorld(preset.world, preset.system);
}

/** Validate both the hierarchical SyntheticSystem and WorldFrame together. */
export function diagnosePreset(preset: WorldDemoPreset): WorldDiagnosis {
  const sysDiag = diagnoseSyntheticSystem(preset.system);
  const worldDiag = validateWorldFrame(preset.world, {
    system: preset.system,
    elevationM: preset.elevationM,
  });
  const issues = [...sysDiag.issues, ...worldDiag.issues];
  return {
    valid: sysDiag.valid && worldDiag.valid,
    issues,
  };
}

/** Exact circular disc-disc area overlap fraction in [0, 1] for eclipse dimming. */
function circleOverlapFraction(rSunDeg: number, rOccDeg: number, sepDeg: number): number {
  if (rSunDeg <= 0 || rOccDeg <= 0) return 0;
  if (sepDeg >= rSunDeg + rOccDeg) return 0;
  if (sepDeg <= Math.abs(rOccDeg - rSunDeg)) {
    return rOccDeg >= rSunDeg ? 1.0 : (rOccDeg * rOccDeg) / (rSunDeg * rSunDeg);
  }
  const d = sepDeg;
  const r1 = rSunDeg;
  const r2 = rOccDeg;
  const a1 = Math.acos(Math.max(-1, Math.min(1, (d * d + r1 * r1 - r2 * r2) / (2 * d * r1))));
  const a2 = Math.acos(Math.max(-1, Math.min(1, (d * d + r2 * r2 - r1 * r1) / (2 * d * r2))));
  const inter =
    r1 * r1 * a1 +
    r2 * r2 * a2 -
    0.5 * Math.sqrt(Math.max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)));
  return Math.max(0, Math.min(1, inter / (Math.PI * r1 * r1)));
}

/**
 * Compute continuous eclipse fraction for a specific sun against all moons in
 * the world frame using Caelus's topocentric angular separation.
 */
export function computeSunEclipseFraction(
  engine: Engine,
  sunId: string,
  jd: number,
  lat: number,
  lon: number,
  elevationM = 0,
): number {
  const rSunKm = resolveBodyRadiusKm(engine, sunId);
  if (rSunKm === null || rSunKm <= 0) return 0;
  let maxFrac = 0;
  for (const occId of engine.world.emitters.moons) {
    const rOccKm = resolveBodyRadiusKm(engine, occId);
    if (rOccKm === null || rOccKm <= 0) continue;
    const [sepDeg, altSun, distSun, distOcc] = worldTopocentricSeparationDeg(
      engine,
      sunId,
      occId,
      jd,
      lat,
      lon,
      elevationM,
    );
    if (distSun <= 0 || distOcc <= 0 || distOcc >= distSun) continue;
    if (altSun < -5) continue;
    const rSunDeg = Math.asin(Math.min(1, rSunKm / (distSun * AU_KM))) / DEG;
    const rOccDeg = Math.asin(Math.min(1, rOccKm / (distOcc * AU_KM))) / DEG;
    const frac = circleOverlapFraction(rSunDeg, rOccDeg, sepDeg);
    if (frac > maxFrac) maxFrac = frac;
  }
  return maxFrac;
}

/**
 * Map the primary sun's true apparent ecliptic longitude relative to the
 * planet's vernal equinox into AstrobotanyJS's 0..4 seasonal cycle:
 *   0 = Flush (vernal equinox), 1 = Bloom (summer solstice),
 *   2 = Spore (autumn equinox), 3 = Dormant (winter solstice).
 */
export function orbitalSeasonValue(
  engine: Engine,
  preset: WorldDemoPreset,
  jd: number,
): number {
  const sunId = preset.world.emitters.suns[0];
  if (sunId) {
    const topo = topocentricWorldAzAlt(engine, sunId, jd, preset.lat, preset.lon, {
      elevationM: preset.elevationM,
    });
    const eqLon =
      preset.world.orientation.mode === "authored_obliquity"
        ? (preset.world.orientation.equinoxLonDeg ?? 0)
        : 0;
    const hemiShift = preset.lat < 0 ? 180 : 0;
    const seasonalDeg = (((topo.lonDeg - eqLon + hemiShift) % 360) + 360) % 360;
    return (seasonalDeg / 360) * 4.0;
  }
  const frac = (((jd - J2000) / Math.max(1, preset.yearDays)) % 1 + 1) % 1;
  return frac * 4.0;
}

export function seasonLabel(season: number): "Flush" | "Bloom" | "Spore" | "Dormant" {
  const s = ((season % 4) + 4) % 4;
  if (s < 0.5 || s >= 3.5) return "Flush";
  if (s < 1.5) return "Bloom";
  if (s < 2.5) return "Spore";
  return "Dormant";
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Evaluate full Caelus v0.27 sky state + AstrobotanyJS uniform targets for one instant. */
export function evaluateWorldSky(
  engine: Engine,
  preset: WorldDemoPreset,
  jd: number,
  diagnosis?: WorldDiagnosis,
): EvaluatedWorldSky {
  const scene = sceneGeometry(engine, jd, preset.lat, preset.lon, {
    elevationM: preset.elevationM,
  });

  let maxEclipse = 0;
  const suns: EvaluatedEmitter[] = scene.suns.map((s) => {
    const ecl = computeSunEclipseFraction(
      engine,
      s.id,
      jd,
      preset.lat,
      preset.lon,
      preset.elevationM,
    );
    if (s.aboveHorizon && ecl > maxEclipse) maxEclipse = ecl;
    return {
      id: s.id,
      azimuthDeg: s.azimuthDeg,
      altitudeApparentDeg: s.altitudeApparentDeg,
      angularDiameterDeg: s.angularDiameterDeg,
      fluxWeight: s.fluxWeight,
      aboveHorizon: s.aboveHorizon,
      effectiveTempK: preset.sunTempsK[s.id] ?? 5772,
      eclipseFraction: ecl,
    };
  });

  const moons: EvaluatedMoon[] = scene.moons.map((m) => ({
    id: m.id,
    azimuthDeg: m.azimuthDeg,
    altitudeApparentDeg: m.altitudeApparentDeg,
    angularDiameterDeg: m.angularDiameterDeg,
    illum: m.illum,
    aboveHorizon: m.aboveHorizon,
  }));

  const dep = scene.multiBody.effectiveDepressionDeg;
  const dayFactor = 1 - smoothstep(-1.5, 11.5, dep);
  const eclDarken = smoothstep(0.05, 0.98, maxEclipse);
  const darkness = clamp01(Math.max(1 - dayFactor, eclDarken * 0.92));
  const glowValue = 0.72 + 2.35 * smoothstep(0.15, 0.92, darkness);
  const season = orbitalSeasonValue(engine, preset, jd);

  return {
    jd,
    scene,
    horizonRegime: scene.multiBody.horizonRegime,
    stage: scene.multiBody.stage,
    effectiveDepressionDeg: dep,
    season,
    seasonName: seasonLabel(season),
    eclipseFraction: maxEclipse,
    glowValue,
    suns,
    moons,
    diagnosis: diagnosis ?? diagnosePreset(preset),
  };
}

/**
 * Use Caelus v0.27 Nyquist `when(engine, inEclipse(...))` to locate the next
 * visible eclipse window for presets with an eclipse pair.
 */
export function findNextEclipseWindow(
  engine: Engine,
  preset: WorldDemoPreset,
  fromJd: number,
  searchSpanDays = 14,
): EclipseWindow | null {
  if (!preset.eclipsePair) return null;
  const [sunId, occId] = preset.eclipsePair;
  const pred = inEclipse(sunId, occId, preset.lat, preset.lon, preset.elevationM);
  const wins = when(engine, pred, fromJd, fromJd + searchSpanDays);
  if (wins.length === 0) return null;
  const [startJd, endJd] = wins[0];
  const peakJd = 0.5 * (startJd + endJd);
  const maxFraction = computeSunEclipseFraction(
    engine,
    sunId,
    peakJd,
    preset.lat,
    preset.lon,
    preset.elevationM,
  );
  return {
    startJd,
    peakJd,
    endJd,
    durationMinutes: (endJd - startJd) * 1440,
    maxFraction,
  };
}

// ------------------------------------------------------------ Drop-in kit for Adam Sturrock / AstrobotanyJS

/**
 * Standalone ES module Adam Sturrock (or any AstrobotanyJS / Asteria user) can
 * drop straight into AstrobotanyJS to replace static sky lighting with Caelus v0.27.
 */
export const DROP_IN_BRIDGE_MODULE = `// caelus-sky.mjs: drop-in Caelus v0.27 sky, eclipse & season driver for AstrobotanyJS
// Works with any planet from AstrobotanyJS PLANETS or Asteria.
import {
  AU_KM, Engine, J2000, deriveKeplerPeriodDays, diagnoseSyntheticSystem,
  inEclipse, resolveBodyRadiusKm, sceneGeometry, validateWorldFrame,
  when, worldTopocentricSeparationDeg,
} from "caelus";
import { embeddedData } from "caelus/data-embedded";

const DEG = Math.PI / 180;

/** Convert Caelus topocentric (azimuth CW from N, altitude) to Three.js Y-up (E=+X, U=+Y, N=-Z). */
export function enuToThree(azDeg, altDeg, out) {
  const az = azDeg * DEG, alt = altDeg * DEG, c = Math.cos(alt);
  return out.set(c * Math.sin(az), Math.sin(alt), -c * Math.cos(az));
}

/** Turn any AstrobotanyJS / Asteria planet object into a valid Caelus WorldFrame + SyntheticSystem. */
export function worldFrameFromAstrobotanyPlanet(planet, opts = {}) {
  const T = planet.starTemperature ?? 5772;
  const g = planet.gravity ?? 1.0;
  const radiusKm = opts.radiusKm ?? 6371 * Math.cbrt(g);
  const gmPlanet = opts.gmPlanetKm3S2 ?? 398600 * Math.pow(g, 1.67);
  const lumSolar = Math.pow(T / 5772, 4);
  const gmStar = 1.32712e11 * Math.pow(Math.max(0.15, T / 5772), 2.5);
  const aAu = opts.semiMajorAu ?? Math.max(0.14, Math.sqrt(lumSolar));
  const yearDays = deriveKeplerPeriodDays(aAu, gmStar);

  const bodies = [
    {
      id: "star",
      mode: "barycenter",
      physical: { radiusKm: 696000 * Math.pow(T / 5772, 1.2), gmKm3S2: gmStar, luminositySolar: lumSolar, effectiveTempK: T },
    },
    {
      id: "planet",
      mode: "kepler",
      parentId: "star",
      a: aAu, e: opts.eccentricity ?? 0.015, i: 0, node: 0, peri: 0, M0: 0,
      periodDays: yearDays, epoch: J2000,
      physical: { radiusKm, gmKm3S2: gmPlanet },
      spinOrientation: { obliquityDeg: opts.obliquityDeg ?? 23.4, equinoxLonDeg: 0 },
    },
  ];

  const moons = [];
  if (opts.moon) {
    const aKm = opts.moon.aKm ?? Math.max(radiusKm * 12, 90000);
    bodies.push({
      id: "moon",
      mode: "kepler",
      parentId: "planet",
      aKm, e: 0.005, i: opts.moon.inclinationDeg ?? 0.4, node: 0, peri: 0, M0: 162,
      periodDays: deriveKeplerPeriodDays(aKm / AU_KM, gmPlanet), epoch: J2000,
      referencePlane: "system",
      physical: { radiusKm: opts.moon.radiusKm ?? radiusKm * 0.23, gmKm3S2: 3200, albedo: 0.14 },
    });
    moons.push("moon");
  }

  const system = { id: "astrobotany-" + (planet.seed ?? 0), observer: "planet", bodies };
  const pressureHpa = (planet.air?.pressure ?? 1.0) * 1013.25;
  const world = {
    id: "astrobotany-world-" + (planet.seed ?? 0),
    observerBodyId: "planet",
    ellipsoid: { equatorialRadiusKm: radiusKm, flattening: 0.003 },
    orientation: {
      mode: "authored_obliquity",
      obliquityDeg: opts.obliquityDeg ?? 23.4,
      equinoxLonDeg: 0,
      epochJd: J2000,
      primeMeridianDeg: 0,
      rotationPeriodDays: opts.tidallyLocked ? "tidally_locked" : (opts.dayDays ?? 1.0),
    },
    timescale: "linear_t",
    atmosphere: pressureHpa > 1
      ? { model: "exponential_erfcx", datumPressureHpa: pressureHpa, datumTempK: planet.temperature ?? 288, refractivityStp: 2.9e-4, scaleHeightKm: 8.5 / Math.max(0.2, g) }
      : null,
    emitters: { suns: ["star"], moons },
  };

  const engine = new Engine(embeddedData).withWorld(world, system);
  const diagnosis = {
    system: diagnoseSyntheticSystem(system),
    world: validateWorldFrame(world, { system }),
  };
  return { engine, world, system, yearDays, diagnosis };
}

/** Update Three.js lights + AstrobotanyJS uniforms (world.sun, world.glow, setSeason) for Julian Day jd. */
export function updateAstrobotanySky({
  engine, jd, lat, lon, yearDays,
  sunLight, hemiLight, scene, astroWorld, setSeason, daySkyColor, nightSkyColor,
}) {
  const g = sceneGeometry(engine, jd, lat, lon);
  const sun = g.suns[0];
  if (sun) {
    enuToThree(sun.azimuthDeg, sun.altitudeApparentDeg, astroWorld.sun.value).normalize();
    sunLight.position.copy(astroWorld.sun.value).multiplyScalar(80);
  }
  const dep = g.multiBody.effectiveDepressionDeg;
  const day = Math.max(0, Math.min(1, 1 - (dep + 1.5) / 13));
  sunLight.intensity = 3.0 * day;
  hemiLight.intensity = 0.14 + 1.1 * day;
  scene.background.copy(nightSkyColor).lerp(daySkyColor, day);
  if (scene.fog) scene.fog.color.copy(scene.background);
  astroWorld.glow.value = 0.72 + 2.35 * (1 - day);
  if (setSeason && sun) {
    // Season follows the sun's declination: longitude past the vernal equinox
    // (0 Flush, 1 Bloom at the summer solstice), flipped for southern sites.
    const eqLon = engine.world.orientation.equinoxLonDeg ?? 0;
    const sunLon = engine.longitude(sun.id, jd);
    setSeason((((sunLon - eqLon + (lat < 0 ? 180 : 0)) % 360 + 360) % 360) / 90);
  }
  return g;
}

/** Find the next visible eclipse window for automated totality lookahead. */
export function nextEclipse(engine, lat, lon, fromJd, spanDays = 14) {
  const moonId = engine.world.emitters.moons[0];
  const sunId = engine.world.emitters.suns[0];
  if (!moonId || !sunId) return null;
  const wins = when(engine, inEclipse(sunId, moonId, lat, lon), fromJd, fromJd + spanDays);
  return wins[0] ?? null;
}
`;

/** Exact before/after diff against AstrobotanyJS examples/planet-field.html. */
export const BEFORE_STATIC_SNIPPET = `// AstrobotanyJS examples/planet-field.html (original static sky)
sun.position.set(-20, 30, 15);
scene.add(sun, sky);

let night = false;
addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "n") return;
  night = !night;
  sun.intensity = night ? 0.2 : 3;
  sky.intensity = night ? 0.08 : 1.2;
  world.glow.value = night ? 2.6 : 1;
  scene.background.set(night ? "#05070f" : w.sky);
});`;

export const AFTER_CAELUS_SNIPPET = `// With Caelus v0.27 injected (real orbits, eclipses & seasons)
import {
  worldFrameFromAstrobotanyPlanet,
  updateAstrobotanySky,
  nextEclipse,
} from "./caelus-sky.mjs";

const { engine, yearDays } = worldFrameFromAstrobotanyPlanet(PLANETS[name], {
  obliquityDeg: 10,
  moon: { aKm: 92_000, radiusKm: 1_550, inclinationDeg: 0.35 },
});
const eclipse = nextEclipse(engine, 4, 0, jd); // Nyquist-safe when(inEclipse)

renderer.setAnimationLoop(() => {
  jd += dtDays;
  updateAstrobotanySky({
    engine, jd, lat: 4, lon: 0, yearDays,
    sunLight: sun, hemiLight: sky, scene,
    astroWorld: world, setSeason,
    daySkyColor, nightSkyColor,
  });
  pipeline.render();
});`;
