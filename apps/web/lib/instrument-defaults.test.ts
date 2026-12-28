/**
 * The first result of each instrument, kept as data so the first drawing of a
 * page, and its card in the gallery, need no wait. This test computes every
 * one again from the instrument's own first example and fails when the stored
 * result no longer matches.
 *
 * After changing an example or the engine, write them again from the repo root:
 *   UPDATE_INSTRUMENT_DEFAULTS=1 node scripts/test-web-libs.mjs
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { ECLIPSE_EXAMPLES, searchEclipses } from "caelus-widgets/eclipses";
import { searchVisibility, VISIBILITY_EXAMPLES } from "caelus-widgets/first-visibility";
import { scanStability, STABILITY_EXAMPLES } from "caelus-widgets/chart-stability";
import { FIELD_VERIFIER_EXAMPLES, runFieldVerifier } from "caelus-widgets/field-verifier";
import { searchSky, SKY_EXAMPLES } from "caelus-widgets/sky-dating";
import { ALMANAC_EXAMPLES, buildAlmanacEngine, computeAlmanacSnapshot, getWorldAlmanacPreset } from "./planetory-almanac";

const WEB = [join(process.cwd(), "apps", "web"), process.cwd()].find((d) => existsSync(join(d, "lib", "instruments.ts"))) as string;
const DIR = join(WEB, "lib", "instrument-defaults");
const update = process.env.UPDATE_INSTRUMENT_DEFAULTS === "1";
const engine = new Engine(embeddedData);

const DEFAULTS: Record<string, () => unknown> = {
  eclipses: () => searchEclipses(engine, ECLIPSE_EXAMPLES[0].query),
  "first-visibility": () => searchVisibility(engine, VISIBILITY_EXAMPLES[0].query),
  "uncertain-time": () => scanStability(engine, STABILITY_EXAMPLES[0].query),
  "field-verifier": () => ({ ...runFieldVerifier(engine, FIELD_VERIFIER_EXAMPLES[0].query), elapsedMs: 0 }),
  "sky-dating": () => searchSky(engine, SKY_EXAMPLES[0].query),
  // How many records the Guest Stars demo has in each 50 years, for its card.
  "guest-stars": () => {
    const { rows } = JSON.parse(readFileSync(join(WEB, "public", "demos", "guest-stars.json"), "utf8")) as { rows: Array<{ year: number }> };
    const [from, step] = [-700, 50];
    const counts = Array.from({ length: 52 }, () => 0);
    for (const { year } of rows) counts[Math.floor((year - from) / step)]++;
    return { from, step, counts, total: rows.length };
  },
  "world-almanac": () => {
    const { world, lat, lonEast } = ALMANAC_EXAMPLES[0].query;
    const preset = getWorldAlmanacPreset(world);
    return computeAlmanacSnapshot(buildAlmanacEngine(embeddedData, preset), preset, lat, lonEast);
  },
};

/** The first difference between two JSON values, or null. Numbers may differ
 *  in the last digits, which depend on the machine's maths library. */
function difference(a: unknown, b: unknown, path = ""): string | null {
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)) ? null : `${path}: ${a} and ${b}`;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const d = difference(x[k], y[k], `${path}/${k}`);
      if (d) return d;
    }
    return null;
  }
  return a === b ? null : `${path}: ${String(a)} and ${String(b)}`;
}

let failures = 0;
for (const [name, compute] of Object.entries(DEFAULTS)) {
  const file = join(DIR, `${name}.json`);
  const text = JSON.stringify(await compute());
  if (update) writeFileSync(file, `${text}\n`);
  const stored = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const d = difference(stored, JSON.parse(text));
  if (d) {
    failures++;
    console.error(`FAIL ${name}: the stored result is out of date at ${d}`);
  }
}
console.log(`instrument defaults: ${Object.keys(DEFAULTS).length} results, ${failures} failures`);
if (failures) process.exit(1);
