#!/usr/bin/env node
/**
 * Captures the still of each demo world (apps/web/public/demos/posters) from
 * the live stage's own runtime, sky, and opening view, so the picture on Home
 * and Games is the frame the 3D scene starts from.
 *
 * Run it after changing a world in apps/web/lib/astrobotany-worlds.ts or the
 * runtime in apps/web/widget, and look at the results. It needs Google Chrome
 * with WebGPU, and Playwright, which is not a dependency of this repo:
 *
 *   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/capture-world-stills.mjs [world-id ...]
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = join(ROOT, "apps", "web");
const OUT = join(WEB, "public", "demos", "posters");
const WIDTH = 1200;
const HEIGHT = 520;

const require = createRequire(join(WEB, "package.json"));
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const three = require.resolve("three/webgpu");

const page = `
import { mountAstrobotanyStage } from "./widget/astrobotany-runtime.mjs";
import { WORLD_DEMO_PRESETS, buildWorldEngine, diagnosePreset, evaluateWorldSky } from "./lib/astrobotany-worlds";
import { skyPressuresOf } from "./lib/sky-pressures";
import { skyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";
const stage = mountAstrobotanyStage(document.getElementById("stage"));
window.worldIds = WORLD_DEMO_PRESETS.map((p) => p.id);
window.show = async (id) => {
  const s = await stage;
  const p = WORLD_DEMO_PRESETS.find((x) => x.id === id);
  const engine = buildWorldEngine(embeddedData, p);
  const climate = skyClimate(engine, p.lat, p.lon, { elevationM: p.elevationM, bins: 24, samplesPerDay: 12 });
  const info = await s.loadPlanet(p.planetName, p.defaultSeed, { pressures: skyPressuresOf(climate) });
  s.applySky({ mode: "caelus", staticNight: false, ...evaluateWorldSky(engine, p, p.startJd, diagnosePreset(p)) });
  s.frameView(p.view);
  for (let i = 0; i < 60; i++) await s.nextFrame();
  return info.backend + ", " + info.totalPlants + " plants";
};`;

const { outputFiles } = await build({
  stdin: { contents: page, resolveDir: WEB, loader: "ts" },
  bundle: true,
  write: false,
  format: "esm",
  logLevel: "warning",
  plugins: [{ name: "one-three-build", setup: (b) => b.onResolve({ filter: /^three$/ }, () => ({ path: three })) }],
});

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-gpu", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist"],
});
try {
  const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2 });
  // Served from a made-up local address: WebGPU needs a secure origin, not a real server.
  await tab.route("http://localhost:39999/**", (route) =>
    route.request().url().endsWith("/page.js")
      ? route.fulfill({ contentType: "text/javascript", body: outputFiles[0].text })
      : route.fulfill({
          contentType: "text/html",
          body: `<body style="margin:0"><div id="stage" style="width:${WIDTH}px;height:${HEIGHT}px"></div><script type="module" src="/page.js"></script>`,
        }),
  );
  await tab.goto("http://localhost:39999/");
  await tab.waitForFunction(() => window.show);
  const ids = process.argv.length > 2 ? process.argv.slice(2) : await tab.evaluate(() => window.worldIds);
  for (const id of ids) {
    const info = await tab.evaluate((x) => window.show(x), id);
    const shot = await tab.screenshot();
    const large = await sharp(shot).webp({ quality: 82 }).toFile(join(OUT, `${id}.webp`));
    const small = await sharp(shot).resize(WIDTH).webp({ quality: 82 }).toFile(join(OUT, `${id}-${WIDTH}.webp`));
    console.log(`${id}: ${info}, ${Math.round(large.size / 1024)} KB and ${Math.round(small.size / 1024)} KB`);
  }
} finally {
  await browser.close();
}
