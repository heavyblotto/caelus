/**
 * Zero-GPL world hand-off and calendar export utilities for Caelus synthetic worlds.
 *
 * Produces deterministic deep links, copyable parameter tables, and JSON data
 * packs from Caelus WorldFrame + SyntheticSystem + SkyClimate records without
 * bundling or executing any external simulator code.
 *
 * Pure TypeScript: zero DOM and zero Three.js dependencies.
 */
import {
  AU_KM,
  J2000,
  observerSolarPeriodDays,
  resolveBodyPeriodDays,
  worldMoonEmitters,
  worldSynodicDayDays,
  type Engine,
  type SkyClimate,
  type SyntheticBody,
  type SyntheticKeplerBody,
  type SyntheticSystem,
  type WorldFrame,
} from "caelus";
import type { WorldDemoPreset } from "./astrobotany-worlds";

/** Live upstream Planet Climate Sandbox URL (GPL-3.0-or-later, linked only). */
export const PLANET_CLIMATE_SANDBOX_BASE_URL =
  "https://m1omg.github.io/planet-climate-sandbox/";

/** Live upstream web-exoplasim URL (GPL-2.0, linked only; no URL parameter import). */
export const WEB_EXOPLASIM_URL = "https://ryoung48.github.io/web-exoplasim/gcm/";

/** Total solar irradiance at 1 AU (W/m^2), matching PCS and Caelus flux unit 1.0. */
export const SOLAR_CONSTANT_WM2 = 1361;

export const PCS_LIMITS = {
  insolation: [0.05, 20] as const,
  starTemp: [2300, 9000] as const,
  rotationHours: [2, 20_000] as const,
  obliquity: [0, 90] as const,
} as const;

export const EXOPLASIM_LIMITS = {
  fluxWm2: [800, 2000] as const,
  starTemperatureK: [2600, 10_000] as const,
  yearDays: [60, 720] as const,
  eccentricity: [0, 0.8] as const,
  obliquityDeg: [0, 90] as const,
  rotationPeriodDays: [0.25, 100] as const,
} as const;

export interface PlanetClimateSandboxParams {
  readonly insolation: number;
  readonly starTemp: number;
  readonly rotationHours: number;
  readonly tidallyLocked: boolean;
  readonly obliquity: number;
}

export interface PlanetClimateSandboxHandoff {
  readonly url: string;
  readonly params: PlanetClimateSandboxParams;
  readonly caveats: readonly string[];
}

export interface ExoPlaSimSettingRow {
  readonly key: string;
  readonly label: string;
  readonly value: number | boolean;
  readonly formattedValue: string;
  readonly unit: string;
  readonly range: string;
  readonly inRange: boolean;
}

export interface ExoPlaSimHandoff {
  readonly appUrl: string;
  readonly params: {
    readonly fluxWm2: number;
    readonly starTemperatureK: number;
    readonly yearDays: number;
    readonly eccentricity: number;
    readonly obliquityDeg: number;
    readonly rotationPeriodDays: number;
    readonly rotationHours: number;
    readonly periapseLongitudeDeg: number;
    readonly synchronous: boolean;
    readonly keplerian: boolean;
  };
  readonly rows: readonly ExoPlaSimSettingRow[];
  readonly warnings: readonly string[];
  readonly copyText: string;
}

/** Foundry VTT Seasons & Stars calendar JSON schema (rayners/fvtt-seasons-and-stars). */
export interface SeasonsStarsMonth {
  readonly name: string;
  readonly abbreviation: string;
  readonly days: number;
  readonly description?: string;
}

export interface SeasonsStarsWeekday {
  readonly name: string;
  readonly abbreviation: string;
}

export interface SeasonsStarsSeason {
  readonly name: string;
  readonly description: string;
  readonly startMonth: number;
  readonly startDay: number;
  readonly endMonth: number;
  readonly endDay: number;
  readonly icon: "spring" | "summer" | "fall" | "winter";
}

export type SeasonsStarsSource =
  | string
  | {
      readonly citation: string;
      readonly notes?: string;
    };

export interface SeasonsStarsMoonPhase {
  readonly name: string;
  readonly length: number;
  readonly singleDay: boolean;
  readonly icon:
    | "new"
    | "waxing-crescent"
    | "first-quarter"
    | "waxing-gibbous"
    | "full"
    | "waning-gibbous"
    | "last-quarter"
    | "waning-crescent";
}

export interface SeasonsStarsMoon {
  readonly name: string;
  readonly cycleLength: number;
  readonly firstNewMoon: {
    readonly year: number;
    readonly month: number;
    readonly day: number;
  };
  readonly phases: readonly SeasonsStarsMoonPhase[];
  readonly color: string;
  readonly translations: {
    readonly en: {
      readonly description: string;
    };
  };
}

export interface SeasonsStarsCalendar {
  readonly id: string;
  readonly translations: {
    readonly en: {
      readonly label: string;
      readonly description: string;
      readonly setting: string;
    };
  };
  readonly sources: readonly SeasonsStarsSource[];
  readonly year: {
    readonly epoch: number;
    readonly currentYear: number;
    readonly prefix: string;
    readonly suffix: string;
    readonly startDay: number;
  };
  readonly leapYear: {
    readonly rule: "none" | "custom";
    readonly interval?: number;
    readonly month?: string;
    readonly extraDays?: number;
  };
  readonly months: readonly SeasonsStarsMonth[];
  readonly weekdays: readonly SeasonsStarsWeekday[];
  readonly intercalary: readonly never[];
  readonly seasons: readonly SeasonsStarsSeason[];
  readonly moons: readonly SeasonsStarsMoon[];
  readonly time: {
    readonly hoursInDay: number;
    readonly minutesInHour: number;
    readonly secondsInMinute: number;
  };
}

export interface SeasonsStarsMoonSummary {
  readonly id: string;
  readonly name: string;
  readonly siderealDays: number;
  readonly synodicEarthDays: number;
  readonly cycleCalendarDays: number;
}

export interface SeasonsStarsPack {
  readonly filename: string;
  readonly calendar: SeasonsStarsCalendar;
  readonly json: string;
  readonly summary: {
    readonly solarDayHours: number;
    readonly calendarDayHours: number;
    readonly exactYearCalendarDays: number;
    readonly wholeYearDays: number;
    readonly leapSummary: string;
    readonly isTidallyLocked: boolean;
    readonly moonCycles: readonly SeasonsStarsMoonSummary[];
  };
}

// ---------------------------------------------------------------- internal helpers

function roundTo(x: number, digits: number): number {
  const f = 10 ** digits;
  const r = Math.round(x * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

function mod360(deg: number): number {
  const m = ((deg % 360) + 360) % 360;
  return Object.is(m, -0) ? 0 : m;
}

function titleFromId(id: string): string {
  return id
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function findBody(system: SyntheticSystem, id: string): SyntheticBody | null {
  for (const b of system.bodies) {
    if (b.id === id) return b;
  }
  return null;
}

interface StellarOrbitInfo {
  readonly aAu: number;
  readonly e: number;
  readonly nodeDeg: number;
  readonly periDeg: number;
  readonly yearDays: number;
  readonly isExomoon: boolean;
  readonly hostBodyId: string;
}

function extractStellarOrbit(preset: WorldDemoPreset): StellarOrbitInfo {
  const suns = new Set(preset.world.emitters.suns);
  let curId: string | undefined = preset.world.observerBodyId;
  let depth = 0;
  const seen = new Set<string>();
  let fallback: SyntheticKeplerBody | null = null;

  while (curId && !seen.has(curId)) {
    seen.add(curId);
    const body = findBody(preset.system, curId);
    if (!body) break;
    if (body.mode === "kepler") {
      fallback = body;
      const pid = body.parentId;
      if (pid && suns.has(pid)) {
        return {
          aAu: body.a ?? (body.aKm !== undefined ? body.aKm / AU_KM : 1.0),
          e: body.e,
          nodeDeg: body.node,
          periDeg: body.peri,
          yearDays: body.periodDays ?? preset.yearDays,
          isExomoon: depth > 0,
          hostBodyId: body.id,
        };
      }
      if (pid) {
        const parent = findBody(preset.system, pid);
        if (
          parent &&
          parent.mode === "binary_pair" &&
          (suns.has(parent.primary.id) || suns.has(parent.secondary.id))
        ) {
          return {
            aAu: body.a ?? (body.aKm !== undefined ? body.aKm / AU_KM : 1.0),
            e: body.e,
            nodeDeg: body.node,
            periDeg: body.peri,
            yearDays: body.periodDays ?? preset.yearDays,
            isExomoon: depth > 0,
            hostBodyId: body.id,
          };
        }
      }
      curId = pid;
      depth += 1;
    } else if ("parentId" in body && typeof body.parentId === "string") {
      curId = body.parentId;
      depth += 1;
    } else {
      break;
    }
  }

  return {
    aAu: fallback ? (fallback.a ?? (fallback.aKm !== undefined ? fallback.aKm / AU_KM : 1.0)) : 1.0,
    e: fallback ? fallback.e : 0,
    nodeDeg: fallback ? fallback.node : 0,
    periDeg: fallback ? fallback.peri : 0,
    yearDays: fallback?.periodDays ?? preset.yearDays,
    isExomoon: depth > 1,
    hostBodyId: fallback?.id ?? preset.world.observerBodyId,
  };
}

function sumStellarLuminosityAndTemp(
  preset: WorldDemoPreset,
  climate: SkyClimate,
): { readonly totalLumSolar: number; readonly effectiveTempK: number; readonly sunCount: number } {
  const sunIds = preset.world.emitters.suns;
  let totalLum = 0;
  let tempNum = 0;
  let tempDen = 0;

  for (const sid of sunIds) {
    let lum: number | undefined;
    let temp: number | undefined;
    for (const b of preset.system.bodies) {
      if (b.id === sid && "physical" in b && b.physical) {
        lum = b.physical.luminositySolar;
        temp = b.physical.effectiveTempK;
        break;
      }
      if (b.mode === "binary_pair") {
        if (b.primary.id === sid) {
          lum = b.primary.physical?.luminositySolar;
          temp = b.primary.physical?.effectiveTempK;
          break;
        }
        if (b.secondary.id === sid) {
          lum = b.secondary.physical?.luminositySolar;
          temp = b.secondary.physical?.effectiveTempK;
          break;
        }
      }
    }
    const resolvedLum = lum !== undefined && Number.isFinite(lum) && lum > 0 ? lum : 1.0;
    const resolvedTemp =
      temp !== undefined && Number.isFinite(temp) && temp > 0
        ? temp
        : (preset.sunTempsK[sid] ?? 5772);
    totalLum += resolvedLum;
    tempNum += resolvedLum * resolvedTemp;
    tempDen += resolvedLum;
  }

  const climateTemp = climate.spectrum.meanTempK;
  const fallbackTemp = tempDen > 0 ? tempNum / tempDen : 5772;
  const effectiveTempK = Math.round(
    climateTemp !== null && Number.isFinite(climateTemp) && climateTemp > 0
      ? climateTemp
      : fallbackTemp,
  );

  return {
    totalLumSolar: totalLum > 0 ? totalLum : 1.0,
    effectiveTempK,
    sunCount: sunIds.length,
  };
}

function orientationSummary(world: WorldFrame, yearDays: number): {
  readonly obliquityDeg: number;
  readonly equinoxLonDeg: number;
  readonly tidallyLocked: boolean;
  readonly rotationDays: number;
} {
  const ori = world.orientation;
  if (ori.mode === "authored_obliquity") {
    const tidallyLocked = ori.rotationPeriodDays === "tidally_locked";
    const rotationDays = tidallyLocked ? yearDays : Math.abs(ori.rotationPeriodDays as number);
    return {
      obliquityDeg: ori.obliquityDeg,
      equinoxLonDeg: ori.equinoxLonDeg ?? 0,
      tidallyLocked,
      rotationDays,
    };
  }
  return {
    obliquityDeg: 23.44,
    equinoxLonDeg: 0,
    tidallyLocked: false,
    rotationDays: 1.0,
  };
}

function dayOfYearToMonthDay(
  dayOfYear: number,
  months: readonly SeasonsStarsMonth[],
): { readonly month: number; readonly day: number } {
  let remaining = Math.max(1, Math.floor(dayOfYear));
  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    if (remaining <= m.days || i === months.length - 1) {
      return { month: i + 1, day: Math.min(remaining, m.days) };
    }
    remaining -= m.days;
  }
  return { month: 1, day: 1 };
}

// ---------------------------------------------------------------- Export 1: Planet Climate Sandbox

/**
 * Build a Planet Climate Sandbox URL hash and explicit physics caveats from a
 * Caelus world preset and its computed SkyClimate.
 *
 * PCS reads `insolation`, `starTemp`, `rotationHours`, `tidallyLocked`, and
 * `obliquity` from `location.hash` as `key=value&...`.
 */
export function planetClimateSandboxUrl(
  preset: WorldDemoPreset,
  climate: SkyClimate,
): PlanetClimateSandboxHandoff {
  const orbit = extractStellarOrbit(preset);
  const { totalLumSolar, effectiveTempK, sunCount } = sumStellarLuminosityAndTemp(preset, climate);
  const ori = orientationSummary(preset.world, orbit.yearDays);

  // PCS models a circular orbit, so scale flux at semi-major axis by 1/sqrt(1 - e^2)
  // to preserve the Keplerian orbit-mean insolation.
  const fluxAtA = totalLumSolar / (orbit.aAu * orbit.aAu);
  const orbitMeanInsolation = fluxAtA / Math.sqrt(Math.max(1e-6, 1 - orbit.e * orbit.e));

  const params: PlanetClimateSandboxParams = {
    insolation: roundTo(orbitMeanInsolation, 3),
    starTemp: effectiveTempK,
    rotationHours: roundTo(ori.rotationDays * 24, 2),
    tidallyLocked: ori.tidallyLocked,
    obliquity: roundTo(ori.obliquityDeg, 1),
  };

  const hash = [
    `insolation=${params.insolation}`,
    `starTemp=${params.starTemp}`,
    `rotationHours=${params.rotationHours}`,
    `tidallyLocked=${params.tidallyLocked}`,
    `obliquity=${params.obliquity}`,
  ].join("&");

  const caveats: string[] = [
    "Unreviewed 18-band energy-balance model: Planet Climate Sandbox is an independent, unreviewed zonal EBM (not a 3D circulation model), and its author notes that rotation rate has minimal effect on the solver.",
    sunCount > 1
      ? `Single-star collapse: Planet Climate Sandbox takes one star, so this ${sunCount}-star system is collapsed to summed flux (${params.insolation} Earth-Sun) and a flux-weighted temperature (${params.starTemp} K).`
      : `Single-star blackbody approximation: starlight is represented by a single flux value (${params.insolation} Earth-Sun) and effective temperature (${params.starTemp} K).`,
    orbit.e > 0
      ? `Circular orbit only: Planet Climate Sandbox has no eccentricity, orbital period, or moon shadow inputs, so eccentricity (e = ${orbit.e}) is folded into orbit-mean insolation by dividing by sqrt(1 - e^2).`
      : "Circular orbit only: Planet Climate Sandbox omits orbital period, moons, and eclipse shadowing.",
  ];

  if (orbit.isExomoon) {
    caveats.push(
      "Exomoon simplification: insolation uses the host planet's stellar orbit and omits giant-planet eclipses and reflected light.",
    );
  }
  if (params.starTemp < PCS_LIMITS.starTemp[0] || params.starTemp > PCS_LIMITS.starTemp[1]) {
    caveats.push(
      `Star temperature (${params.starTemp} K) is outside Planet Climate Sandbox's ${PCS_LIMITS.starTemp[0]}–${PCS_LIMITS.starTemp[1]} K slider range and will be clamped on load.`,
    );
  }
  if (
    params.insolation < PCS_LIMITS.insolation[0] ||
    params.insolation > PCS_LIMITS.insolation[1]
  ) {
    caveats.push(
      `Insolation (${params.insolation} Earth-Sun) is outside Planet Climate Sandbox's ${PCS_LIMITS.insolation[0]}–${PCS_LIMITS.insolation[1]} slider range.`,
    );
  }
  if (
    params.rotationHours < PCS_LIMITS.rotationHours[0] ||
    params.rotationHours > PCS_LIMITS.rotationHours[1]
  ) {
    caveats.push(
      `Rotation period (${params.rotationHours} h) is outside Planet Climate Sandbox's ${PCS_LIMITS.rotationHours[0]}–${PCS_LIMITS.rotationHours[1]} h slider range.`,
    );
  }

  return {
    url: `${PLANET_CLIMATE_SANDBOX_BASE_URL}#${hash}`,
    params,
    caveats,
  };
}

// ---------------------------------------------------------------- Export 2: web-exoplasim

/**
 * Derive copyable GcmConfig settings and slider-range warnings for
 * ryoung48/web-exoplasim (which has no URL import path today).
 */
export function exoPlaSimSettings(
  preset: WorldDemoPreset,
  climate: SkyClimate,
): ExoPlaSimHandoff {
  const orbit = extractStellarOrbit(preset);
  const { totalLumSolar, effectiveTempK, sunCount } = sumStellarLuminosityAndTemp(preset, climate);
  const ori = orientationSummary(preset.world, orbit.yearDays);

  // ExoPlaSim applies Keplerian distance variation itself when keplerian=true,
  // so fluxWm2 is the top-of-atmosphere flux at semi-major axis a.
  const fluxAtA = totalLumSolar / (orbit.aAu * orbit.aAu);
  const fluxWm2 = roundTo(fluxAtA * SOLAR_CONSTANT_WM2, 1);
  const yearDays = roundTo(orbit.yearDays, 2);
  const eccentricity = roundTo(orbit.e, 4);
  const obliquityDeg = roundTo(ori.obliquityDeg, 1);
  const rotationPeriodDays = roundTo(ori.rotationDays, 3);
  const rotationHours = roundTo(ori.rotationDays * 24, 2);
  // Planet heliocentric longitude of periapsis (node + peri) measured prograde
  // from northern autumn equinox (where planet heliocentric longitude equals equinoxLonDeg).
  const periapseLongitudeDeg = roundTo(mod360(orbit.nodeDeg + orbit.periDeg - ori.equinoxLonDeg), 1);
  const synchronous = ori.tidallyLocked;
  const keplerian = true;

  const fluxOk =
    fluxWm2 >= EXOPLASIM_LIMITS.fluxWm2[0] && fluxWm2 <= EXOPLASIM_LIMITS.fluxWm2[1];
  const tempOk =
    effectiveTempK >= EXOPLASIM_LIMITS.starTemperatureK[0] &&
    effectiveTempK <= EXOPLASIM_LIMITS.starTemperatureK[1];
  const yearOk =
    yearDays >= EXOPLASIM_LIMITS.yearDays[0] && yearDays <= EXOPLASIM_LIMITS.yearDays[1];
  const eccOk =
    eccentricity >= EXOPLASIM_LIMITS.eccentricity[0] &&
    eccentricity <= EXOPLASIM_LIMITS.eccentricity[1];
  const obliqOk =
    obliquityDeg >= EXOPLASIM_LIMITS.obliquityDeg[0] &&
    obliquityDeg <= EXOPLASIM_LIMITS.obliquityDeg[1];
  const rotOk =
    synchronous ||
    (rotationPeriodDays >= EXOPLASIM_LIMITS.rotationPeriodDays[0] &&
      rotationPeriodDays <= EXOPLASIM_LIMITS.rotationPeriodDays[1]);

  const rows: ExoPlaSimSettingRow[] = [
    {
      key: "fluxWm2",
      label: "Stellar flux",
      value: fluxWm2,
      formattedValue: `${fluxWm2.toFixed(1)} W/m^2`,
      unit: "W/m^2",
      range: "800–2000 W/m^2",
      inRange: fluxOk,
    },
    {
      key: "starTemperatureK",
      label: "Star temperature",
      value: effectiveTempK,
      formattedValue: `${effectiveTempK} K`,
      unit: "K",
      range: "2600–10000 K",
      inRange: tempOk,
    },
    {
      key: "yearDays",
      label: "Orbital year",
      value: yearDays,
      formattedValue: `${yearDays} d`,
      unit: "24-h days",
      range: "60–720 d",
      inRange: yearOk,
    },
    {
      key: "eccentricity",
      label: "Eccentricity",
      value: eccentricity,
      formattedValue: `${eccentricity}`,
      unit: "ratio",
      range: "0–0.8",
      inRange: eccOk,
    },
    {
      key: "obliquityDeg",
      label: "Obliquity",
      value: obliquityDeg,
      formattedValue: `${obliquityDeg} deg`,
      unit: "deg",
      range: "0–90 deg",
      inRange: obliqOk,
    },
    {
      key: "rotationPeriodDays",
      label: "Sidereal rotation",
      value: rotationPeriodDays,
      formattedValue: `${rotationPeriodDays} d (${rotationHours} h)`,
      unit: "24-h days (hours)",
      range: "0.25–100 d",
      inRange: rotOk,
    },
    {
      key: "periapseLongitudeDeg",
      label: "Periapsis longitude",
      value: periapseLongitudeDeg,
      formattedValue: `${periapseLongitudeDeg} deg`,
      unit: "deg from N autumn equinox",
      range: "0–360 deg",
      inRange: true,
    },
    {
      key: "synchronous",
      label: "Synchronous rotation",
      value: synchronous,
      formattedValue: synchronous ? "true" : "false",
      unit: "toggle",
      range: "boolean",
      inRange: true,
    },
    {
      key: "keplerian",
      label: "Keplerian orbit",
      value: keplerian,
      formattedValue: "true",
      unit: "toggle",
      range: "boolean",
      inRange: true,
    },
  ];

  const warnings: string[] = [];
  if (!fluxOk) {
    warnings.push(
      `fluxWm2 (${fluxWm2.toFixed(1)} W/m^2) is outside web-exoplasim's 800–2000 W/m^2 slider range.`,
    );
  }
  if (!tempOk) {
    warnings.push(
      `starTemperatureK (${effectiveTempK} K) is outside web-exoplasim's 2600–10000 K slider range.`,
    );
  }
  if (!yearOk) {
    warnings.push(
      `yearDays (${yearDays} d) is outside web-exoplasim's 60–720 d slider range.`,
    );
  }
  if (!eccOk) {
    warnings.push(
      `eccentricity (${eccentricity}) exceeds web-exoplasim's 0–0.8 slider range.`,
    );
  }
  if (!obliqOk) {
    warnings.push(
      `obliquityDeg (${obliquityDeg} deg) is outside web-exoplasim's 0–90 deg slider range.`,
    );
  }
  if (!rotOk) {
    warnings.push(
      `rotationPeriodDays (${rotationPeriodDays} d / ${rotationHours} h) is outside web-exoplasim's 0.25–100 d slider range.`,
    );
  } else if (synchronous && rotationPeriodDays > EXOPLASIM_LIMITS.rotationPeriodDays[1]) {
    warnings.push(
      `Tidally locked rotation equals the ${yearDays} d year (${rotationHours} h); enable the synchronous toggle in web-exoplasim instead of setting rotationPeriodDays directly (slider ceiling is 100 d).`,
    );
  }
  if (sunCount > 1) {
    warnings.push(
      `web-exoplasim models a single star, so this ${sunCount}-star system is collapsed to summed flux (${fluxWm2.toFixed(1)} W/m^2) and flux-weighted temperature (${effectiveTempK} K).`,
    );
  }
  if (orbit.isExomoon) {
    warnings.push(
      `Exomoon host orbit used (${orbit.hostBodyId}): web-exoplasim does not model host-planet eclipses or reflected planetary light.`,
    );
  }

  const lines = [
    `# web-exoplasim settings for ${preset.planetName} (Caelus WorldFrame: ${preset.world.id})`,
    ...rows.map((r) => `${r.key}: ${r.formattedValue}${r.inRange ? "" : ` [OUT OF RANGE: ${r.range}]`}`),
  ];
  if (warnings.length > 0) {
    lines.push("", "# Range and model notes:");
    for (const w of warnings) lines.push(`- ${w}`);
  }

  return {
    appUrl: WEB_EXOPLASIM_URL,
    params: {
      fluxWm2,
      starTemperatureK: effectiveTempK,
      yearDays,
      eccentricity,
      obliquityDeg,
      rotationPeriodDays,
      rotationHours,
      periapseLongitudeDeg,
      synchronous,
      keplerian,
    },
    rows,
    warnings,
    copyText: lines.join("\n"),
  };
}

// ---------------------------------------------------------------- Export 3: Foundry VTT Seasons & Stars

const MOON_COLORS = ["#D6CFC2", "#B8C7D9", "#D4B39B", "#C5D4BE"] as const;

const PHASE_SPECS: readonly {
  readonly name: string;
  readonly icon: SeasonsStarsMoonPhase["icon"];
  readonly isQuarter: boolean;
}[] = [
  { name: "New Moon", icon: "new", isQuarter: true },
  { name: "Waxing Crescent", icon: "waxing-crescent", isQuarter: false },
  { name: "First Quarter", icon: "first-quarter", isQuarter: true },
  { name: "Waxing Gibbous", icon: "waxing-gibbous", isQuarter: false },
  { name: "Full Moon", icon: "full", isQuarter: true },
  { name: "Waning Gibbous", icon: "waning-gibbous", isQuarter: false },
  { name: "Last Quarter", icon: "last-quarter", isQuarter: true },
  { name: "Waning Crescent", icon: "waning-crescent", isQuarter: false },
];

function buildMoonPhases(cycleLength: number): SeasonsStarsMoonPhase[] {
  if (cycleLength >= 8) {
    const span = roundTo((cycleLength - 4) / 4, 4);
    // Adjust final phase slightly so the phase sum matches cycleLength to 4 decimals.
    const raw = PHASE_SPECS.map((p) => ({
      name: p.name,
      length: p.isQuarter ? 1 : span,
      singleDay: p.isQuarter,
      icon: p.icon,
    }));
    const sumBeforeLast = raw.slice(0, -1).reduce((acc, p) => acc + p.length, 0);
    raw[raw.length - 1] = {
      ...raw[raw.length - 1],
      length: roundTo(Math.max(0.1, cycleLength - sumBeforeLast), 4),
    };
    return raw;
  }

  // Seasons & Stars schema requires every phase length >= 0.1 days.
  // Pick 8 phases when cycleLength >= 0.8 d, else 4 quarters (>= 0.4 d), else 2 halves.
  const specs =
    cycleLength >= 0.8
      ? PHASE_SPECS
      : cycleLength >= 0.4
        ? PHASE_SPECS.filter((p) => p.isQuarter)
        : [PHASE_SPECS[0], PHASE_SPECS[4]];

  const even = roundTo(Math.max(0.1, cycleLength / specs.length), 4);
  const raw = specs.map((p) => ({
    name: p.name,
    length: even,
    singleDay: false,
    icon: p.icon,
  }));
  const sumBeforeLast = raw.slice(0, -1).reduce((acc, p) => acc + p.length, 0);
  raw[raw.length - 1] = {
    ...raw[raw.length - 1],
    length: roundTo(Math.max(0.1, cycleLength - sumBeforeLast), 4),
  };
  return raw;
}

/**
 * Find a positive rational leap adjustment `extraDays / interval` approximating
 * `frac` (in (0, 1)) within Seasons & Stars calendar-v1.0.0.json bounds
 * (`extraDays` integer 1..10, `interval` integer 2..1000).
 */
function bestPositiveLeapRule(frac: number): { readonly interval: number; readonly extraDays: number } {
  let bestInterval = 2;
  let bestExtra = 1;
  let bestErr = Infinity;

  for (let interval = 2; interval <= 100; interval++) {
    const k = Math.max(1, Math.min(10, Math.min(interval - 1, Math.round(frac * interval))));
    const err = Math.abs(k / interval - frac);
    if (err < bestErr - 1e-9) {
      bestErr = err;
      bestInterval = interval;
      bestExtra = k;
      if (err <= 0.01) break;
    }
  }

  return { interval: bestInterval, extraDays: bestExtra };
}

function resolveMoonSiderealPeriodDays(
  preset: WorldDemoPreset,
  engine: Engine,
  moonId: string,
): number | null {
  // If the observer is an exomoon observing its parent planet (e.g. ice_moon -> frost_giant),
  // the relative orbital period is the observer's own period around that parent.
  const obsBody = findBody(preset.system, preset.world.observerBodyId);
  if (obsBody && "parentId" in obsBody && obsBody.parentId === moonId) {
    return resolveBodyPeriodDays(engine, preset.world.observerBodyId);
  }
  return resolveBodyPeriodDays(engine, moonId);
}

/**
 * Generate a Foundry VTT "Seasons & Stars" calendar JSON pack derived from a
 * Caelus WorldFrame + SyntheticSystem + Engine.
 */
export function seasonsAndStarsPack(
  preset: WorldDemoPreset,
  engine: Engine,
): SeasonsStarsPack {
  const yearEarthDays = observerSolarPeriodDays(engine) ?? preset.yearDays;
  const ori = orientationSummary(preset.world, yearEarthDays);
  const rawSolarDayEarthDays = worldSynodicDayDays(engine);
  const solarDayHours = roundTo(rawSolarDayEarthDays * 24, 2);

  // Tidally locked worlds have no sunrise-sunset day, so the tabletop calendar uses
  // standard 24-hour days while the year tracks one orbital libration cycle.
  // Seasons & Stars schema bounds time.hoursInDay to integer 1..48.
  const calendarDayEarthDays = ori.tidallyLocked ? 1.0 : rawSolarDayEarthDays;
  const hoursInDay = Math.max(1, Math.min(48, Math.round(calendarDayEarthDays * 24)));
  const calendarDayHours = roundTo(calendarDayEarthDays * 24, 2);

  const exactYearCalendarDays = roundTo(yearEarthDays / calendarDayEarthDays, 4);
  const floorDays = Math.max(4, Math.floor(exactYearCalendarDays));
  const frac = exactYearCalendarDays - floorDays;

  let wholeYearDays: number;
  let leapRule: "none" | "custom" = "none";
  let leapInterval: number | undefined;
  let leapExtraDays: number | undefined;

  if (frac >= 0.05 && frac <= 0.95) {
    wholeYearDays = floorDays;
    leapRule = "custom";
    const best = bestPositiveLeapRule(frac);
    leapInterval = best.interval;
    leapExtraDays = best.extraDays;
  } else {
    wholeYearDays = Math.max(4, Math.round(exactYearCalendarDays));
  }

  // Month count is always a multiple of 4 so the four orbital seasons map cleanly onto months.
  const monthCount = wholeYearDays < 60 ? 4 : wholeYearDays < 200 ? 8 : 12;
  const baseDays = Math.floor(wholeYearDays / monthCount);
  const remainder = wholeYearDays % monthCount;
  const months: SeasonsStarsMonth[] = [];
  for (let i = 0; i < monthCount; i++) {
    const n = i + 1;
    const days = baseDays + (i < remainder ? 1 : 0);
    months.push({
      name: `Month ${n}`,
      abbreviation: `M${String(n).padStart(2, "0")}`,
      days,
      description: `Orbital division ${n} of ${monthCount} (${days} local days).`,
    });
  }

  const lastMonthName = months[months.length - 1].name;
  const leapYear: SeasonsStarsCalendar["leapYear"] =
    leapRule === "custom" && leapInterval !== undefined && leapExtraDays !== undefined
      ? {
          rule: "custom",
          interval: leapInterval,
          month: lastMonthName,
          extraDays: leapExtraDays,
        }
      : { rule: "none" };

  const leapSummary =
    leapRule === "custom" && leapInterval !== undefined && leapExtraDays !== undefined
      ? `+${leapExtraDays} ${leapExtraDays === 1 ? "day" : "days"} every ${leapInterval} years in ${lastMonthName}`
      : "No leap adjustment needed";

  const weekdays: SeasonsStarsWeekday[] = [
    { name: "Day 1", abbreviation: "D1" },
    { name: "Day 2", abbreviation: "D2" },
    { name: "Day 3", abbreviation: "D3" },
    { name: "Day 4", abbreviation: "D4" },
    { name: "Day 5", abbreviation: "D5" },
    { name: "Day 6", abbreviation: "D6" },
    { name: "Day 7", abbreviation: "D7" },
  ];

  const q = monthCount / 4;
  const obliqNote = `${roundTo(ori.obliquityDeg, 1)} deg axial tilt`;
  const seasons: SeasonsStarsSeason[] = [
    {
      name: "Flush (Spring)",
      description: `First orbital quarter from vernal equinox (${obliqNote}).`,
      startMonth: 1,
      startDay: 1,
      endMonth: q,
      endDay: months[q - 1].days,
      icon: "spring",
    },
    {
      name: "Bloom (Summer)",
      description: `Second orbital quarter across peak insolation (${obliqNote}).`,
      startMonth: q + 1,
      startDay: 1,
      endMonth: 2 * q,
      endDay: months[2 * q - 1].days,
      icon: "summer",
    },
    {
      name: "Spore (Autumn)",
      description: `Third orbital quarter from autumn equinox (${obliqNote}).`,
      startMonth: 2 * q + 1,
      startDay: 1,
      endMonth: 3 * q,
      endDay: months[3 * q - 1].days,
      icon: "fall",
    },
    {
      name: "Dormant (Winter)",
      description: `Fourth orbital quarter across minimum insolation (${obliqNote}).`,
      startMonth: 3 * q + 1,
      startDay: 1,
      endMonth: monthCount,
      endDay: months[monthCount - 1].days,
      icon: "winter",
    },
  ];

  // Evaluate moon phase angles at J2000 to anchor firstNewMoon deterministically.
  const epochMoons = worldMoonEmitters(engine, J2000, preset.lat, preset.lon, {
    elevationM: preset.elevationM,
  });
  const epochMoonById = new Map(epochMoons.map((m) => [m.id, m]));

  const moons: SeasonsStarsMoon[] = [];
  const moonCycles: SeasonsStarsMoonSummary[] = [];

  preset.world.emitters.moons.forEach((moonId, idx) => {
    const pSidereal = resolveMoonSiderealPeriodDays(preset, engine, moonId);
    if (pSidereal === null || !(pSidereal > 0)) return;

    const denom = Math.abs(yearEarthDays - pSidereal);
    const pSynodicEarthDays =
      denom > 1e-6 ? (pSidereal * yearEarthDays) / denom : pSidereal;
    const cycleLength = Math.max(0.1, Math.min(1000, roundTo(pSynodicEarthDays / calendarDayEarthDays, 4)));

    // Determine initial phase age at J2000 (0 = new, 0.5 = full) by checking whether
    // phaseAngleDeg (180 = new, 0 = full) is decreasing (waxing) or increasing (waning).
    const m0 = epochMoonById.get(moonId);
    let ageFrac = 0;
    if (m0) {
      const dt = Math.min(0.05, pSynodicEarthDays * 0.02);
      const m1 = worldMoonEmitters(engine, J2000 + dt, preset.lat, preset.lon, {
        elevationM: preset.elevationM,
      }).find((m) => m.id === moonId);
      const waxing = m1 ? m1.phaseAngleDeg <= m0.phaseAngleDeg : true;
      ageFrac = waxing
        ? (180 - m0.phaseAngleDeg) / 360
        : 0.5 + m0.phaseAngleDeg / 360;
      ageFrac = ((ageFrac % 1) + 1) % 1;
    }

    const daysToFirstNew = ((1 - ageFrac) % 1) * cycleLength;
    const firstNewDayOfYear = 1 + (Math.floor(daysToFirstNew) % wholeYearDays);
    const refMd = dayOfYearToMonthDay(firstNewDayOfYear, months);
    const displayName = titleFromId(moonId);

    moons.push({
      name: displayName,
      cycleLength,
      firstNewMoon: { year: 1, month: refMd.month, day: refMd.day },
      phases: buildMoonPhases(cycleLength),
      color: MOON_COLORS[idx % MOON_COLORS.length],
      translations: {
        en: {
          description: `Synodic cycle of ${cycleLength} local days (${roundTo(pSynodicEarthDays, 2)} Earth days; sidereal period ${roundTo(pSidereal, 2)} Earth days) derived from Caelus SyntheticSystem "${preset.system.id}".`,
        },
      },
    });

    moonCycles.push({
      id: moonId,
      name: displayName,
      siderealDays: roundTo(pSidereal, 3),
      synodicEarthDays: roundTo(pSynodicEarthDays, 3),
      cycleCalendarDays: cycleLength,
    });
  });

  const dayDesc = ori.tidallyLocked
    ? `Tidally locked world using 24-hour standard days across a ${wholeYearDays}-day orbital libration year`
    : `${hoursInDay}-hour local clock (${solarDayHours} Earth-hours per true solar day) across a ${wholeYearDays}-day year`;

  const calendar: SeasonsStarsCalendar = {
    id: `caelus-${preset.id}`,
    translations: {
      en: {
        label: `${preset.planetName} (Caelus)`,
        description: `${dayDesc}. Derived from Caelus WorldFrame "${preset.world.id}" and SyntheticSystem "${preset.system.id}".`,
        setting: preset.planetName,
      },
    },
    sources: [
      "https://ephemengine.com/games",
      {
        citation: `Caelus WorldFrame "${preset.world.id}" / SyntheticSystem "${preset.system.id}"`,
      },
    ],
    year: {
      epoch: 0,
      currentYear: 1,
      prefix: "",
      suffix: "",
      startDay: 0,
    },
    leapYear,
    months,
    weekdays,
    intercalary: [],
    seasons,
    moons,
    time: {
      hoursInDay,
      minutesInHour: 60,
      secondsInMinute: 60,
    },
  };

  return {
    filename: `caelus-${preset.id}-seasons-and-stars.json`,
    calendar,
    json: `${JSON.stringify(calendar, null, 2)}\n`,
    summary: {
      solarDayHours,
      calendarDayHours,
      exactYearCalendarDays,
      wholeYearDays,
      leapSummary,
      isTidallyLocked: ori.tidallyLocked,
      moonCycles,
    },
  };
}
