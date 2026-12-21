#!/usr/bin/env node
/**
 * Bundle the standalone Caelus x AstrobotanyJS Three.js WebGPU runtime.
 *
 * Compiles apps/web/widget/astrobotany-runtime.mjs (Three.js WebGPU/TSL +
 * vendored AstrobotanyJS src/) into a self-contained ESM browser module at
 * apps/web/public/demos/astrobotany-runtime.mjs.
 *
 * The /worlds page imports this module lazily in the browser only, so Three.js
 * and the 421 procedural flora families add zero bytes to SSR, Cloudflare
 * Workers, or any other route on ephemengine.com.
 */
import { build } from "esbuild";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(ROOT, "apps", "web", "widget", "astrobotany-runtime.mjs");
const outfile = join(ROOT, "apps", "web", "public", "demos", "astrobotany-runtime.mjs");

mkdirSync(dirname(outfile), { recursive: true });

// The MIT terms require the copyright and permission notices in every copy.
// The vendored sources carry no @license comments, so esbuild's legal-comment
// pass would drop them; put both notices at the top of the bundle instead.
const vendor = join(ROOT, "third_party", "astrobotanyjs");
const notice = [
  "AstrobotanyJS (https://github.com/AdamJSturrock/AstrobotanyJS)",
  "",
  readFileSync(join(vendor, "LICENSE"), "utf8").trim(),
  "",
  readFileSync(join(vendor, "THIRD_PARTY.md"), "utf8").trim(),
].join("\n").replaceAll("*/", "* /");


// The vendored engine and OrbitControls import bare "three", which resolves to
// the WebGL build; the runtime itself uses "three/webgpu". Bundling both puts
// two renderers' worth of three in the file (about 160 KB minified). Point the
// bare specifier at the WebGPU build so there is one copy.
// Resolve from apps/web first (Vercel installs apps/web deps locally), then
// fall back to the repo root where workspaces hoist devDependencies.
const threeWebGPU = (() => {
  try {
    return createRequire(entry).resolve("three/webgpu");
  } catch {
    return createRequire(import.meta.url).resolve("three/webgpu");
  }
})();
const oneThree = {
  name: "one-three-build",
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: threeWebGPU }));
  },
};

const res = await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  legalComments: "eof",
  banner: { js: `/*!\n${notice}\n*/` },
  plugins: [oneThree],
  metafile: true,
  logLevel: "warning",
});

const bytes = Object.values(res.metafile.outputs).reduce((s, o) => s + o.bytes, 0);
console.log(
  `astrobotany demo runtime bundled -> ${outfile.replace(ROOT + "/", "")} (${(bytes / 1024).toFixed(0)} KB)`,
);
