/**
 * Wave 7 projection enhancements:
 * - `ContextOptions.includeSouthNode`: derived `placement:south_node` atom 180°
 *   opposite true_node (or mean_node fallback), exact cusp house, duplicate guard.
 * - Extra natal bodies (`mean_lilith`, `true_lilith`, `ceres`, `pallas`, `juno`,
 *   `vesta`) placement atom emission and `hasPlacement` matching.
 * - `ContextOptions.nodeAspects` & `ContextOptions.nodeOrbs` alongside
 *   `Engine.chart(..., { aspects: QUERY_ASPECTS, orbs })` for minor natal aspects
 *   (`semisextile`, `quincunx`) on both planet pairs and node pairs.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay, mod } from "../src/core.js";
import {
  BODIES, DEFAULT_ORBS, SIGNS, Engine,
  type BodyId, type Chart, type ChartBody,
} from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { QUERY_ASPECTS } from "../src/query.js";
import {
  DEFAULT_SALIENCE, interpretationContext,
  type AspectAtom, type PlacementAtom,
} from "../src/interpretation.js";
import { hasAspect, hasPlacement, interpret } from "../src/interpret.js";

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

function houseOf(lon: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    if (mod(lon - cusps[i], 360) < mod(cusps[(i + 1) % 12] - cusps[i], 360)) return i + 1;
  }
  return 12;
}

const natalJd = julianDay(1990, 6, 10, 14, 30, 0);
const placidus = eng.chartAt(natalJd, 27.95, -82.46, "placidus");
const wholeSign = eng.chartAt(natalJd, 27.95, -82.46, "whole_sign");

// ---------------------------------------------------------------------------
// 1. includeSouthNode: default off (zero regression), opt-in on (Placidus +
//    Whole Sign), mean_node fallback, duplicate suppression when already present
// ---------------------------------------------------------------------------
{
  // Default: omitted
  const ctxDefault = interpretationContext(placidus);
  check(
    !ctxDefault.atoms.some((a) => a.id === "placement:south_node"),
    "includeSouthNode default(false): omits placement:south_node",
  );
  check(
    !hasPlacement({ body: "south_node" })(ctxDefault).matched,
    "includeSouthNode default(false): hasPlacement(south_node) does not match",
  );

  // Opt-in on Placidus
  const ctxPlac = interpretationContext(placidus, { includeSouthNode: true });
  const snPlac = ctxPlac.atoms.find(
    (a): a is PlacementAtom => a.id === "placement:south_node",
  );
  const nnPlac = placidus.bodies.true_node!;
  const wantLon = mod(nnPlac.lon + 180, 360);
  const wantSign = SIGNS[Math.floor(wantLon / 30)];
  const wantSignDeg = mod(wantLon, 30);
  const wantHouse = houseOf(wantLon, placidus.cusps);
  const wantSalience = DEFAULT_SALIENCE.base
    + ([1, 4, 7, 10].includes(wantHouse) ? DEFAULT_SALIENCE.angular : 0);

  check(!!snPlac, "includeSouthNode(placidus): emits placement:south_node");
  if (snPlac) {
    check(snPlac.body === "south_node", "south_node body field");
    check(snPlac.sign === wantSign, `south_node exact opposite sign (${snPlac.sign} === ${wantSign})`);
    check(Math.abs(snPlac.signDeg - wantSignDeg) < 1e-12, "south_node exact signDeg");
    check(snPlac.house === wantHouse, `south_node exact Placidus cusp house (${snPlac.house} === ${wantHouse})`);
    check(snPlac.retrograde === nnPlac.retrograde, "south_node retrograde matches north node");
    check(snPlac.dignities.length === 0, "south_node dignities empty");
    check(snPlac.salience === wantSalience, "south_node salience exact");
  }
  check(
    hasPlacement({ body: "south_node", sign: wantSign, house: wantHouse })(ctxPlac).matched,
    "hasPlacement matches south_node sign & Placidus house",
  );
  check(
    !hasPlacement({ body: "south_node", sign: nnPlac.sign })(ctxPlac).matched,
    "hasPlacement rejects north node's sign for south_node",
  );

  // Opt-in on Whole Sign: house equals (node.house + 5) % 12 + 1
  const ctxWs = interpretationContext(wholeSign, { includeSouthNode: true });
  const snWs = ctxWs.atoms.find(
    (a): a is PlacementAtom => a.id === "placement:south_node",
  );
  const wantWsHouse = ((wholeSign.bodies.true_node!.house + 5) % 12) + 1;
  check(
    !!snWs && snWs.house === wantWsHouse,
    `includeSouthNode(whole_sign): exact opposite house (${snWs?.house} === ${wantWsHouse})`,
  );

  // Fallback to mean_node when true_node is absent
  const meanOnly = cloneChart(placidus);
  delete (meanOnly.bodies as Record<string, ChartBody | undefined>).true_node;
  const ctxMean = interpretationContext(meanOnly, { includeSouthNode: true });
  const snMean = ctxMean.atoms.find(
    (a): a is PlacementAtom => a.id === "placement:south_node",
  );
  const mnLon = mod(meanOnly.bodies.mean_node!.lon + 180, 360);
  check(
    !!snMean && snMean.sign === SIGNS[Math.floor(mnLon / 30)]
    && Math.abs(snMean.signDeg - mod(mnLon, 30)) < 1e-12,
    "includeSouthNode: falls back to mean_node when true_node absent",
  );

  // Never duplicates when chart.bodies.south_node already exists
  const withExisting = cloneChart(placidus);
  (withExisting.bodies as Record<string, ChartBody | undefined>).south_node = {
    ...placidus.bodies.true_node!,
    lon: wantLon,
    sign: wantSign,
    signDeg: wantSignDeg,
    house: wantHouse,
  };
  const ctxExisting = interpretationContext(withExisting, { includeSouthNode: true });
  const snCount = ctxExisting.atoms.filter((a) => a.id === "placement:south_node").length;
  check(snCount === 1, "includeSouthNode: never duplicates existing chart.bodies.south_node");

  // Angular salience check when south_node lands in house 1/4/7/10
  const angularChart = cloneChart(wholeSign);
  const h1Mid = mod(angularChart.cusps[0] + 15, 360);
  angularChart.bodies.true_node!.lon = mod(h1Mid + 180, 360); // opposite -> house 1 (angular)
  const ctxAng = interpretationContext(angularChart, { includeSouthNode: true });
  const snAng = ctxAng.atoms.find((a): a is PlacementAtom => a.id === "placement:south_node");
  check(
    !!snAng && snAng.house === 1
    && snAng.salience === DEFAULT_SALIENCE.base + DEFAULT_SALIENCE.angular,
    "includeSouthNode: adds angular salience when south_node lands in angular house",
  );
}

// ---------------------------------------------------------------------------
// 2. Extra bodies (mean_lilith, true_lilith, ceres, pallas, juno, vesta)
//    placement atoms and hasPlacement matching
// ---------------------------------------------------------------------------
{
  const extraBodies = [
    "mean_lilith", "true_lilith", "ceres", "pallas", "juno", "vesta",
  ] as const;
  const fullChart = eng.chart(1990, 6, 10, 14, 30, 0, 27.95, -82.46, {
    houseSystem: "placidus",
    bodies: [...BODIES, ...extraBodies] as BodyId[],
  });
  const ctx = interpretationContext(fullChart, { includeSouthNode: true });
  const ids = new Set(ctx.atoms.map((a) => a.id));
  check(ids.size === ctx.atoms.length, "extra bodies + south_node: all atom IDs unique");

  for (const b of extraBodies) {
    const pos = fullChart.bodies[b];
    check(!!pos, `Engine.chart computes ${b}`);
    if (pos) {
      const atom = ctx.atoms.find(
        (a): a is PlacementAtom => a.kind === "placement" && a.body === b,
      );
      check(
        !!atom && atom.sign === pos.sign && atom.house === pos.house,
        `interpretationContext emits placement:${b} (${pos.sign} H${pos.house})`,
      );
      check(
        hasPlacement({ body: b, sign: pos.sign, house: pos.house })(ctx).matched,
        `hasPlacement matches ${b}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Engine.chart(..., { aspects: QUERY_ASPECTS, orbs }) +
//    interpretationContext(chart, { nodeAspects: QUERY_ASPECTS })
//    for minor planet-pair & node-pair aspects
// ---------------------------------------------------------------------------
{
  // Find a real chart date where both planet-planet and true_node-planet
  // semisextile & quincunx occur within 2°
  let chartQ: Chart | null = null;
  let ctxQ: ReturnType<typeof interpretationContext> | null = null;
  const minorOrbs = { ...DEFAULT_ORBS, semisextile: 2, quincunx: 2 };

  for (let d = 0; d < 400; d += 2) {
    const c = eng.chartAt(natalJd + d, 27.95, -82.46, {
      houseSystem: "placidus",
      aspects: QUERY_ASPECTS,
      orbs: minorOrbs,
    });
    const ctx = interpretationContext(c, { nodeAspects: QUERY_ASPECTS });
    const aspectAtoms = ctx.atoms.filter((a): a is AspectAtom => a.kind === "aspect");
    const planetSemi = aspectAtoms.some(
      (a) => a.aspect === "semisextile" && a.a !== "true_node" && a.b !== "true_node",
    );
    const planetQuin = aspectAtoms.some(
      (a) => a.aspect === "quincunx" && a.a !== "true_node" && a.b !== "true_node",
    );
    const nodeSemi = aspectAtoms.some(
      (a) => a.aspect === "semisextile" && (a.a === "true_node" || a.b === "true_node"),
    );
    const nodeQuin = aspectAtoms.some(
      (a) => a.aspect === "quincunx" && (a.a === "true_node" || a.b === "true_node"),
    );
    if (planetSemi && planetQuin && nodeSemi && nodeQuin) {
      chartQ = c;
      ctxQ = ctx;
      break;
    }
  }

  check(
    chartQ !== null && ctxQ !== null,
    "found real chart with planet-pair & node-pair semisextile and quincunx",
  );

  if (chartQ && ctxQ) {
    // Default interpretationContext on default chart emits zero minor aspects
    const defChart = eng.chartAt(chartQ.jdUt, 27.95, -82.46, "placidus");
    const defCtx = interpretationContext(defChart);
    check(
      !defCtx.atoms.some((a) => a.kind === "aspect" && (a.aspect === "semisextile" || a.aspect === "quincunx")),
      "default chart + default interpretationContext emits no semisextile/quincunx",
    );

    // Default nodeAspects on chartQ emits planet minors but NO node minors
    const ctxNoNodeMinor = interpretationContext(chartQ);
    const noNodeMinorHits = ctxNoNodeMinor.atoms.filter(
      (a): a is AspectAtom => a.kind === "aspect"
        && (a.aspect === "semisextile" || a.aspect === "quincunx")
        && (a.a === "true_node" || a.b === "true_node"),
    );
    check(
      noNodeMinorHits.length === 0,
      "omitting nodeAspects keeps natal node aspects Ptolemaic-only",
    );

    // Atom ID uniqueness
    const ids = new Set(ctxQ.atoms.map((a) => a.id));
    check(ids.size === ctxQ.atoms.length, "QUERY_ASPECTS + nodeAspects: all atom IDs unique");

    // Verify planet-pair and node-pair minor aspect atoms & hasAspect matching
    const aspectAtoms = ctxQ.atoms.filter((a): a is AspectAtom => a.kind === "aspect");
    const pSemi = aspectAtoms.find(
      (a) => a.aspect === "semisextile" && a.a !== "true_node" && a.b !== "true_node",
    )!;
    const pQuin = aspectAtoms.find(
      (a) => a.aspect === "quincunx" && a.a !== "true_node" && a.b !== "true_node",
    )!;
    const nSemi = aspectAtoms.find(
      (a) => a.aspect === "semisextile" && (a.a === "true_node" || a.b === "true_node"),
    )!;
    const nQuin = aspectAtoms.find(
      (a) => a.aspect === "quincunx" && (a.a === "true_node" || a.b === "true_node"),
    )!;

    check(
      hasAspect({ between: [pSemi.a, pSemi.b], aspect: "semisextile" })(ctxQ).matched,
      "hasAspect matches planet-pair semisextile",
    );
    check(
      hasAspect({ between: [pQuin.a, pQuin.b], aspect: "quincunx" })(ctxQ).matched,
      "hasAspect matches planet-pair quincunx",
    );
    check(
      hasAspect({ between: [nSemi.a, nSemi.b], aspect: "semisextile" })(ctxQ).matched,
      "hasAspect matches node-pair semisextile",
    );
    check(
      hasAspect({ between: [nQuin.a, nQuin.b], aspect: "quincunx" })(ctxQ).matched,
      "hasAspect matches node-pair quincunx",
    );

    // Verify 2° default minor orb & strength for node minors
    for (const h of [nSemi, nQuin]) {
      const other = h.a === "true_node" ? h.b : h.a;
      const sep = Math.abs(mod(chartQ.bodies.true_node!.lon - chartQ.bodies[other]!.lon + 180, 360) - 180);
      const wantOrb = Math.round(Math.abs(sep - QUERY_ASPECTS[h.aspect]) * 100) / 100;
      const wantStr = Math.max(0, 1 - wantOrb / 2);
      check(
        h.orb <= 2 && Math.abs(h.orb - wantOrb) < 1e-9 && Math.abs(h.strength - wantStr) < 1e-9,
        `nodeAspects default 2° orb/strength exact for ${h.a}~${h.b}:${h.aspect}`,
      );
    }

    // nodeOrbs override tightens node minor aspects cleanly
    const ctxTight = interpretationContext(chartQ, {
      nodeAspects: QUERY_ASPECTS,
      nodeOrbs: { semisextile: 0.25, quincunx: 0.25 },
    });
    const tightNodeMinors = ctxTight.atoms.filter(
      (a): a is AspectAtom => a.kind === "aspect"
        && (a.aspect === "semisextile" || a.aspect === "quincunx")
        && (a.a === "true_node" || a.b === "true_node"),
    );
    check(
      tightNodeMinors.every((a) => a.orb <= 0.25),
      "nodeOrbs override caps node minor aspect orbs",
    );

    // End-to-end interpret() check combining south_node + minor planet & node aspects
    const ctxFull = interpretationContext(chartQ, {
      includeSouthNode: true,
      nodeAspects: QUERY_ASPECTS,
    });
    const reading = interpret(ctxFull, [{
      id: "wave7-test",
      version: "0.1.0",
      rules: [
        { id: "sn", when: hasPlacement({ body: "south_node" }), text: "south node" },
        { id: "p-quin", when: hasAspect({ between: [pQuin.a, pQuin.b], aspect: "quincunx" }), text: "planet quincunx" },
        { id: "n-semi", when: hasAspect({ between: [nSemi.a, nSemi.b], aspect: "semisextile" }), text: "node semisextile" },
        { id: "n-quin", when: hasAspect({ between: [nQuin.a, nQuin.b], aspect: "quincunx" }), text: "node quincunx" },
      ],
    }]);
    const fired = new Set(reading.entries.map((e) => e.rule));
    check(
      fired.has("sn") && fired.has("p-quin") && fired.has("n-semi") && fired.has("n-quin"),
      "interpret() fires south_node + planet/node minor aspect rules",
    );
  }
}

console.log(`\n${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
