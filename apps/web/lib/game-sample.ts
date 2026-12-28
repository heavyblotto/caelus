/**
 * The home page's game-developer example: one world definition, then the
 * questions a game asks of it. It runs in the reader's browser through the
 * runnable-example runner, and game-sample.test.ts runs it in Node, because
 * scripts/test-docs-examples.mjs covers only the guides.
 */
export const GAME_SAMPLE = `import {
  AU_KM, Engine, J2000, deriveKeplerPeriodDays, diagnoseSyntheticSystem,
  inEclipse, sceneGeometry, skyClimate, when,
} from "caelus";
import { embeddedData } from "caelus/data-embedded";

// Define a red dwarf star, a jungle planet, and a fast-orbiting moon.
const STAR_GM = 3.3e10, PLANET_GM = 520_000;
const system = {
  id: "red-dwarf-jungle",
  observer: "jungle_world",
  bodies: [
    { id: "red_dwarf", mode: "barycenter",
      physical: { radiusKm: 240_000, gmKm3S2: STAR_GM, luminositySolar: 0.04, effectiveTempK: 3100 } },
    { id: "jungle_world", mode: "kepler", parentId: "red_dwarf",
      a: 0.18, e: 0.012, i: 0, node: 0, peri: 0, M0: 0,
      periodDays: deriveKeplerPeriodDays(0.18, STAR_GM), epoch: J2000,
      physical: { radiusKm: 6_900, gmKm3S2: PLANET_GM },
      spinOrientation: { obliquityDeg: 10, equinoxLonDeg: 0 } },
    { id: "crimson_moon", mode: "kepler", parentId: "jungle_world",
      aKm: 92_000, e: 0.004, i: 0.08, node: 0, peri: 0, M0: 162,
      periodDays: deriveKeplerPeriodDays(92_000 / AU_KM, PLANET_GM), epoch: J2000,
      referencePlane: "system",
      physical: { radiusKm: 1_550, gmKm3S2: 3_200, albedo: 0.14 } },
  ],
};
const world = {
  id: "jungle",
  observerBodyId: "jungle_world",
  ellipsoid: { equatorialRadiusKm: 6_900, flattening: 0.0032 },
  orientation: { mode: "authored_obliquity", obliquityDeg: 10, equinoxLonDeg: 180,
    epochJd: J2000, primeMeridianDeg: 0, rotationPeriodDays: 1 },
  timescale: "linear_t",
  atmosphere: { model: "exponential_erfcx", datumPressureHpa: 1180, datumTempK: 299,
    refractivityStp: 3.1e-4, scaleHeightKm: 7.4, zenithExtinctionMag: 0.24 },
  emitters: { suns: ["red_dwarf"], moons: ["crimson_moon"] },
};

const worldEngine = new Engine(embeddedData).withWorld(world, system);
const t = J2000 + 14.3, lat = 1.5, lon = 0;

const sky = sceneGeometry(worldEngine, t, lat, lon);   // current frame
const climate = skyClimate(worldEngine, lat, lon);     // full year at this location
const eclipses = when(worldEngine, inEclipse("red_dwarf", "crimson_moon", lat, lon), t, t + 30);

({
  valid: diagnoseSyntheticSystem(system).valid,
  sunAltitudeDeg: Number(sky.suns[0].altitudeApparentDeg.toFixed(2)),
  twilightStage: sky.multiBody.stage,
  eclipsesIn30Days: eclipses.length,
  yearlyLight: Number(climate.insolation.mean.toFixed(3)),
  lightLostToEclipses: Number(climate.eclipse.lossFraction.toFixed(3)),
});`;
