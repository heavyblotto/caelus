#!/usr/bin/env node
/**
 * Checks that every page shows its subject on the first screen.
 *
 * Opens each page at a desktop and a phone size and measures the first element
 * marked `data-figure` inside <main> (components/Opener.tsx marks its own). A
 * page passes when that figure starts high enough and enough of it is visible,
 * or when a smaller figure is visible whole. It also fails a page that errors
 * or scrolls sideways. Targets come from apps/web/DESIGN.md, "The first screen".
 *
 * Playwright is not a dependency of this repo. Point the script at an installed
 * copy, and at a browser if Playwright cannot find its own:
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/check-fold.mjs
 *   node scripts/check-fold.mjs --playwright <path> --chromium <binary> \
 *     --base http://localhost:3100 [--json out.json] [/games /docs ...]
 *
 * Addresses after the options limit the run to those pages. Exits 1 when any
 * page misses its target, 2 when the script cannot run.
 */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const LANDING = { desktop: { top: 300, visible: 400 }, phone: { top: 420, visible: 240 } };
// The row of examples sits above an instrument's figure.
const INSTRUMENT = { desktop: { top: 340, visible: 400 }, phone: { top: 420, visible: 240 } };
const EVIDENCE = LANDING;

const PAGES = {
  "/": LANDING,
  "/games": LANDING,
  "/developers": LANDING,
  "/ephemeris-engine": LANDING,
  "/instruments": LANDING,
  "/features": LANDING,
  "/blog": LANDING,
  "/docs": LANDING,
  "/instruments/eclipses": INSTRUMENT,
  "/instruments/first-visibility": INSTRUMENT,
  "/instruments/uncertain-time": INSTRUMENT,
  "/instruments/sky-dating": INSTRUMENT,
  "/instruments/field-verifier": INSTRUMENT,
  "/instruments/world-almanac": INSTRUMENT,
  "/validation": EVIDENCE,
  "/provenance": EVIDENCE,
  "/how-it-was-built": EVIDENCE,
  "/lab": EVIDENCE,
};

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

const opts = {
  playwright: process.env.PLAYWRIGHT,
  chromium: process.env.CHROMIUM,
  base: process.env.BASE ?? "http://localhost:3100",
  json: undefined,
};
const only = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) {
    const name = args[i].slice(2);
    if (!(name in opts) || args[i + 1] === undefined) {
      console.error(`check-fold: unknown option or missing value: ${args[i]}`);
      process.exit(2);
    }
    opts[name] = args[++i];
  } else only.push(args[i]);
}

const unknown = only.filter((p) => !(p in PAGES));
if (unknown.length) {
  console.error(`check-fold: no target for ${unknown.join(", ")}. Add it to PAGES.`);
  process.exit(2);
}

async function loadChromium() {
  const require = createRequire(import.meta.url);
  try {
    const entry = require.resolve(opts.playwright ? resolve(opts.playwright) : "playwright");
    const mod = await import(pathToFileURL(entry).href);
    return mod.chromium ?? mod.default.chromium;
  } catch (err) {
    console.error(
      `check-fold: could not load Playwright (${err.message.split("\n")[0]}).\n` +
        "Set PLAYWRIGHT or pass --playwright with the path of an installed playwright package.",
    );
    process.exit(2);
  }
}

/** Runs in the page. */
function measure(viewportHeight) {
  const main = document.querySelector("main");
  const fig = [...(main?.querySelectorAll("[data-figure]") ?? [])].find((e) => e.getClientRects().length);
  const r = fig?.getBoundingClientRect();
  return {
    figure: r && {
      top: Math.round(r.top + scrollY),
      height: Math.round(r.height),
      visible: Math.max(0, Math.round(Math.min(viewportHeight, r.bottom + scrollY) - (r.top + scrollY))),
      summedLineOnly:
        !!fig.querySelector(".summed-line") && !fig.querySelector("svg:not(.summed-line), canvas, img, pre, table"),
    },
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
}

function problems(m, target, errors) {
  const out = [];
  const f = m.figure;
  if (!f) out.push("no [data-figure] on the page");
  else {
    if (f.summedLineOnly) out.push("the summed line does not count as the figure");
    if (f.top > target.top) out.push(`starts at ${f.top}, target ${target.top}`);
    if (f.visible < target.visible && f.visible < f.height)
      out.push(`${f.visible}px visible, target ${target.visible}`);
  }
  if (m.overflow > 0) out.push(`scrolls sideways by ${m.overflow}px`);
  if (errors.length) out.push(`page error: ${errors[0].slice(0, 120)}`);
  return out;
}

const chromium = await loadChromium();
const browser = await chromium.launch({
  executablePath: opts.chromium,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const results = [];
let failures = 0;
for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  const context = await browser.newContext({ viewport });
  for (const [path, targets] of Object.entries(PAGES)) {
    if (only.length && !only.includes(path)) continue;
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    let m = { overflow: 0 };
    let bad;
    try {
      const res = await page.goto(opts.base.replace(/\/$/, "") + path, { waitUntil: "load", timeout: 60000 });
      await page.waitForTimeout(1500);
      m = await page.evaluate(measure, viewport.height);
      bad = problems(m, targets[name], errors);
      if (res && res.status() !== 200) bad.unshift(`status ${res.status()}`);
    } catch (err) {
      bad = [String(err).split("\n")[0]];
    }
    await page.close();
    if (bad.length) failures++;
    results.push({ viewport: name, path, ...m, problems: bad });
    const where = m.figure ? `top ${m.figure.top}, ${m.figure.visible} of ${m.figure.height}px visible` : "";
    console.log(`${bad.length ? "FAIL" : "ok  "} ${name.padEnd(7)} ${path.padEnd(32)} ${bad.length ? bad.join("; ") : where}`);
  }
  await context.close();
}
await browser.close();
if (opts.json) writeFileSync(opts.json, JSON.stringify(results, null, 1) + "\n");
console.log(`\ncheck-fold: ${results.length - failures} of ${results.length} pass`);
process.exit(failures ? 1 : 0);
