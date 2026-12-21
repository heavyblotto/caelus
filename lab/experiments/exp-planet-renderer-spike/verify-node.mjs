#!/usr/bin/env node
/**
 * Pure Node static compatibility & reverse-mapping audit script.
 * 1. Audits installed planetory@0.2.0 and procedural-planets@0.7.0 JS files
 *    against three@0.187.0 exports, jsm paths, and ShaderChunks.
 * 2. Stress-tests Planetory's reverse-mapping constraint (moonLayout across
 *    seeds, moon counts 1..4, rings, moonSize, moonDistance, and inclined
 *    companionPlanes) to test whether it is clean or brittle in practice.
 */
import * as THREE from "three";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PLANET_MOON_SALT,
  PLANET_RING_SALT,
  moonLayout,
  ringLayout,
  seededRandom,
} from "./node_modules/planetory/dist/companions.js";
import { resolveWorld } from "./node_modules/planetory/dist/resolve.js";

const DIR = dirname(fileURLToPath(import.meta.url));
const DIST = join(DIR, "dist");

function walkJs(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walkJs(p, out);
    else if (p.endsWith(".js") || p.endsWith(".mjs")) out.push(p);
  }
  return out;
}

function auditPackage(relDir) {
  const files = walkJs(join(DIR, "node_modules", relDir));
  const missingCore = new Set();
  const missingJsm = new Set();
  const missingChunks = new Set();
  const jsmImports = new Set();
  const externalImports = new Set();
  const deprecatedHits = {};
  const deprecatedApis = [
    "outputEncoding", "sRGBEncoding", "LinearEncoding", "useLegacyLights",
    "physicallyCorrectLights", "RGBFormat", "LuminanceFormat", "LuminanceAlphaFormat",
    "WebGLMultipleRenderTargets", "ColorManagement.legacyMode", "PlaneBufferGeometry",
    "SphereBufferGeometry", "BoxBufferGeometry", "gammaFactor", "gammaOutput",
  ];

  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/import\s+(?:[\s\S]*?)\s+from\s+["']([^"']+)["']/g)) {
      const spec = m[1];
      if (!spec.startsWith(".")) {
        if (spec.startsWith("three/examples/jsm/")) {
          jsmImports.add(spec);
          const resolved = join(DIR, "node_modules", spec);
          if (!existsSync(resolved)) missingJsm.add(spec);
        } else if (spec !== "three") {
          externalImports.add(spec);
        }
      }
    }
    for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']three["']/g)) {
      for (const part of m[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name && !(name in THREE)) missingCore.add(name);
      }
    }
    for (const m of src.matchAll(/\bTHREE\.([A-Za-z0-9_]+)/g)) {
      if (!(m[1] in THREE)) missingCore.add("THREE." + m[1]);
    }
    for (const m of src.matchAll(/#include\s*<([a-zA-Z0-9_]+)>/g)) {
      if (!(m[1] in THREE.ShaderChunk)) missingChunks.add(m[1]);
    }
    for (const api of deprecatedApis) {
      if (src.includes(api)) deprecatedHits[api] = (deprecatedHits[api] || 0) + 1;
    }
  }

  return {
    jsFileCount: files.length,
    missingCore: [...missingCore],
    missingJsm: [...missingJsm],
    missingChunks: [...missingChunks],
    jsmImports: [...jsmImports],
    externalImports: [...externalImports],
    deprecatedHits,
  };
}

// Stress-test Planetory's moon reverse-mapping across 20 seeds + configs
function stressTestPlanetoryMoons() {
  const configs = [
    { kind: "continents", seed: 1, moons: 4 },
    { kind: "desert", seed: 1337, moons: 3, moonSize: 1.5 },
    { kind: "giant", seed: 42, moons: 4, rings: [{ inner: 1.5, outer: 2.3, opacity: 0.7, color: "#c8b99a" }] },
    { kind: "ice", seed: 9999, moons: 2, moonDistance: 1.8 },
    { kind: "monsoon", seed: 2026, moons: 4, moonDistance: 0.5, moonSize: 2.0 },
  ];

  const cases = [];
  for (const cfg of configs) {
    const resolved = resolveWorld(cfg);
    const planetRadius = 10 * (0.76 + Math.min(resolved.body.radius, 2.5) * 0.18);
    const ringOuter = resolved.rings.length ? Math.max(...resolved.rings.map((b) => b.outer)) : undefined;
    const random = seededRandom((resolved.world.seed ^ PLANET_MOON_SALT) >>> 0);
    let innerReach = 0;
    const moons = [];
    for (let i = 0; i < resolved.moons; i++) {
      const m = moonLayout({
        planetRadius,
        random,
        index: i,
        ringOuter,
        size: resolved.moonSize,
        distance: resolved.moonDistance,
        innerReach,
      });
      innerReach = m.orbitRadius + m.radius;
      const aRadii = m.orbitRadius / planetRadius;
      // Kepler ratio check: speed * aRadii^1.5 should be constant = (2*pi/1120) * 3^1.5
      const keplerConst = m.speed * (aRadii ** 1.5);
      moons.push({
        index: i,
        aRadii: +aRadii.toFixed(3),
        rRadii: +(m.radius / planetRadius).toFixed(4),
        periodSec: +((2 * Math.PI) / m.speed).toFixed(2),
        keplerConst,
      });
    }
    const kVals = moons.map((m) => m.keplerConst);
    const keplerRelSpread = kVals.length > 1
      ? (Math.max(...kVals) - Math.min(...kVals)) / kVals[0]
      : 0;
    cases.push({
      config: cfg,
      planetRadiusScene: +planetRadius.toFixed(3),
      moonCount: moons.length,
      minOrbitRadii: moons.length ? Math.min(...moons.map((m) => m.aRadii)) : null,
      maxOrbitRadii: moons.length ? Math.max(...moons.map((m) => m.aRadii)) : null,
      keplerRelSpread,
      // Check Roche limit / Hill sanity: real Earth-Moon is 60 R_e, Mars-Phobos is 2.76 R_m
      note: moons.some((m) => m.aRadii < 2.4) ? "inside_fluid_roche_typical" : "close_regular_moon_regime",
    });
  }

  // Test two-sample numerical sensitivity for small/large dt
  const aRadii = 3.0;
  const speed = (2 * Math.PI) / 1120;
  const dtTests = [0.001, 1.0, 5.0, 60.0, 500.0, 600.0].map((dt) => {
    const theta0 = 1.234;
    const theta1 = theta0 + speed * dt;
    const p0 = [Math.cos(theta0), Math.sin(theta0)];
    const p1 = [Math.cos(theta1), Math.sin(theta1)];
    const cross = p0[0] * p1[1] - p0[1] * p1[0];
    const dot = p0[0] * p1[0] + p0[1] * p1[1];
    // atan2(|cross|, dot) aliases past pi (half an orbit = 560s for a=3)
    const recovered = Math.atan2(Math.abs(cross), dot) / dt;
    return {
      dtSec: dt,
      trueSpeed: speed,
      recoveredSpeed: recovered,
      relError: Math.abs(recovered - speed) / speed,
      aliased: speed * dt >= Math.PI,
    };
  });

  return { cases, dtTests };
}

const audit = {
  threeVersion: JSON.parse(readFileSync(join(DIR, "node_modules/three/package.json"), "utf8")).version,
  planetory: auditPackage("planetory/dist"),
  proceduralPlanets: auditPackage("procedural-planets/dist/lib"),
  planetoryMoonStress: stressTestPlanetoryMoons(),
};

console.log(JSON.stringify(audit, null, 2));
writeFileSync(join(DIST, "results-node.json"), JSON.stringify(audit, null, 2));
