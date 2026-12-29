/**
 * Raja and Dhana yoga projection via enrichContextOptions -> interpretationContext.
 * Verifies that sidereal/Vedic enrichment emits `yoga:raja` and `yoga:dhana`
 * atoms with deduplicated participating lords whenever rajaYogasAt / dhanaYogasAt
 * detect them, matches `hasYoga({ yoga: "raja" | "dhana" })`, keeps atom IDs
 * unique when multiple lord pairs exist, and does NOT fire falsely on charts
 * without them (or when Vedic enrichment is disabled).
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { julianDay } from "../src/core.js";
import { Engine } from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { rajaYogasAt, dhanaYogasAt } from "../src/rajayoga.js";
import { enrichContextOptions } from "../src/interpretation-enrich.js";
import { interpretationContext, type YogaAtom } from "../src/interpretation.js";
import { hasYoga, interpret } from "../src/interpret.js";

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

const NYC = { lat: 40.71, lonEast: -74.01 };
const TAMPA = { lat: 27.95, lonEast: -82.46 };

const yogaSource = {
  id: "test-raja-dhana",
  version: "0.1.0",
  rules: [
    { id: "vedic:yoga:raja", when: hasYoga({ yoga: "raja" }), text: "Raja yoga present." },
    { id: "vedic:yoga:dhana", when: hasYoga({ yoga: "dhana" }), text: "Dhana yoga present." },
  ],
};

function projectVedic(jd: number, loc: { lat: number; lonEast: number }) {
  const natal = eng.chartAt(jd, loc.lat, loc.lonEast, { zodiac: "sidereal:lahiri" });
  const enr = enrichContextOptions(
    eng,
    natal,
    { jd, lat: loc.lat, lonEast: loc.lonEast },
    { transits: false, transitHouses: false, stations: false, returns: false, lunations: false, timelords: false },
  );
  return interpretationContext(natal, enr);
}

// 1. Tampa chart (rajayoga-golden.json): Raja yoga present, Dhana yoga absent.
{
  const jd = julianDay(1990, 6, 10, 14, 30, 0);
  const { raja } = rajaYogasAt(eng, jd, TAMPA.lat, TAMPA.lonEast);
  const dhana = dhanaYogasAt(eng, jd, TAMPA.lat, TAMPA.lonEast);
  check(raja.length > 0 && dhana.length === 0, "tampa oracle: raja present, dhana absent");

  const ctx = projectVedic(jd, TAMPA);
  const rajaAtoms = ctx.atoms.filter((a): a is YogaAtom => a.kind === "yoga" && a.yoga === "raja");
  const dhanaAtoms = ctx.atoms.filter((a): a is YogaAtom => a.kind === "yoga" && a.yoga === "dhana");
  check(rajaAtoms.length === 1, "tampa: emits exactly one yoga:raja atom");
  check(rajaAtoms[0]?.id === "yoga:raja", "tampa: atom id is yoga:raja");
  check(
    JSON.stringify(rajaAtoms[0]?.planets) === JSON.stringify(["jupiter", "moon"]),
    "tampa: raja planets match detected lords",
  );
  check(dhanaAtoms.length === 0, "tampa: does not emit yoga:dhana");
  check(hasYoga({ yoga: "raja" })(ctx).matched, "tampa: hasYoga({ yoga: 'raja' }) matches");
  check(hasYoga({ yoga: "raja", body: "moon" })(ctx).matched, "tampa: hasYoga matches participating lord");
  check(!hasYoga({ yoga: "dhana" })(ctx).matched, "tampa: hasYoga({ yoga: 'dhana' }) does not match");

  const reading = interpret(ctx, [yogaSource]);
  check(reading.entries.some((e) => e.rule === "vedic:yoga:raja"), "tampa: vedic:yoga:raja rule fires");
  check(!reading.entries.some((e) => e.rule === "vedic:yoga:dhana"), "tampa: vedic:yoga:dhana rule does not fire");
}

// 2. Dhana-only chart (1990-03-07 12:00 UT, NYC): Dhana present, Raja absent.
{
  const jd = julianDay(1990, 3, 7, 12, 0, 0);
  const { raja } = rajaYogasAt(eng, jd, NYC.lat, NYC.lonEast);
  const dhana = dhanaYogasAt(eng, jd, NYC.lat, NYC.lonEast);
  check(raja.length === 0 && dhana.length > 0, "dhana-only oracle: dhana present, raja absent");

  const ctx = projectVedic(jd, NYC);
  const rajaAtoms = ctx.atoms.filter((a): a is YogaAtom => a.kind === "yoga" && a.yoga === "raja");
  const dhanaAtoms = ctx.atoms.filter((a): a is YogaAtom => a.kind === "yoga" && a.yoga === "dhana");
  check(rajaAtoms.length === 0, "dhana-only: does not emit yoga:raja");
  check(dhanaAtoms.length === 1, "dhana-only: emits exactly one yoga:dhana atom");
  check(dhanaAtoms[0]?.id === "yoga:dhana", "dhana-only: atom id is yoga:dhana");
  const expectedLords = [...new Set(dhana.flatMap((y) => y.lords))].sort();
  check(
    JSON.stringify(dhanaAtoms[0]?.planets) === JSON.stringify(expectedLords),
    "dhana-only: dhana planets match detected lords",
  );
  check(hasYoga({ yoga: "dhana" })(ctx).matched, "dhana-only: hasYoga({ yoga: 'dhana' }) matches");
  check(!hasYoga({ yoga: "raja" })(ctx).matched, "dhana-only: hasYoga({ yoga: 'raja' }) does not match");

  const reading = interpret(ctx, [yogaSource]);
  check(reading.entries.some((e) => e.rule === "vedic:yoga:dhana"), "dhana-only: vedic:yoga:dhana rule fires");
  check(!reading.entries.some((e) => e.rule === "vedic:yoga:raja"), "dhana-only: vedic:yoga:raja rule does not fire");
}

// 3. Multi-pair chart (1990-01-02 18:00 UT, NYC): multiple Raja and Dhana pairs
// collapse into one yoga:raja atom and one yoga:dhana atom with unique atom IDs.
{
  const jd = julianDay(1990, 1, 2, 18, 0, 0);
  const { raja } = rajaYogasAt(eng, jd, NYC.lat, NYC.lonEast);
  const dhana = dhanaYogasAt(eng, jd, NYC.lat, NYC.lonEast);
  check(raja.length >= 2 && dhana.length >= 2, "multi-pair oracle: >=2 raja and >=2 dhana pairs");

  const ctx = projectVedic(jd, NYC);
  const ids = new Set(ctx.atoms.map((a) => a.id));
  check(ids.size === ctx.atoms.length, "multi-pair: all atom IDs remain unique");

  const rajaAtoms = ctx.atoms.filter((a): a is YogaAtom => a.kind === "yoga" && a.yoga === "raja");
  const dhanaAtoms = ctx.atoms.filter((a): a is YogaAtom => a.kind === "yoga" && a.yoga === "dhana");
  check(rajaAtoms.length === 1 && dhanaAtoms.length === 1, "multi-pair: one atom each for raja and dhana");
  check(
    JSON.stringify(rajaAtoms[0]?.planets) === JSON.stringify([...new Set(raja.flatMap((y) => y.lords))].sort()),
    "multi-pair: raja planets deduplicated and sorted",
  );
  check(
    JSON.stringify(dhanaAtoms[0]?.planets) === JSON.stringify([...new Set(dhana.flatMap((y) => y.lords))].sort()),
    "multi-pair: dhana planets deduplicated and sorted",
  );
}

// 4. Neither-yoga chart (1990-03-03 12:00 UT, NYC): neither fires falsely.
{
  const jd = julianDay(1990, 3, 3, 12, 0, 0);
  const { raja } = rajaYogasAt(eng, jd, NYC.lat, NYC.lonEast);
  const dhana = dhanaYogasAt(eng, jd, NYC.lat, NYC.lonEast);
  check(raja.length === 0 && dhana.length === 0, "neither oracle: no raja or dhana yoga");

  const ctx = projectVedic(jd, NYC);
  check(!hasYoga({ yoga: "raja" })(ctx).matched, "neither: hasYoga({ yoga: 'raja' }) does not match");
  check(!hasYoga({ yoga: "dhana" })(ctx).matched, "neither: hasYoga({ yoga: 'dhana' }) does not match");
  const reading = interpret(ctx, [yogaSource]);
  check(reading.entries.length === 0, "neither: neither raja nor dhana rule fires");
}

// 5. Tropical chart with default vedic flag (disabled) does not emit yoga atoms;
// explicit { vedic: true } enables them even on a tropical base chart.
{
  const jd = julianDay(1990, 1, 2, 18, 0, 0);
  const tropical = eng.chartAt(jd, NYC.lat, NYC.lonEast, { zodiac: "tropical" });
  const offEnr = enrichContextOptions(
    eng, tropical, { jd, lat: NYC.lat, lonEast: NYC.lonEast },
    { transits: false, transitHouses: false, stations: false, returns: false, lunations: false, timelords: false },
  );
  const offCtx = interpretationContext(tropical, offEnr);
  check(!hasYoga({ yoga: "raja" })(offCtx).matched && !hasYoga({ yoga: "dhana" })(offCtx).matched,
    "tropical default: no raja/dhana atoms emitted");

  const onEnr = enrichContextOptions(
    eng, tropical, { jd, lat: NYC.lat, lonEast: NYC.lonEast },
    { transits: false, transitHouses: false, stations: false, returns: false, lunations: false, timelords: false, vedic: true },
  );
  const onCtx = interpretationContext(tropical, onEnr);
  check(hasYoga({ yoga: "raja" })(onCtx).matched && hasYoga({ yoga: "dhana" })(onCtx).matched,
    "tropical with vedic:true: raja and dhana atoms emitted");
}

console.log(`\n${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
