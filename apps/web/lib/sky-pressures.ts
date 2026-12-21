/**
 * Sky pressures: a Caelus `SkyClimate` record reduced to the normalised 0..1
 * selection pressures the /worlds flora selection consumes.
 *
 * Caelus computes the forcing; this mapping says what that forcing is measured
 * against, and lives with the demo, not the engine. Every scale is either a
 * ratio that needs no constant or is anchored on a reference in
 * SKY_REFERENCES: a closed-form value, or a figure the Caelus engine computes
 * for Earth or the Solar System. apps/web/lib/sky-selection.test.ts recomputes
 * the references and pins the Earth column below.
 *
 * Earth columns: 0N 0E, 45N 0E and 70N 0E over one year from J2000 with the
 * default sampling (36 bins, 24 samples per day), no atmosphere.
 *
 * | pressure     | formula                                             | 0 means                     | 1 means                                | 0N    | 45N   | 70N   |
 * | ------------ | --------------------------------------------------- | --------------------------- | -------------------------------------- | ----- | ----- | ----- |
 * | light        | insolation.mean / (1/pi)                            | no light                    | an untilted equator under the Sun at 1 AU, or more | 0.960 | 0.710 | 0.457 |
 * | seasonality  | insolation.seasonality = (max - min) / (max + min)  | a flat year                 | the light falls to nothing             | 0.067 | 0.599 | 1.000 |
 * | darkSeason   | share of bins whose photoperiod is exactly 0        | the sun rises all year      | it never rises                         | 0.000 | 0.000 | 0.139 |
 * | alwaysLit    | 2 * photoperiod.min - 1                             | the darkest part of the year has a half-day night or longer | no night at any time of year | 0.000 | 0.000 | 0.000 |
 * | lowSun       | 1 - meanSinAlt / (2/pi)                             | the sun rides as high as over an untilted equator | the lit sun sits on the horizon | 0.081 | 0.320 | 0.574 |
 * | darkNights   | 2 * night.fraction * ref / (ref + meanMoonlight)    | no night, or nights far brighter than a full Moon | half the time is night with no moonlight | 0.839 | 0.880 | 0.895 |
 * | eclipseClock | eclipse.maxFraction * (1 - ref / litTimeFraction)   | no eclipse, or no more eclipse time than Earth has | total eclipses far more often than Earth's | 0.000 | 0.000 | 0.000 |
 * | tide         | log(1 + tide.totalMean) / log(1 + ref)              | no tide                     | Jupiter's pull on Io, or more          | 0.091 | 0.091 | 0.091 |
 *
 * The flora selection scores light, seasonality, darkNights, alwaysLit and
 * eclipseClock (apps/web/widget/sky-selection.mjs, SKY_GENE_MAP). darkSeason,
 * lowSun and tide describe the site and are not scored.
 *
 * meanSinAlt = insolation.mean / (photoperiod.mean * peakFlux): flux on level
 * ground over flux in the sky while a sun is up. peakFlux is the brightest
 * sample of the cycle, so on an eccentric orbit or under frequent eclipses
 * meanSinAlt reads a little low (Earth's equator gives 0.585 against 0.637).
 *
 * Pure TypeScript, zero DOM/Three.js dependency.
 */
import type { SkyClimate } from "caelus";

export interface SkyPressures {
  /** Light reaching level ground: 0 none, 1 an untilted equator under the Sun at 1 AU, or more. */
  light: number;
  /** Annual swing of that light, 0 flat to 1 total. */
  seasonality: number;
  /** Share of the year with no sunrise at all. */
  darkSeason: number;
  /** 1 when the site never sees a sunset; 0 when its darkest season has a half-day night or longer. */
  alwaysLit: number;
  /** 0 when the lit sun rides as high as over an untilted equator, 1 when it stays on the horizon. */
  lowSun: number;
  /** Long nights with little moonlight: where a plant's own light is worth making. */
  darkNights: number;
  /** A deep eclipse that recurs far more often than Earth's: a timing signal worth keeping a clock for. */
  eclipseClock: number;
  /** Tidal pull, log-scaled: 0 none, about 0.09 Earth, 1 Io under Jupiter. */
  tide: number;
  /** Insolation-weighted star temperature (K), for the leaf palette. */
  starTempK: number | null;
}

/**
 * What the scales are anchored on. Nothing here is tuned; each value is closed-form or computed
 * by the engine, and the tests perturb each by +/-20% to show the world contrasts do not rest on it.
 */
export const SKY_REFERENCES = {
  /**
   * Mean flux on level ground at an untilted equator under one Sun at 1 AU, in the engine's unit
   * (1.0 is the Sun at 1 AU on a surface facing it): the day-average of max(0, sin altitude), 1/pi.
   */
  equatorInsolation: 1 / Math.PI,
  /** Mean sine of the sun's altitude while it is up at the same site: 2/pi. */
  equatorMeanSinAlt: 2 / Math.PI,
  /**
   * Brightest moonlight on level ground at Earth's equator: skyClimate(earth, 0, 0, { bins: 12 }).night.maxMoonlight,
   * the `earth_equator` case of packages/caelus/test/sky-climate-golden.json. A night whose mean
   * moonlight equals it counts as half dark.
   */
  earthFullMoonFlux: 3.134e-6,
  /**
   * Share of Earth's lit time spent with more than 1% of the Sun covered, at 0N 0E over one Saros
   * (6,585.32 days from J2000, 240 bins sampled end to end at 48 samples per day):
   * skyClimate(...).eclipse.litTimeFraction. Eclipse time up to this much is no clock at all.
   */
  earthEclipseLitFraction: 2.26e-4,
  /**
   * Jupiter's tidal gradient GM / d^3 on Io, in units of the Moon's on Earth: Jupiter's GM from the
   * engine (STANDARD_GM_KM3_S2), Io's semi-major axis 421,800 km, and the engine's
   * EARTH_MOON_TIDE_S2. The strongest tide on a solid body in the Solar System.
   */
  ioTide: 19_562,
} as const;

export type SkyReferences = { readonly [K in keyof typeof SKY_REFERENCES]: number };

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export function skyPressuresOf(c: SkyClimate, ref: SkyReferences = SKY_REFERENCES): SkyPressures {
  const ins = c.insolation;
  const photo = c.photoperiod;
  const darkBins = photo.series.filter((v) => v === 0).length;

  // Mean sine of the sun's altitude while it is up: flux on the ground over flux in the sky.
  const litFlux = photo.mean * c.peakFlux;
  const meanSinAlt = litFlux > 0 ? ins.mean / litFlux : 0;

  const ml = c.night.meanMoonlight ?? 0;
  const darkness = ref.earthFullMoonFlux / (ref.earthFullMoonFlux + Math.max(0, ml));

  const ecl = c.eclipse.litTimeFraction;
  const recurring = ecl > 0 ? clamp01(1 - ref.earthEclipseLitFraction / ecl) : 0;

  return {
    light: r3(clamp01(ins.mean / ref.equatorInsolation)),
    seasonality: r3(clamp01(ins.seasonality)),
    darkSeason: r3(darkBins / Math.max(1, photo.series.length)),
    alwaysLit: r3(clamp01(2 * photo.min - 1)),
    lowSun: r3(litFlux > 0 ? clamp01(1 - meanSinAlt / ref.equatorMeanSinAlt) : 0),
    darkNights: r3(clamp01(2 * c.night.fraction * darkness)),
    eclipseClock: r3(clamp01(c.eclipse.maxFraction * recurring)),
    tide: r3(clamp01(Math.log(1 + c.tide.totalMean) / Math.log(1 + ref.ioTide))),
    starTempK: c.spectrum.meanTempK,
  };
}
