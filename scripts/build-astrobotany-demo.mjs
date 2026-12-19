#!/usr/bin/env node
/**
 * Bundle the standalone Caelus x AstrobotanyJS Three.js WebGPU runtime.
 *
 * Compiles apps/web/widget/astrobotany-runtime.ts (Three.js WebGPU/TSL +
 * vendored AstrobotanyJS src/) into a self-contained ESM browser module at
 * apps/web/public/demos/astrobotany-runtime.mjs.
 *
 * The /worlds page imports this module lazily in the browser only, so Three.js
 * and the 421 procedural flora families add zero bytes to SSR, Cloudflare
 * Workers, or any other route on ephemengine.com.
 */
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(ROOT, "apps", "web", "widget", "astrobotany-runtime.mjs");
const outfile = join(ROOT, "apps", "web", "public", "demos", "astrobotany-runtime.mjs");

mkdirSync(dirname(outfile), { recursive: true });

const res = await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  legalComments: "eof",
  metafile: true,
  logLevel: "warning",
});

const bytes = Object.values(res.metafile.outputs).reduce((s, o) => s + o.bytes, 0);
console.log(
  `astrobotany demo runtime bundled -> ${outfile.replace(ROOT + "/", "")} (${(bytes / 1024).toFixed(0)} KB)`,
);
