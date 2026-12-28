/** Shared TypeScript interfaces for the lazy-loaded AstrobotanyJS Three.js WebGPU runtime. */

import type { SkyPressures } from "./sky-pressures";

export interface SkySunInput {
  id: string;
  azimuthDeg: number;
  altitudeApparentDeg: number;
  angularDiameterDeg: number;
  fluxWeight: number;
  aboveHorizon: boolean;
  effectiveTempK: number;
  /** 0 = unobscured, 1 = full eclipse totality for this sun. */
  eclipseFraction: number;
}

export interface SkyMoonInput {
  id: string;
  azimuthDeg: number;
  altitudeApparentDeg: number;
  angularDiameterDeg: number;
  illum: number;
  aboveHorizon: boolean;
}

export interface SkyFrameInput {
  mode: "caelus" | "static";
  staticNight: boolean;
  effectiveDepressionDeg: number;
  stage: string;
  /** AstrobotanyJS season value in [0, 4): 0 Flush, 1 Bloom, 2 Spore, 3 Dormant. */
  season: number;
  /** Maximum eclipse occultation across visible suns, 0..1. */
  eclipseFraction: number;
  /** Optional glow multiplier override (1.0 = automatic). */
  glowBoost?: number;
  suns: SkySunInput[];
  moons: SkyMoonInput[];
}

export interface ForestSpeciesSummary {
  common: string;
  latin: string;
  family: string;
  copies: number;
  layer: number;
  /** AstrobotanyJS fitness against the planet, 0..1; null when species were drawn at random. */
  planetFit: number | null;
  /** Fitness against the site's sky climate, 0..1; null when species were drawn at random. */
  skyFit: number | null;
}

/** Mean fitness of the selected species against the same number of unselected draws. */
export interface FloraSelectionSummary {
  baseline: { planet: number; sky: number };
  selected: { planet: number; sky: number };
}

/** What the runtime needs to select flora under a sky. */
export interface FloraSkyInput {
  pressures: SkyPressures;
}

export interface GrownWorldInfo {
  planetName: string;
  backend: "WebGPU" | "WebGL2";
  totalPlants: number;
  species: ForestSpeciesSummary[];
  selection: FloraSelectionSummary | null;
  skyHex: string;
  groundHex: string;
  starTempK: number;
  gravityG: number;
  buildMs: number;
}

/** A composed view of the planted patch, looking inward from a compass bearing. */
export interface WorldView {
  /** Bearing of the camera from the point it looks at, degrees clockwise from north. */
  azimuthDeg: number;
  /** Metres from that point. */
  distance: number;
  /** Height of the camera, metres. */
  height: number;
  /** Height of the point it looks at, metres. */
  lookY: number;
  /** The point it looks at, metres east (x) and south (z) of the middle of the patch. */
  x: number;
  z: number;
}

export interface AstrobotanyStageHandle {
  loadPlanet(planetName: string, seed?: number, sky?: FloraSkyInput | null): Promise<GrownWorldInfo>;
  applySky(frame: SkyFrameInput): void;
  frameCameraToAzimuth(azimuthDeg: number, elevationDeg?: number): void;
  /** Stand the camera at a world's composed view. */
  frameView(view: WorldView): void;
  /** Turn and tilt the camera round its target by degrees; zoom under 1 moves in. */
  orbit(turnDeg?: number, tiltDeg?: number, zoom?: number): void;
  setPaused(paused: boolean): void;
  /** Stop or restart drawing frames; a stage out of view should cost nothing. */
  setRendering(on: boolean): void;
  /** Resolves once the next frame has been drawn (never while drawing is stopped). */
  nextFrame(): Promise<void>;
  resize(): void;
  dispose(): void;
}
