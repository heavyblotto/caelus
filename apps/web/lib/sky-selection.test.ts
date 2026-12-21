/**
 * Sky pressures and sky-driven flora selection on the four /worlds presets.
 * Run by scripts/test-web-libs.mjs.
 */
import { skyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { WORLD_DEMO_PRESETS, buildWorldEngine, type WorldDemoPreset } from "./astrobotany-worlds";
import { skyPressuresOf, type SkyPressures } from "./sky-pressures";
import {
  PLANETS,
  grow,
  selectFlora,
  skyFitnessOf,
  worldOf,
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

const preset = (id: string): WorldDemoPreset => {
  const p = WORLD_DEMO_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`no preset ${id}`);
  return p;
};

function pressuresAt(p: WorldDemoPreset, lat: number): SkyPressures {
  const eng = buildWorldEngine(embeddedData, p);
  return skyPressuresOf(skyClimate(eng, lat, p.lon, { elevationM: p.elevationM, bins: 24, samplesPerDay: 12 }));
}

function select(p: WorldDemoPreset, P: SkyPressures): FloraSelection {
  const planet = { ...PLANETS[p.planetName], ...(P.starTempK ? { starTemperature: Math.round(P.starTempK) } : {}) };
  return selectFlora(worldOf(planet), P, p.defaultSeed, { species: 7 });
}

const mean = (s: FloraSelection, f: (g: FloraSelection["species"][number]) => number): number =>
  s.species.reduce((a, g) => a + f(g), 0) / s.species.length;

// ---- pressures say what each sky is known for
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

// ---- selection
const picks: Record<string, FloraSelection> = {
  jungle: select(jungle, P.jungle),
  ice: select(ice, P.ice),
  meadow: select(meadow, P.meadow),
  meadowEq: select(meadow, P.meadowEq),
  copper: select(copper, P.copper),
};
for (const [name, s] of Object.entries(picks)) {
  ok(`${name}: seven species`, s.species.length === 7, String(s.species.length));
  ok(`${name}: distinct species`, new Set(s.species.map((g) => `${g.family}:${g.seed}`)).size === 7);
  ok(`${name}: sky fit beats unselected draws`, s.selected.sky > s.baseline.sky, `${s.selected.sky} vs ${s.baseline.sky}`);
  ok(`${name}: planet fit is not traded away`, s.selected.planet >= s.baseline.planet, `${s.selected.planet} vs ${s.baseline.planet}`);
  ok(`${name}: best fitted first`, s.scores.every((x) => x.fitness > 0 && x.fitness <= 1));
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

// Same inputs, same flora.
const again = select(meadow, P.meadow);
ok("deterministic", JSON.stringify(again.species) === JSON.stringify(picks.meadow.species));

// Latitude changes what grows on the same planet: the high-latitude site, with its dark season,
// selects for storage and leaf shedding over the equatorial one.
const hardy = (s: FloraSelection): number => mean(s, (g) => (g.genes.fall ?? 0) + (g.genes.deep ?? 0));
ok("meadow 54N stores and sheds more than the equator", hardy(picks.meadow) > hardy(picks.meadowEq), `${hardy(picks.meadow)} vs ${hardy(picks.meadowEq)}`);
ok("latitude changes the species list", JSON.stringify(picks.meadow.species.map((g) => g.seed)) !== JSON.stringify(picks.meadowEq.species.map((g) => g.seed)));
// Dark nights under a dim red star select for the plant's own light more than a never-dark terminator does.
const glow = (s: FloraSelection): number => mean(s, (g) => g.genes.veins ?? 0);
ok("jungle glows more than the terminator", glow(picks.jungle) > glow(picks.copper), `${glow(picks.jungle)} vs ${glow(picks.copper)}`);

// The sky fitness itself moves the right way on a single genome.
const base = picks.meadow.species[0];
const shed = { ...base, genes: { ...base.genes, fall: 1, deep: 1 } };
const evergreen = { ...base, genes: { ...base.genes, fall: 0, deep: 0 } };
ok("seasonal sky prefers the shedder", skyFitnessOf(shed, P.meadow).score > skyFitnessOf(evergreen, P.meadow).score);
ok("flat sky prefers the evergreen", skyFitnessOf(evergreen, P.jungle).score > skyFitnessOf(shed, P.jungle).score);

console.log(`sky-selection: ${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
