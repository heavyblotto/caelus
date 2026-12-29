/**
 * Return-chart (`returnChart`) and astrocartography/relocation (`locational`)
 * fact atoms and selectors (`hasReturnChart`, `hasLocational`).
 *
 * Tests real `solarReturn()`, `lunarReturn()`, and relocated `engine.chartAt()`
 * charts for positive firing, negative non-firing, case-insensitive sign
 * matching, `acgMaxOrb` and selector `maxOrb` caps, and atom ID uniqueness.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay, mod } from "../src/core.js";
import { Engine, SIGNS } from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { solarReturn, lunarReturn } from "../src/derived.js";
import {
  interpretationContext,
  type ReturnChartAtom,
  type LocationalAtom,
} from "../src/interpretation.js";
import { hasReturnChart, hasLocational, interpret } from "../src/interpret.js";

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

// 1. Bare natal context emits neither returnChart nor locational atoms.
{
  const bare = interpretationContext(natal);
  check(!bare.atoms.some((a) => a.kind === "returnChart"), "bare: no returnChart atoms");
  check(!bare.atoms.some((a) => a.kind === "locational"), "bare: no locational atoms");
  check(!hasReturnChart()(bare).matched, "bare: hasReturnChart does not match");
  check(!hasLocational()(bare).matched, "bare: hasLocational does not match");
}

// 2. Real Solar Return & Lunar Return charts.
{
  const [srJd] = solarReturn(eng, natalJd, julianDay(2026, 1, 1), julianDay(2027, 1, 1));
  const [lrJd] = lunarReturn(eng, natalJd, julianDay(2026, 12, 1), julianDay(2027, 1, 15));
  check(typeof srJd === "number" && typeof lrJd === "number", "found real solar & lunar return instants");

  const srChart = eng.chartAt(srJd, TAMPA.lat, TAMPA.lonEast, "whole_sign");
  const lrChart = eng.chartAt(lrJd, TAMPA.lat, TAMPA.lonEast, "whole_sign");
  const ctx = interpretationContext(natal, { solarReturn: srChart, lunarReturn: lrChart });

  const ids = new Set(ctx.atoms.map((a) => a.id));
  check(ids.size === ctx.atoms.length, "return charts: all atom IDs unique");

  const rcAtoms = ctx.atoms.filter((a): a is ReturnChartAtom => a.kind === "returnChart");
  check(rcAtoms.length === 5, `return charts: emits 5 atoms (got ${rcAtoms.length})`);

  const srAscSign = SIGNS[Math.floor(mod(srChart.angles.asc, 360) / 30)].toLowerCase();
  const srSunHouse = srChart.bodies.sun!.house;
  const srMoonSign = srChart.bodies.moon!.sign.toLowerCase();
  const srMoonHouse = srChart.bodies.moon!.house;
  const lrAscSign = SIGNS[Math.floor(mod(lrChart.angles.asc, 360) / 30)].toLowerCase();
  const lrMoonHouse = lrChart.bodies.moon!.house;

  const altSign = (s: string) => (s === "aries" ? "taurus" : "aries");
  const altHouse = (h: number) => (h % 12) + 1;

  // Exact IDs & positive matches
  check(rcAtoms.some((a) => a.id === "returnChart:solar:asc" && a.sign === srAscSign), "solar asc atom");
  check(rcAtoms.some((a) => a.id === "returnChart:solar:sun" && a.house === srSunHouse), "solar sun atom");
  check(
    rcAtoms.some((a) => a.id === "returnChart:solar:moon" && a.sign === srMoonSign && a.house === srMoonHouse),
    "solar moon atom",
  );
  check(rcAtoms.some((a) => a.id === "returnChart:lunar:asc" && a.sign === lrAscSign), "lunar asc atom");
  check(rcAtoms.some((a) => a.id === "returnChart:lunar:moon" && a.house === lrMoonHouse), "lunar moon atom");

  // Selector positive + case-insensitive sign matching + negative non-firing
  check(hasReturnChart({ returnKind: "solar", point: "asc", sign: srAscSign })(ctx).matched, "selector: solar asc lowercase");
  check(
    hasReturnChart({ returnKind: "solar", point: "asc", sign: srAscSign[0].toUpperCase() + srAscSign.slice(1) })(ctx).matched,
    "selector: solar asc Title Case",
  );
  check(!hasReturnChart({ returnKind: "solar", point: "asc", sign: altSign(srAscSign) })(ctx).matched, "selector: solar asc wrong sign");
  check(hasReturnChart({ returnKind: "solar", point: "sun", house: srSunHouse })(ctx).matched, "selector: solar sun house");
  check(!hasReturnChart({ returnKind: "solar", point: "sun", house: altHouse(srSunHouse) })(ctx).matched, "selector: solar sun wrong house");
  check(hasReturnChart({ returnKind: "solar", point: "moon", sign: srMoonSign })(ctx).matched, "selector: solar moon sign");
  check(hasReturnChart({ returnKind: "solar", point: "moon", house: srMoonHouse })(ctx).matched, "selector: solar moon house");
  check(!hasReturnChart({ returnKind: "lunar", point: "sun" })(ctx).matched, "selector: lunar return emits no sun atom");
  check(hasReturnChart({ returnKind: "lunar", point: "asc", sign: lrAscSign })(ctx).matched, "selector: lunar asc sign");
  check(hasReturnChart({ returnKind: "lunar", point: "moon", house: lrMoonHouse })(ctx).matched, "selector: lunar moon house");
  check(!hasReturnChart({ returnKind: "lunar", point: "moon", house: altHouse(lrMoonHouse) })(ctx).matched, "selector: lunar moon wrong house");

  // Interpret rule firing
  const reading = interpret(ctx, [{
    id: "test-rc", version: "0.1.0", rules: [
      { id: "hit-sr-asc", when: hasReturnChart({ returnKind: "solar", point: "asc", sign: srAscSign }), text: "sr asc" },
      { id: "miss-sr-asc", when: hasReturnChart({ returnKind: "solar", point: "asc", sign: altSign(srAscSign) }), text: "miss" },
      { id: "hit-lr-moon", when: hasReturnChart({ returnKind: "lunar", point: "moon", house: lrMoonHouse }), text: "lr moon" },
    ],
  }]);
  check(reading.entries.some((e) => e.rule === "hit-sr-asc"), "interpret: solar return asc fires");
  check(!reading.entries.some((e) => e.rule === "miss-sr-asc"), "interpret: wrong solar return asc does not fire");
  check(reading.entries.some((e) => e.rule === "hit-lr-moon"), "interpret: lunar return moon fires");
}

// 3. Relocated chart & ACG lines: find a real longitude putting natal Sun tightly
// on relocated MC (orb < 1 deg), and another longitude far from Sun MC.
{
  let bestLon = 0;
  let bestOrb = 999;
  for (let lon = -180; lon < 180; lon += 0.5) {
    const c = eng.chartAt(natalJd, 40.71, lon, "whole_sign");
    const orb = Math.abs(mod(c.bodies.sun!.lon - c.angles.mc + 180, 360) - 180);
    if (orb < bestOrb) { bestOrb = orb; bestLon = lon; }
  }
  check(bestOrb < 1.0, `found real Sun-MC relocated longitude (orb=${bestOrb.toFixed(2)}° at lon=${bestLon})`);

  const relSunMc = eng.chartAt(natalJd, 40.71, bestLon, "whole_sign");
  const ctx = interpretationContext(natal, { relocated: relSunMc });

  const ids = new Set(ctx.atoms.map((a) => a.id));
  check(ids.size === ctx.atoms.length, "locational: all atom IDs unique");

  const relAscSign = SIGNS[Math.floor(mod(relSunMc.angles.asc, 360) / 30)].toLowerCase();
  const relMcSign = SIGNS[Math.floor(mod(relSunMc.angles.mc, 360) / 30)].toLowerCase();
  const altSign = (s: string) => (s === "aries" ? "taurus" : "aries");

  const locAtoms = ctx.atoms.filter((a): a is LocationalAtom => a.kind === "locational");
  check(locAtoms.some((a) => a.id === "locational:relocated:asc" && a.sign === relAscSign), "relocated asc atom");
  check(locAtoms.some((a) => a.id === "locational:relocated:mc" && a.sign === relMcSign), "relocated mc atom");

  const sunMcAtom = locAtoms.find((a) => a.id === "locational:line:sun:mc");
  check(!!sunMcAtom && sunMcAtom.mode === "line" && sunMcAtom.body === "sun" && sunMcAtom.angle === "mc", "Sun-MC ACG line atom emitted");
  check(
    sunMcAtom !== undefined && sunMcAtom.orb !== undefined && Math.abs(sunMcAtom.orb - Math.round(bestOrb * 100) / 100) < 1e-9,
    "Sun-MC orb rounded to 2 decimals",
  );

  // Selector positive & negative checks
  check(hasLocational({ mode: "relocatedAngle", angle: "asc", sign: relAscSign })(ctx).matched, "selector: relocated asc");
  check(!hasLocational({ mode: "relocatedAngle", angle: "asc", sign: altSign(relAscSign) })(ctx).matched, "selector: relocated asc wrong sign");
  check(hasLocational({ mode: "relocatedAngle", angle: "mc", sign: relMcSign })(ctx).matched, "selector: relocated mc");
  check(hasLocational({ mode: "line", body: "sun", angle: "mc" })(ctx).matched, "selector: Sun MC line");
  check(!hasLocational({ mode: "line", body: "sun", angle: "ic" })(ctx).matched, "selector: Sun IC does not fire on Sun MC");
  check(hasLocational({ mode: "line", body: "sun", angle: "mc", maxOrb: 1.5 })(ctx).matched, "selector: maxOrb allows tight line");

  // Orb cap test: shift longitude by 1.5° so Sun-MC orb is ~1.5° (passes default 2.5°, fails acgMaxOrb: 0.5 and selector maxOrb: 0.5)
  const relNear = eng.chartAt(natalJd, 40.71, bestLon + 1.5, "whole_sign");
  const nearOrb = Math.abs(mod(relNear.bodies.sun!.lon - relNear.angles.mc + 180, 360) - 180);
  check(nearOrb > 0.8 && nearOrb < 2.4, `shifted Sun-MC orb in (0.8, 2.4) (got ${nearOrb.toFixed(2)}°)`);
  const ctxDefault = interpretationContext(natal, { relocated: relNear });
  check(hasLocational({ mode: "line", body: "sun", angle: "mc" })(ctxDefault).matched, "orb cap: fires under default 2.5°");
  check(!hasLocational({ mode: "line", body: "sun", angle: "mc", maxOrb: 0.5 })(ctxDefault).matched, "orb cap: selector maxOrb=0.5 filters out");
  const ctxTight = interpretationContext(natal, { relocated: relNear, acgMaxOrb: 0.5 });
  check(!hasLocational({ mode: "line", body: "sun", angle: "mc" })(ctxTight).matched, "orb cap: acgMaxOrb=0.5 suppresses emission");

  // Negative location (90° away in longitude): Sun-MC line must NOT fire
  const farLon = ((bestLon + 90 + 180) % 360) - 180;
  const relFar = eng.chartAt(natalJd, 40.71, farLon, "whole_sign");
  const ctxFar = interpretationContext(natal, { relocated: relFar });
  check(!hasLocational({ mode: "line", body: "sun", angle: "mc" })(ctxFar).matched, "far location: Sun-MC line does not fire");
}

console.log(`\n${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
