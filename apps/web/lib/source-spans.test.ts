/** SOURCE_SPANS against engineCapabilities(). Run by scripts/test-web-libs.mjs from the repo root. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Engine, engineCapabilities } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { loadNodeData } from "caelus/node";
import { SOURCE_SPANS } from "./source-spans";

const data = [join(process.cwd(), "packages", "caelus", "data"), join(process.cwd(), "..", "..", "packages", "caelus", "data")].find(
  existsSync,
) as string;
const full = engineCapabilities(new Engine(loadNodeData(data))).bodies;
const embedded = engineCapabilities(new Engine(embeddedData)).bodies;

let checks = 0;
let failures = 0;
function same(what: string, got: unknown, want: unknown) {
  checks++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failures++;
    console.error(`FAIL ${what}: ${JSON.stringify(got)}, the engine says ${JSON.stringify(want)}`);
  }
}

for (const row of SOURCE_SPANS) {
  for (const body of row.bodies) {
    const f = full.find((b) => b.body === body)?.validated;
    same(`${body}, full data`, { from: row.full.from, to: row.full.to }, f);
    const e = embedded.find((b) => b.body === body)?.validated;
    same(`${body}, embedded data`, row.embedded && { from: row.embedded.from, to: row.embedded.to }, e);
  }
}

console.log(`source-spans: ${checks} checks, ${failures} failures`);
if (failures) process.exit(1);
