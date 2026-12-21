/**
 * Sky pressures: a Caelus `SkyClimate` record reduced to the normalised 0..1
 * selection pressures the /worlds flora selection consumes.
 *
 * Caelus computes the forcing; this mapping is the consumer's own judgement of
 * what that forcing means for a plant, and lives with the demo, not the engine.
 *
 * Pure TypeScript, zero DOM/Three.js dependency.
 */
import type { SkyClimate } from "caelus";

export interface SkyPressures {
  /** Light reaching level ground: 0 starved, 1 an Earth-tropics budget or more. */
  light: number;
  /** Annual swing of that light, 0 flat to 1 total. */
  seasonality: number;
  /** Share of the year with no sunrise at all. */
  darkSeason: number;
  /** 1 when the site never sees a sunset. */
  alwaysLit: number;
  /** 1 when the lit sun stays near the horizon. */
  lowSun: number;
  /** Long nights with little moonlight: where a plant's own light is worth making. */
  darkNights: number;
  /** A deep, regularly recurring eclipse: a timing signal worth keeping a clock for. */
  eclipseClock: number;
  /** Tidal pull, log-scaled: 0 none, about 0.13 Earth, 1 a moon of a giant. */
  tide: number;
  /** Insolation-weighted star temperature (K), for the leaf palette. */
  starTempK: number | null;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export function skyPressuresOf(c: SkyClimate): SkyPressures {
  const ins = c.insolation;
  const photo = c.photoperiod;
  const darkBins = photo.series.filter((v) => v < 0.02).length;

  // Mean sine of the sun's altitude while it is up: flux on the ground over flux in the sky.
  const litFlux = photo.mean * c.peakFlux;
  const meanSinAlt = litFlux > 0 ? ins.mean / litFlux : 0;

  const ml = c.night.meanMoonlight;
  const moonBright = ml !== null && ml > 0 ? clamp01((Math.log10(ml) + 6.5) / 3.5) : 0;

  return {
    light: r3(clamp01(ins.mean / 0.35)),
    seasonality: r3(clamp01(ins.seasonality)),
    darkSeason: r3(darkBins / Math.max(1, photo.series.length)),
    alwaysLit: r3(clamp01((photo.min - 0.9) / 0.08)),
    lowSun: r3(litFlux > 0 ? clamp01((0.45 - meanSinAlt) / 0.25) : 0),
    darkNights: r3(clamp01(2 * c.night.fraction * (1 - moonBright))),
    eclipseClock: r3(clamp01(c.eclipse.maxFraction * clamp01(c.eclipse.litTimeFraction / 0.004))),
    tide: r3(clamp01(Math.log10(1 + c.tide.totalMean) / 3)),
    starTempK: c.spectrum.meanTempK,
  };
}
