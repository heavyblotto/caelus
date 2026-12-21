#!/usr/bin/env node
/**
 * Build apps/web/public/demos/guest-stars.json for /lab/guest-stars from the
 * committed EXP-014 receipt (lab/experiments/EXP-014-guest-stars-annals):
 * the Guest Stars record snapshot joined to Caelus's per-record checks and
 * sky-view scenes. Only records with a scene (dated and located) ship.
 *
 * The page fetches this file in the browser, so the record list adds nothing
 * to the server-rendered HTML.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXP = join(ROOT, "lab", "experiments", "EXP-014-guest-stars-annals");
const outDir = join(ROOT, "apps", "web", "public", "demos");

const { records, source } = JSON.parse(readFileSync(join(EXP, "records.json"), "utf8"));
const results = JSON.parse(readFileSync(join(EXP, "results.json"), "utf8"));
const byId = new Map(records.map((r) => [r.id, r]));

const rows = results.rows
  .filter((row) => row.scene)
  .map((row) => {
    const r = byId.get(row.id);
    return {
      id: row.id,
      year: r.year,
      when: r.when,
      type: r.type,
      cultures: r.cultures,
      title: r.title,
      grade: r.grade,
      source: r.source,
      cites: r.cites,
      site: row.site,
      lat: row.lat,
      lon: row.lon,
      precision: row.precision,
      test: row.test,
      verdict: row.verdict,
      numbers: row.numbers,
      scene: row.scene,
    };
  });

const out = {
  source,
  run: { at: results.run_at, sha: results.git_sha, status: results.status },
  tests: results.tests,
  parameters: { showerTolerance: results.parameters.shower_tolerance_deg },
  rows,
};

mkdirSync(outDir, { recursive: true });
const file = join(outDir, "guest-stars.json");
writeFileSync(file, JSON.stringify(out));
console.log(`guest-stars.json: ${rows.length} records`);
