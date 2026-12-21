import assert from "node:assert/strict";
import { J2000, worldTopocentricSeparationDeg } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import {
  WORLD_ALMANAC_PRESETS,
  buildAlmanacEngine,
  buildWorldAlmanacSeasonsPack,
  caelusSiteToPlanetoryLocalTuple,
  computeAlmanacSnapshot,
  diagnoseAlmanacPreset,
  eclToThreeTuple,
  evaluateAlmanacInstant,
  getWorldAlmanacPreset,
  threeToEclTuple,
  verifyLiveMoonAlignmentDeg,
} from "./planetory-almanac";

// 1. Coordinate-frame sign conventions (lon_renderer = -lonEast, det = +1)
{
  const v: [number, number, number] = [0.3, -0.7, 0.648];
  const back = threeToEclTuple(eclToThreeTuple(v));
  assert.ok(Math.abs(back[0] - v[0]) < 1e-12);
  assert.ok(Math.abs(back[1] - v[1]) < 1e-12);
  assert.ok(Math.abs(back[2] - v[2]) < 1e-12);

  // At (lat=0, lonEast=+90 deg), planet-local normal must point to -Z (west-positive convention)
  const east90 = caelusSiteToPlanetoryLocalTuple(0, 90);
  assert.ok(Math.abs(east90[0]) < 1e-12, `expected x=0 at 90E, got ${east90[0]}`);
  assert.ok(Math.abs(east90[1]) < 1e-12, `expected y=0 at 90E, got ${east90[1]}`);
  assert.ok(Math.abs(east90[2] - -1) < 1e-12, `expected z=-1 at 90E, got ${east90[2]}`);

  const northPole = caelusSiteToPlanetoryLocalTuple(90, 0);
  assert.ok(Math.abs(northPole[1] - 1) < 1e-12);
}

// 2. Every preset passes Caelus synthetic-system + world-frame diagnostics and has prograde moons
for (const preset of WORLD_ALMANAC_PRESETS) {
  const diag = diagnoseAlmanacPreset(preset);
  assert.equal(diag.valid, true, `${preset.id} diagnostics failed: ${diag.issues.join("; ")}`);
  assert.equal(diag.issues.length, 0, `${preset.id} has issues: ${diag.issues.join("; ")}`);
  assert.ok(preset.moons.length >= 1, `${preset.id} should have at least 1 moon`);
  assert.ok(
    preset.maxSecPerDayRelSpread < 1e-12,
    `${preset.id} secPerDay spread too large: ${preset.maxSecPerDayRelSpread}`,
  );
  for (const moon of preset.moons) {
    assert.equal(moon.retrograde, false, `${preset.id}:${moon.id} must be prograde`);
    assert.ok(moon.incDeg < 1e-5, `${preset.id}:${moon.id} expected ~0 deg ecliptic inclination, got ${moon.incDeg}`);
  }
}

// 3. Preset 1 (eclipse-triad): multi-moon solar eclipses across all 3 moons
{
  const preset = getWorldAlmanacPreset("eclipse-triad");
  const engine = buildAlmanacEngine(embeddedData, preset);
  const snap = computeAlmanacSnapshot(engine, preset, preset.defaultSite.lat, preset.defaultSite.lonEast);

  assert.equal(snap.almanac.days.length, preset.spanDays);
  assert.ok(snap.almanac.eclipses.length >= 6, `expected >= 6 eclipses, got ${snap.almanac.eclipses.length}`);
  const eclipseMoons = new Set(snap.almanac.eclipses.map((e) => e.moonId));
  assert.equal(eclipseMoons.size, 3, `expected all 3 moons to eclipse, got ${[...eclipseMoons].join(", ")}`);

  // Peak eclipse must match Caelus topocentric separation and show deep occultation
  const first = snap.almanac.eclipses[0];
  assert.ok(first.maxFraction > 0.95, `expected near-total eclipse, got ${first.maxFraction}`);
  const inst = evaluateAlmanacInstant(engine, preset, first.peakT, preset.defaultSite.lat, preset.defaultSite.lonEast);
  assert.ok(inst.eclipseFraction > 0.95, `instant eclipse fraction at peakT was ${inst.eclipseFraction}`);
  const [sepDeg] = worldTopocentricSeparationDeg(
    engine,
    preset.starId,
    first.moonId,
    first.peakT,
    preset.defaultSite.lat,
    preset.defaultSite.lonEast,
  );
  assert.ok(sepDeg < 2.0, `expected small eclipse separation at peak, got ${sepDeg}`);

  // Self-consistency check of live moon alignment verifier
  const sPlanet = engine.inertialState6(preset.planetId, J2000);
  const exactMoons = preset.moons.map((m) => {
    const s = engine.inertialState6(m.id, J2000);
    return [s[0] - sPlanet[0], s[1] - sPlanet[1], s[2] - sPlanet[2]] as const;
  });
  const alignErr = verifyLiveMoonAlignmentDeg(engine, preset, exactMoons);
  assert.ok(alignErr !== null && alignErr < 1e-6, `alignment error ${alignErr}`);
}

// 4. Preset 2 (extreme-seasons): 42 deg obliquity switches horizon regimes across latitude
{
  const preset = getWorldAlmanacPreset("extreme-seasons");
  const engine = buildAlmanacEngine(embeddedData, preset);

  const polarDay = computeAlmanacSnapshot(engine, preset, 54, 10);
  assert.equal(polarDay.almanac.days[0].suns[0].horizonRegime, "circumpolar_day");
  assert.ok(polarDay.climate.insolation.seasonality > 0.95);
  assert.ok(polarDay.climate.photoperiod.max >= 0.99);
  assert.ok(polarDay.climate.photoperiod.min <= 0.01);

  const equator = computeAlmanacSnapshot(engine, preset, 0, 10);
  assert.equal(equator.almanac.days[0].suns[0].horizonRegime, "diurnal_cycle");

  const polarNight = computeAlmanacSnapshot(engine, preset, -54, 10);
  assert.equal(polarNight.almanac.days[0].suns[0].horizonRegime, "circumpolar_night");
}

// 5. Preset 3 (tidal-archipelago): strong two-moon equilibrium tide interference
{
  const preset = getWorldAlmanacPreset("tidal-archipelago");
  const engine = buildAlmanacEngine(embeddedData, preset);
  const snap = computeAlmanacSnapshot(engine, preset, preset.defaultSite.lat, preset.defaultSite.lonEast);

  assert.equal(snap.tides.bodies.length, 3, "sun + 2 moons should contribute to tides");
  const highs = snap.tides.extrema.filter((e) => e.kind === "high").map((e) => e.relative);
  assert.ok(highs.length >= 6, `expected >= 6 high tides, got ${highs.length}`);
  const beatRatio = Math.max(...highs) / Math.max(1e-6, Math.min(...highs));
  assert.ok(beatRatio > 2.5, `expected strong spring/neap tidal beat (>2.5x), got ${beatRatio.toFixed(2)}x`);
  assert.ok(snap.tides.rangeM !== null && snap.tides.rangeM > 10);
}

// 6. Seasons & Stars Foundry export pack
{
  const preset = getWorldAlmanacPreset("eclipse-triad");
  const engine = buildAlmanacEngine(embeddedData, preset);
  const pack = buildWorldAlmanacSeasonsPack(preset, engine);
  assert.equal(pack.filename, "caelus-eclipse-triad-seasons-and-stars.json");
  assert.equal(pack.calendar.moons.length, 3);
  assert.ok(pack.summary.wholeYearDays > 300);
  assert.ok(pack.json.includes(`"label": "Aurelia (Caelus)"`));
}

console.log("planetory-almanac.test.ts: all checks passed");
