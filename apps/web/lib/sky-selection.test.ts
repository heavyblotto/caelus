/**
 * Sky pressures and sky-driven flora selection on the four /worlds presets.
 * Run by scripts/test-web-libs.mjs.
 *
 * What is proved here, in order: the pressure scales and their Earth references; that the sky
 * terms are standardised as the module says; balance (a term's share of the sky score's variance
 * is its squared pressure's share, nothing else); direction (every active pressure moves the
 * selected seven the way SKY_GENE_MAP declares, against unselected draws and against the same
 * selection with that pressure switched off); stability across seeds and under +/-20% on every
 * remaining constant; determinism; and that every selected genome grows.
 *
 * SKY_REF_SAROS=1 also recomputes the Earth eclipse reference over a full Saros (about a minute).
 */
import { EARTH_MOON_TIDE_S2, Engine, STANDARD_GM_KM3_S2, skyClimate, type SkyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { WORLD_DEMO_PRESETS, buildWorldEngine, type WorldDemoPreset } from "./astrobotany-worlds";
import { SKY_REFERENCES, skyPressuresOf, type SkyPressures, type SkyReferences } from "./sky-pressures";
import {
  PLANETS,
  REFERENCE,
  SELECTION,
  SKY_GENE_MAP,
  SKY_TERMS,
  SKY_WEIGHT,
  grow,
  referencePopulation,
  selectFlora,
  skyBalanceOf,
  skyFitnessOf,
  skyStatsOf,
  speciesOf,
  worldOf,
  type FloraGenome,
  type FloraSelection,
} from "../widget/sky-selection.mjs";

let checks = 0;
let failures = 0;
function ok(label: string, cond: boolean, detail = ""): void {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${label} ${detail}`);
  }
}
const near = (label: string, got: number, want: number, tol: number): void =>
  ok(label, Math.abs(got - want) <= tol, `${got} vs ${want} (tol ${tol})`);
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const sdev = (xs: number[]): number => {
  const m = avg(xs);
  return Math.sqrt(avg(xs.map((x) => (x - m) ** 2)));
};

const preset = (id: string): WorldDemoPreset => {
  const p = WORLD_DEMO_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`no preset ${id}`);
  return p;
};

const climates = new Map<string, SkyClimate>();
function climateAt(p: WorldDemoPreset, lat: number): SkyClimate {
  const key = `${p.id}@${lat}`;
  let c = climates.get(key);
  if (!c) {
    c = skyClimate(buildWorldEngine(embeddedData, p), lat, p.lon, { elevationM: p.elevationM, bins: 24, samplesPerDay: 12 });
    climates.set(key, c);
  }
  return c;
}
const pressuresAt = (p: WorldDemoPreset, lat: number, ref: SkyReferences = SKY_REFERENCES): SkyPressures =>
  skyPressuresOf(climateAt(p, lat), ref);

const worldFor = (p: WorldDemoPreset, P: SkyPressures): unknown =>
  worldOf({ ...PLANETS[p.planetName], ...(P.starTempK ? { starTemperature: Math.round(P.starTempK) } : {}) });

function select(p: WorldDemoPreset, P: SkyPressures, seed = p.defaultSeed, opts: Parameters<typeof selectFlora>[3] = {}): FloraSelection {
  return selectFlora(worldFor(p, P), P, seed, { species: 7, ...opts });
}

// ---------------------------------------------------------------- 1. pressure scales and Earth references
const earth = new Engine(embeddedData);
const EARTH_PINS: Record<string, [number, Partial<SkyPressures>]> = {
  "0N": [0, { light: 0.96, seasonality: 0.067, darkSeason: 0, alwaysLit: 0, lowSun: 0.081, darkNights: 0.839, eclipseClock: 0, tide: 0.091 }],
  "45N": [45, { light: 0.71, seasonality: 0.599, darkSeason: 0, alwaysLit: 0, lowSun: 0.32, darkNights: 0.88, eclipseClock: 0, tide: 0.091 }],
  "70N": [70, { light: 0.457, seasonality: 1, darkSeason: 0.139, alwaysLit: 0, lowSun: 0.574, darkNights: 0.895, eclipseClock: 0, tide: 0.091 }],
};
for (const [name, [lat, want]] of Object.entries(EARTH_PINS)) {
  const got = skyPressuresOf(skyClimate(earth, lat, 0)) as unknown as Record<string, number>;
  for (const [k, v] of Object.entries(want)) near(`Earth ${name} ${k}`, got[k], v as number, 0.002);
}
// The references are what they are said to be.
near("reference: untilted-equator insolation is 1/pi", SKY_REFERENCES.equatorInsolation, 1 / Math.PI, 1e-12);
near("reference: untilted-equator mean sine altitude is 2/pi", SKY_REFERENCES.equatorMeanSinAlt, 2 / Math.PI, 1e-12);
{
  const eq = skyClimate(earth, 0, 0, { bins: 12 });
  const full = eq.night.maxMoonlight ?? 0;
  near("reference: Earth full-Moon flux from the engine", full / SKY_REFERENCES.earthFullMoonFlux, 1, 0.005);
  // Closed-form references against the real Earth: its equator sits within 5% of the untilted one.
  near("Earth equator insolation against 1/pi", eq.insolation.mean / SKY_REFERENCES.equatorInsolation, 1, 0.05);
  const io = STANDARD_GM_KM3_S2.jupiter / 421_800 ** 3 / EARTH_MOON_TIDE_S2;
  near("reference: Io tide from the engine's constants", io / SKY_REFERENCES.ioTide, 1, 0.001);
}
if (process.env.SKY_REF_SAROS === "1") {
  const span = 6585.3211;
  const c = skyClimate(earth, 0, 0, { spanDays: span, bins: 240, samplesPerDay: 48, windowDays: span / 240 });
  near("reference: Earth eclipse lit-time share over one Saros", c.eclipse.litTimeFraction / SKY_REFERENCES.earthEclipseLitFraction, 1, 0.01);
}

// Pressures say what each sky is known for.
const jungle = preset("red-dwarf-eclipse");
const ice = preset("ice-moon-binary");
const meadow = preset("blue-star-seasons");
const copper = preset("copper-terminator");
const P = {
  jungle: pressuresAt(jungle, jungle.lat),
  ice: pressuresAt(ice, ice.lat),
  meadow: pressuresAt(meadow, meadow.lat),
  meadowEq: pressuresAt(meadow, 0),
  copper: pressuresAt(copper, copper.lat),
};
for (const [name, p] of Object.entries(P)) {
  for (const [k, v] of Object.entries(p)) {
    if (k === "starTempK") continue;
    ok(`${name}.${k} in 0..1`, typeof v === "number" && v >= 0 && v <= 1, String(v));
  }
}
ok("jungle: flat year", P.jungle.seasonality < 0.2, String(P.jungle.seasonality));
ok("jungle: eclipse clock", P.jungle.eclipseClock > 0.5, String(P.jungle.eclipseClock));
ok("jungle: red light", P.jungle.starTempK === 3100);
ok("ice moon: starved of light", P.ice.light < 0.5, String(P.ice.light));
ok("ice moon: giant-shine nights are not dark", P.ice.darkNights < 0.2, String(P.ice.darkNights));
ok("ice moon: strongest tide", P.ice.tide > P.jungle.tide && P.jungle.tide > P.meadow.tide);
ok("ice moon: blended star colour", (P.ice.starTempK ?? 0) > 3900 && (P.ice.starTempK ?? 0) < 5600);
ok("meadow: total seasonality", P.meadow.seasonality > 0.95 && P.meadow.darkSeason > 0.2);
ok("meadow equator: no dark season, milder swing", P.meadowEq.darkSeason === 0 && P.meadowEq.seasonality < P.meadow.seasonality);
ok("copper: never dark, low sun", P.copper.alwaysLit === 1 && P.copper.lowSun > 0.5 && P.copper.darkNights === 0);

// ---------------------------------------------------------------- 2. the gene map and the standardisation
const SITES: [string, WorldDemoPreset, SkyPressures][] = [
  ["jungle", jungle, P.jungle],
  ["ice", ice, P.ice],
  ["meadow", meadow, P.meadow],
  ["copper", copper, P.copper],
];
ok("every map row names a scored term and gives a reason", SKY_GENE_MAP.every((r) => SKY_TERMS.includes(r.pressure) && Math.abs(r.sign) === 1 && r.why.length > 20));
ok("every scored term has a row", SKY_TERMS.every((t) => SKY_GENE_MAP.some((r) => r.pressure === t)));

/** Every pressure fully on, for reading a genome's standardised terms (darkNights and alwaysLit both shown). */
const ALL_ON: SkyPressures = { light: 0, seasonality: 1, darkSeason: 1, alwaysLit: 1, lowSun: 1, darkNights: 1, eclipseClock: 1, tide: 1, starTempK: null };
const termsOf = (world: unknown, g: FloraGenome): Record<string, number> => skyFitnessOf(g, ALL_ON, { world }).breakdown;

for (const [name, p, Pw] of SITES) {
  const world = worldFor(p, Pw);
  const stats = skyStatsOf(world);
  // The module integrates the reference population exactly; a drawn one must agree with it.
  const pop = referencePopulation(world, 4000, "check");
  const terms = pop.map((g) => termsOf(world, g));
  SKY_TERMS.forEach((t, i) => {
    const carried = terms.map((b) => b[t]).filter((x) => x !== 0);
    near(`${name}: ${t} carriers share`, carried.length / pop.length, stats.carriers[i], 0.03);
    near(`${name}: ${t} has zero mean over its carriers`, avg(carried), 0, 0.08);
    near(`${name}: ${t} has unit spread over its carriers`, sdev(carried), 1, 0.06);
  });
  // The sky score sits on the planet score's scale: same mean, and no more spread than the planet's.
  const sky = pop.map((g) => skyFitnessOf(g, Pw, { world }));
  const bal = skyBalanceOf(world, Pw);
  near(`${name}: sky score mean is the planet score mean`, avg(sky.map((s) => s.score)), stats.planetMean, 0.004);
  near(`${name}: sky z spread is min(1, spread)`, sdev(sky.map((s) => s.z)), Math.min(1, bal.spread), 0.05);
  // The planet statistics do not depend on the sample that measured them.
  const big = skyStatsOf(world, { planetSample: 4000 });
  near(`${name}: planet mean, 400 against 4000 draws`, stats.planetMean, big.planetMean, 0.01);
  near(`${name}: planet spread, 400 against 4000 draws`, stats.planetSd / big.planetSd, 1, 0.12);

  // ---- 3. balance
  // (a) A term's share of the variance of the sky total is its squared pressure times the share of
  // species that can express it, over the sum of the same: the pressures set the balance and nothing
  // else does. Checked on the analytic covariance and on the drawn population.
  const fairDen = SKY_TERMS.reduce((s, t) => s + bal.pressure[t] ** 2 * bal.carriers[t], 0);
  const total = terms.map((b) => SKY_TERMS.reduce((s, t) => s + bal.pressure[t] * b[t], 0));
  const mTot = avg(total);
  const vTot = avg(total.map((x) => (x - mTot) ** 2));
  let shareSum = 0;
  for (const t of SKY_TERMS) {
    const fair = fairDen > 0 ? (bal.pressure[t] ** 2 * bal.carriers[t]) / fairDen : 0;
    near(`${name}: ${t} variance share equals its pressure's share`, bal.share[t], fair, 0.03);
    const x = terms.map((b) => bal.pressure[t] * b[t]);
    const mx = avg(x);
    const empirical = avg(x.map((v, i) => (v - mx) * (total[i] - mTot))) / vTot;
    near(`${name}: ${t} variance share, drawn population`, empirical, bal.share[t], 0.04);
    shareSum += bal.share[t];
  }
  near(`${name}: shares sum to 1`, shareSum, 1, 0.001);
  // At equal pressure no term outweighs another: four compatible terms at 1 (darkNights and alwaysLit
  // act on the same dial in opposite directions and never coexist), each within a third of the total.
  const equal = skyBalanceOf(world, { ...ALL_ON, alwaysLit: 0 });
  for (const t of SKY_TERMS) ok(`${name}: ${t} at equal pressure holds at most a third`, equal.share[t] <= 1 / 3, String(equal.share[t]));
}

// A pressure of 0 contributes nothing; the same change of dial counts for more under more pressure.
{
  const world = worldFor(meadow, P.meadow);
  const base = speciesOf(world, 4242);
  const shed = { ...base, genes: { ...base.genes, fall: 1 } };
  const evergreen = { ...base, genes: { ...base.genes, fall: 0 } };
  const gap = (Pw: SkyPressures): number => skyFitnessOf(shed, Pw, { world }).z - skyFitnessOf(evergreen, Pw, { world }).z;
  ok("seasonal sky prefers the shedder", gap(P.meadow) > 0.5, String(gap(P.meadow)));
  near("flat sky is indifferent to leaf fall", gap({ ...P.meadow, seasonality: 0 }), 0, 1e-9);
  ok("half the swing, less of a preference", gap({ ...P.meadow, seasonality: 0.5 }) < gap(P.meadow) && gap({ ...P.meadow, seasonality: 0.5 }) > 0);
  const lit = { ...base, genes: { ...base.genes, veins: 1 } };
  const unlit = { ...base, genes: { ...base.genes, veins: 0 } };
  const glowGap = (Pw: SkyPressures): number => skyFitnessOf(lit, Pw, { world }).z - skyFitnessOf(unlit, Pw, { world }).z;
  ok("dark nights reward lit veins, a sunless-night-free sky penalises them", glowGap(P.meadow) > 0 && glowGap({ ...P.meadow, darkNights: 0, alwaysLit: 1 }) < 0);
}

// ---------------------------------------------------------------- 4. selection: direction, stability
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** A pressure counts as active on a world at this value or more; below it the test asks only for the right sign. */
const ACTIVE = 0.2;
/** Least shift of the selected seven, in reference standard deviations of the term, per unit of pressure. */
const EFFECT_PER_PRESSURE = 0.4;
/** Largest standard deviation, across seeds, of the selected seven's mean sky fit or planet fit. */
const SEED_TOLERANCE = 0.03;
const off = (Pw: SkyPressures, term: string): SkyPressures => (term === "shade" ? { ...Pw, light: 1 } : { ...Pw, [term]: 0 });

const timings: number[] = [];
for (const [name, p, Pw] of [...SITES, ["meadowEq", meadow, P.meadowEq] as [string, WorldDemoPreset, SkyPressures]]) {
  const world = worldFor(p, Pw);
  const bal = skyBalanceOf(world, Pw);
  const runs = SEEDS.map((seed) => {
    const t0 = performance.now();
    const r = select(p, Pw, seed);
    timings.push(performance.now() - t0);
    return r;
  });
  const chosen = runs.flatMap((r) => r.species);
  const draws = Array.from({ length: 400 }, (_, i) => speciesOf(world, 880_000 + i));
  const selT = chosen.map((g) => termsOf(world, g));
  const drawT = draws.map((g) => termsOf(world, g));
  // (c) stable across seeds, and better than unselected draws on both scores.
  const sky = runs.map((r) => r.selected.sky);
  const planet = runs.map((r) => r.selected.planet);
  ok(`${name}: mean sky fit is stable across seeds`, sdev(sky) < SEED_TOLERANCE, String(sdev(sky)));
  ok(`${name}: mean planet fit is stable across seeds`, sdev(planet) < SEED_TOLERANCE, String(sdev(planet)));
  ok(`${name}: sky fit beats unselected draws`, avg(sky) > avg(runs.map((r) => r.baseline.sky)) + bal.planetSd * 0.5, `${avg(sky)} vs ${avg(runs.map((r) => r.baseline.sky))}`);
  ok(`${name}: planet fit is not traded away`, avg(planet) >= avg(runs.map((r) => r.baseline.planet)), `${avg(planet)} vs ${avg(runs.map((r) => r.baseline.planet))}`);
  console.log(
    `  ${name}: selected sky ${avg(sky).toFixed(3)} (sd ${sdev(sky).toFixed(3)}), planet ${avg(planet).toFixed(3)} (sd ${sdev(planet).toFixed(3)}); ` +
      `unselected sky ${avg(runs.map((r) => r.baseline.sky)).toFixed(3)}, planet ${avg(runs.map((r) => r.baseline.planet)).toFixed(3)}`,
  );
  // (b) every active pressure moves the seven in its declared direction, by an effect size that
  // grows with the pressure: against unselected draws, and against the same selection without it.
  for (const t of SKY_TERMS) {
    const pr = bal.pressure[t];
    if (pr < ACTIVE) continue;
    const on = avg(selT.map((b) => b[t]));
    const vsDraws = on - avg(drawT.map((b) => b[t]));
    const without = SEEDS.flatMap((seed) => select(p, off(Pw, t), seed).species).map((g) => termsOf(world, g)[t]);
    const vsOff = on - avg(without);
    ok(`${name}: ${t} (pressure ${pr}) moves selection against unselected draws`, vsDraws >= EFFECT_PER_PRESSURE * pr, vsDraws.toFixed(3));
    ok(`${name}: ${t} (pressure ${pr}) moves selection against the same run without it`, vsOff >= EFFECT_PER_PRESSURE * pr, vsOff.toFixed(3));
    console.log(`    ${t}: pressure ${pr.toFixed(3)}, share ${bal.share[t].toFixed(3)}, effect ${vsDraws.toFixed(2)} sd against draws, ${vsOff.toFixed(2)} sd against the run without it`);
  }
}
timings.sort((a, b) => a - b);
const median = timings[Math.floor(timings.length / 2)];
console.log(`  selectFlora: median ${median.toFixed(0)} ms, slowest ${timings[timings.length - 1].toFixed(0)} ms over ${timings.length} calls`);
ok("selectFlora stays under 150 ms (median)", median < 150, String(median));

// ---------------------------------------------------------------- 5. the default picks: shape, determinism, growth
const picks: Record<string, FloraSelection> = {
  jungle: select(jungle, P.jungle),
  ice: select(ice, P.ice),
  meadow: select(meadow, P.meadow),
  meadowEq: select(meadow, P.meadowEq),
  copper: select(copper, P.copper),
};
for (const p of [jungle, ice, meadow, copper]) for (const lat of [0, 35, 70]) picks[`${p.id}@${lat}N`] = select(p, pressuresAt(p, lat));
for (const [name, s] of Object.entries(picks)) {
  ok(`${name}: seven species`, s.species.length === 7, String(s.species.length));
  ok(`${name}: distinct species`, new Set(s.species.map((g) => `${g.family}:${g.seed}`)).size === 7);
  ok(`${name}: scores in range, best first`, s.scores.every((x, i) => x.fitness > 0 && x.fitness <= 1 && x.sky >= 0 && x.sky <= 1 && (i === 0 || x.fitness <= s.scores[i - 1].fitness)));
  ok(`${name}: result shape`, s.scores.length === 7 && typeof s.baseline.sky === "number" && typeof s.selected.planet === "number" && s.scores.every((x) => typeof x.breakdown === "object"));
  let grown = 0;
  for (const g of s.species) {
    try {
      const m = grow(g, { detail: 0.08 });
      if (m.triangles > 0 && Number.isFinite(m.height)) grown++;
    } catch (err) {
      console.error(`  ${name}: ${g.family} failed to grow: ${String(err).slice(0, 120)}`);
    }
  }
  ok(`${name}: every selected genome grows`, grown === 7, String(grown));
}
// (d) Same inputs, same flora.
ok("deterministic", JSON.stringify(select(meadow, P.meadow)) === JSON.stringify(picks.meadow));
ok("latitude changes the species list", JSON.stringify(picks.meadow.species.map((g) => g.seed)) !== JSON.stringify(picks.meadowEq.species.map((g) => g.seed)));

// ---------------------------------------------------------------- 6. contrasts, and every remaining constant at +/-20%
const hardy = (gs: FloraGenome[]): number => avg(gs.map((g) => (g.genes.fall ?? 0) + (g.genes.deep ?? 0)));
const glow = (gs: FloraGenome[]): number => avg(gs.map((g) => g.genes.veins ?? 0));
const CONTRAST_SEEDS = [1, 2, 3];
type Opts = NonNullable<Parameters<typeof selectFlora>[3]>;
function contrasts(label: string, opts: Opts = {}, ref: SkyReferences = SKY_REFERENCES, planetSample = REFERENCE.planetSample): void {
  const run = (p: WorldDemoPreset, lat: number): FloraGenome[] => {
    const Pw = pressuresAt(p, lat, ref);
    const world = worldFor(p, Pw);
    const stats = skyStatsOf(world, { planetSample });
    return CONTRAST_SEEDS.flatMap((seed) => selectFlora(world, Pw, seed, { species: 7, stats, ...opts }).species);
  };
  const north = hardy(run(meadow, meadow.lat));
  const equator = hardy(run(meadow, 0));
  ok(`${label}: meadow at 54N stores and sheds more than at the equator`, north > equator, `${north.toFixed(3)} vs ${equator.toFixed(3)}`);
  const j = glow(run(jungle, jungle.lat));
  const c = glow(run(copper, copper.lat));
  ok(`${label}: jungle glows more than the terminator`, j > c, `${j.toFixed(3)} vs ${c.toFixed(3)}`);
}
contrasts("as shipped");
ok("default seed: meadow 54N stores and sheds more than the equator", hardy(picks.meadow.species) > hardy(picks.meadowEq.species));
ok("default seed: jungle glows more than the terminator", glow(picks.jungle.species) > glow(picks.copper.species));
for (const f of [0.8, 1.2]) {
  for (const k of Object.keys(SELECTION)) contrasts(`${k} x${f}`, { settings: { [k]: SELECTION[k] * f } });
  contrasts(`SKY_WEIGHT x${f}`, { skyWeight: SKY_WEIGHT * f });
  contrasts(`REFERENCE.planetSample x${f}`, {}, SKY_REFERENCES, Math.round(REFERENCE.planetSample * f));
  for (const k of Object.keys(SKY_REFERENCES) as (keyof SkyReferences)[]) contrasts(`SKY_REFERENCES.${k} x${f}`, {}, { ...SKY_REFERENCES, [k]: SKY_REFERENCES[k] * f });
}

console.log(`sky-selection: ${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
