/**
 * Sky-driven flora selection for the /worlds showcase.
 *
 * AstrobotanyJS scores a species against its planet (gravity, star colour, heat,
 * cold, wind, moisture, minerals). This module adds the sky a Caelus world
 * actually delivers to one site (see apps/web/lib/sky-pressures.ts) as a second
 * fitness, then runs a short seeded selection so orbit and latitude change what
 * grows. Three-free, so it runs in Node tests and in the browser bundle.
 *
 * Uses the public AstrobotanyJS API only (MIT, Adam Sturrock); nothing in
 * third_party/ is modified.
 */
import {
  FAMILIES,
  cross,
  evolvePlanet,
  fitnessOf,
  genesOf,
  genomeDistance,
  resolve,
  speciesOf,
} from "../../../third_party/astrobotanyjs/src/index.js";
import { Rng } from "../../../third_party/astrobotanyjs/src/core/rng.js";

// Re-exported so typed callers (tests) reach the untyped vendored core through this module's declarations.
export { PLANETS, grow, worldOf } from "../../../third_party/astrobotanyjs/src/index.js";

const clamp = (x, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
const mix = (a, b, t) => a + (b - a) * t;
const norm = (x, lo, hi) => clamp((x - lo) / (hi - lo));

const ANCHOR = { buttress: 1, sprawl: 1, stilts: 1, web: 0.65, loops: 0.65 };
/** Dials the sky can select on. Only those a family carries are ever touched. */
const SKY_GENES = [
  "tipSize", "tipCount", "spread", "coverDensity", "girth", "lean",
  "veins", "run", "ring", "spark", "dots",
  "tempo", "beat", "throb", "breath",
  "deep", "rootReach", "fall",
];

/** Weight of the sky against the planet's own fitness in the combined score. */
export const SKY_WEIGHT = 0.5;

/**
 * How well a genome suits a sky. pressures: SkyPressures. Returns
 * { score 0..1, breakdown } with one entry per pressure that applies.
 */
export function skyFitnessOf(genome, pressures, { water = false } = {}) {
  const g = genome.genes ?? {};
  const P = pressures;
  const headBroad = 0.45 * norm(g.tipSize ?? 1, 0.4, 1.8) + 0.25 * clamp(g.tipCount ?? 0.8) + 0.3 * clamp(g.spread ?? 0.5);
  const cover = norm(g.coverDensity ?? 1, 0, 1.8);
  const glow = clamp(((g.veins ?? 0) * 1.1 + (g.run ?? 0) * 0.6 + (g.ring ?? 0) * 0.6 + (g.spark ?? 0) * 0.5 + (g.dots ?? 0) * 0.5) / 2.2);
  const girth = norm(g.girth ?? 0.05, 0.01, 0.13);
  const rooted = ANCHOR[genome.roots] ?? 0.25;
  const storage = 0.4 * girth + 0.35 * clamp(g.deep ?? 0) + 0.25 * rooted;
  const shed = clamp(g.fall ?? 0);
  const slow = 1 - norm(g.tempo ?? 0.3, 0.15, 0.9);
  const pulse = clamp((g.beat ?? 0) * 0.4 + (g.throb ?? 0) * 0.4 + (g.breath ?? 0) * 0.3 + (g.spark ?? 0) * 0.3 + (g.ring ?? 0) * 0.2);
  const tall = norm(genome.height ?? 2, 0.5, 6);

  // Light budget: a starved site wants broad collectors and dense cover; a rich one wants moderate crowns.
  const light = mix(1 - 0.6 * Math.abs(headBroad - 0.4), 0.55 * headBroad + 0.45 * cover, 1 - P.light);
  // Seasons: a flat year keeps its leaves; a swinging one stores, sheds and slows down.
  const season = mix(0.6 * cover + 0.4 * (1 - shed), 0.45 * storage + 0.3 * shed + 0.25 * slow, P.seasonality);

  const terms = [
    ["light", 0.4 + Math.abs(P.light - 0.6) * 2, light],
    ["season", 0.3 + P.seasonality * 2 + P.darkSeason * 2, season],
    ["night", P.darkNights * 2.2, glow],
    ["alwaysLit", P.alwaysLit * 1.2, 1 - glow],
    ["clock", P.eclipseClock * 1.6, pulse],
    ["tide", P.tide * (water ? 1.6 : 0.5), 0.6 * rooted + 0.4 * girth],
    ["lowSun", P.lowSun * 1.8, 0.5 * clamp(g.lean ?? 0.2) + 0.5 * tall],
  ];
  let num = 0;
  let den = 0;
  const breakdown = {};
  for (const [key, weight, value] of terms) {
    if (!(weight > 0)) continue;
    num += weight * value;
    den += weight;
    breakdown[key] = +clamp(value).toFixed(3);
  }
  return { score: +clamp(den > 0 ? num / den : 0.5).toFixed(4), breakdown };
}

function scoreOf(genome, world, pressures) {
  const planet = fitnessOf(genome, world).score;
  const sky = skyFitnessOf(genome, pressures, { water: world.water }).score;
  return { genome, planet, sky, fitness: mix(planet, sky, SKY_WEIGHT) };
}

/** One mutant of `parent`: a few sky dials nudged inside what its family can grow. */
function mutate(parent, rng, rate) {
  const family = FAMILIES.get(parent.family);
  const G = genesOf(family);
  const genes = { ...parent.genes };
  const count = rng.int(2, 5);
  for (let i = 0; i < count; i++) {
    const k = rng.pick(SKY_GENES);
    const d = G[k];
    if (!d) continue;
    const lo = d.set ? d.min : d.low;
    const hi = d.set ? d.max : d.high;
    if (!(hi > lo)) continue;
    genes[k] = +clamp((genes[k] ?? d.default) + rng.gauss() * (hi - lo) * rate, lo, hi).toFixed(3);
  }
  const patch = {};
  if (rng.chance(0.15) && family.roots && typeof family.roots === "object" && Object.keys(family.roots).length > 1) {
    patch.roots = rng.weighted(family.roots);
  }
  const height = +clamp(
    parent.height * Math.exp(rng.gauss() * rate * 0.4),
    Math.max(0.15, family.height[0] * 0.35),
    Math.min(24, family.height[1] * 2.4),
  ).toFixed(2);
  return resolve({ ...parent, ...patch, name: undefined, seed: rng.int(1, 9999999), genes, height });
}

/**
 * Choose `species` genomes for a world under a sky.
 * world: worldOf(planet). pressures: SkyPressures. Deterministic per (world seed, seed, pressures).
 * Returns { species: [genome], scores: [{ planet, sky, fitness, breakdown }], baseline: { planet, sky } }
 * where baseline is the mean score of the same number of unselected draws.
 */
export function selectFlora(world, pressures, seed = 1, { species = 7, population = 36, generations = 18, rate = 0.3 } = {}) {
  const rng = new Rng(`sky-select:${world.planet.seed ?? 0}:${seed}:${JSON.stringify(pressures)}`);
  const evalOne = (g) => scoreOf(g, world, pressures);

  // Founders: species already fitted to the planet, so the sky selects among plants that can live there.
  // evolvePlanet leans towards the height its gravity favours, so plain draws are added: they bring the
  // understorey and ground layer a patch of vegetation needs.
  const fr = rng.fork("founders");
  const founders = [
    ...evolvePlanet(world, seed, { founders: population, generations: 4, species: Math.max(species * 2, 14) }).species,
    ...Array.from({ length: population }, () => speciesOf(world, fr.int(1, 999999))),
  ];
  let pop = founders.map(evalOne);
  // Best of each family seen so far, so one winning family cannot crowd the rest out of the final pick.
  const bestByFamily = new Map();
  const remember = (list) => {
    for (const x of list) {
      const prev = bestByFamily.get(x.genome.family);
      if (!prev || x.fitness > prev.fitness) bestByFamily.set(x.genome.family, x);
    }
  };
  remember(pop);
  // Niche sharing: a family's members split its fitness, as in AstrobotanyJS's own evolvePlanet.
  const share = (list) => {
    const count = new Map();
    for (const x of list) count.set(x.genome.family, (count.get(x.genome.family) ?? 0) + 1);
    return list.map((x) => ({ ...x, shared: x.fitness / (1 + Math.max(0, count.get(x.genome.family) - 1) * 0.32) }));
  };

  for (let gen = 1; gen <= generations; gen++) {
    const r = rng.fork("gen:" + gen);
    const scored = share(pop).sort((a, b) => b.shared - a.shared);
    const tournament = () => {
      let best = scored[r.int(0, scored.length - 1)];
      for (let t = 0; t < 2; t++) {
        const c = scored[r.int(0, scored.length - 1)];
        if (c.shared > best.shared) best = c;
      }
      return best.genome;
    };
    const next = scored.slice(0, Math.max(2, Math.round(population * 0.4))).map(({ shared, ...x }) => x);
    while (next.length < population) {
      const a = tournament();
      const b = tournament();
      let child = a.family === b.family && a !== b && r.chance(0.3) ? cross(a, b, r.int(1, 9999999)) : a;
      child = mutate(child, r, rate);
      next.push(evalOne(child));
    }
    pop = next;
    remember(pop);
  }

  // Pick distinct species: fitness first, with a bonus for a family not yet chosen. Each layer of the patch
  // (tall, middle, low) gets its share of the list first, so the sky selects within a layer and never
  // trades the ground cover away for one more tree. If the pool is too alike to fill the list, the
  // distance it asks for relaxes rather than leaving the ground bare.
  const pool = [...new Set([...pop, ...bestByFamily.values()])].sort((a, b) => b.fitness - a.fitness);
  const layer = (x) => (x.genome.height >= 3 ? 0 : x.genome.height >= 0.8 ? 1 : 2);
  const quota = [Math.ceil(species * 0.4), Math.round(species * 0.3), Math.round(species * 0.3)];
  const chosen = [];
  const used = new Set();
  const take = (limit, only, apart) => {
    while (chosen.length < limit && pool.length) {
      let bestIdx = -1;
      let bestVal = -1;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i];
        if (only >= 0 && layer(c) !== only) continue;
        let minDist = 1;
        for (const q of chosen) minDist = Math.min(minDist, genomeDistance(c.genome, q.genome));
        if (chosen.length && minDist < apart) continue;
        const val = c.fitness * (used.has(c.genome.family) ? 0.82 : 1.08) * (0.78 + 0.22 * minDist);
        if (val > bestVal) {
          bestVal = val;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      const [picked] = pool.splice(bestIdx, 1);
      chosen.push(picked);
      used.add(picked.genome.family);
    }
  };
  for (const L of [0, 1, 2]) take(Math.min(species, chosen.length + quota[L]), L, 0.08);
  for (const apart of [0.08, 0.03, 0]) take(species, -1, apart);
  chosen.sort((a, b) => b.fitness - a.fitness);

  // Baseline: what the same world grows when nothing selects on the sky.
  const br = new Rng(`sky-baseline:${world.planet.seed ?? 0}:${seed}`);
  const draws = Array.from({ length: Math.max(1, chosen.length) }, () => evalOne(speciesOf(world, br.int(1, 999999))));
  const mean = (list, key) => +(list.reduce((s, x) => s + x[key], 0) / Math.max(1, list.length)).toFixed(4);

  return {
    species: chosen.map((x) => x.genome),
    scores: chosen.map((x) => ({
      planet: x.planet,
      sky: x.sky,
      fitness: +x.fitness.toFixed(4),
      breakdown: skyFitnessOf(x.genome, pressures, { water: world.water }).breakdown,
    })),
    baseline: { planet: mean(draws, "planet"), sky: mean(draws, "sky") },
    selected: { planet: mean(chosen, "planet"), sky: mean(chosen, "sky") },
  };
}
