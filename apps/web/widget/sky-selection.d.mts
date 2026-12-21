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
  planet: number;
  sky: number;
  fitness: number;
  breakdown: Record<string, number>;
}

export interface FloraSelection {
  species: FloraGenome[];
  scores: FloraScore[];
  baseline: { planet: number; sky: number };
  selected: { planet: number; sky: number };
}

export const SKY_WEIGHT: number;

export function skyFitnessOf(
  genome: FloraGenome,
  pressures: SkyPressures,
  opts?: { water?: boolean },
): { score: number; breakdown: Record<string, number> };

export function selectFlora(
  world: unknown,
  pressures: SkyPressures,
  seed?: number,
  opts?: { species?: number; population?: number; generations?: number; rate?: number },
): FloraSelection;

/** AstrobotanyJS planet presets, by name. */
export const PLANETS: Record<string, Record<string, unknown>>;
/** AstrobotanyJS worldOf(planet): everything the plants of one world share. */
export function worldOf(planet: Record<string, unknown>): unknown;
/** AstrobotanyJS grow(genome): the grown mesh data. */
export function grow(genome: FloraGenome, opts?: { detail?: number }): { triangles: number; height: number };
