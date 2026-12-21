/**
 * Sky-driven flora selection for the /worlds showcase.
 *
 * AstrobotanyJS scores a species against its planet (gravity, star colour, heat,
 * cold, wind, moisture, minerals). This module adds the sky a Caelus world
 * delivers to one site (see apps/web/lib/sky-pressures.ts) as a second fitness,
 * then runs a short seeded selection so orbit and latitude change what grows.
 * Three-free, so it runs in Node tests and in the browser bundle.
 *
 * THE SCORING RULE. Each sky pressure acts on the dials named in SKY_GENE_MAP,
 * in the direction given there, and on nothing else. The reference population
 * of a planet is every species its families can produce, weighted as the planet
 * weights its families, with each mapped dial spread evenly over the range its
 * family can grow: the space the selection searches. Every dial is turned into
 * a z-score against that population, a pressure's term is the signed sum of its
 * dials' z-scores, and each term is rescaled to zero mean and unit standard
 * deviation over the species that can express it (a species whose family
 * carries none of a term's dials scores 0 on it, neither helped nor hurt). The
 * sky total is the sum of pressure times term: a pressure of 0 adds nothing and
 * a pressure of 1 adds one full standard deviation of its term. The total is
 * divided by its own standard deviation over the population when that exceeds
 * 1 (so a sky never spreads species further than the planet does, and a mild
 * sky spreads them less), then placed on the planet score's scale:
 * sky = planetMean + planetSd * total, with planetMean and planetSd measured on
 * seeded species of the same planet. The two scores are mixed SKY_WEIGHT to
 * 1 - SKY_WEIGHT. No per-gene or per-pressure weight exists in this file; the
 * numbers left are SKY_WEIGHT, REFERENCE and the search settings in SELECTION,
 * all of which the tests perturb.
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
export { PLANETS, grow, speciesOf, worldOf } from "../../../third_party/astrobotanyjs/src/index.js";

const clamp = (x, lo = 0, hi = 1) => (x < lo ? lo : x > hi ? hi : x);
const mix = (a, b, t) => a + (b - a) * t;

/** Weight of the sky against the planet's own fitness in the combined score. */
export const SKY_WEIGHT = 0.5;

/**
 * The whole mapping from sky to plant: one row per (pressure, dial). sign +1 rewards a high dial,
 * -1 a low one. Every reason cites what the dial does in the vendored AstrobotanyJS source.
 * `shade` is 1 - pressures.light; the other names are SkyPressures fields as they stand.
 * darkSeason, lowSun and tide are part of the sky record but no row acts on them: the dials they
 * could act on (deep roots, height, root reach) are either carried by too few families or fixed
 * by the layer quota, and selection under them showed no measurable shift, so they are not scored.
 */
export const SKY_GENE_MAP = [
  { pressure: "shade", dial: "tipSize", sign: 1, why: "Head radius is height * headSize * tipSize (grow.js, stock.heads): larger heads collect more of a thin light." },
  { pressure: "shade", dial: "tipCount", sign: 1, why: "The share of branch tips that carry a head (grow.js, stock.heads): more collectors." },
  { pressure: "shade", dial: "coverDensity", sign: 1, why: "Scales the number of cover pieces a plant grows (parts/*, kin/build.js density): more leaf area." },
  { pressure: "seasonality", dial: "fall", sign: 1, why: "Builds the falling-leaf pool (parts/lifestage.js addFallingLeaves): the plant sheds when the light drops." },
  { pressure: "seasonality", dial: "deep", sign: 1, why: "Grows a tap root, spread or bulb to a depth of 0.55 * height * deep (parts/roots.js deepRoots): a reserve for the lean part of the year." },
  { pressure: "darkNights", dial: "veins", sign: 1, why: "Strength of the emissive vein pattern (three/material.js, plant('veins')): the plant's own light, worth making when nights are dark." },
  { pressure: "alwaysLit", dial: "veins", sign: -1, why: "The same emissive veins (three/material.js) are never seen where the sun never sets." },
  { pressure: "eclipseClock", dial: "beat", sign: 1, why: "Heads contract once per tempo period (motion.js life(): beat * squeeze(t * tempo)): a kept rhythm." },
  { pressure: "eclipseClock", dial: "throb", sign: 1, why: "The whole body and its light knock once per tempo period (motion.js life() and signal()): a kept rhythm." },
];

/** The value each term's pressure takes, from SkyPressures. */
const PRESSURE_VALUE = {
  shade: (P) => 1 - P.light,
  seasonality: (P) => P.seasonality,
  darkNights: (P) => P.darkNights,
  alwaysLit: (P) => P.alwaysLit,
  eclipseClock: (P) => P.eclipseClock,
};
export const SKY_TERMS = Object.keys(PRESSURE_VALUE);
const DIALS = [...new Set(SKY_GENE_MAP.map((r) => r.dial))];
const TERM_ROWS = SKY_TERMS.map((t) => SKY_GENE_MAP.filter((r) => r.pressure === t).map((r) => [DIALS.indexOf(r.dial), r.sign]));

/** Species drawn to measure the planet score's mean and spread. Not a weight: the tests show the scores do not depend on it. */
export const REFERENCE = { planetSample: 400 };

/**
 * Search settings of the seeded selection. They decide how hard the search looks, not what a sky
 * rewards. nicheShare, familyNew, familyUsed, distanceWeight, apart, keep and tournament are the
 * values AstrobotanyJS's own evolvePlanet uses. The tests perturb every one by +/-20%.
 */
export const SELECTION = {
  population: 36,
  generations: 18,
  rate: 0.3,
  founderGenerations: 4,
  tournament: 3,
  keep: 0.4,
  crossChance: 0.3,
  dialsMin: 2,
  dialsMax: 5,
  heightStep: 0.4,
  nicheShare: 0.32,
  familyNew: 1.08,
  familyUsed: 0.82,
  distanceWeight: 0.22,
  apart: 0.08,
  layerTall: 3,
  layerLow: 0.8,
  quotaTall: 0.4,
  quotaMid: 0.3,
};

// Dials read by code every family shares (motion, material, life stage), so every family carries them.
const SHARED = new Set(["veins", "beat", "throb", "fall"]);

/**
 * Whether a dial does anything on a family, by AstrobotanyJS's own rules: temperament, light and
 * leaf fall act on every family; `deep` only where the family pins it (evolve.js planetClean zeroes
 * it elsewhere); stock shape dials on families grown by the stock build or that pin the dial
 * (evolve.js mutateForPlanet leaves them alone on families with their own build).
 */
function uses(family, dial) {
  if (SHARED.has(dial)) return true;
  if (dial === "deep") return !!family.genes.deep;
  return !family.build || !!family.genes[dial];
}

/** A dial's value on one genome. */
function dialValue(genome, family, dial) {
  return genome.genes?.[dial] ?? 0;
}

/** The range selection may move a dial in: what the family pins, else the dial's own full range. */
function dialRange(G, dial) {
  const d = G[dial];
  if (!d) return null;
  const lo = d.set ? d.min : d.low;
  const hi = d.set ? d.max : d.high;
  return hi > lo ? [lo, hi, d.default] : null;
}

const familyInfo = new Map();
function infoOf(familyId) {
  let info = familyInfo.get(familyId);
  if (!info) {
    const family = FAMILIES.get(familyId);
    const G = genesOf(family);
    const used = DIALS.map((d) => uses(family, d));
    const ranges = DIALS.map((d, i) => (used[i] ? dialRange(G, d) : null));
    info = { family, used, ranges };
    familyInfo.set(familyId, info);
  }
  return info;
}

/**
 * The reference population, drawn: `size` seeded species of the planet, each mapped dial its family
 * uses redrawn evenly over the range selection may move it in. The module itself does not sample it
 * (referenceStats integrates the same distribution exactly); the tests draw it to check that.
 */
export function referencePopulation(world, size = 2000, tag = "ref") {
  const rng = new Rng(`sky-${tag}:${world.planet.seed ?? 0}`);
  const out = [];
  for (let i = 0; i < size; i++) {
    const g = speciesOf(world, rng.int(1, 99999999));
    const { ranges } = infoOf(g.family);
    const genes = { ...g.genes };
    for (let k = 0; k < DIALS.length; k++) {
      const r = ranges[k];
      if (r) genes[DIALS[k]] = rng.range(r[0], r[1]);
    }
    out.push({ ...g, genes });
  }
  return out;
}

/** Mean and covariance of one family's dial values in the reference population: each dial even over its range, independently. */
function familyMoments(info) {
  const m = new Array(DIALS.length).fill(0);
  const cov = DIALS.map(() => new Array(DIALS.length).fill(0));
  for (let k = 0; k < DIALS.length; k++) {
    const r = info.ranges[k];
    if (!r) continue;
    m[k] = (r[0] + r[1]) / 2;
    cov[k][k] = (r[1] - r[0]) ** 2 / 12;
  }
  return { m, cov };
}

/**
 * Per-planet reference statistics. Dial and term statistics are exact over the reference population
 * (families weighted as the planet weights them); the planet score's mean and spread are measured
 * on REFERENCE.planetSample seeded species.
 */
function buildStats(world, planetSample) {
  const fams = [];
  let W = 0;
  for (const [id, w] of world.families) {
    if (!(w > 0) || !FAMILIES.has(id)) continue;
    const info = infoOf(id);
    fams.push({ info, w, ...familyMoments(info) });
    W += w;
  }
  const nD = DIALS.length;
  const nT = SKY_TERMS.length;
  // Each dial: mean and spread over the species whose family uses it.
  const dialMean = new Array(nD).fill(0);
  const dialSd = new Array(nD).fill(0);
  for (let k = 0; k < nD; k++) {
    let w = 0;
    let s1 = 0;
    let s2 = 0;
    for (const f of fams) {
      if (!f.info.used[k]) continue;
      w += f.w;
      s1 += f.w * f.m[k];
      s2 += f.w * (f.cov[k][k] + f.m[k] * f.m[k]);
    }
    if (w > 0) {
      dialMean[k] = s1 / w;
      dialSd[k] = Math.sqrt(Math.max(0, s2 / w - dialMean[k] * dialMean[k]));
    }
  }
  // Each family's raw terms: mean, and covariance between terms.
  for (const f of fams) {
    f.carries = TERM_ROWS.map((rows) => rows.some(([k]) => f.info.used[k] && dialSd[k] > 0));
    f.tm = TERM_ROWS.map((rows) => {
      let s = 0;
      for (const [k, sign] of rows) if (f.info.used[k] && dialSd[k] > 0) s += (sign * (f.m[k] - dialMean[k])) / dialSd[k];
      return s;
    });
    f.tc = TERM_ROWS.map((ra) =>
      TERM_ROWS.map((rb) => {
        let s = 0;
        for (const [k, sk] of ra) {
          if (!f.info.used[k] || !(dialSd[k] > 0)) continue;
          for (const [l, sl] of rb) if (f.info.used[l] && dialSd[l] > 0 && f.cov[k][l] !== 0) s += (sk * sl * f.cov[k][l]) / (dialSd[k] * dialSd[l]);
        }
        return s;
      }),
    );
  }
  // Each term: zero mean and unit spread over the species that can express it.
  const termMean = new Array(nT).fill(0);
  const termSd = new Array(nT).fill(0);
  const carriers = new Array(nT).fill(0);
  for (let t = 0; t < nT; t++) {
    let w = 0;
    let s1 = 0;
    let s2 = 0;
    for (const f of fams) {
      if (!f.carries[t]) continue;
      w += f.w;
      s1 += f.w * f.tm[t];
      s2 += f.w * (f.tc[t][t] + f.tm[t] * f.tm[t]);
    }
    if (w > 0) {
      termMean[t] = s1 / w;
      termSd[t] = Math.sqrt(Math.max(0, s2 / w - termMean[t] * termMean[t]));
      carriers[t] = W > 0 ? w / W : 0;
    }
  }
  // Covariance between standardised terms over the whole population (a term is 0 where it cannot be expressed).
  const cov = TERM_ROWS.map(() => new Array(nT).fill(0));
  for (let a = 0; a < nT; a++) {
    for (let b = 0; b < nT; b++) {
      if (!(termSd[a] > 0 && termSd[b] > 0)) continue;
      let s = 0;
      for (const f of fams) {
        if (f.carries[a] && f.carries[b]) s += f.w * (f.tc[a][b] + (f.tm[a] - termMean[a]) * (f.tm[b] - termMean[b]));
      }
      cov[a][b] = s / (W * termSd[a] * termSd[b]);
    }
  }
  const rng = new Rng(`sky-planet:${world.planet.seed ?? 0}`);
  const [planetMean, planetSd] = meanSd(Array.from({ length: planetSample }, () => fitnessOf(speciesOf(world, rng.int(1, 99999999)), world).score));
  return { dialMean, dialSd, termMean, termSd, carriers, cov, planetMean, planetSd };
}

const meanSd = (xs) => {
  let s = 0;
  for (const x of xs) s += x;
  const m = xs.length ? s / xs.length : 0;
  let v = 0;
  for (const x of xs) v += (x - m) * (x - m);
  return [m, xs.length > 1 ? Math.sqrt(v / (xs.length - 1)) : 0];
};

const statsCache = new Map();
/** Per-planet reference statistics, computed once per planet and kept (a few planets at most). */
export function skyStatsOf(world, { planetSample = REFERENCE.planetSample } = {}) {
  const key = `${JSON.stringify(world.planet)}|${planetSample}`;
  let s = statsCache.get(key);
  if (!s) {
    s = buildStats(world, planetSample);
    if (statsCache.size >= 12) statsCache.delete(statsCache.keys().next().value);
    statsCache.set(key, s);
  }
  return s;
}

/** Pressure value of every term on this planet, in SKY_TERMS order. A term no family can express is off. */
function pressureVector(stats, pressures) {
  return SKY_TERMS.map((t, i) => (stats.termSd[i] > 0 ? clamp(PRESSURE_VALUE[t](pressures)) : 0));
}

/** Standard deviation, over the reference population, of the pressure-weighted sum of terms. */
function spreadOf(stats, p) {
  let v = 0;
  for (let a = 0; a < p.length; a++) for (let b = 0; b < p.length; b++) v += p[a] * p[b] * stats.cov[a][b];
  return Math.sqrt(Math.max(0, v));
}

/** The standardised terms of one genome, in SKY_TERMS order. */
function termsOf(stats, genome) {
  const info = infoOf(genome.family);
  const z = DIALS.map((d, k) =>
    info.used[k] && stats.dialSd[k] > 0 ? (dialValue(genome, info.family, d) - stats.dialMean[k]) / stats.dialSd[k] : 0,
  );
  return TERM_ROWS.map((rows, t) => {
    if (!(stats.termSd[t] > 0)) return 0;
    let s = 0;
    let carries = false;
    for (const [k, sign] of rows) {
      if (!info.used[k] || !(stats.dialSd[k] > 0)) continue;
      carries = true;
      s += sign * z[k];
    }
    return carries ? (s - stats.termMean[t]) / stats.termSd[t] : 0;
  });
}

function scorer(world, pressures, stats = skyStatsOf(world)) {
  const p = pressureVector(stats, pressures);
  const spread = spreadOf(stats, p);
  const div = Math.max(1, spread);
  return (genome) => {
    const T = termsOf(stats, genome);
    let total = 0;
    for (let t = 0; t < p.length; t++) total += p[t] * T[t];
    const z = total / div;
    return { score: clamp(stats.planetMean + stats.planetSd * z), z, terms: T, p };
  };
}

/**
 * How well a genome suits a sky on its planet. pressures: SkyPressures; world: worldOf(planet).
 * Returns { score 0..1 on the planet score's scale, z (standard deviations above the planet's
 * reference population), breakdown: the genome's standardised term for every active pressure }.
 */
export function skyFitnessOf(genome, pressures, { world, stats } = {}) {
  if (!world) throw new Error("skyFitnessOf needs { world }: terms are standardised per planet");
  const r = scorer(world, pressures, stats)(genome);
  const breakdown = {};
  SKY_TERMS.forEach((t, i) => {
    if (r.p[i] > 0) breakdown[t] = +r.terms[i].toFixed(3);
  });
  return { score: +r.score.toFixed(4), z: +r.z.toFixed(4), breakdown };
}

/**
 * The balance of a sky on a planet: each term's pressure and its share of the variance of the sky
 * total over the reference population (covariance shares, which sum to 1), plus that total's spread.
 */
export function skyBalanceOf(world, pressures, opts = {}) {
  const stats = opts.stats ?? skyStatsOf(world, opts);
  const p = pressureVector(stats, pressures);
  const spread = spreadOf(stats, p);
  const out = { spread: +spread.toFixed(4), pressure: {}, share: {}, carriers: {}, planetMean: stats.planetMean, planetSd: stats.planetSd };
  SKY_TERMS.forEach((t, a) => {
    let cov = 0;
    for (let b = 0; b < p.length; b++) cov += p[a] * p[b] * stats.cov[a][b];
    out.pressure[t] = +p[a].toFixed(4);
    out.carriers[t] = +stats.carriers[a].toFixed(4);
    out.share[t] = spread > 0 ? +(cov / (spread * spread)).toFixed(4) : 0;
  });
  return out;
}

/**
 * One mutant of `parent`. A mapped dial moves only as far as the sky presses on it: its step is
 * the search rate times `press[dial]`, the largest pressure of any term acting on the dial, so a
 * dial no pressure acts on keeps the value AstrobotanyJS drew.
 */
function mutate(parent, rng, S, press) {
  const info = infoOf(parent.family);
  const family = info.family;
  const genes = { ...parent.genes };
  const movable = [];
  for (let k = 0; k < DIALS.length; k++) if (info.ranges[k] && press[k] > 0) movable.push(k);
  const count = movable.length ? rng.int(Math.round(S.dialsMin), Math.round(S.dialsMax)) : 0;
  for (let i = 0; i < count; i++) {
    const k = rng.pick(movable);
    const [lo, hi, dflt] = info.ranges[k];
    genes[DIALS[k]] = +clamp((genes[DIALS[k]] ?? dflt) + rng.gauss() * (hi - lo) * S.rate * press[k], lo, hi).toFixed(3);
  }
  const height = +clamp(
    parent.height * Math.exp(rng.gauss() * S.rate * S.heightStep),
    Math.max(0.15, family.height[0] * 0.35),
    Math.min(24, family.height[1] * 2.4),
  ).toFixed(2);
  return resolve({ ...parent, name: undefined, seed: rng.int(1, 9999999), genes, height });
}

/**
 * Choose `species` genomes for a world under a sky.
 * world: worldOf(planet). pressures: SkyPressures. Deterministic per (world seed, seed, pressures).
 * Returns { species: [genome], scores: [{ planet, sky, fitness, breakdown }], baseline, selected }
 * where baseline is the mean score of the same number of unselected draws.
 * opts.settings overrides entries of SELECTION and opts.skyWeight overrides SKY_WEIGHT (tests only).
 */
export function selectFlora(world, pressures, seed = 1, opts = {}) {
  const S = { ...SELECTION, ...(opts.settings ?? {}) };
  for (const k of ["population", "generations", "rate"]) if (opts[k] != null) S[k] = opts[k];
  const species = opts.species ?? 7;
  const skyWeight = opts.skyWeight ?? SKY_WEIGHT;
  const population = Math.max(4, Math.round(S.population));
  const generations = Math.max(0, Math.round(S.generations));
  const tournamentSize = Math.max(1, Math.round(S.tournament));

  const rng = new Rng(`sky-select:${world.planet.seed ?? 0}:${seed}:${JSON.stringify(pressures)}`);
  const stats = opts.stats ?? skyStatsOf(world);
  const skyOf = scorer(world, pressures, stats);
  const pv = pressureVector(stats, pressures);
  const press = DIALS.map((_, k) => Math.max(0, ...TERM_ROWS.map((rows, t) => (rows.some(([d]) => d === k) ? pv[t] : 0))));
  const evalOne = (g) => {
    const planet = fitnessOf(g, world).score;
    const sky = skyOf(g);
    return { genome: g, planet, sky: +sky.score.toFixed(4), terms: sky.terms, p: sky.p, fitness: mix(planet, sky.score, skyWeight) };
  };

  // Founders: species already fitted to the planet, so the sky selects among plants that can live there.
  // evolvePlanet leans towards the height its gravity favours, so plain draws are added: they bring the
  // understorey and ground layer a patch of vegetation needs.
  const fr = rng.fork("founders");
  const founders = [
    ...evolvePlanet(world, seed, {
      founders: population,
      generations: Math.max(0, Math.round(S.founderGenerations)),
      species: Math.max(species * 2, 14),
    }).species,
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
    return list.map((x) => ({ ...x, shared: x.fitness / (1 + Math.max(0, count.get(x.genome.family) - 1) * S.nicheShare) }));
  };

  for (let gen = 1; gen <= generations; gen++) {
    const r = rng.fork("gen:" + gen);
    const scored = share(pop).sort((a, b) => b.shared - a.shared);
    const tournament = () => {
      let best = scored[r.int(0, scored.length - 1)];
      for (let t = 1; t < tournamentSize; t++) {
        const c = scored[r.int(0, scored.length - 1)];
        if (c.shared > best.shared) best = c;
      }
      return best.genome;
    };
    const next = scored.slice(0, Math.max(2, Math.round(population * S.keep))).map(({ shared, ...x }) => x);
    while (next.length < population) {
      const a = tournament();
      const b = tournament();
      let child = a.family === b.family && a !== b && r.chance(S.crossChance) ? cross(a, b, r.int(1, 9999999)) : a;
      child = mutate(child, r, S, press);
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
  const layer = (x) => (x.genome.height >= S.layerTall ? 0 : x.genome.height >= S.layerLow ? 1 : 2);
  const quota = [Math.ceil(species * S.quotaTall), Math.round(species * S.quotaMid), 0];
  quota[2] = Math.max(0, species - quota[0] - quota[1]);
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
        const val = c.fitness * (used.has(c.genome.family) ? S.familyUsed : S.familyNew) * (1 - S.distanceWeight + S.distanceWeight * minDist);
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
  for (const L of [0, 1, 2]) take(Math.min(species, chosen.length + quota[L]), L, S.apart);
  for (const apart of [S.apart, S.apart / 2, 0]) take(species, -1, apart);
  chosen.sort((a, b) => b.fitness - a.fitness);

  // Baseline: what the same world grows when nothing selects on the sky.
  const br = new Rng(`sky-baseline:${world.planet.seed ?? 0}:${seed}`);
  const draws = Array.from({ length: Math.max(1, chosen.length) }, () => evalOne(speciesOf(world, br.int(1, 999999))));
  const mean = (list, key) => +(list.reduce((s, x) => s + x[key], 0) / Math.max(1, list.length)).toFixed(4);

  return {
    species: chosen.map((x) => x.genome),
    scores: chosen.map((x) => {
      const breakdown = {};
      SKY_TERMS.forEach((t, i) => {
        if (x.p[i] > 0) breakdown[t] = +x.terms[i].toFixed(3);
      });
      return { planet: x.planet, sky: x.sky, fitness: +x.fitness.toFixed(4), breakdown };
    }),
    baseline: { planet: mean(draws, "planet"), sky: mean(draws, "sky") },
    selected: { planet: mean(chosen, "planet"), sky: mean(chosen, "sky") },
  };
}
