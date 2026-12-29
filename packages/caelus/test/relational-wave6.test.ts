/**
 * Wave 6 relational engine enhancements:
 * - Custom aspect tables (`aspects: QUERY_ASPECTS` -> semisextile 30°, quincunx 150°)
 *   in `transitAspects`, `synastryAspects`, and `compositeAspects`.
 * - Opt-in lunar node synastry (`includeNode: true`, true_node -> mean_node fallback,
 *   no double-counting, ordered pair preservation) and `bodies` filtering in `synastryAspects`.
 * - `synastryOverlays` emission for `chiron` and `true_node`.
 * - Full integration with `interpretationContext`, `hasSynastry`, `hasTransit`,
 *   `hasCompositeAspect`, and `interpret`.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay, mod } from "../src/core.js";
import {
  ASPECTS, BODIES, DEFAULT_ORBS, NOT_ASPECTABLE, Engine,
  type BodyId, type Chart, type ChartBody,
} from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { QUERY_ASPECTS } from "../src/query.js";
import { compositeLongitudes } from "../src/derived.js";
import {
  transitAspects, synastryAspects, synastryOverlays,
  compositeAspects, compositePlacements,
} from "../src/relational.js";
import { interpretationContext } from "../src/interpretation.js";
import {
  hasSynastry, hasTransit, hasCompositeAspect, interpret,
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

function setLon(chart: Chart, body: string, lon: number): void {
  const b = chart.bodies[body];
  if (!b) throw new Error(`missing body ${body}`);
  b.lon = mod(lon, 360);
}

function houseOf(lon: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    if (mod(lon - cusps[i], 360) < mod(cusps[(i + 1) % 12] - cusps[i], 360)) return i + 1;
  }
  return 12;
}

const jdA = julianDay(1990, 6, 10, 14, 30, 0);
const jdB = julianDay(1992, 3, 15, 8, 0, 0);
const chartA = eng.chartAt(jdA, 27.95, -82.46, "placidus");
const chartB = eng.chartAt(jdB, 40.71, -74.0, "placidus");
const transitJd = julianDay(2025, 6, 10, 12, 0, 0);

// ---------------------------------------------------------------------------
// 1. Zero-regression checks on default transitAspects, synastryAspects,
//    and compositeAspects
// ---------------------------------------------------------------------------
{
  // Default synastryAspects matches brute-force over aspectable BODIES + ASPECTS
  const defSyn = synastryAspects(chartA, chartB);
  const defSynExplicit = synastryAspects(chartA, chartB, 4, DEFAULT_ORBS, {});
  check(
    JSON.stringify(defSyn) === JSON.stringify(defSynExplicit),
    "synastryAspects: default call equals explicit empty opts",
  );
  const expectedSyn = new Set<string>();
  const aspectable = (BODIES as unknown as BodyId[]).filter(
    (b) => chartA.bodies[b] && chartB.bodies[b] && !NOT_ASPECTABLE.has(b),
  );
  check(aspectable.includes("chiron"), "default aspectable bodies includes chiron");
  for (const ba of aspectable) {
    for (const bb of aspectable) {
      const sep = Math.abs(mod(chartA.bodies[ba]!.lon - chartB.bodies[bb]!.lon + 180, 360) - 180);
      for (const [asp, angle] of Object.entries(ASPECTS)) {
        const limit = Math.min(4, DEFAULT_ORBS[asp] ?? 4);
        if (Math.abs(sep - angle) <= limit) expectedSyn.add(`${ba}~${bb}:${asp}`);
      }
    }
  }
  const gotSyn = new Set(defSyn.map((h) => `${h.a}~${h.b}:${h.aspect}`));
  check(
    gotSyn.size === expectedSyn.size && [...expectedSyn].every((k) => gotSyn.has(k)),
    "synastryAspects: default exact match with brute-force Ptolemaic set",
  );
  check(
    !defSyn.some((h) => h.a === "true_node" || h.b === "true_node" || h.a === "mean_node" || h.b === "mean_node"),
    "synastryAspects: default emits no node hits",
  );
  check(
    !defSyn.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"),
    "synastryAspects: default emits no minor aspects",
  );

  // Default transitAspects emits only Ptolemaic aspects
  const defTr = transitAspects(chartA, eng, transitJd);
  check(defTr.length > 0, "transitAspects: default produces hits");
  check(
    defTr.every((h) => h.aspect in ASPECTS),
    "transitAspects: default emits only Ptolemaic aspects",
  );

  // Default compositeAspects emits only Ptolemaic aspects
  const defComp = compositeAspects(eng, jdA, jdB);
  check(defComp.length > 0, "compositeAspects: default produces hits");
  check(
    defComp.every((h) => h.aspect in ASPECTS),
    "compositeAspects: default emits only Ptolemaic aspects",
  );
}

// ---------------------------------------------------------------------------
// 2. synastryAspects with includeNode: true (true_node vs planets, chiron,
//    true_node; ordered pairs; mean_node fallback; no doubling; bodies filter)
// ---------------------------------------------------------------------------
{
  // Real charts: includeNode is purely additive over default synastry
  const defSyn = synastryAspects(chartA, chartB, 4);
  const nodeSyn = synastryAspects(chartA, chartB, 4, DEFAULT_ORBS, { includeNode: true });
  const nonNodeFromNodeSyn = nodeSyn.filter(
    (h) => h.a !== "true_node" && h.b !== "true_node" && h.a !== "mean_node" && h.b !== "mean_node",
  );
  check(
    JSON.stringify(nonNodeFromNodeSyn) === JSON.stringify(defSyn),
    "synastryAspects(includeNode): non-node hits identical to default",
  );
  check(
    !nodeSyn.some((h) => h.a === "mean_node" || h.b === "mean_node"),
    "synastryAspects(includeNode): never emits mean_node when true_node exists",
  );

  // Controlled geometry covering every required node pair + ordered-pair asymmetry:
  // A.true_node = 10°; B.sun = 11° (conj 1°), B.chiron = 100° (square 0°), B.true_node = 130° (trine 0°)
  // A.sun = 200° (NOT conjunct B.true_node at 130°; sep=70° -> no major aspect)
  // A.chiron = 310° (opposite B.true_node at 130°, 0° orb)
  const synA = cloneChart(chartA);
  const synB = cloneChart(chartB);
  setLon(synA, "true_node", 10);
  setLon(synA, "mean_node", 10.5);
  setLon(synA, "sun", 200);
  setLon(synA, "chiron", 310);
  setLon(synB, "sun", 11);
  setLon(synB, "chiron", 100);
  setLon(synB, "true_node", 130);
  setLon(synB, "mean_node", 130.5);

  const hits = synastryAspects(synA, synB, 4, DEFAULT_ORBS, { includeNode: true });
  check(
    hits.some((h) => h.a === "true_node" && h.b === "sun" && h.aspect === "conjunction" && h.orb === 1),
    "synastryAspects(includeNode): A.true_node conjunct B.sun",
  );
  check(
    !hits.some((h) => h.a === "sun" && h.b === "true_node" && h.aspect === "conjunction"),
    "synastryAspects(includeNode): preserves ordered pairs (A.sun not conjunct B.true_node)",
  );
  check(
    hits.some((h) => h.a === "true_node" && h.b === "chiron" && h.aspect === "square" && h.orb === 0),
    "synastryAspects(includeNode): A.true_node square B.chiron",
  );
  check(
    hits.some((h) => h.a === "chiron" && h.b === "true_node" && h.aspect === "opposition" && h.orb === 0),
    "synastryAspects(includeNode): A.chiron opposite B.true_node",
  );
  check(
    hits.some((h) => h.a === "true_node" && h.b === "true_node" && h.aspect === "trine" && h.orb === 0),
    "synastryAspects(includeNode): A.true_node trine B.true_node",
  );
  check(
    !hits.some((h) => h.a === "mean_node" || h.b === "mean_node"),
    "synastryAspects(includeNode): no mean_node duplication when both nodes exist",
  );

  // Fallback to mean_node when true_node is absent on BOTH charts
  const meanOnlyA = cloneChart(synA);
  const meanOnlyB = cloneChart(synB);
  delete (meanOnlyA.bodies as Record<string, ChartBody | undefined>).true_node;
  delete (meanOnlyB.bodies as Record<string, ChartBody | undefined>).true_node;
  const meanHits = synastryAspects(meanOnlyA, meanOnlyB, 4, DEFAULT_ORBS, { includeNode: true });
  check(
    meanHits.some((h) => h.a === "mean_node" && h.b === "sun" && h.aspect === "conjunction" && h.orb === 0.5),
    "synastryAspects(includeNode): falls back to mean_node when true_node absent (node vs planet)",
  );
  check(
    meanHits.some((h) => h.a === "mean_node" && h.b === "mean_node" && h.aspect === "trine" && h.orb === 0),
    "synastryAspects(includeNode): falls back to mean_node (mean_node vs mean_node)",
  );
  check(
    !meanHits.some((h) => h.a === "true_node" || h.b === "true_node"),
    "synastryAspects(includeNode): no true_node when absent",
  );

  // Asymmetric node presence: chartA has true_node+mean_node, chartB has mean_node only
  const asymHits = synastryAspects(synA, meanOnlyB, 4, DEFAULT_ORBS, { includeNode: true });
  check(
    asymHits.some((h) => h.a === "true_node" && h.b === "mean_node" && h.aspect === "trine" && h.orb === 0.5),
    "synastryAspects(includeNode): asymmetric A.true_node vs B.mean_node",
  );
  check(
    !asymHits.some((h) => h.a === "mean_node") && !asymHits.some((h) => h.b === "true_node"),
    "synastryAspects(includeNode): per-chart node rule never doubles on either chart",
  );

  // opts.bodies filtering (with and without includeNode)
  const filteredNoNode = synastryAspects(synA, synB, 4, DEFAULT_ORBS, {
    bodies: ["sun", "chiron", "true_node"],
  });
  check(
    filteredNoNode.every((h) => (h.a === "sun" || h.a === "chiron") && (h.b === "sun" || h.b === "chiron")),
    "synastryAspects(bodies): excludes NOT_ASPECTABLE unless includeNode is true",
  );
  const filteredWithNode = synastryAspects(synA, synB, 4, DEFAULT_ORBS, {
    bodies: ["sun"], includeNode: true,
  });
  check(
    filteredWithNode.every((h) => (h.a === "sun" || h.a === "true_node") && (h.b === "sun" || h.b === "true_node")),
    "synastryAspects(bodies + includeNode): restricts to specified bodies + node",
  );
  check(
    filteredWithNode.some((h) => h.a === "true_node" && h.b === "sun" && h.aspect === "conjunction"),
    "synastryAspects(bodies + includeNode): emits node-to-specified-body hit",
  );
  check(
    filteredWithNode.some((h) => h.a === "true_node" && h.b === "true_node" && h.aspect === "trine"),
    "synastryAspects(bodies + includeNode): emits node-to-node hit",
  );
}

// ---------------------------------------------------------------------------
// 3. synastryOverlays already emits chiron and true_node overlays
// ---------------------------------------------------------------------------
{
  const overlays = synastryOverlays(chartA, chartB);
  const expAChiron = houseOf(chartA.bodies.chiron!.lon, chartB.cusps);
  const expBChiron = houseOf(chartB.bodies.chiron!.lon, chartA.cusps);
  const expANode = houseOf(chartA.bodies.true_node!.lon, chartB.cusps);
  const expBNode = houseOf(chartB.bodies.true_node!.lon, chartA.cusps);

  check(overlays.aInB.chiron === expAChiron, "synastryOverlays: aInB includes chiron");
  check(overlays.bInA.chiron === expBChiron, "synastryOverlays: bInA includes chiron");
  check(overlays.aInB.true_node === expANode, "synastryOverlays: aInB includes true_node");
  check(overlays.bInA.true_node === expBNode, "synastryOverlays: bInA includes true_node");

  const ctx = interpretationContext(chartA, { synastry: { overlays } });
  check(
    hasSynastry({ mode: "overlay", body: "chiron", partner: "a", house: expAChiron })(ctx).matched,
    "hasSynastry: matches A's chiron overlay",
  );
  check(
    hasSynastry({ mode: "overlay", body: "chiron", partner: "b", house: expBChiron })(ctx).matched,
    "hasSynastry: matches B's chiron overlay",
  );
  check(
    hasSynastry({ mode: "overlay", body: "true_node", partner: "a", house: expANode })(ctx).matched,
    "hasSynastry: matches A's true_node overlay",
  );
  check(
    hasSynastry({ mode: "overlay", body: "true_node", partner: "b", house: expBNode })(ctx).matched,
    "hasSynastry: matches B's true_node overlay",
  );
}

// ---------------------------------------------------------------------------
// 4. Minor aspects (QUERY_ASPECTS: semisextile 30°, quincunx 150°) in
//    transitAspects, synastryAspects, and compositeAspects
// ---------------------------------------------------------------------------
{
  // 4a. transitAspects with QUERY_ASPECTS
  // Find a real transitJd within 365 days that yields both semisextile and quincunx
  let trJdFound: number | null = null;
  for (let d = 0; d < 365; d += 3) {
    const jd = transitJd + d;
    const hits = transitAspects(chartA, eng, jd, { aspects: QUERY_ASPECTS });
    if (hits.some((h) => h.aspect === "semisextile") && hits.some((h) => h.aspect === "quincunx")) {
      trJdFound = jd;
      break;
    }
  }
  check(trJdFound !== null, "transitAspects(QUERY_ASPECTS): found real date with semisextile & quincunx");
  if (trJdFound !== null) {
    const trDef = transitAspects(chartA, eng, trJdFound);
    const trQ = transitAspects(chartA, eng, trJdFound, { aspects: QUERY_ASPECTS });
    const trSemi = trQ.filter((h) => h.aspect === "semisextile");
    const trQuin = trQ.filter((h) => h.aspect === "quincunx");

    check(!trDef.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"), "transitAspects(default): no minor aspects");
    check(trSemi.length > 0, "transitAspects(QUERY_ASPECTS): detects semisextile");
    check(trQuin.length > 0, "transitAspects(QUERY_ASPECTS): detects quincunx");

    // Verify exact geometry & default maxOrb=3 fallback for minor aspects
    for (const h of [...trSemi, ...trQuin]) {
      const tLon = eng.position(h.transit as BodyId, trJdFound, { zodiac: chartA.zodiac }).lon;
      const nLon = chartA.bodies[h.natal]!.lon;
      const sep = Math.abs(mod(tLon - nLon + 180, 360) - 180);
      const wantOrb = Math.round(Math.abs(sep - QUERY_ASPECTS[h.aspect]) * 100) / 100;
      const wantStr = Math.max(0, 1 - wantOrb / 3);
      check(
        Math.abs(h.orb - wantOrb) < 1e-9 && Math.abs(h.strength - wantStr) < 1e-9,
        `transitAspects(QUERY_ASPECTS): exact orb/strength for ${h.transit}~${h.natal}:${h.aspect}`,
      );
    }

    // Explicit tighter minor orb in opts.orbs overrides fallback
    const trTight = transitAspects(chartA, eng, trJdFound, {
      aspects: QUERY_ASPECTS,
      orbs: { ...DEFAULT_ORBS, semisextile: 0.5, quincunx: 0.5 },
    });
    check(
      trTight.filter((h) => h.aspect === "semisextile" || h.aspect === "quincunx").every((h) => h.orb <= 0.5),
      "transitAspects(QUERY_ASPECTS): explicit minor orbs respected",
    );
  }

  // 4b. synastryAspects with QUERY_ASPECTS (+ includeNode)
  const synMinA = cloneChart(chartA);
  const synMinB = cloneChart(chartB);
  // A.sun = 10°; B.moon = 41° (semisextile, orb 1°); B.mars = 161.5° (quincunx, orb 1.5°)
  // A.true_node = 20°; B.venus = 171° (quincunx, orb 1°)
  setLon(synMinA, "sun", 10);
  setLon(synMinA, "true_node", 20);
  setLon(synMinB, "moon", 41);
  setLon(synMinB, "mars", 161.5);
  setLon(synMinB, "venus", 171);

  const synDef = synastryAspects(synMinA, synMinB, 4, DEFAULT_ORBS, { includeNode: true });
  const synQ = synastryAspects(synMinA, synMinB, 4, DEFAULT_ORBS, {
    aspects: QUERY_ASPECTS, includeNode: true,
  });
  check(
    !synDef.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"),
    "synastryAspects(default): no minor aspects",
  );
  const semiHit = synQ.find((h) => h.a === "sun" && h.b === "moon" && h.aspect === "semisextile");
  const quinHit = synQ.find((h) => h.a === "sun" && h.b === "mars" && h.aspect === "quincunx");
  const nodeQuinHit = synQ.find((h) => h.a === "true_node" && h.b === "venus" && h.aspect === "quincunx");
  check(
    !!semiHit && semiHit.orb === 1 && Math.abs(semiHit.strength - (1 - 1 / 4)) < 1e-9,
    "synastryAspects(QUERY_ASPECTS): detects semisextile with maxOrb fallback",
  );
  check(
    !!quinHit && quinHit.orb === 1.5 && Math.abs(quinHit.strength - (1 - 1.5 / 4)) < 1e-9,
    "synastryAspects(QUERY_ASPECTS): detects quincunx with maxOrb fallback",
  );
  check(
    !!nodeQuinHit && nodeQuinHit.orb === 1,
    "synastryAspects(QUERY_ASPECTS + includeNode): detects true_node quincunx",
  );

  // Tighter minor orb in orbs parameter suppresses the 1.5° quincunx while keeping 1° semisextile
  const synTight = synastryAspects(
    synMinA, synMinB, 4, { ...DEFAULT_ORBS, semisextile: 1.2, quincunx: 1.2 },
    { aspects: QUERY_ASPECTS, includeNode: true },
  );
  check(
    synTight.some((h) => h.a === "sun" && h.b === "moon" && h.aspect === "semisextile")
    && !synTight.some((h) => h.a === "sun" && h.b === "mars" && h.aspect === "quincunx"),
    "synastryAspects(QUERY_ASPECTS): explicit minor orbs respected",
  );

  // 4c. compositeAspects with QUERY_ASPECTS
  // Find a real pair of JDs whose midpoint composite has both semisextile and quincunx within default 2° minor orb
  let compJdB: number | null = null;
  for (let d = 0; d < 400; d += 5) {
    const candidate = jdB + d;
    const hits = compositeAspects(eng, jdA, candidate, BODIES as unknown as BodyId[], { aspects: QUERY_ASPECTS });
    if (hits.some((h) => h.aspect === "semisextile") && hits.some((h) => h.aspect === "quincunx")) {
      compJdB = candidate;
      break;
    }
  }
  check(compJdB !== null, "compositeAspects(QUERY_ASPECTS): found real chart pair with semisextile & quincunx");
  if (compJdB !== null) {
    const bodySet = BODIES as unknown as BodyId[];
    const compDef = compositeAspects(eng, jdA, compJdB, bodySet);
    const compQ = compositeAspects(eng, jdA, compJdB, bodySet, { aspects: QUERY_ASPECTS });
    const compSemi = compQ.filter((h) => h.aspect === "semisextile");
    const compQuin = compQ.filter((h) => h.aspect === "quincunx");
    const compMajors = compQ.filter((h) => h.aspect in ASPECTS);

    check(
      !compDef.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"),
      "compositeAspects(default): no minor aspects",
    );
    check(
      JSON.stringify(compMajors) === JSON.stringify(compDef),
      "compositeAspects(QUERY_ASPECTS): major aspects identical to default",
    );
    check(compSemi.length > 0, "compositeAspects(QUERY_ASPECTS): detects semisextile");
    check(compQuin.length > 0, "compositeAspects(QUERY_ASPECTS): detects quincunx");

    // Verify 2° default minor-aspect orb & strength calculation from compositeLongitudes
    const lons = compositeLongitudes(eng, jdA, compJdB, bodySet, "tropical");
    for (const h of [...compSemi, ...compQuin]) {
      const sep = Math.abs(mod(lons[h.a] - lons[h.b] + 180, 360) - 180);
      const wantOrb = Math.round(Math.abs(sep - QUERY_ASPECTS[h.aspect]) * 100) / 100;
      const wantStr = Math.max(0, 1 - wantOrb / 2);
      check(
        h.orb <= 2 && Math.abs(h.orb - wantOrb) < 1e-9 && Math.abs(h.strength - wantStr) < 1e-9,
        `compositeAspects(QUERY_ASPECTS): 2° default minor orb/strength for ${h.a}~${h.b}:${h.aspect}`,
      );
    }

    // Explicit opts.orbs override for minor aspects (wider 4° vs tight 0.1°)
    const compWide = compositeAspects(eng, jdA, compJdB, bodySet, {
      aspects: QUERY_ASPECTS, orbs: { semisextile: 4, quincunx: 4 },
    });
    const compTight = compositeAspects(eng, jdA, compJdB, bodySet, {
      aspects: QUERY_ASPECTS, orbs: { semisextile: 0.1, quincunx: 0.1 },
    });
    check(
      compWide.filter((h) => h.aspect === "semisextile" || h.aspect === "quincunx").length
      >= compSemi.length + compQuin.length,
      "compositeAspects(QUERY_ASPECTS): wider explicit minor orbs include at least default hits",
    );
    check(
      compTight.filter((h) => h.aspect === "semisextile" || h.aspect === "quincunx").every((h) => h.orb <= 0.1),
      "compositeAspects(QUERY_ASPECTS): tighter explicit minor orbs respected",
    );
  }
}

// ---------------------------------------------------------------------------
// 5. Integration: interpretationContext + hasSynastry, hasTransit,
//    hasCompositeAspect, and interpret()
// ---------------------------------------------------------------------------
{
  const intA = cloneChart(chartA);
  const intB = cloneChart(chartB);
  setLon(intA, "sun", 10);
  setLon(intA, "true_node", 25);
  setLon(intB, "moon", 40.5);     // semisextile to A.sun
  setLon(intB, "mars", 160.5);    // quincunx to A.sun
  setLon(intB, "chiron", 25.5);   // conjunct A.true_node
  setLon(intB, "true_node", 145); // trine A.true_node

  // Find a real transitJd for intA and composite jdB with minor aspects
  let trJd: number = transitJd;
  for (let d = 0; d < 365; d += 3) {
    const hits = transitAspects(intA, eng, transitJd + d, { aspects: QUERY_ASPECTS });
    if (hits.some((h) => h.aspect === "semisextile") && hits.some((h) => h.aspect === "quincunx")) {
      trJd = transitJd + d;
      break;
    }
  }
  let cJdB: number = jdB;
  for (let d = 0; d < 400; d += 5) {
    const hits = compositeAspects(eng, jdA, jdB + d, BODIES as unknown as BodyId[], { aspects: QUERY_ASPECTS });
    if (hits.some((h) => h.aspect === "semisextile") && hits.some((h) => h.aspect === "quincunx")) {
      cJdB = jdB + d;
      break;
    }
  }

  const trHits = transitAspects(intA, eng, trJd, { aspects: QUERY_ASPECTS });
  const synHits = synastryAspects(intA, intB, 4, DEFAULT_ORBS, {
    aspects: QUERY_ASPECTS, includeNode: true,
  });
  const synOv = synastryOverlays(intA, intB);
  const compPl = compositePlacements(eng, jdA, cJdB);
  const compHits = compositeAspects(eng, jdA, cJdB, BODIES as unknown as BodyId[], {
    aspects: QUERY_ASPECTS,
  });

  const ctx = interpretationContext(intA, {
    transits: trHits,
    synastry: { aspects: synHits, overlays: synOv },
    composite: compPl,
    compositeAspects: compHits,
  });

  const ids = new Set(ctx.atoms.map((a) => a.id));
  check(ids.size === ctx.atoms.length, "integration: all atom IDs unique");

  // Transit selectors
  const trSemi = trHits.find((h) => h.aspect === "semisextile")!;
  const trQuin = trHits.find((h) => h.aspect === "quincunx")!;
  check(
    hasTransit({ transit: trSemi.transit, natal: trSemi.natal, aspect: "semisextile" })(ctx).matched,
    "integration: hasTransit matches semisextile atom",
  );
  check(
    hasTransit({ transit: trQuin.transit, natal: trQuin.natal, aspect: "quincunx" })(ctx).matched,
    "integration: hasTransit matches quincunx atom",
  );
  check(
    !hasTransit({ transit: trQuin.transit, natal: trQuin.natal, aspect: "conjunction" })(ctx).matched,
    "integration: hasTransit rejects wrong aspect",
  );

  // Synastry selectors (minor aspects + true_node + chiron + overlays)
  check(
    hasSynastry({ mode: "aspect", a: "sun", b: "moon", aspect: "semisextile" })(ctx).matched,
    "integration: hasSynastry matches semisextile",
  );
  check(
    hasSynastry({ mode: "aspect", a: "sun", b: "mars", aspect: "quincunx" })(ctx).matched,
    "integration: hasSynastry matches quincunx",
  );
  check(
    hasSynastry({ mode: "aspect", a: "true_node", b: "chiron", aspect: "conjunction" })(ctx).matched,
    "integration: hasSynastry matches true_node~chiron conjunction",
  );
  check(
    hasSynastry({ mode: "aspect", a: "true_node", b: "true_node", aspect: "trine" })(ctx).matched,
    "integration: hasSynastry matches true_node~true_node trine",
  );
  check(
    !hasSynastry({ mode: "aspect", a: "chiron", b: "true_node", aspect: "conjunction" })(ctx).matched,
    "integration: hasSynastry respects ordered a/b for node aspects",
  );
  check(
    hasSynastry({ mode: "overlay", body: "chiron", partner: "a", house: synOv.aInB.chiron })(ctx).matched
    && hasSynastry({ mode: "overlay", body: "true_node", partner: "b", house: synOv.bInA.true_node })(ctx).matched,
    "integration: hasSynastry matches chiron and true_node overlays",
  );

  // Composite aspect selectors (positional a/b and unordered between)
  const cSemi = compHits.find((h) => h.aspect === "semisextile")!;
  const cQuin = compHits.find((h) => h.aspect === "quincunx")!;
  check(
    hasCompositeAspect({ a: cSemi.a, b: cSemi.b, aspect: "semisextile" })(ctx).matched,
    "integration: hasCompositeAspect matches semisextile (a/b)",
  );
  check(
    hasCompositeAspect({ between: [cQuin.b, cQuin.a], aspect: "quincunx" })(ctx).matched,
    "integration: hasCompositeAspect matches quincunx (unordered between)",
  );
  check(
    !hasCompositeAspect({ a: cQuin.a, b: cQuin.b, aspect: "trine" })(ctx).matched,
    "integration: hasCompositeAspect rejects wrong aspect",
  );

  // End-to-end interpret() rule firing with provenance atom IDs
  const reading = interpret(ctx, [{
    id: "wave6-test",
    version: "0.1.0",
    rules: [
      { id: "tr-quin", when: hasTransit({ transit: trQuin.transit, natal: trQuin.natal, aspect: "quincunx" }), text: "transit quincunx" },
      { id: "syn-node", when: hasSynastry({ mode: "aspect", a: "true_node", b: "chiron", aspect: "conjunction" }), text: "node chiron" },
      { id: "syn-semi", when: hasSynastry({ mode: "aspect", a: "sun", b: "moon", aspect: "semisextile" }), text: "synastry semisextile" },
      { id: "comp-quin", when: hasCompositeAspect({ between: [cQuin.a, cQuin.b], aspect: "quincunx" }), text: "composite quincunx" },
      { id: "never", when: hasSynastry({ mode: "aspect", a: "mean_node", b: "sun" }), text: "should not fire" },
    ],
  }]);
  const fired = new Set(reading.entries.map((e) => e.rule));
  check(
    fired.has("tr-quin") && fired.has("syn-node") && fired.has("syn-semi") && fired.has("comp-quin") && !fired.has("never"),
    "integration: interpret() fires all Wave 6 rules and skips non-matching rule",
  );
  check(
    reading.entries.every((e) => e.atomIds.length > 0 && e.atomIds.every((id) => ids.has(id))),
    "integration: every fired entry cites valid atomIds",
  );
}

console.log(`\n${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
