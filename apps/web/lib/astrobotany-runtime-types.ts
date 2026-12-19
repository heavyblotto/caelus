/** Shared TypeScript interfaces for the lazy-loaded AstrobotanyJS Three.js WebGPU runtime. */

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
}

export interface GrownWorldInfo {
  planetName: string;
  backend: "WebGPU" | "WebGL2";
  totalPlants: number;
  species: ForestSpeciesSummary[];
  skyHex: string;
  groundHex: string;
  starTempK: number;
  gravityG: number;
  buildMs: number;
}

export interface AstrobotanyStageHandle {
  loadPlanet(planetName: string, seed?: number): Promise<GrownWorldInfo>;
  applySky(frame: SkyFrameInput): void;
  frameCameraToAzimuth(azimuthDeg: number, elevationDeg?: number): void;
  setPaused(paused: boolean): void;
  resize(): void;
  dispose(): void;
}
