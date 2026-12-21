/**
 * Holds the names-only table the home page's world tile draws first
 * (world-names.ts) to the presets it stands in for, and checks that each world
 * has its still. Run by scripts/test-web-libs.mjs.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WORLD_DEMO_PRESETS } from "./astrobotany-worlds";
import { WORLD_NAMES } from "./world-names";

let checks = 0;
let failures = 0;
function ok(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}

ok(WORLD_NAMES.length === WORLD_DEMO_PRESETS.length, "one name entry per demo world");

// The compiled test sits in apps/web/.test-dist; the stills are in apps/web/public.
const posters = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "demos", "posters");

WORLD_DEMO_PRESETS.forEach((p, i) => {
  const n = WORLD_NAMES[i];
  ok(n?.id === p.id, `world ${i} is ${p.id} in both tables`);
  ok(n?.label === p.label, `${p.id}: label matches astrobotany-worlds.ts`);
  ok(n?.shortLabel === p.shortLabel, `${p.id}: shortLabel matches astrobotany-worlds.ts`);
  ok(n?.highlight === p.highlight, `${p.id}: highlight matches astrobotany-worlds.ts`);
  ok(existsSync(join(posters, `${p.id}.webp`)), `${p.id}: has a still in public/demos/posters`);
});

if (failures > 0) {
  console.error(`world-names: ${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`world-names: ${checks} checks passed`);
