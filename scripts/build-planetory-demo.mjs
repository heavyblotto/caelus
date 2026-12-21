#!/usr/bin/env node
/**
 * Bundle the standalone Caelus x Planetory 0.2.0 Three.js WebGL2 runtime and
 * surface worker.
 *
 * Compiles:
 *   - apps/web/widget/planetory-runtime.mjs -> apps/web/public/demos/planetory-runtime.mjs
 *   - apps/web/widget/planetory-worker.mjs  -> apps/web/public/demos/planetory-worker.mjs
 *
 * The /instruments/world-almanac page imports the runtime lazily in the browser
 * only, so Three.js and Planetory add zero bytes to SSR, Cloudflare Workers, or
 * any other route on ephemengine.com.
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(ROOT, "apps", "web", "public", "demos");
mkdirSync(outDir, { recursive: true });

// Resolve Planetory's MIT license from apps/web first (Vercel installs
// apps/web deps locally), then fall back to the repo root where workspaces
// hoist devDependencies, or ESM import.meta.resolve("planetory").
const licensePath = (() => {
  const candidates = [
    join(ROOT, "apps", "web", "node_modules", "planetory", "LICENSE"),
    join(ROOT, "node_modules", "planetory", "LICENSE"),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  const resolved = fileURLToPath(import.meta.resolve("planetory"));
  return join(dirname(resolved), "..", "LICENSE");
})();

const license = readFileSync(licensePath, "utf8").trim().replaceAll("*/", "* /");
const banner = {
  js: `/*!\nPlanetory 0.2.0 (https://github.com/oscar-green/planetory) - MIT License\n\n${license}\n*/`,
};

const targets = [
  {
    name: "runtime",
    entry: join(ROOT, "apps", "web", "widget", "planetory-runtime.mjs"),
    outfile: join(outDir, "planetory-runtime.mjs"),
  },
  {
    name: "worker",
    entry: join(ROOT, "apps", "web", "widget", "planetory-worker.mjs"),
    outfile: join(outDir, "planetory-worker.mjs"),
  },
];

const results = await Promise.all(
  targets.map(async (t) => {
    await build({
      entryPoints: [t.entry],
      outfile: t.outfile,
      bundle: true,
      format: "esm",
      platform: "browser",
      target: ["es2022"],
      minify: true,
      legalComments: "eof",
      banner,
      logLevel: "warning",
    });
    const raw = readFileSync(t.outfile);
    const gz = gzipSync(raw, { level: 9 });
    return {
      name: t.name,
      rel: t.outfile.replace(ROOT + "/", ""),
      rawKb: (raw.length / 1024).toFixed(1),
      gzKb: (gz.length / 1024).toFixed(1),
    };
  }),
);

for (const r of results) {
  console.log(`planetory ${r.name} bundled -> ${r.rel} (${r.rawKb} KB raw, ${r.gzKb} KB gz)`);
}
