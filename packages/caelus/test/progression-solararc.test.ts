/**
 * Secondary-progression (`progression`) and solar-arc direction (`solarArc`)
 * fact atoms and selectors (`hasProgression`, `hasSolarArc`).
 *
 * Tests real `progressedJd()` and `solarArc()` outputs: all 8 progressed
 * lunation phases, natal-house calculation for progressed Sun/Moon, progressed
 * aspects, directed planet-to-angle and hard planet-to-planet contacts, self-
 * conjunction suppression, orb caps, atom ID uniqueness, and negative non-firing.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay, mod } from "../src/core.js";
import { Engine } from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { progressedJd, solarArc } from "../src/derived.js";
import {
  interpretationContext,
  type ProgressedLunationPhase,
  type ProgressionAtom,
  type SolarArcAtom,
} from "../src/interpretation.js";
import { hasProgression, hasSolarArc, interpret } from "../src/interpret.js";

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

const natalJd = julianDay(1990, 6, 10, 14, 30, 0);
const TAMPA = { lat: 27.95, lonEast: -82.46 };
const natal = eng.chartAt(natalJd, TAMPA.lat, TAMPA.lonEast, "whole_sign");

function houseOf(lon: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    if (mod(lon - cusps[i], 360) < mod(cusps[(i + 1) % 12] - cusps[i], 360)) return i + 1;
  }
  return 12;
}

// 1. Bare natal context emits neither progression nor solarArc atoms.
{
  const bare = interpretationContext(natal);
  check(!bare.atoms.some((a) => a.kind === "progression"), "bare: no progression atoms");
  check(!bare.atoms.some((a) => a.kind === "solarArc"), "bare: no solarArc atoms");
  check(!hasProgression()(bare).matched, "bare: hasProgression does not match");
  check(!hasSolarArc()(bare).matched, "bare: hasSolarArc does not match");
}

// 2. All 8 progressed lunation phases observed across one ~30-year progression cycle,
// plus natal-house calculation & case-insensitive sign matching.
{
  const seenPhases = new Set<ProgressedLunationPhase>();
  const wantPhases: ProgressedLunationPhase[] = [
    "new", "crescent", "first_quarter", "gibbous",
    "full", "disseminating", "last_quarter", "balsamic",
  ];
  for (let age = 0; age < 32; age += 0.5) {
    const targetJd = natalJd + age * 365.2422;
    const pChart = eng.chartAt(progressedJd(natalJd, targetJd), TAMPA.lat, TAMPA.lonEast, "whole_sign");
    const ctx = interpretationContext(natal, { progressed: pChart });
    const lun = ctx.atoms.find((a): a is ProgressionAtom => a.id === "progression:lunation");
    if (lun?.phase) seenPhases.add(lun.phase);
  }
  for (const ph of wantPhases) {
    check(seenPhases.has(ph), `progressed lunation phase observed: ${ph}`);
  }

  // Single age (age 36): check progressed Sun & Moon placement atoms, natal houses,
  // case-insensitive sign selector, and negative non-firing.
  const targetJd = julianDay(2026, 6, 10, 14, 30, 0);
  const pChart = eng.chartAt(progressedJd(natalJd, targetJd), TAMPA.lat, TAMPA.lonEast, "whole_sign");
  const ctx = interpretationContext(natal, { progressed: pChart });
  const ids = new Set(ctx.atoms.map((a) => a.id));
  check(ids.size === ctx.atoms.length, "progression: all atom IDs unique");

  const pSun = pChart.bodies.sun!;
  const pMoon = pChart.bodies.moon!;
  const sunHouse = houseOf(pSun.lon, natal.cusps);
  const moonHouse = houseOf(pMoon.lon, natal.cusps);
  const sunSign = pSun.sign.toLowerCase();
  const moonSign = pMoon.sign.toLowerCase();
  const altSign = (s: string) => (s === "aries" ? "taurus" : "aries");
  const altHouse = (h: number) => (h % 12) + 1;

  const sunAtom = ctx.atoms.find((a): a is ProgressionAtom => a.id === "progression:sun");
  const moonAtom = ctx.atoms.find((a): a is ProgressionAtom => a.id === "progression:moon");
  const lunAtom = ctx.atoms.find((a): a is ProgressionAtom => a.id === "progression:lunation");
  check(!!sunAtom && sunAtom.sign === sunSign && sunAtom.house === sunHouse, "progressed sun sign & natal house");
  check(!!moonAtom && moonAtom.sign === moonSign && moonAtom.house === moonHouse, "progressed moon sign & natal house");
  check(!!lunAtom && lunAtom.mode === "lunation" && !!lunAtom.phase, "progressed lunation atom emitted");

  check(hasProgression({ mode: "placement", body: "sun", sign: sunSign })(ctx).matched, "selector: prog sun lowercase sign");
  check(hasProgression({ mode: "placement", body: "sun", sign: pSun.sign })(ctx).matched, "selector: prog sun TitleCase sign");
  check(!hasProgression({ mode: "placement", body: "sun", sign: altSign(sunSign) })(ctx).matched, "selector: prog sun wrong sign");
  check(hasProgression({ mode: "placement", body: "sun", house: sunHouse })(ctx).matched, "selector: prog sun natal house");
  check(!hasProgression({ mode: "placement", body: "sun", house: altHouse(sunHouse) })(ctx).matched, "selector: prog sun wrong house");
  check(hasProgression({ mode: "placement", body: "moon", sign: moonSign, house: moonHouse })(ctx).matched, "selector: prog moon sign+house");
  check(hasProgression({ mode: "lunation", phase: lunAtom!.phase })(ctx).matched, "selector: prog lunation phase");
  const wrongPhase = wantPhases.find((p) => p !== lunAtom!.phase)!;
  check(!hasProgression({ mode: "lunation", phase: wrongPhase })(ctx).matched, "selector: prog lunation wrong phase");
}

// 3. Real progressed-to-natal aspect + orb cap + interpret firing.
{
  let hitTargetJd: number | null = null;
  let hitAtom: ProgressionAtom | null = null;
  for (let age = 5; age <= 60; age += 0.25) {
    const tjd = natalJd + age * 365.2422;
    const pChart = eng.chartAt(progressedJd(natalJd, tjd), TAMPA.lat, TAMPA.lonEast, "whole_sign");
    const ctx = interpretationContext(natal, { progressed: pChart, progMaxOrb: 1.0 });
    const found = ctx.atoms.find(
      (a): a is ProgressionAtom => a.kind === "progression" && a.mode === "aspect"
        && a.body === "sun" && (a.orb ?? 99) > 0.35 && (a.orb ?? 99) < 0.85,
    );
    if (found) { hitTargetJd = tjd; hitAtom = found; break; }
  }
  check(hitTargetJd !== null && hitAtom !== null, "found real progressed Sun aspect in (0.35°, 0.85°)");
  if (hitTargetJd !== null && hitAtom !== null) {
    const pChart = eng.chartAt(progressedJd(natalJd, hitTargetJd), TAMPA.lat, TAMPA.lonEast, "whole_sign");
    const ctxDef = interpretationContext(natal, { progressed: pChart });
    const ctxTight = interpretationContext(natal, { progressed: pChart, progMaxOrb: 0.2 });
    check(
      hasProgression({ mode: "aspect", body: "sun", natal: hitAtom.natal, aspect: hitAtom.aspect })(ctxDef).matched,
      "prog aspect fires under default 1.0° orb",
    );
    check(
      !hasProgression({ mode: "aspect", body: "sun", natal: hitAtom.natal, aspect: hitAtom.aspect, maxOrb: 0.2 })(ctxDef).matched,
      "prog aspect selector maxOrb=0.2 filters out",
    );
    check(
      !hasProgression({ mode: "aspect", body: "sun", natal: hitAtom.natal, aspect: hitAtom.aspect })(ctxTight).matched,
      "progMaxOrb=0.2 suppresses emission",
    );
    const reading = interpret(ctxDef, [{
      id: "test-prog", version: "0.1.0", rules: [
        { id: "hit", when: hasProgression({ mode: "aspect", body: "sun", natal: hitAtom.natal, aspect: hitAtom.aspect }), text: "ok" },
        { id: "miss", when: hasProgression({ mode: "aspect", body: "sun", natal: hitAtom.natal, aspect: hitAtom.aspect === "square" ? "trine" : "square" }), text: "no" },
      ],
    }]);
    check(reading.entries.some((e) => e.rule === "hit") && !reading.entries.some((e) => e.rule === "miss"), "interpret: prog aspect fires cleanly");
  }
}

// 4. Solar Arc Directions: directed planet to natal angle, directed planet hard
// aspect to natal planet, self-conjunction suppression at arc=0, orb caps, negative non-firing.
{
  // Self-conjunction suppression at solarArcDeg = 0: no planet conjuncts itself!
  const ctx0 = interpretationContext(natal, { solarArcDeg: 0 });
  const selfConj = ctx0.atoms.filter(
    (a): a is SolarArcAtom => a.kind === "solarArc" && a.mode === "aspect"
      && a.body === a.natal && a.aspect === "conjunction",
  );
  check(selfConj.length === 0, "solarArc: skips body===natal conjunction at arc=0");

  // Find a real age where solarArc(eng, natalJd, tjd) puts a directed planet
  // onto a natal angle with orb in (0.35°, 0.85°), AND a real age with a hard aspect.
  let angleArc: number | null = null;
  let angleAtom: SolarArcAtom | null = null;
  let aspectArc: number | null = null;
  let aspectAtom: SolarArcAtom | null = null;

  for (let age = 2; age <= 65; age += 0.25) {
    const arc = solarArc(eng, natalJd, natalJd + age * 365.2422);
    const ctx = interpretationContext(natal, { solarArcDeg: arc });
    if (!angleAtom) {
      const hit = ctx.atoms.find(
        (a): a is SolarArcAtom => a.kind === "solarArc" && a.mode === "angle"
          && a.orb > 0.35 && a.orb < 0.85,
      );
      if (hit) { angleArc = arc; angleAtom = hit; }
    }
    if (!aspectAtom) {
      const hit = ctx.atoms.find(
        (a): a is SolarArcAtom => a.kind === "solarArc" && a.mode === "aspect"
          && a.body !== a.natal && a.orb > 0.35 && a.orb < 0.85,
      );
      if (hit) { aspectArc = arc; aspectAtom = hit; }
    }
    if (angleAtom && aspectAtom) break;
  }

  check(angleArc !== null && angleAtom !== null, "found real solar-arc angle contact in (0.35°, 0.85°)");
  check(aspectArc !== null && aspectAtom !== null, "found real solar-arc hard aspect in (0.35°, 0.85°)");

  if (angleArc !== null && angleAtom !== null) {
    const ctxDef = interpretationContext(natal, { solarArcDeg: angleArc });
    const ids = new Set(ctxDef.atoms.map((a) => a.id));
    check(ids.size === ctxDef.atoms.length, "solarArc: all atom IDs unique");
    check(
      hasSolarArc({ mode: "angle", body: angleAtom.body, angle: angleAtom.angle })(ctxDef).matched,
      "solarArc angle fires under default 1.0° orb",
    );
    const otherAngle = angleAtom.angle === "asc" ? "mc" : "asc";
    check(
      !hasSolarArc({ mode: "angle", body: angleAtom.body, angle: otherAngle })(ctxDef).matched,
      "solarArc angle wrong angle does not fire",
    );
    check(
      !hasSolarArc({ mode: "angle", body: angleAtom.body, angle: angleAtom.angle, maxOrb: 0.2 })(ctxDef).matched,
      "solarArc angle selector maxOrb=0.2 filters out",
    );
    const ctxTight = interpretationContext(natal, { solarArcDeg: angleArc, solarArcMaxOrb: 0.2 });
    check(
      !hasSolarArc({ mode: "angle", body: angleAtom.body, angle: angleAtom.angle })(ctxTight).matched,
      "solarArcMaxOrb=0.2 suppresses angle emission",
    );
  }

  if (aspectArc !== null && aspectAtom !== null) {
    const ctxDef = interpretationContext(natal, { solarArcDeg: aspectArc });
    check(
      hasSolarArc({ mode: "aspect", body: aspectAtom.body, natal: aspectAtom.natal, aspect: aspectAtom.aspect })(ctxDef).matched,
      "solarArc aspect fires under default 1.0° orb",
    );
    const otherAsp = aspectAtom.aspect === "square" ? "opposition" : "square";
    check(
      !hasSolarArc({ mode: "aspect", body: aspectAtom.body, natal: aspectAtom.natal, aspect: otherAsp })(ctxDef).matched,
      "solarArc aspect wrong aspect does not fire",
    );
    check(
      !hasSolarArc({ mode: "aspect", body: aspectAtom.body, natal: aspectAtom.natal, aspect: aspectAtom.aspect, maxOrb: 0.2 })(ctxDef).matched,
      "solarArc aspect selector maxOrb=0.2 filters out",
    );
    const ctxOff = interpretationContext(natal, { solarArcDeg: mod(aspectArc + 15, 360) });
    check(
      !hasSolarArc({ mode: "aspect", body: aspectAtom.body, natal: aspectAtom.natal, aspect: aspectAtom.aspect })(ctxOff).matched,
      "solarArc shifted +15° does not fire falsely",
    );
  }
}

console.log(`\n${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
