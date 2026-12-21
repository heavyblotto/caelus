#!/usr/bin/env node
/**
 * Build standalone browser ESM bundles for Planetory 0.2.0 and Procedural
 * Planets 0.7.0 against three@0.187.0, mirroring scripts/build-astrobotany-demo.mjs.
 * Measures exact raw + gzipped sizes and audits metafiles for duplicate three
 * copies and unexpected runtime deps.
 */
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const DIR = dirname(fileURLToPath(import.meta.url));
const DIST = join(DIR, "dist");
mkdirSync(DIST, { recursive: true });

const targets = [
  {
    name: "planetory-minimal",
    entry: join(DIR, "planetory-minimal.mjs"),
    out: join(DIST, "planetory-minimal.mjs"),
  },
  {
    name: "planetory-worker",
    entry: join(DIR, "planetory-worker.mjs"),
    out: join(DIST, "planetory-worker.mjs"),
  },
  {
    name: "planetory-spike",
    entry: join(DIR, "planetory-spike.mjs"),
    out: join(DIST, "planetory-spike.mjs"),
  },
  {
    name: "procedural-planets-minimal",
    entry: join(DIR, "procedural-planets-minimal.mjs"),
    out: join(DIST, "procedural-planets-minimal.mjs"),
  },
  {
    name: "procedural-planets-spike",
    entry: join(DIR, "procedural-planets-spike.mjs"),
    out: join(DIST, "procedural-planets-spike.mjs"),
  },
];

const report = {};

for (const t of targets) {
  const res = await build({
    entryPoints: [t.entry],
    outfile: t.out,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    metafile: true,
    logLevel: "warning",
  });

  const buf = readFileSync(t.out);
  const gz = gzipSync(buf, { level: 9 });
  const inputs = Object.keys(res.metafile.inputs);
  const threeFiles = inputs.filter((p) => p.includes("node_modules/three/"));
  const threeRoots = [...new Set(threeFiles.map((p) => p.split("node_modules/three/")[0] + "node_modules/three/"))];
  const hasFontsource = inputs.some((p) => p.includes("fontsource"));
  const hasFflate = inputs.some((p) => p.includes("fflate"));
  const hasTreesAddon = inputs.some((p) => p.includes("treesAddon"));
  const hasOrbitControls = inputs.some((p) => p.includes("OrbitControls"));

  report[t.name] = {
    rawBytes: buf.length,
    rawKB: +(buf.length / 1024).toFixed(1),
    gzipBytes: gz.length,
    gzipKB: +(gz.length / 1024).toFixed(1),
    inputFileCount: inputs.length,
    threeCopies: threeRoots.length,
    threeFilesCount: threeFiles.length,
    hasFontsource,
    hasFflate,
    hasTreesAddon,
    hasOrbitControls,
    warnings: res.warnings.map((w) => w.text),
  };

  console.log(
    `${t.name.padEnd(28)} raw=${(buf.length / 1024).toFixed(1).padStart(7)} KB  gzip=${(gz.length / 1024).toFixed(1).padStart(6)} KB  threeCopies=${threeRoots.length}  fflate=${hasFflate}  fontsource=${hasFontsource}`,
  );
}

// Also report combined Planetory runtime (main + worker)
report["planetory-minimal+worker"] = {
  rawBytes: report["planetory-minimal"].rawBytes + report["planetory-worker"].rawBytes,
  rawKB: +((report["planetory-minimal"].rawBytes + report["planetory-worker"].rawBytes) / 1024).toFixed(1),
  gzipBytes: report["planetory-minimal"].gzipBytes + report["planetory-worker"].gzipBytes,
  gzipKB: +((report["planetory-minimal"].gzipBytes + report["planetory-worker"].gzipBytes) / 1024).toFixed(1),
};
report["planetory-spike+worker"] = {
  rawBytes: report["planetory-spike"].rawBytes + report["planetory-worker"].rawBytes,
  rawKB: +((report["planetory-spike"].rawBytes + report["planetory-worker"].rawBytes) / 1024).toFixed(1),
  gzipBytes: report["planetory-spike"].gzipBytes + report["planetory-worker"].gzipBytes,
  gzipKB: +((report["planetory-spike"].gzipBytes + report["planetory-worker"].gzipBytes) / 1024).toFixed(1),
};

console.log(
  `${"planetory-minimal+worker".padEnd(28)} raw=${report["planetory-minimal+worker"].rawKB.toFixed(1).padStart(7)} KB  gzip=${report["planetory-minimal+worker"].gzipKB.toFixed(1).padStart(6)} KB`,
);
console.log(
  `${"planetory-spike+worker".padEnd(28)} raw=${report["planetory-spike+worker"].rawKB.toFixed(1).padStart(7)} KB  gzip=${report["planetory-spike+worker"].gzipKB.toFixed(1).padStart(6)} KB`,
);

writeFileSync(join(DIST, "bundle-report.json"), JSON.stringify(report, null, 2));
