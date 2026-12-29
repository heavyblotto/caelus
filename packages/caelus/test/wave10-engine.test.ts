/**
 * Wave 10 engine enhancements:
 * - `transitAspects` & `transitHouses` opt-in `includeNode: true` (default false =
 *   zero regression; emits transiting `true_node` or `mean_node` fallback,
 *   including node-to-node contacts and Tier A minor aspects via `QUERY_ASPECTS`).
 * - Asteroid natal aspects (`ceres`, `pallas`, `juno`, `vesta`) via
 *   `ChartOptions.bodies` + `interpretationContext` + `hasAspect`.
 * - `ContextOptions.includeLilithAspects` / `lilithAspects` / `lilithOrbs`
 *   (default off = zero regression; `mean_lilith` precedence over `true_lilith`,
 *   `true_lilith`-only fallback, custom minor aspects & orbs).
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay, mod } from "../src/core.js";
import {
  DEFAULT_ORBS, Engine,
  type BodyId, type Chart, type ChartBody,
} from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { QUERY_ASPECTS } from "../src/query.js";
import { transitAspects, transitHouses } from "../src/relational.js";
import {
  interpretationContext,
  type AspectAtom,
} from "../src/interpretation.js";
import {
  hasAspect, hasTransit, hasTransitHouse,
} from "../src/interpret.js";

const here = dirname(fileURLToPath(import.meta.url));
const data = loadNodeData(join(here, "../../data"), "embedded", "full");
const eng = new Engine(data);

let checks = 0;
let failures = 0;
function check(cond: boolean, msg: string): void {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}

function cloneChart(chart: Chart): Chart {
  const bodies: Record<string, ChartBody | undefined> = {};
  for (const [k, v] of Object.entries(chart.bodies)) {
    if (v) bodies[k] = { ...v, dignities: [...v.dignities] };
  }
  return {
    ...chart,
    bodies: bodies as Chart["bodies"],
    cusps: [...chart.cusps],
    angles: { ...chart.angles },
    unavailable: [...chart.unavailable],
    warnings: [...chart.warnings],
    aspects: chart.aspects.map((a) => ({ ...a })),
  };
}

const natalJd = julianDay(1990, 6, 10, 14, 30, 0);
const natal = eng.chartAt(natalJd, 27.95, -82.46, "whole_sign");

// ---------------------------------------------------------------------------
// 1. transitAspects & transitHouses: opt-in includeNode
// ---------------------------------------------------------------------------
{
  // Choose a transit instant near the nodal return (~18.61y later -> Jan 2009)
  const returnJd = natalJd + 6798.38;

  // Default (includeNode omitted): zero transiting node hits or houses
  const defAspects = transitAspects(natal, eng, returnJd, { maxOrb: 5 });
  const defHouses = transitHouses(natal, eng, returnJd);
  check(
    !defAspects.some((h) => h.transit === "true_node" || h.transit === "mean_node"),
    "transitAspects default: excludes transiting node",
  );
  check(
    !defHouses.some((h) => h.body === "true_node" || h.body === "mean_node"),
    "transitHouses default: excludes transiting node",
  );

  // includeNode: true -> emits transiting true_node aspects (incl. node-to-node return)
  const nodeAspects = transitAspects(natal, eng, returnJd, {
    maxOrb: 5, includeNode: true, aspects: QUERY_ASPECTS,
  });
  const nodeHouses = transitHouses(natal, eng, returnJd, { includeNode: true });

  const tNodeHits = nodeAspects.filter((h) => h.transit === "true_node");
  check(tNodeHits.length > 0, "transitAspects includeNode: emits transiting true_node hits");
  check(
    !nodeAspects.some((h) => h.transit === "mean_node"),
    "transitAspects includeNode: does not double up with mean_node when true_node present",
  );
  check(
    tNodeHits.some((h) => h.natal === "true_node" && h.aspect === "conjunction"),
    "transitAspects includeNode: emits transiting true_node conjunct natal true_node",
  );

  const tNodeHouse = nodeHouses.filter((h) => h.body === "true_node");
  check(tNodeHouse.length === 1, "transitHouses includeNode: emits exactly one true_node house");
  check(
    !nodeHouses.some((h) => h.body === "mean_node"),
    "transitHouses includeNode: no mean_node duplicate when true_node present",
  );

  // Projection + selectors fire cleanly for both transit and transitHouse
  const ctx = interpretationContext(natal, {
    transits: nodeAspects,
    transitHouses: nodeHouses,
  });
  check(
    hasTransit({ transit: "true_node", natal: "true_node", aspect: "conjunction" })(ctx).matched,
    "hasTransit matches transiting true_node conjunct natal true_node",
  );
  check(
    hasTransitHouse({ body: "true_node", house: tNodeHouse[0].house })(ctx).matched,
    "hasTransitHouse matches transiting true_node house",
  );

  // mean_node-only natal chart fallback: emits mean_node (both transit & natal)
  const meanOnly = cloneChart(natal);
  delete (meanOnly.bodies as Record<string, unknown>).true_node;
  const meanAspects = transitAspects(meanOnly, eng, returnJd, {
    maxOrb: 5, includeNode: true,
  });
  const meanHouses = transitHouses(meanOnly, eng, returnJd, { includeNode: true });
  check(
    meanAspects.some((h) => h.transit === "mean_node" && h.natal === "mean_node" && h.aspect === "conjunction"),
    "transitAspects includeNode(mean_node-only): emits mean_node conjunct mean_node",
  );
  check(
    !meanAspects.some((h) => h.transit === "true_node"),
    "transitAspects includeNode(mean_node-only): omits true_node",
  );
  check(
    meanHouses.filter((h) => h.body === "mean_node").length === 1,
    "transitHouses includeNode(mean_node-only): emits mean_node house",
  );

  // Tier A minor aspect firing on transiting true_node
  const syntheticNatal = cloneChart(natal);
  const tNodePos = eng.position("true_node", returnJd, { zodiac: "tropical" });
  syntheticNatal.bodies.sun.lon = mod(tNodePos.lon - 150, 360);
  syntheticNatal.bodies.moon.lon = mod(tNodePos.lon - 30, 360);
  const minorHits = transitAspects(syntheticNatal, eng, returnJd, {
    maxOrb: 2, includeNode: true, aspects: QUERY_ASPECTS,
  });
  check(
    minorHits.some((h) => h.transit === "true_node" && h.natal === "sun" && h.aspect === "quincunx"),
    "transitAspects includeNode + QUERY_ASPECTS: emits true_node quincunx natal sun",
  );
  check(
    minorHits.some((h) => h.transit === "true_node" && h.natal === "moon" && h.aspect === "semisextile"),
    "transitAspects includeNode + QUERY_ASPECTS: emits true_node semisextile natal moon",
  );
}

// ---------------------------------------------------------------------------
// 2. Asteroid natal aspects (ceres, pallas, juno, vesta) via ChartOptions.bodies
// ---------------------------------------------------------------------------
{
  const asteroids: BodyId[] = ["ceres", "pallas", "juno", "vesta"];
  const chartAst = eng.chartAt(natalJd, 27.95, -82.46, {
    houseSystem: "whole_sign",
    bodies: asteroids,
  });
  for (const a of asteroids) {
    check(!!chartAst.bodies[a], `ChartOptions.bodies computes ${a}`);
  }
  const astAspects = chartAst.aspects.filter(
    (asp) => asteroids.includes(asp.a as BodyId) || asteroids.includes(asp.b as BodyId),
  );
  check(astAspects.length > 0, "findAspects computes asteroid natal aspects automatically");

  const ctxAst = interpretationContext(chartAst);
  for (const asp of astAspects) {
    check(
      hasAspect({ between: [asp.a, asp.b], aspect: asp.aspect })(ctxAst).matched,
      `interpretationContext + hasAspect matches ${asp.a} ${asp.aspect} ${asp.b}`,
    );
  }
}

// ---------------------------------------------------------------------------
// 3. Black Moon Lilith natal aspects (opt-in includeLilithAspects / lilithAspects)
// ---------------------------------------------------------------------------
{
  const chartLil = eng.chartAt(natalJd, 27.95, -82.46, {
    houseSystem: "whole_sign",
    bodies: ["mean_lilith", "true_lilith"],
  });

  // Synthetic alignment: place Sun conjunct mean_lilith and Moon square mean_lilith
  // and Mars quincunx mean_lilith so every branch is tested deterministically.
  const syn = cloneChart(chartLil);
  const lilLon = syn.bodies.mean_lilith!.lon;
  syn.bodies.sun.lon = mod(lilLon + 0.5, 360);
  syn.bodies.moon.lon = mod(lilLon + 90.4, 360);
  syn.bodies.mars.lon = mod(lilLon + 150.3, 360);

  // Default (includeLilithAspects omitted): zero Lilith aspect atoms
  const ctxDefault = interpretationContext(syn);
  check(
    !ctxDefault.atoms.some(
      (a): a is AspectAtom => a.kind === "aspect"
        && (a.a.includes("lilith") || a.b.includes("lilith")),
    ),
    "includeLilithAspects default(false): omits Lilith aspects",
  );

  // includeLilithAspects: true -> emits mean_lilith majors, no true_lilith duplicate
  const ctxLil = interpretationContext(syn, { includeLilithAspects: true });
  const lilAtoms = ctxLil.atoms.filter(
    (a): a is AspectAtom => a.kind === "aspect"
      && (a.a.includes("lilith") || a.b.includes("lilith")),
  );
  check(
    lilAtoms.some((a) => a.bodies.includes("sun") && a.aspect === "conjunction"),
    "includeLilithAspects: emits mean_lilith conjunct sun",
  );
  check(
    lilAtoms.some((a) => a.bodies.includes("moon") && a.aspect === "square"),
    "includeLilithAspects: emits mean_lilith square moon",
  );
  check(
    !lilAtoms.some((a) => a.bodies.includes("true_lilith")),
    "includeLilithAspects: does not double up with true_lilith when mean_lilith present",
  );
  check(
    hasAspect({ between: ["sun", "mean_lilith"], aspect: "conjunction" })(ctxLil).matched,
    "hasAspect matches sun conjunct mean_lilith",
  );
  check(
    !hasAspect({ between: ["mars", "mean_lilith"], aspect: "quincunx" })(ctxLil).matched,
    "includeLilithAspects (default ASPECTS): excludes quincunx",
  );

  // lilithAspects: QUERY_ASPECTS implicitly enables Lilith aspects + minor orbs
  const ctxMinor = interpretationContext(syn, {
    lilithAspects: QUERY_ASPECTS,
    lilithOrbs: { ...DEFAULT_ORBS, quincunx: 2 },
  });
  check(
    hasAspect({ between: ["mars", "mean_lilith"], aspect: "quincunx" })(ctxMinor).matched,
    "lilithAspects + lilithOrbs: emits mean_lilith quincunx mars",
  );

  // true_lilith-only fallback
  const trueOnly = cloneChart(syn);
  delete (trueOnly.bodies as Record<string, unknown>).mean_lilith;
  const tlLon = trueOnly.bodies.true_lilith!.lon;
  trueOnly.bodies.venus.lon = mod(tlLon + 120.2, 360);
  const ctxTrue = interpretationContext(trueOnly, { includeLilithAspects: true });
  check(
    hasAspect({ between: ["venus", "true_lilith"], aspect: "trine" })(ctxTrue).matched,
    "includeLilithAspects(true_lilith-only): emits true_lilith trine venus",
  );
}

if (failures > 0) {
  console.error(`wave10-engine: ${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`wave10-engine: all ${checks} checks passed`);
