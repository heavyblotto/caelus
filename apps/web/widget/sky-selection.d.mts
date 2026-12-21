import type { SkyPressures } from "../lib/sky-pressures";

/** An AstrobotanyJS genome: small JSON, see third_party/astrobotanyjs/src/genome.js. */
export interface FloraGenome {
  family: string;
  seed: number;
  height: number;
  roots: string;
  genes: Record<string, number>;
  name: { common: string; latin: string };
  [key: string]: unknown;
}

export interface FloraScore {
  /** AstrobotanyJS fitnessOf score, 0..1. */
  planet: number;
  /** Sky score on the planet score's scale, 0..1. */
  sky: number;
  fitness: number;
  /** The genome's standardised term for each active pressure (standard deviations from the reference mean). */
  breakdown: Record<string, number>;
}

export interface FloraSelection {
  species: FloraGenome[];
  scores: FloraScore[];
  baseline: { planet: number; sky: number };
  selected: { planet: number; sky: number };
}

/** Per-planet reference statistics the sky terms are standardised against. */
export interface SkyStats {
  dialMean: number[];
  dialSd: number[];
  termMean: number[];
  termSd: number[];
  /** Share of the planet's species that can express each term. */
  carriers: number[];
  cov: number[][];
  planetMean: number;
  planetSd: number;
}

export interface SkyBalance {
  /** Standard deviation of the pressure-weighted sum of terms over the reference population. */
  spread: number;
  pressure: Record<string, number>;
  /** Each term's share of the variance of that sum; the shares sum to 1. */
  share: Record<string, number>;
  carriers: Record<string, number>;
  planetMean: number;
  planetSd: number;
}

export const SKY_WEIGHT: number;
/** Names of the scored terms, in order: shade, seasonality, darkNights, alwaysLit, eclipseClock. */
export const SKY_TERMS: string[];
/** The whole mapping from sky to plant: one row per (pressure, dial). */
export const SKY_GENE_MAP: { pressure: string; dial: string; sign: 1 | -1; why: string }[];
export const REFERENCE: { planetSample: number };
/** Search settings of the seeded selection. */
export const SELECTION: Record<string, number>;

export function skyStatsOf(world: unknown, opts?: { planetSample?: number }): SkyStats;
export function skyBalanceOf(world: unknown, pressures: SkyPressures, opts?: { stats?: SkyStats; planetSample?: number }): SkyBalance;
/** The reference population, drawn (the module integrates it exactly; tests draw it to check). */
export function referencePopulation(world: unknown, size?: number, tag?: string): FloraGenome[];

export function skyFitnessOf(
  genome: FloraGenome,
  pressures: SkyPressures,
  opts: { world: unknown; stats?: SkyStats },
): { score: number; z: number; breakdown: Record<string, number> };

export function selectFlora(
  world: unknown,
  pressures: SkyPressures,
  seed?: number,
  opts?: {
    species?: number;
    population?: number;
    generations?: number;
    rate?: number;
    /** Overrides entries of SELECTION (sensitivity tests). */
    settings?: Record<string, number>;
    /** Overrides SKY_WEIGHT (sensitivity tests). */
    skyWeight?: number;
    stats?: SkyStats;
  },
): FloraSelection;

/** AstrobotanyJS planet presets, by name. */
export const PLANETS: Record<string, Record<string, unknown>>;
/** AstrobotanyJS worldOf(planet): everything the plants of one world share. */
export function worldOf(planet: Record<string, unknown>): unknown;
/** AstrobotanyJS speciesOf(world, seed): one unselected species of a world. */
export function speciesOf(world: unknown, seed: number): FloraGenome;
/** AstrobotanyJS grow(genome): the grown mesh data. */
export function grow(genome: FloraGenome, opts?: { detail?: number }): { triangles: number; height: number };
