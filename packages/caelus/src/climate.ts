/**
 * Sky climate: what a world's sky delivers to one site over a full cycle, as a
 * compact forcing record.
 *
 * {@link skyClimate} samples the bound {@link WorldFrame} at a fixed,
 * deterministic set of instants and reduces them to the numbers a consumer
 * (flora selection, phenology, survival systems) needs: insolation and its
 * annual swing, photoperiod range, the spectral mix of the light, eclipse
 * loss, night-time moonlight, and tidal forcing. It computes forcing only; it
 * is not an ecology or weather model.
 *
 * Mirror of python/astroengine/climate.py.
 */
import { DEG, J2000 } from "./core.js";
import type { Engine } from "./chart.js";
import { AU_KM, STANDARD_GM_KM3_S2 } from "./synthetic.js";
import {
  collectHierarchyPeriodsDays,
  observerSolarPeriodDays,
  resolveBodyAlbedo,
  resolveBodyEffectiveTempK,
  resolveBodyGmKm3S2,
  resolveBodyPeriodDays,
  resolveBodyRadiusKm,
  worldMoonEmitters,
  worldSunEmitters,
  worldSynodicDayDays,
  worldTimeToJde,
  worldTopocentricSeparationDeg,
} from "./world.js";

/** Mean Earth-Moon distance (km) used as the tidal reference. */
export const EARTH_MOON_DISTANCE_KM = 384_400.0;
/** Tidal gradient `GM / d^3` of the Moon at Earth (s^-2): the unit of {@link SkyClimate.tide}. */
export const EARTH_MOON_TIDE_S2 = STANDARD_GM_KM3_S2.moon / Math.pow(EARTH_MOON_DISTANCE_KM, 3);

const DEFAULT_BINS = 36;
const DEFAULT_SAMPLES_PER_DAY = 24;
const DEFAULT_SPAN_DAYS = 365.25;

/** Options for {@link skyClimate}. */
export interface SkyClimateOptions {
  /** Signed site elevation above datum in meters. Defaults to `0`. */
  readonly elevationM?: number;
  /** World time of the first bin. Defaults to `J2000`. */
  readonly startT?: number;
  /** Length of the summarised cycle in days. Defaults to the period that
   *  carries the observer round its sun, else `365.25`. */
  readonly spanDays?: number;
  /** Number of equal bins across the span. Defaults to `36`. */
  readonly bins?: number;
  /** Midpoint samples per local solar day inside each window. Defaults to `24`. */
  readonly samplesPerDay?: number;
  /** Sampling window inside each bin, days. Defaults to
   *  {@link skyClimateWindowDays}; clipped to the bin length. */
  readonly windowDays?: number;
}

/** One sun's share of the light reaching level ground. */
export interface SkyClimateSun {
  readonly id: string;
  /** Share of total insolation, `0..1`. */
  readonly share: number;
  readonly effectiveTempK: number | null;
}

/** One body's tidal gradient relative to the Moon at Earth. */
export interface SkyClimateTideBody {
  readonly id: string;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
}

/**
 * Sky forcing on one site over one cycle.
 *
 * Flux unit: `1.0` is the Sun at 1 AU on a surface facing it
 * (`L/L_sun / d_AU^2`), before any atmospheric loss.
 */
export interface SkyClimate {
  readonly worldId: string;
  readonly lat: number;
  readonly lonEast: number;
  readonly elevationM: number;
  readonly startT: number;
  readonly spanDays: number;
  readonly bins: number;
  readonly binDays: number;
  readonly windowDays: number;
  readonly samplesPerBin: number;
  /** Local solar day, days. */
  readonly solarDayDays: number;
  /** Flux on level ground: suns above the horizon, times sin(apparent
   *  altitude), times the uneclipsed fraction of each disc. */
  readonly insolation: {
    readonly mean: number;
    readonly min: number;
    readonly max: number;
    /** `(max - min) / (max + min)` over the bins, `0..1`. */
    readonly seasonality: number;
    readonly series: readonly number[];
  };
  /** Fraction of time at least one sun is above the horizon. */
  readonly photoperiod: {
    readonly mean: number;
    readonly min: number;
    readonly max: number;
    readonly series: readonly number[];
  };
  /** Largest summed flux of suns above the horizon at any sample. */
  readonly peakFlux: number;
  readonly spectrum: {
    /** Insolation-weighted effective temperature over suns that state one. */
    readonly meanTempK: number | null;
    readonly suns: readonly SkyClimateSun[];
  };
  readonly eclipse: {
    /** Share of insolation removed by moons or nearer sibling suns crossing a sun. */
    readonly lossFraction: number;
    /** Share of lit samples with more than 1% of a disc covered. */
    readonly litTimeFraction: number;
    readonly maxFraction: number;
  };
  /** Samples with no sun above the horizon. Moonlight fields are `null` on a
   *  site that never has such a sample. */
  readonly night: {
    readonly fraction: number;
    readonly moonlitFraction: number | null;
    /** Mean level-ground moonlight over night samples, in the flux unit. */
    readonly meanMoonlight: number | null;
    readonly maxMoonlight: number | null;
  };
  /** Tidal gradient `GM / d^3`, centre to centre, relative to the Moon at Earth. */
  readonly tide: {
    /** Sum of the bodies' means (an upper bound: alignment is not resolved). */
    readonly totalMean: number;
    readonly dominantId: string | null;
    readonly bodies: readonly SkyClimateTideBody[];
  };
}

/**
 * Fraction (`0..1`) of a disc of angular radius `rSunDeg` covered by a disc of
 * radius `rOccDeg` whose centre is `sepDeg` away (exact lens area, uniform
 * surface brightness).
 */
export function discOverlapFraction(rSunDeg: number, rOccDeg: number, sepDeg: number): number {
  if (rSunDeg <= 0.0 || rOccDeg <= 0.0) return 0.0;
  if (sepDeg >= rSunDeg + rOccDeg) return 0.0;
  if (sepDeg <= Math.abs(rOccDeg - rSunDeg)) {
    if (rOccDeg >= rSunDeg) return 1.0;
    return (rOccDeg * rOccDeg) / (rSunDeg * rSunDeg);
  }
  const d = sepDeg;
  const r1 = rSunDeg;
  const r2 = rOccDeg;
  const a1 = Math.acos(Math.max(-1.0, Math.min(1.0, (d * d + r1 * r1 - r2 * r2) / (2.0 * d * r1))));
  const a2 = Math.acos(Math.max(-1.0, Math.min(1.0, (d * d + r2 * r2 - r1 * r1) / (2.0 * d * r2))));
  const k = (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2);
  const inter = r1 * r1 * a1 + r2 * r2 * a2 - 0.5 * Math.sqrt(Math.max(0.0, k));
  return Math.max(0.0, Math.min(1.0, inter / (Math.PI * r1 * r1)));
}

/**
 * Largest fraction (`0..1`) of `sunId`'s disc covered by any moon of
 * `engine.world.emitters.moons` or any nearer sibling sun (`otherSunId !== sunId`)
 * in `engine.world.emitters.suns`, as seen from the site (exact geometric lens
 * overlap, uniform surface brightness).
 */
export function sunEclipseFraction(
  engine: Engine,
  sunId: string,
  t: number,
  latDeg: number,
  lonEastDeg: number,
  elevationM = 0.0,
): number {
  const rSunKm = resolveBodyRadiusKm(engine, sunId);
  if (rSunKm === null || rSunKm <= 0.0) return 0.0;
  const emitters = engine.world.emitters;
  const occulters: string[] = [];
  for (const m of emitters?.moons ?? []) {
    if (m !== sunId) occulters.push(m);
  }
  for (const s of emitters?.suns ?? []) {
    if (s !== sunId) occulters.push(s);
  }
  let best = 0.0;
  for (const occId of occulters) {
    const rOccKm = resolveBodyRadiusKm(engine, occId);
    if (rOccKm === null || rOccKm <= 0.0) continue;
    const [sepDeg, , distSun, distOcc] = worldTopocentricSeparationDeg(
      engine, sunId, occId, t, latDeg, lonEastDeg, elevationM,
    );
    if (distSun <= 0.0 || distOcc <= 0.0 || distOcc >= distSun) continue;
    const rSunDeg = Math.asin(Math.min(1.0, rSunKm / (distSun * AU_KM))) / DEG;
    const rOccDeg = Math.asin(Math.min(1.0, rOccKm / (distOcc * AU_KM))) / DEG;
    const frac = discOverlapFraction(rSunDeg, rOccDeg, sepDeg);
    if (frac > best) best = frac;
  }
  return best;
}

function lambertPhase(phaseAngleDeg: number): number {
  const a = Math.max(0.0, Math.min(Math.PI, phaseAngleDeg * DEG));
  return (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;
}

/**
 * Default sampling window (days) inside one bin: a whole number of local solar
 * days long enough to cover the longest moon or observer-hierarchy period
 * shorter than the bin, so month-scale cycles average out. Worlds whose solar
 * day is at least the bin length sample the whole bin.
 */
export function skyClimateWindowDays(engine: Engine, binDays: number): number {
  const w = engine.world;
  const solarDay = worldSynodicDayDays(engine);
  if (!(solarDay > 0.0) || solarDay >= binDays) return binDays;
  const periods = [...collectHierarchyPeriodsDays(engine, w.observerBodyId)];
  for (const mid of w.emitters?.moons ?? []) {
    const p = resolveBodyPeriodDays(engine, mid);
    if (p !== null) periods.push(p);
  }
  let longest = 0.0;
  for (const p of periods) {
    if (p > longest && p < binDays) longest = p;
  }
  const nMax = Math.floor(binDays / solarDay);
  let n = Math.ceil(longest / solarDay - 1e-9);
  if (n < 1) n = 1;
  if (n > nMax) n = nMax;
  return n * solarDay;
}

/**
 * Summarise the sky's forcing on one site of `engine.world`.
 *
 * The span is cut into `bins` equal bins. Each bin is sampled over a window
 * starting at the bin start (see {@link skyClimateWindowDays}) at
 * `samplesPerDay` midpoint instants per local solar day. Moonlight uses the
 * Lambert phase law with geometric albedo; tide is centre to centre.
 */
export function skyClimate(
  engine: Engine,
  latDeg: number,
  lonEastDeg: number,
  opts: SkyClimateOptions = {},
): SkyClimate {
  const w = engine.world;
  const sunIds = [...(w.emitters?.suns ?? [])];
  const moonIds = [...(w.emitters?.moons ?? [])];
  const elevationM = opts.elevationM ?? 0.0;
  const bins = opts.bins ?? DEFAULT_BINS;
  const samplesPerDay = opts.samplesPerDay ?? DEFAULT_SAMPLES_PER_DAY;

  if (!(Number.isInteger(bins) && bins >= 1)) {
    throw new RangeError("skyClimate: bins must be an integer >= 1");
  }
  if (!(Number.isInteger(samplesPerDay) && samplesPerDay >= 1)) {
    throw new RangeError("skyClimate: samplesPerDay must be an integer >= 1");
  }
  let spanDays = opts.spanDays;
  if (spanDays === undefined) {
    const p = observerSolarPeriodDays(engine);
    spanDays = p !== null && p > 0.0 ? p : DEFAULT_SPAN_DAYS;
  }
  if (!(Number.isFinite(spanDays) && spanDays > 0.0)) {
    throw new RangeError("skyClimate: spanDays must be finite and > 0");
  }
  const startT = opts.startT ?? J2000;

  const solarDay = worldSynodicDayDays(engine);
  const binDays = spanDays / bins;
  let windowDays = opts.windowDays ?? skyClimateWindowDays(engine, binDays);
  if (!(Number.isFinite(windowDays) && windowDays > 0.0)) {
    throw new RangeError("skyClimate: windowDays must be finite and > 0");
  }
  if (windowDays > binDays) windowDays = binDays;
  let n = solarDay > 0.0
    ? Math.ceil((samplesPerDay * windowDays) / solarDay - 1e-9)
    : samplesPerDay;
  if (n < samplesPerDay) n = samplesPerDay;

  const obsBody = w.observerBodyId;
  const tideIds: string[] = [];
  const tideGm: number[] = [];
  for (const bid of [...sunIds, ...moonIds]) {
    const gm = resolveBodyGmKm3S2(engine, bid);
    if (gm !== null && bid !== obsBody && !tideIds.includes(bid)) {
      tideIds.push(bid);
      tideGm.push(gm);
    }
  }
  const tideSum = tideIds.map(() => 0.0);
  const tideMin = tideIds.map(() => Infinity);
  const tideMax = tideIds.map(() => 0.0);

  const moonRadius = moonIds.map((m) => resolveBodyRadiusKm(engine, m));
  const moonAlbedo = moonIds.map((m) => resolveBodyAlbedo(engine, m));

  const insSeries: number[] = [];
  const photoSeries: number[] = [];
  const sunGround = sunIds.map(() => 0.0);
  let total = 0;
  let insSum = 0.0;
  let insUneclipsedSum = 0.0;
  let peakFlux = 0.0;
  let litCount = 0;
  let eclipsedLitCount = 0;
  let maxEclipse = 0.0;
  let nightCount = 0;
  let moonlitCount = 0;
  let moonlightSum = 0.0;
  let moonlightMax = 0.0;

  for (let k = 0; k < bins; k++) {
    const t0 = startT + k * binDays;
    let bIns = 0.0;
    let bLit = 0;
    for (let i = 0; i < n; i++) {
      const t = t0 + ((i + 0.5) / n) * windowDays;
      const { suns, fluxWeights } = worldSunEmitters(engine, t, latDeg, lonEastDeg, { elevationM });
      let fluxAll = 0.0;
      let fluxUp = 0.0;
      let ground = 0.0;
      let groundClear = 0.0;
      let lit = false;
      let worst = 0.0;
      for (let j = 0; j < suns.length; j++) {
        const s = suns[j];
        fluxAll += fluxWeights[j];
        if (!s.aboveHorizon) continue;
        lit = true;
        fluxUp += fluxWeights[j];
        const c = fluxWeights[j] * Math.max(0.0, Math.sin(s.altitudeApparentDeg * DEG));
        const ecl = moonIds.length > 0 || sunIds.length > 1
          ? sunEclipseFraction(engine, s.id, t, latDeg, lonEastDeg, elevationM)
          : 0.0;
        if (ecl > worst) worst = ecl;
        const g = c * (1.0 - ecl);
        groundClear += c;
        ground += g;
        sunGround[j] += g;
      }
      if (fluxUp > peakFlux) peakFlux = fluxUp;
      total += 1;
      bIns += ground;
      insSum += ground;
      insUneclipsedSum += groundClear;
      if (lit) {
        bLit += 1;
        litCount += 1;
        if (worst > 0.01) eclipsedLitCount += 1;
        if (worst > maxEclipse) maxEclipse = worst;
      } else {
        nightCount += 1;
        let ml = 0.0;
        if (moonIds.length > 0) {
          const moons = worldMoonEmitters(engine, t, latDeg, lonEastDeg, { elevationM });
          for (let j = 0; j < moons.length; j++) {
            const m = moons[j];
            const rKm = moonRadius[j];
            if (!m.aboveHorizon || rKm === null || m.distanceAu <= 0.0) continue;
            const ratio = rKm / (m.distanceAu * AU_KM);
            ml += moonAlbedo[j] * ratio * ratio * lambertPhase(m.phaseAngleDeg)
              * fluxAll * Math.max(0.0, Math.sin(m.altitudeApparentDeg * DEG));
          }
        }
        if (ml > 0.0) moonlitCount += 1;
        moonlightSum += ml;
        if (ml > moonlightMax) moonlightMax = ml;
      }
      if (tideIds.length > 0) {
        const jde = worldTimeToJde(w, t);
        const so = engine.inertialState6(obsBody, jde);
        for (let j = 0; j < tideIds.length; j++) {
          const sb = engine.inertialState6(tideIds[j], jde);
          const dx = sb[0] - so[0];
          const dy = sb[1] - so[1];
          const dz = sb[2] - so[2];
          const dKm = Math.sqrt(dx * dx + dy * dy + dz * dz) * AU_KM;
          if (dKm <= 0.0) continue;
          const tv = tideGm[j] / (dKm * dKm * dKm) / EARTH_MOON_TIDE_S2;
          tideSum[j] += tv;
          if (tv < tideMin[j]) tideMin[j] = tv;
          if (tv > tideMax[j]) tideMax[j] = tv;
        }
      }
    }
    insSeries.push(bIns / n);
    photoSeries.push(bLit / n);
  }

  const insMean = insSum / total;
  const insMin = Math.min(...insSeries);
  const insMax = Math.max(...insSeries);
  const seasonality = insMax + insMin > 0.0 ? (insMax - insMin) / (insMax + insMin) : 0.0;

  const specSuns: SkyClimateSun[] = [];
  let tNum = 0.0;
  let tDen = 0.0;
  for (let j = 0; j < sunIds.length; j++) {
    const share = insSum > 0.0 ? sunGround[j] / insSum : 0.0;
    const temp = resolveBodyEffectiveTempK(engine, sunIds[j]);
    specSuns.push({ id: sunIds[j], share, effectiveTempK: temp });
    if (temp !== null) {
      tNum += share * temp;
      tDen += share;
    }
  }

  const tideBodies: SkyClimateTideBody[] = [];
  let tideTotal = 0.0;
  let dominant: string | null = null;
  let dominantMean = -1.0;
  for (let j = 0; j < tideIds.length; j++) {
    const mean = tideSum[j] / total;
    tideBodies.push({
      id: tideIds[j],
      mean,
      min: Number.isFinite(tideMin[j]) ? tideMin[j] : 0.0,
      max: tideMax[j],
    });
    tideTotal += mean;
    if (mean > dominantMean) {
      dominantMean = mean;
      dominant = tideIds[j];
    }
  }

  return {
    worldId: w.id,
    lat: latDeg,
    lonEast: lonEastDeg,
    elevationM,
    startT,
    spanDays,
    bins,
    binDays,
    windowDays,
    samplesPerBin: n,
    solarDayDays: solarDay,
    insolation: { mean: insMean, min: insMin, max: insMax, seasonality, series: insSeries },
    photoperiod: {
      mean: litCount / total,
      min: Math.min(...photoSeries),
      max: Math.max(...photoSeries),
      series: photoSeries,
    },
    peakFlux,
    spectrum: { meanTempK: tDen > 0.0 ? tNum / tDen : null, suns: specSuns },
    eclipse: {
      lossFraction: insUneclipsedSum > 0.0 ? 1.0 - insSum / insUneclipsedSum : 0.0,
      litTimeFraction: litCount > 0 ? eclipsedLitCount / litCount : 0.0,
      maxFraction: maxEclipse,
    },
    night: {
      fraction: nightCount / total,
      moonlitFraction: nightCount > 0 ? moonlitCount / nightCount : null,
      meanMoonlight: nightCount > 0 ? moonlightSum / nightCount : null,
      maxMoonlight: nightCount > 0 ? moonlightMax : null,
    },
    tide: { totalMean: tideTotal, dominantId: dominant, bodies: tideBodies },
  };
}
