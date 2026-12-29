/**
 * Wave 4-10 TS <-> Python golden conformance test.
 *
 * Replays `test/fixtures/wave10-parity-golden.json` (exported by
 * `python/export_wave10_parity_golden.py` on the embedded VSOP + full Moon
 * tier) through the TypeScript `packages/caelus` implementation and verifies
 * exact parity across:
 * 1. Solar & Lunar Return charts (`asc`, `sun`, `moon` signs/houses)
 * 2. Relocated chart angles & ACG planet-on-angle contacts (`acgMaxOrb`)
 * 3. Secondary progressions (Sun/Moon sign & natal house, 8-phase lunation
 *    cycle, inner-planet progressed-to-natal aspects + `progMaxOrb`)
 * 4. Solar arc directions (angle contacts + hard aspects, self-conjunction
 *    suppression at arc=0, `solarArcMaxOrb`)
 * 5. Custom `aspects` (`QUERY_ASPECTS` + Tier B minors) & opt-in `includeNode`
 *    across transit/synastry/composite and `aspectSet`
 * 6. Derived South Node placement, natal node aspects, Black Moon Lilith
 *    natal aspects, and asteroid natal aspects
 * 7. Raja/Dhana yoga lordship enrichment
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay } from "../src/core.js";
import {
  BODIES, DEFAULT_ORBS, Engine,
  type BodyId, type Chart, type ChartBody,
} from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { QUERY_ASPECTS } from "../src/query.js";
import { solarReturn, lunarReturn, progressedJd, solarArc } from "../src/derived.js";
import {
  transitAspects, transitHouses, synastryAspects, synastryOverlays,
  compositeAspects,
} from "../src/relational.js";
import { natalAspectSet } from "../src/aspect-sets.js";
import { rajaYogasAt, dhanaYogasAt } from "../src/rajayoga.js";
import { enrichContextOptions } from "../src/interpretation-enrich.js";
import {
  interpretationContext,
  type AspectAtom,
  type LocationalAtom,
  type PlacementAtom,
  type ProgressionAtom,
  type ReturnChartAtom,
  type SolarArcAtom,
  type YogaAtom,
} from "../src/interpretation.js";

const here = dirname(fileURLToPath(import.meta.url));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = JSON.parse(
  readFileSync(join(here, "../../test/fixtures/wave10-parity-golden.json"), "utf8"),
);
const data = loadNodeData(join(here, "../../data"), "embedded", "full");
const eng = new Engine(data);

let checks = 0;
let failures = 0;
let worstDiff = 0;
const TOL = 1e-6;

function check(cond: boolean, msg: string): void {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}

function checkNum(got: number, want: number, msg: string, tol = TOL): void {
  checks++;
  const d = Math.abs(got - want);
  if (d > worstDiff) worstDiff = d;
  if (!Number.isFinite(got) || d > tol) {
    failures++;
    console.error(`FAIL ${msg}: got=${got} want=${want} (diff=${d})`);
  }
}

function checkEq(got: unknown, want: unknown, msg: string): void {
  checks++;
  const gs = JSON.stringify(got);
  const ws = JSON.stringify(want);
  if (gs !== ws) {
    failures++;
    console.error(`FAIL ${msg}:\n  got:  ${gs}\n  want: ${ws}`);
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

const natalJd: number = G.natal.jd;
const partnerJd: number = G.partner.jd;
const TAMPA = { lat: G.natal.lat as number, lonEast: G.natal.lonEast as number };
const NYC = { lat: G.partner.lat as number, lonEast: G.partner.lonEast as number };

const natalWs = eng.chartAt(natalJd, TAMPA.lat, TAMPA.lonEast, "whole_sign");
const natalPl = eng.chartAt(natalJd, TAMPA.lat, TAMPA.lonEast, "placidus");
const partnerPl = eng.chartAt(partnerJd, NYC.lat, NYC.lonEast, "placidus");

const EXTENDED_ASPECTS: Record<string, number> = G.aspectTables.extended;
const EXTENDED_ORBS: Record<string, number> = G.aspectTables.extendedOrbs;

checkEq(QUERY_ASPECTS, G.aspectTables.query, "QUERY_ASPECTS table exact match");

// ---------------------------------------------------------------------------
// 1. Solar & Lunar Return charts
// ---------------------------------------------------------------------------
{
  const [srJd] = solarReturn(eng, natalJd, julianDay(2026, 1, 1), julianDay(2027, 1, 1));
  const [lrJd] = lunarReturn(eng, natalJd, julianDay(2026, 12, 1), julianDay(2027, 1, 15));
  checkNum(srJd, G.returns.solar.jd, "solarReturn JD");
  checkNum(lrJd, G.returns.lunar.jd, "lunarReturn JD");

  const srChart = eng.chartAt(srJd, TAMPA.lat, TAMPA.lonEast, "whole_sign");
  const lrChart = eng.chartAt(lrJd, TAMPA.lat, TAMPA.lonEast, "whole_sign");
  const ctx = interpretationContext(natalWs, { solarReturn: srChart, lunarReturn: lrChart });
  const rc = (id: string) => ctx.atoms.find((a): a is ReturnChartAtom => a.id === id);

  const gSr = G.returns.solar.points;
  const gLr = G.returns.lunar.points;
  checkEq(rc("returnChart:solar:asc")?.sign, gSr.asc.sign.toLowerCase(), "SR asc sign");
  checkEq(rc("returnChart:solar:sun")?.sign, gSr.sun.sign.toLowerCase(), "SR sun sign");
  checkEq(rc("returnChart:solar:sun")?.house, gSr.sun.house, "SR sun house");
  checkEq(rc("returnChart:solar:moon")?.sign, gSr.moon.sign.toLowerCase(), "SR moon sign");
  checkEq(rc("returnChart:solar:moon")?.house, gSr.moon.house, "SR moon house");

  checkEq(rc("returnChart:lunar:asc")?.sign, gLr.asc.sign.toLowerCase(), "LR asc sign");
  checkEq(rc("returnChart:lunar:moon")?.sign, gLr.moon.sign.toLowerCase(), "LR moon sign");
  checkEq(rc("returnChart:lunar:moon")?.house, gLr.moon.house, "LR moon house");
  check(rc("returnChart:lunar:sun") === undefined, "LR emits no sun atom");
}

// ---------------------------------------------------------------------------
// 2. Relocated chart angles & ACG planet-on-angle contacts
// ---------------------------------------------------------------------------
{
  const lat: number = G.relocated.lat;
  const extractLoc = (rel: Chart, acgMaxOrb?: number) => {
    const ctx = interpretationContext(natalWs, { relocated: rel, acgMaxOrb });
    const loc = ctx.atoms.filter((a): a is LocationalAtom => a.kind === "locational");
    const angles = Object.fromEntries(
      loc.filter((a) => a.mode === "relocatedAngle").map((a) => [a.angle, a.sign]),
    );
    const contacts = loc
      .filter((a) => a.mode === "line")
      .map((a) => ({ body: a.body, angle: a.angle, orb: a.orb }))
      .sort((x, y) => `${x.body}:${x.angle}`.localeCompare(`${y.body}:${y.angle}`));
    return { angles, contacts };
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sortContacts = (arr: any[]) =>
    [...arr].sort((x, y) => `${x.body}:${x.angle}`.localeCompare(`${y.body}:${y.angle}`));

  const relSunMc = eng.chartAt(natalJd, lat, G.relocated.sunMcLon, "whole_sign");
  const gotSunMc = extractLoc(relSunMc);
  checkEq(gotSunMc.angles.asc, G.relocated.sunMc.angles.asc.sign.toLowerCase(), "relocated sunMc asc sign");
  checkEq(gotSunMc.angles.mc, G.relocated.sunMc.angles.mc.sign.toLowerCase(), "relocated sunMc mc sign");
  checkEq(gotSunMc.contacts, sortContacts(G.relocated.sunMc.contacts), "relocated sunMc ACG contacts");

  const relShifted = eng.chartAt(natalJd, lat, G.relocated.shiftedLon, "whole_sign");
  checkEq(
    extractLoc(relShifted, 2.5).contacts,
    sortContacts(G.relocated.shifted.contactsDefault),
    "relocated shifted default 2.5° ACG contacts",
  );
  checkEq(
    extractLoc(relShifted, 0.5).contacts,
    sortContacts(G.relocated.shifted.contactsTight),
    "relocated shifted tight 0.5° ACG contacts",
  );

  const relFar = eng.chartAt(natalJd, lat, G.relocated.farLon, "whole_sign");
  const gotFar = extractLoc(relFar);
  checkEq(gotFar.angles.asc, G.relocated.far.angles.asc.sign.toLowerCase(), "relocated far asc sign");
  checkEq(gotFar.angles.mc, G.relocated.far.angles.mc.sign.toLowerCase(), "relocated far mc sign");
  checkEq(gotFar.contacts, sortContacts(G.relocated.far.contacts), "relocated far ACG contacts");
}

// ---------------------------------------------------------------------------
// 3. Secondary progressions (8 lunation phases, Sun/Moon sign+house, aspects)
// ---------------------------------------------------------------------------
{
  // All 8 lunation phase samples
  check(G.progressions.lunationSamples.length === 8, "golden covers all 8 lunation phases");
  for (const s of G.progressions.lunationSamples) {
    const pjd = progressedJd(natalJd, s.targetJd);
    checkNum(pjd, s.progJd, `progressedJd age=${s.age}`);
    const pc = eng.chartAt(pjd, TAMPA.lat, TAMPA.lonEast, "whole_sign");
    const ctx = interpretationContext(natalWs, { progressed: pc });
    const lun = ctx.atoms.find((a): a is ProgressionAtom => a.id === "progression:lunation");
    checkEq(lun?.phase, s.phase, `progressed lunation phase age=${s.age}`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sortProgAsp = (arr: any[]) =>
    [...arr].sort((x, y) => `${x.body}:${x.natal}:${x.aspect}`.localeCompare(`${y.body}:${y.natal}:${y.aspect}`));
  const extractProgAsp = (pc: Chart, progMaxOrb?: number) => {
    const ctx = interpretationContext(natalWs, { progressed: pc, progMaxOrb });
    return sortProgAsp(
      ctx.atoms
        .filter((a): a is ProgressionAtom => a.kind === "progression" && a.mode === "aspect")
        .map((a) => ({ body: a.body, natal: a.natal, aspect: a.aspect, orb: a.orb })),
    );
  };

  // Age 36 placements + aspects
  const p36 = eng.chartAt(
    progressedJd(natalJd, G.progressions.age36.targetJd),
    TAMPA.lat, TAMPA.lonEast, "whole_sign",
  );
  const ctx36 = interpretationContext(natalWs, { progressed: p36 });
  const pSun = ctx36.atoms.find((a): a is ProgressionAtom => a.id === "progression:sun");
  const pMoon = ctx36.atoms.find((a): a is ProgressionAtom => a.id === "progression:moon");
  const pLun = ctx36.atoms.find((a): a is ProgressionAtom => a.id === "progression:lunation");
  checkEq(pSun?.sign, G.progressions.age36.placements.sun.sign.toLowerCase(), "prog age36 sun sign");
  checkEq(pSun?.house, G.progressions.age36.placements.sun.house, "prog age36 sun natal house");
  checkEq(pMoon?.sign, G.progressions.age36.placements.moon.sign.toLowerCase(), "prog age36 moon sign");
  checkEq(pMoon?.house, G.progressions.age36.placements.moon.house, "prog age36 moon natal house");
  checkEq(pLun?.phase, G.progressions.age36.placements.lunation_phase, "prog age36 lunation phase");
  checkEq(
    extractProgAsp(p36, 1.0),
    sortProgAsp(G.progressions.age36.aspects),
    "prog age36 aspects",
  );

  // Aspect epoch: default 1.0° vs tight 0.2°
  const pEp = eng.chartAt(
    progressedJd(natalJd, G.progressions.aspectEpoch.targetJd),
    TAMPA.lat, TAMPA.lonEast, "whole_sign",
  );
  checkEq(
    extractProgAsp(pEp, 1.0),
    sortProgAsp(G.progressions.aspectEpoch.aspectsDefault),
    "prog aspectEpoch default 1.0°",
  );
  checkEq(
    extractProgAsp(pEp, 0.2),
    sortProgAsp(G.progressions.aspectEpoch.aspectsTight),
    "prog aspectEpoch tight 0.2°",
  );
}

// ---------------------------------------------------------------------------
// 4. Solar arc directions (zero-arc self-conjunction skip + angle & aspect epochs)
// ---------------------------------------------------------------------------
{
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sortSaAngles = (arr: any[]) =>
    [...arr].sort((x, y) => `${x.body}:${x.angle}`.localeCompare(`${y.body}:${y.angle}`));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sortSaAspects = (arr: any[]) =>
    [...arr].sort((x, y) => `${x.body}:${x.natal}:${x.aspect}`.localeCompare(`${y.body}:${y.natal}:${y.aspect}`));
  const extractSa = (arcDeg: number, solarArcMaxOrb = 1.0) => {
    const ctx = interpretationContext(natalWs, { solarArcDeg: arcDeg, solarArcMaxOrb });
    const sa = ctx.atoms.filter((a): a is SolarArcAtom => a.kind === "solarArc");
    return {
      angles: sortSaAngles(
        sa.filter((a) => a.mode === "angle").map((a) => ({ body: a.body, angle: a.angle, orb: a.orb })),
      ),
      aspects: sortSaAspects(
        sa.filter((a) => a.mode === "aspect")
          .map((a) => ({ body: a.body, natal: a.natal, aspect: a.aspect, orb: a.orb })),
      ),
    };
  };

  // arc = 0: zero self-conjunctions, exact match
  const zeroGot = extractSa(0.0, 1.0);
  check(
    !zeroGot.aspects.some((a) => a.body === a.natal && a.aspect === "conjunction"),
    "solarArc zeroArc suppresses self-conjunction",
  );
  checkEq(zeroGot.angles, sortSaAngles(G.solarArc.zeroArc.angles), "solarArc zeroArc angles");
  checkEq(zeroGot.aspects, sortSaAspects(G.solarArc.zeroArc.aspects), "solarArc zeroArc aspects");

  // Angle epoch
  const arcAng = solarArc(eng, natalJd, G.solarArc.angleEpoch.targetJd);
  checkNum(arcAng, G.solarArc.angleEpoch.arcDeg, "solarArc angleEpoch arcDeg");
  const gotAngDef = extractSa(arcAng, 1.0);
  checkEq(gotAngDef.angles, sortSaAngles(G.solarArc.angleEpoch.contactsDefault.angles), "solarArc angleEpoch default angles");
  checkEq(gotAngDef.aspects, sortSaAspects(G.solarArc.angleEpoch.contactsDefault.aspects), "solarArc angleEpoch default aspects");
  const gotAngTight = extractSa(arcAng, 0.2);
  checkEq(gotAngTight.angles, sortSaAngles(G.solarArc.angleEpoch.contactsTight.angles), "solarArc angleEpoch tight angles");
  checkEq(gotAngTight.aspects, sortSaAspects(G.solarArc.angleEpoch.contactsTight.aspects), "solarArc angleEpoch tight aspects");

  // Aspect epoch
  const arcAsp = solarArc(eng, natalJd, G.solarArc.aspectEpoch.targetJd);
  checkNum(arcAsp, G.solarArc.aspectEpoch.arcDeg, "solarArc aspectEpoch arcDeg");
  const gotAspDef = extractSa(arcAsp, 1.0);
  checkEq(gotAspDef.angles, sortSaAngles(G.solarArc.aspectEpoch.contactsDefault.angles), "solarArc aspectEpoch default angles");
  checkEq(gotAspDef.aspects, sortSaAspects(G.solarArc.aspectEpoch.contactsDefault.aspects), "solarArc aspectEpoch default aspects");
  const gotAspTight = extractSa(arcAsp, 0.2);
  checkEq(gotAspTight.angles, sortSaAngles(G.solarArc.aspectEpoch.contactsTight.angles), "solarArc aspectEpoch tight angles");
  checkEq(gotAspTight.aspects, sortSaAspects(G.solarArc.aspectEpoch.contactsTight.aspects), "solarArc aspectEpoch tight aspects");
}

// ---------------------------------------------------------------------------
// 5. Custom aspects (QUERY_ASPECTS + Tier B minors) & opt-in includeNode
//    across transit / synastry / composite / aspectSet
// ---------------------------------------------------------------------------
{
  const normTransit = (hits: ReturnType<typeof transitAspects>) =>
    hits.map((h) => ({
      transit: h.transit, natal: h.natal, aspect: h.aspect,
      orb: h.orb, phase: h.phase,
      strength: Math.round(h.strength * 1e9) / 1e9,
      natal_house: h.natalHouse,
    }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const normPyTransit = (hits: any[]) =>
    hits.map((h) => ({ ...h, strength: Math.round(h.strength * 1e9) / 1e9 }));

  const nodalReturnJd: number = G.relational.nodalReturnJd;
  checkEq(
    normTransit(transitAspects(natalWs, eng, nodalReturnJd, { maxOrb: 5 })),
    normPyTransit(G.relational.transitDefault),
    "transitAspects default parity",
  );
  checkEq(
    normTransit(transitAspects(natalWs, eng, nodalReturnJd, {
      maxOrb: 5, includeNode: true, aspects: QUERY_ASPECTS,
    })),
    normPyTransit(G.relational.transitIncludeNode),
    "transitAspects includeNode + QUERY_ASPECTS parity",
  );

  const gotTrHouses = transitHouses(natalWs, eng, nodalReturnJd, { includeNode: true });
  checkEq(gotTrHouses.length, G.relational.transitHousesIncludeNode.length, "transitHouses includeNode count");
  for (let i = 0; i < gotTrHouses.length; i++) {
    const g = gotTrHouses[i];
    const w = G.relational.transitHousesIncludeNode[i];
    checkEq(g.body, w.body, `transitHouses[${i}].body`);
    checkEq(g.house, w.house, `transitHouses[${i}].house`);
    checkNum(g.lon, w.lon, `transitHouses[${i}].lon`);
  }

  // mean_node-only fallback
  const meanOnlyWs = cloneChart(natalWs);
  delete (meanOnlyWs.bodies as Record<string, unknown>).true_node;
  checkEq(
    normTransit(transitAspects(meanOnlyWs, eng, nodalReturnJd, { maxOrb: 5, includeNode: true })),
    normPyTransit(G.relational.transitMeanNodeFallback),
    "transitAspects mean_node-only fallback parity",
  );

  // Transit QUERY_ASPECTS & EXTENDED_ASPECTS (Tier B minors)
  const trMinorJd: number = G.relational.transitMinorJd;
  checkEq(
    normTransit(transitAspects(natalPl, eng, trMinorJd, { aspects: QUERY_ASPECTS })),
    normPyTransit(G.relational.transitQueryAspects),
    "transitAspects QUERY_ASPECTS parity",
  );
  checkEq(
    normTransit(transitAspects(natalPl, eng, trMinorJd, {
      aspects: EXTENDED_ASPECTS, orbs: EXTENDED_ORBS,
    })),
    normPyTransit(G.relational.transitExtendedAspects),
    "transitAspects EXTENDED_ASPECTS (Tier B minors) parity",
  );

  // Synastry default, QUERY_ASPECTS + includeNode, EXTENDED_ASPECTS + includeNode, overlays
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const normPair = (hits: any[]) =>
    hits.map((h) => ({
      a: h.a, b: h.b, aspect: h.aspect, orb: h.orb,
      strength: Math.round(h.strength * 1e9) / 1e9,
    }));

  checkEq(
    normPair(synastryAspects(natalPl, partnerPl)),
    normPair(G.relational.synastryDefault),
    "synastryAspects default parity",
  );
  checkEq(
    normPair(synastryAspects(natalPl, partnerPl, 4, DEFAULT_ORBS, {
      aspects: QUERY_ASPECTS, includeNode: true,
    })),
    normPair(G.relational.synastryIncludeNodeQuery),
    "synastryAspects includeNode + QUERY_ASPECTS parity",
  );
  checkEq(
    normPair(synastryAspects(natalPl, partnerPl, 4, EXTENDED_ORBS, {
      aspects: EXTENDED_ASPECTS, includeNode: true,
    })),
    normPair(G.relational.synastryIncludeNodeExtended),
    "synastryAspects includeNode + EXTENDED_ASPECTS parity",
  );

  const gotOv = synastryOverlays(natalPl, partnerPl);
  checkEq(gotOv.aInB, G.relational.synastryOverlays.a_in_b, "synastryOverlays aInB parity");
  checkEq(gotOv.bInA, G.relational.synastryOverlays.b_in_a, "synastryOverlays bInA parity");

  // Composite QUERY_ASPECTS & EXTENDED_ASPECTS
  const compJdB: number = G.relational.compositeMinorJdB;
  const bodyList = BODIES as unknown as BodyId[];
  checkEq(
    normPair(compositeAspects(eng, natalJd, compJdB, bodyList, { aspects: QUERY_ASPECTS })),
    normPair(G.relational.compositeQueryAspects),
    "compositeAspects QUERY_ASPECTS parity",
  );
  checkEq(
    normPair(compositeAspects(eng, natalJd, compJdB, bodyList, {
      aspects: EXTENDED_ASPECTS, orbs: EXTENDED_ORBS,
    })),
    normPair(G.relational.compositeExtendedAspects),
    "compositeAspects EXTENDED_ASPECTS (Tier B minors) parity",
  );

  // aspectSet with Tier B minors + EXTENDED_ORBS
  const gotAset = natalAspectSet(natalPl, { aspects: EXTENDED_ASPECTS, orbs: EXTENDED_ORBS });
  checkEq(gotAset.aspects.length, G.relational.aspectSetExtended.length, "aspectSet EXTENDED_ASPECTS count");
  for (let i = 0; i < gotAset.aspects.length; i++) {
    const g = gotAset.aspects[i];
    const w = G.relational.aspectSetExtended[i];
    checkEq(
      [g.chartA, g.a, g.chartB, g.b, g.aspect, g.phase],
      [w.chart_a, w.a, w.chart_b, w.b, w.aspect, w.phase],
      `aspectSetExtended[${i}] identity`,
    );
    checkNum(g.orb, w.orb, `aspectSetExtended[${i}].orb`);
    checkNum(g.strength, w.strength, `aspectSetExtended[${i}].strength`);
  }
}

// ---------------------------------------------------------------------------
// 6. Derived South Node, natal node aspects, Black Moon Lilith & asteroids
// ---------------------------------------------------------------------------
{
  const ctxPl = interpretationContext(natalPl, { includeSouthNode: true });
  const snPl = ctxPl.atoms.find((a): a is PlacementAtom => a.id === "placement:south_node")!;
  checkEq(snPl.sign, G.points.southNodePlacidus.sign, "southNode Placidus sign");
  checkNum(snPl.signDeg, G.points.southNodePlacidus.sign_deg, "southNode Placidus signDeg");
  checkEq(snPl.house, G.points.southNodePlacidus.house, "southNode Placidus house");
  checkEq(snPl.retrograde, G.points.southNodePlacidus.retrograde, "southNode Placidus retrograde");

  const ctxWs = interpretationContext(natalWs, { includeSouthNode: true });
  const snWs = ctxWs.atoms.find((a): a is PlacementAtom => a.id === "placement:south_node")!;
  checkEq(snWs.sign, G.points.southNodeWholeSign.sign, "southNode WholeSign sign");
  checkEq(snWs.house, G.points.southNodeWholeSign.house, "southNode WholeSign house");

  const meanOnlyPl = cloneChart(natalPl);
  delete (meanOnlyPl.bodies as Record<string, unknown>).true_node;
  const ctxMean = interpretationContext(meanOnlyPl, { includeSouthNode: true });
  const snMean = ctxMean.atoms.find((a): a is PlacementAtom => a.id === "placement:south_node")!;
  checkEq(snMean.sign, G.points.southNodeMeanFallback.sign, "southNode mean_node fallback sign");
  checkNum(snMean.signDeg, G.points.southNodeMeanFallback.sign_deg, "southNode mean_node fallback signDeg");
  checkEq(snMean.house, G.points.southNodeMeanFallback.house, "southNode mean_node fallback house");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sortAspectList = (arr: any[]) =>
    [...arr]
      .map((a) => ({
        a: a.a, b: a.b, aspect: a.aspect, orb: a.orb, phase: a.phase,
        strength: Math.round(a.strength * 1e9) / 1e9,
      }))
      .sort((x, y) => `${x.a}:${x.b}:${x.aspect}`.localeCompare(`${y.a}:${y.b}:${y.aspect}`));

  // Natal node aspects (default, QUERY_ASPECTS, tight orbs)
  const nodeMinorChart = eng.chartAt(G.points.nodeMinorJd, TAMPA.lat, TAMPA.lonEast, "placidus");
  const extractPointAsp = (ctx: ReturnType<typeof interpretationContext>, names: string[]) =>
    sortAspectList(
      ctx.atoms.filter(
        (a): a is AspectAtom => a.kind === "aspect" && names.includes(a.a),
      ),
    );

  checkEq(
    extractPointAsp(interpretationContext(nodeMinorChart), ["true_node", "mean_node"]),
    sortAspectList(G.points.nodeAspectsDefault),
    "natal node aspects default parity",
  );
  checkEq(
    extractPointAsp(
      interpretationContext(nodeMinorChart, { nodeAspects: QUERY_ASPECTS }),
      ["true_node", "mean_node"],
    ),
    sortAspectList(G.points.nodeAspectsQuery),
    "natal node aspects QUERY_ASPECTS parity",
  );
  checkEq(
    extractPointAsp(
      interpretationContext(nodeMinorChart, {
        nodeAspects: QUERY_ASPECTS,
        nodeOrbs: { semisextile: 0.25, quincunx: 0.25 },
      }),
      ["true_node", "mean_node"],
    ),
    sortAspectList(G.points.nodeAspectsTight),
    "natal node aspects tight nodeOrbs parity",
  );

  // Black Moon Lilith natal aspects + asteroids
  const extraBodies: BodyId[] = ["mean_lilith", "true_lilith", "ceres", "pallas", "juno", "vesta"];
  const chartFull = eng.chartAt(natalJd, TAMPA.lat, TAMPA.lonEast, {
    houseSystem: "placidus",
    bodies: extraBodies,
  });

  checkEq(
    extractPointAsp(
      interpretationContext(chartFull, { includeLilithAspects: true }),
      ["mean_lilith", "true_lilith"],
    ),
    sortAspectList(G.points.lilithAspectsDefault),
    "natal Lilith aspects default parity",
  );
  checkEq(
    extractPointAsp(
      interpretationContext(chartFull, { lilithAspects: QUERY_ASPECTS }),
      ["mean_lilith", "true_lilith"],
    ),
    sortAspectList(G.points.lilithAspectsQuery),
    "natal Lilith aspects QUERY_ASPECTS parity",
  );
  checkEq(
    extractPointAsp(
      interpretationContext(chartFull, {
        lilithAspects: EXTENDED_ASPECTS, lilithOrbs: EXTENDED_ORBS,
      }),
      ["mean_lilith", "true_lilith"],
    ),
    sortAspectList(G.points.lilithAspectsExtended),
    "natal Lilith aspects EXTENDED_ASPECTS parity",
  );

  const trueLilithOnly = cloneChart(chartFull);
  delete (trueLilithOnly.bodies as Record<string, unknown>).mean_lilith;
  checkEq(
    extractPointAsp(
      interpretationContext(trueLilithOnly, { includeLilithAspects: true }),
      ["mean_lilith", "true_lilith"],
    ),
    sortAspectList(G.points.lilithTrueOnlyAspects),
    "natal Lilith true_lilith-only fallback parity",
  );

  const astSet = new Set(["ceres", "pallas", "juno", "vesta"]);
  const gotAst = sortAspectList(
    chartFull.aspects.filter((h) => astSet.has(h.a) || astSet.has(h.b)),
  );
  checkEq(gotAst, sortAspectList(G.points.asteroidNatalAspects), "asteroid natal aspects parity");
}

// ---------------------------------------------------------------------------
// 7. Raja / Dhana yoga lordship enrichment
// ---------------------------------------------------------------------------
{
  for (const entry of G.yogas) {
    const { id, lat, lonEast } = entry.spec;
    const jd: number = entry.jd;
    const { raja, yogakarakas } = rajaYogasAt(eng, jd, lat, lonEast, "sidereal:lahiri");
    const dhana = dhanaYogasAt(eng, jd, lat, lonEast, "sidereal:lahiri");
    checkEq(raja, entry.result.raja, `rajaYogasAt ${id}`);
    checkEq(dhana, entry.result.dhana, `dhanaYogasAt ${id}`);
    checkEq(yogakarakas, entry.result.yogakarakas, `yogakarakas ${id}`);

    const natal = eng.chartAt(jd, lat, lonEast, { zodiac: "sidereal:lahiri" });
    const enr = enrichContextOptions(
      eng, natal, { jd, lat, lonEast },
      { transits: false, transitHouses: false, stations: false, returns: false, lunations: false, timelords: false },
    );
    const ctx = interpretationContext(natal, enr);
    const gotYogas = ctx.atoms
      .filter((a): a is YogaAtom => a.kind === "yoga" && (a.yoga === "raja" || a.yoga === "dhana"))
      .map((a) => ({ yoga: a.yoga, planets: a.planets }))
      .sort((x, y) => x.yoga.localeCompare(y.yoga));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const wantYogas = [...entry.result.yogas].sort((x: any, y: any) => x.yoga.localeCompare(y.yoga));
    checkEq(gotYogas, wantYogas, `enrichContextOptions raja/dhana ${id}`);
  }
}

console.log(`wave10-python-parity: ${checks} checks, ${failures} failures (worst numeric diff: ${worstDiff.toExponential(2)})`);
process.exit(failures ? 1 : 0);
