#!/usr/bin/env node
/**
 * Snapshot the dated sky records from Guest Stars
 * (https://guillochon.github.io/guest-stars/) into records.json, the offline
 * input for experiment.mjs. This is the only step that touches the network,
 * and it is not part of `lab.mjs run`.
 *
 *   node lab/experiments/EXP-014-guest-stars-annals/import.mjs [page.html|url]
 *
 * Kept per record: the date as recorded, type, recording culture(s), the
 * short title, the sky region(s) the record names, the confidence grade, and
 * the citations. Dropped: the page's longer prose (detail, why), which stays
 * on Guest Stars; each row links back there.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_URL = "https://guillochon.github.io/guest-stars/";
const arg = process.argv[2] ?? SOURCE_URL;

const html = /^https?:/.test(arg)
  ? await (await fetch(arg)).text()
  : readFileSync(arg, "utf8");

const start = html.indexOf("const EVENTS");
if (start < 0) throw new Error("EVENTS array not found in page");
const open = html.indexOf("[", start);
// The array is one JSON literal; find its matching close bracket.
let depth = 0;
let inStr = false;
let end = -1;
for (let i = open; i < html.length; i++) {
  const c = html[i];
  if (inStr) {
    if (c === "\\") i++;
    else if (c === '"') inStr = false;
    continue;
  }
  if (c === '"') inStr = true;
  else if (c === "[" || c === "{") depth++;
  else if (c === "]" || c === "}") {
    depth--;
    if (depth === 0) { end = i + 1; break; }
  }
}
const events = JSON.parse(html.slice(open, end));

// Lab hygiene forbids em dashes in lab files.
const clean = (s) => String(s ?? "").replaceAll("\u2014", ", ").trim();

const records = events.map((e, i) => ({
  id: i,
  // Guest Stars writes 687 BCE as -687 (no year zero).
  year: e.year,
  when: clean(e.when),
  type: e.type,
  cultures: e.cultures ?? [],
  title: clean(e.title),
  name: clean(e.name),
  grade: e.grade ?? (e.computed ? "computed" : null),
  status: e.status ?? null,
  computed: Boolean(e.computed),
  source: clean(e.source),
  cites: (e.cites ?? []).map((c) => ({ text: clean(c.text), url: c.url || null })),
  sky: (e.sky ?? []).map((s) => ({ name: clean(s.name), ra: s.ra, dec: s.dec, r: s.r })),
}));

const out = {
  source: {
    title: "Guest stars: annals of the sky from 687 BCE to 1900",
    url: SOURCE_URL,
    author: { x: "@spallingerrer", profile: "https://x.com/spallingerrer", announcement: "https://x.com/spallingerrer/status/2134869977606066377" },
    retrieved: new Date().toISOString().slice(0, 10),
    note: "Record list snapshot used as experiment input. Titles, dates, sky regions, grades and citations are Guest Stars' own; see the source page for each record's full text.",
  },
  count: records.length,
  records,
};
writeFileSync(join(HERE, "records.json"), JSON.stringify(out));
console.log(`wrote ${records.length} records`);
