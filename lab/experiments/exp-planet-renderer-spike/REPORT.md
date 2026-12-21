# Empirical Compatibility Spike: Planetory 0.2.0 vs Procedural Planets 0.7.0 on Three.js 0.187.0 + Caelus v0.27

**Date:** 2026-12-21  
**Workspace:** `lab/experiments/exp-planet-renderer-spike/`  
**Target Stack:** `three@0.187.0` (exact repo pin), `esbuild@^0.25.0`, Caelus `v0.27.0` (`packages/caelus/src/index.ts`)  
**Browser WebGL2 Verification Environment:** Real headless Google Chrome `159.0.8154.108` driven over CDP (`verify-browser.mjs`), `WebGL 2.0 (OpenGL ES 3.0 Chromium)`, `ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro)`, `THREE.REVISION = "187"`. Both renderers compiled GLSL shaders, ran preparation pipelines, rendered live WebGL2 frames, and were verified via framebuffer `gl.readPixels()` sampling and PNG inspection (not Node-only mocks).

---

## 1. Blunt GO / NO-GO Verdict

**WINNER: GO with `planetory@0.2.0` (exact version pin) for the Caelus World Almanac & Live Eclipse showcase.**  
**RUNNER-UP: CONDITIONAL NO-GO for `procedural-planets@0.7.0` as the primary showcase (GO only if a later milestone needs a multi-planet Keplerian orrery with custom Caelus-drawn eclipse overlays).**

### Why Planetory 0.2.0 wins on evidence

1. **Native `three@0.187.0` support with zero warnings.** `planetory@0.2.0` literally develops and tests against `"three": "0.187.0"` in its own `devDependencies`. It logged **0 errors and 0 warnings** in headless Chrome WebGL2. `procedural-planets@0.7.0` targets `three@^0.160.0` and emits a runtime deprecation warning (`THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.`) on `0.187.0`.
2. **Zero runtime dependencies.** `planetory@0.2.0` pulls zero npm runtime packages (only `peerDependencies: { three: ">=0.155.0" }`). `procedural-planets@0.7.0` declares `fflate` (848 KB) plus two Studio-only font packages (`@fontsource-variable/inter` 1.9 MB and `@fontsource-variable/jetbrains-mono` 252 KB) as library `dependencies` (they are tree-shaken out of the esbuild browser bundle, but still pollute `node_modules` for `apps/web`).
3. **Real, aligned moon-on-planet eclipse shadows.** At the exact peak predicted by Caelus `when(inEclipse(...))`, Planetory's analytic fragment shader cast a crisp circular umbra dead-center on `(0, 0)` with **`0.0006 deg` center alignment error** and a **`96.9%` measured WebGL2 pixel luminance drop** (`0.1448 -> 0.0044`). Procedural Planets cast **zero shadow** (`lumaDelta === 0`, `0.7765` with a moon directly on the sun-planet line vs `0.7765` without it).
4. **Identical terminator precision (`0.0025 deg`) and comparable gzipped size (`326.5 KB` vs `312.1 KB`).** Both renderers agree with Caelus `riseSet()` to `0.0025 deg` (200x tighter than the `0.5 deg` bar) once the east/west longitude sign convention is handled. Including Caelus v0.27 synthetic core and `three@0.187.0`, Planetory's main + worker bundle totals `326.5 KB` gzip (`1054.1 KB` raw) vs Procedural Planets' `312.1 KB` gzip (`1036.1 KB` raw): a 14.4 KB gzip difference, and both are < 1/4 the raw size of the existing `4.58 MB` WebGPU AstrobotanyJS runtime.

### Honest caveats on Planetory 0.2.0

- **You cannot push arbitrary Caelus moon orbits into Planetory.** Moons are seeded, circular, coplanar, close-in (`2.6..7.4 R_planet`), and capped at 4. You must reverse-map Planetory's moons into a Caelus `SyntheticSystem` (detailed in Section 5). If a future page needs to render Caelus's existing `RED_DWARF_SYSTEM` / `ICE_MOON_SYSTEM` eccentric or inclined moon presets directly, Planetory cannot do that without dropping moon shadows; Procedural Planets can place arbitrary `THREE.Object3D` moons, at the cost of building your own eclipse-footprint mesh overlay.
- **Two-file static deploy.** Planetory requires emitting a companion worker file (`planetory-worker.mjs`, 39.7 KB gzip) next to `planetory-runtime.mjs` and registering it via `configurePlanetory({ surfaceWorker })`. Both `apps/web` and `apps/site` share `apps/web/public/demos/`, so one esbuild script serves both apps cleanly.
- **0.x breaking-change policy.** Pin `"planetory": "0.2.0"` exactly (no `^` or `~`) and keep the MIT notice in the esbuild banner, matching `scripts/build-astrobotany-demo.mjs`.

---

## 2. Empirical Compatibility Matrix (`three@0.187.0`)

All numbers measured directly by `build.mjs`, `verify-node.mjs`, and `verify-browser.mjs` on 2026-12-21.

| Criterion | `planetory@0.2.0` | `procedural-planets@0.7.0` |
| --- | --- | --- |
| **Upstream dev Three.js version** | `0.187.0` (exact match) | `^0.160.0` (peer `>=0.160.0`) |
| **Missing `three@0.187.0` core / JSM exports** | `0` (`79` JS files audited) | `0` (`9` JS files; uses `OrbitControls`, `Pass`, `GLTFExporter`, `OBJExporter`) |
| **Missing `THREE.ShaderChunk` includes** | `0` | `0` |
| **Deprecated Three.js 0.187 API warnings** | **0** | **1** runtime warning (`THREE.Clock` deprecated in favor of `THREE.Timer`) |
| **Duplicate `three` copies in esbuild bundle** | `1` copy | `1` copy |
| **npm runtime dependencies** | **None** (`0`) | `fflate` (bundled), `@fontsource-variable/inter` + `jetbrains-mono` (2.2 MB in `node_modules`, NOT bundled) |
| **Bundle size: minimal + `three` (raw / gzip)** | `1040.9 KB` / `296.7 KB` + worker `97.1 KB` / `39.7 KB` = **`1138.0 KB` / `336.5 KB`** | **`1142.9 KB` / `329.5 KB`** (single file) |
| **Bundle size: Caelus spike (raw / gzip)** | `957.0 KB` / `286.8 KB` + worker `97.1 KB` / `39.7 KB` = **`1054.1 KB` / `326.5 KB`** | **`1036.1 KB` / `312.1 KB`** (single file, includes `fflate` + inlined `treesAddon`) |
| **Worker deployment requirement** | 2 files (`runtime.mjs` + `worker.mjs`) via `configurePlanetory` | 1 file (no workers) |
| **Headless Chrome WebGL2 render check** | **PASS** (507 ms ready incl. worker terrain + air LUT + shader precompile; 0 console errors, 0 CDP exceptions) | **PASS** (778 ms cold / 59 ms warm shader prepare; 0 console errors, 0 CDP exceptions, 1 deprecation warning) |
| **Terminator error vs Caelus `riseSet()` (vacuum, 8 events)** | **Max `0.00252 deg`** (exact topocentric parallax `R_e / 1 AU = 0.00244 deg`) | **Max `0.00252 deg`** (exact topocentric parallax `R_e / 1 AU = 0.00244 deg`) |
| **Live WebGL2 pixel transition across `riseSet() +/- 40 min`** | **8/8 strictly monotonic** (6/8 swing > 0.15 luma; 2 ocean pixels on `continents` seed 1337 swing 45x from `0.0003` to `0.0129`) | **8/8 strictly monotonic** (8/8 swing > 0.16 luma on gentle relief `heightScale: 20`) |
| **Multi-body rendering (planet + separate moon objects)** | Separate `createPlanetSystem` per body (no cross-system shadows) | **PASS** (`planets: 2, culled: 0`), arbitrary `Object3D` placement |
| **Moon-on-planet eclipse shadow** | **BUILT-IN & VERIFIED**: `0.0006 deg` center error vs `inEclipse()`, **`96.9%` pixel drop** (`0.1448 -> 0.0044`) | **NONE** (`lumaDelta = 0.0000`, `0.7765` vs `0.7765` with moon directly on sun axis) |
| **Moon placement flexibility** | **Constrained**: 0..4 seeded circular coplanar moons (`2.6..7.4 R_planet`); must reverse-map into Caelus | **Full**: Caelus owns arbitrary Kepler/eccentric/inclined/binary positions |
| **Surface terrain data / height query** | `createBlueprint` + `sampleGrid`/`sampleClimate` (CPU/Node, no Three.js) | `planet.getSurfacePoint(dir)` + `raycast` + `planet.weather.add({ lat, lon })` |
| **Scale / parameter footgun found** | `desert` preset uses black tar seas (`cloudCover`/`airDensity` strict schema) | `radius` must be `600..6000` (default `2000`) with `heightScale: 20..400`; passing `radius: 10` leaves `heightScale: 80` (8x planet radius!), exploding the mesh |

---

## 3. Coordinate-Frame Derivation & Terminator Verification

### The Longitude Sign Trap (Caught in Both Renderers)

Caelus `worldSurfaceFrameEcl(world, jde, 0, 0)` returns a right-handed body-fixed equatorial basis in ecliptic J2000 (`+Z` north):
- `upEcl` = prime meridian (`lat=0, lonEast=0`)
- `eastEcl` = `90 deg East` (`lat=0, lonEast=+90 deg`)
- `northEcl` = North pole (`lat=+90 deg`)

Mapping Caelus ecliptic J2000 into right-handed Three.js world space (`+Y` ecliptic north) with determinant `+1`:

```ts
eclToThree([x, y, z]) = new THREE.Vector3(x, z, -y);
threeToEcl(v)         = [v.x, -v.z, v.y];
```

Mapping the body-fixed basis `(upEcl, northEcl, -eastEcl)` into the Three.js planet rotation matrix `M = [T_x, T_y, T_z]` preserves `det(M) = +1` and aligns:
- Planet-local `+X` -> prime meridian (`lat=0, lonEast=0`)
- Planet-local `+Y` -> North pole (`lat=+90 deg`)
- Planet-local `-Z` -> `90 deg East` (so `+Z` is `90 deg West`!)

**Critical finding:** Both Planetory (`dist/blueprint.js`: `direction(lon, lat) = [cos(lat)*cos(lon), sin(lat), cos(lat)*sin(lon)]`) and Procedural Planets (`latLonToDirection(lat, lon) = [cos(lat)*cos(lon), sin(lat), cos(lat)*sin(lon)]`) define `lon = atan2(z, x)`, which is **west-positive** when `+Y` is North! Passing Caelus `lonEast` without negating (`lon_renderer = -lonEast`) mirrors East and West and produced up to **`66.47 deg` terminator error** in our harness (`naiveUnflippedLonAltDeg`).

With `caelusSiteToThreeLocal(latDeg, lonEastDeg) = [cos(lat)*cos(lonEast), sin(lat), -cos(lat)*sin(lonEast)]` (equivalently `latLonToDirection(latDeg, -lonEastDeg)` in Procedural Planets):

| Site (lat, lonEast) | Event | Caelus `altitudeTrueDeg` | Planetory `uSun` alt | PP `uSunDir` alt | Abs Error | Unflipped-lon bug | Atmo+limb offset |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `35.0, 42.0` (vernal) | rise | `0.0000 deg` | `+0.0024 deg` | `+0.0024 deg` | `0.0024 deg` | `-66.47 deg` | `-0.814 deg` |
| `35.0, 42.0` (vernal) | set | `0.0000 deg` | `+0.0023 deg` | `+0.0023 deg` | `0.0023 deg` | `+32.71 deg` | `-0.814 deg` |
| `0.0, -110.0` (solstice) | rise | `0.0000 deg` | `+0.0023 deg` | `+0.0023 deg` | `0.0023 deg` | `-39.86 deg` | `-0.806 deg` |
| `0.0, -110.0` (solstice) | set | `0.0000 deg` | `+0.0023 deg` | `+0.0023 deg` | `0.0023 deg` | `+39.85 deg` | `-0.806 deg` |
| `-41.3, 174.8` (equinox) | rise | `0.0000 deg` | `+0.0025 deg` | `+0.0025 deg` | `0.0025 deg` | `+6.39 deg` | `-0.832 deg` |
| `-41.3, 174.8` (equinox) | set | `0.0000 deg` | `+0.0025 deg` | `+0.0025 deg` | `0.0025 deg` | `-6.88 deg` | `-0.833 deg` |
| `60.0, 15.0` (summer) | rise | `0.0000 deg` | `+0.0023 deg` | `+0.0023 deg` | `0.0023 deg` | `-13.74 deg` | `-0.806 deg` |
| `60.0, 15.0` (summer) | set | `0.0000 deg` | `+0.0023 deg` | `+0.0023 deg` | `0.0023 deg` | `+14.83 deg` | `-0.806 deg` |

- The `0.0023..0.0025 deg` residual is exact geocentric-to-topocentric solar horizontal parallax (`R_earth / r_sun = 6371 km / 0.92..1.08 AU = 0.00226..0.00265 deg`) because both renderers shade the whole globe with one parallel `sunWorld` direction vector.
- On an Earth-like atmospheric world (`earth_saemundsson`, `flattening = 0.00335`), Caelus upper-limb `riseSet()` occurs at geometric altitude `-0.81..-0.83 deg` (refraction `-34'` plus solar semidiameter `-16'`). Neither renderer ray-bends terrain horizons, though both apply atmospheric twilight scatter past `dot(n, uSun) = 0`.

---

## 4. Eclipse Alignment: Planetory vs Caelus `inEclipse()`

Using the reverse-mapped 2-moon `continents` world (`seed: 1337`, `moonSize: 1.5`, `obliquityDeg: 0`, `companionPlane = (0, 1, 0)`), Caelus `when(inEclipse("sol_spike", "planetory_moon_0", 0, 0), J2000, J2000 + 5)` found **6 eclipse windows in 5 days**. Checking window #1 (`duration = 4.30 min`) directly against Planetory's live WebGL2 framebuffer at `(lat=0, lon=0)`:

| Instant | Caelus `sepDeg` | Planetory `offset / R_moon` | Planetory `vicinitySphereShade` | Live WebGL2 `luma` |
| --- | --- | --- | --- | --- |
| `caelus_start` | `2.656 deg` | `1.119` | `0.984` | `0.5756` |
| `caelus_peak` | `0.0010 deg` | `0.00016` (`0.00039 deg`) | **`0.000`** | **`0.0044`** (baseline un-eclipsed: `0.1448`, **`96.9%` drop**) |
| `caelus_end` | `2.639 deg` | `1.121` | `0.987` | `0.5849` |

- **Center alignment error at peak:** **`0.0006 deg`** (`|0.00101 - 0.00039| deg`).
- **Penumbra caveat (honest limit):** Planetory's `vicinitySphereShade` (`dist/companions.js:139`) computes a parallel-ray cylinder with a hardcoded smoothstep rim from `0.86 * R_moon` to `1.14 * R_moon`, ignoring the actual angular diameter of the star. For our 1 AU G-star (`rSun = 0.284 deg`, `rMoon_apparent = 2.38 deg`), the penumbra edge happens to land at `1.12 R_moon`, right inside Planetory's `0.86..1.14` rim. For a huge close star (e.g. a red dwarf at `0.08 AU`), eclipse **center** timing stays exact (`< 0.01 deg`), while partial-contact visual penumbra width will look sharper in Planetory than Caelus's true penumbra duration.

---

## 5. Planetory Reverse-Mapping Stress Test: Clean or Brittle?

**Verdict: Numerically rock-solid, architecturally restrictive.**

What worked cleanly (tested in `verify-node.mjs` across 5 world configs and in `verify-browser.mjs` over 4.2 orbits):
- **Kepler's 3rd law consistency across all moons:** Planetory's `speed = (2*pi/1120) * (a/3)^-1.5` gave a relative spread of `secPerDay` across multiple moons of **`<= 5.9e-15`** (IEEE-754 machine precision; verified up to 4 moons, with and without rings). One single `secPerDay` scale locks all moons simultaneously.
- **Zero drift over multiple orbits:** Comparing Planetory `moon.mesh.getWorldPosition()` against Caelus `engine.inertialState6()` at orbit fractions `[0, 0.25, 0.73, 1.5, 4.2]` yielded angular errors of **`0.0`, `0.0`, `0.0`, `8.5e-7`, `8.5e-7 deg`** (< 1 micro-degree).
- **Caelus validation (`diagnoseSyntheticSystem`):** Passed with `valid: true, issues: []` once realistic rocky moon density (`0.6x` planet density) is assigned (avoiding `gm = 1` dummy mass which artificially inflates the fluid Roche limit).

Where it is brittle or constrained (must be accounted for in production code):
1. **Default retrograde orbit trap:** Planetory advances moons as `(cos(angle), 0, sin(angle))` with positive `speed`. In right-handed Three.js with `+Y` north, `+X -> +Z` is **clockwise (retrograde, `i = 180 deg`)**! Passing `companionPlane = new THREE.Vector3(0, -1, 0)` (verified in `progradeFlipCheck`) cleanly flips moons to **prograde (`i = 0 deg`)** with `diagnosticsValid: true`. Always verify the recovered angular momentum `hHat` rather than assuming prograde.
2. **Sampling step aliasing:** Two-sample recovery `atan2(|u0 x u1|, u0 . u1) / dt` aliases silently once `omega * dt >= pi` (for `a = 3 R_p`, period `1120 s`, `dt = 600 s` gave `13.3%` speed error). Keep `dt` in `1..5 s` (`relError <= 5.3e-15`).
3. **Close-in Roche limit breach:** `moonDistance < 0.8` (e.g. `moonDistance: 0.5`) places the inner moon at `1.38 R_planet`, inside the physical fluid Roche limit (~2.44 R_planet for rocky density). Keep `moonDistance >= 1.0` for physically clean Caelus worlds.
4. **No arbitrary Caelus-authored moon presets:** If a product requirement demands eccentric, mutually inclined, or Earth-Moon-distance (`60 R_e`) moons with shadows, Planetory cannot render them.

---

## 6. Exact Integration Adapter for `apps/web` + `apps/site`

Both `apps/web` (Next.js) and `apps/site` (Astro, `publicDir: "../web/public"`) serve static browser runtimes from `apps/web/public/demos/` with `/demos/*` cache headers already configured in `apps/site/astro.config.mjs`.

### A. Build script (`scripts/build-planetory-demo.mjs`, modeled on `scripts/build-astrobotany-demo.mjs`)

```js
#!/usr/bin/env node
import { build } from "esbuild";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(ROOT, "apps", "web", "public", "demos");
mkdirSync(outDir, { recursive: true });

const req = createRequire(join(ROOT, "apps", "web", "package.json"));
const license = readFileSync(req.resolve("planetory/LICENSE"), "utf8").trim().replaceAll("*/", "* /");
const banner = { js: `/*!\nPlanetory 0.2.0 (MIT)\n\n${license}\n*/` };

await Promise.all([
  build({
    entryPoints: [join(ROOT, "apps", "web", "widget", "planetory-runtime.mjs")],
    outfile: join(outDir, "planetory-runtime.mjs"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "eof",
    banner,
  }),
  build({
    entryPoints: [join(ROOT, "apps", "web", "widget", "planetory-worker.mjs")],
    outfile: join(outDir, "planetory-worker.mjs"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "eof",
    banner,
  }),
]);
```

### B. Worker entry (`apps/web/widget/planetory-worker.mjs`)

```js
import { installPlanetSurfaceWorker } from "planetory/worker";
installPlanetSurfaceWorker(() => new Worker(import.meta.url, { type: "module" }));
```

### C. Core Caelus-to-Planetory adapter (`apps/web/widget/planetory-runtime.mjs` excerpt)

```js
import * as THREE from "three";
import { configurePlanetory, createPlanetSystem } from "planetory";
import {
  AU_KM, DEG, Engine, J2000, deriveKeplerPeriodDays,
  worldApparentDirection, worldSurfaceFrameEcl, worldTimeToJde,
} from "caelus";

configurePlanetory({
  surfaceWorker: () =>
    new Worker(new URL("./planetory-worker.mjs", import.meta.url), { type: "module" }),
});

/** Right-handed Caelus ecliptic J2000 (+Z north) -> Three.js (+Y north). */
export const eclToThree = (v, out = new THREE.Vector3()) => out.set(v[0], v[2], -v[1]);
export const threeToEcl = (v) => [v.x, -v.z, v.y];

/**
 * Planet-local unit normal for Caelus geographic (latDeg, lonEastDeg).
 * NOTE: Negates lonEast because Planetory's atan2(z, x) is west-positive when +Y is North.
 */
export function caelusSiteToPlanetoryLocal(latDeg, lonEastDeg, out = new THREE.Vector3()) {
  const lat = latDeg * DEG, lon = lonEastDeg * DEG, c = Math.cos(lat);
  return out.set(c * Math.cos(lon), Math.sin(lat), -c * Math.sin(lon));
}

/** Exact planet Quaternion in Three.js world space from Caelus WorldFrame at jdUt. */
export function caelusWorldQuaternion(world, jdUt, system = null, out = new THREE.Quaternion()) {
  const f = worldSurfaceFrameEcl(world, worldTimeToJde(world, jdUt), 0, 0, 0, system);
  const tx = eclToThree(f.upEcl, new THREE.Vector3());
  const ty = eclToThree(f.northEcl, new THREE.Vector3());
  const tz = eclToThree(f.eastEcl, new THREE.Vector3()).negate();
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(tx, ty, tz)).normalize();
}

/** Unit vector toward sunId in Three.js world space (Caelus apparent direction). */
export function caelusSunWorld(engine, sunId, jdUt, out = new THREE.Vector3()) {
  return eclToThree(worldApparentDirection(engine, sunId, jdUt).uApp, out).normalize();
}

/**
 * Per-frame driver:
 *   caelusSunWorld(engine, sunId, jdUt, sunVec);
 *   caelusWorldQuaternion(engine.world, jdUt, engine.worldSystem, quat);
 *   planetSystem.update(camera, (jdUt - epochJd) * secPerDay);
 *   planetSystem.render(camera);
 *
 * Tip: pass companionPlane = new THREE.Vector3(0, -1, 0) (or tilted from -Y)
 * to make Planetory's circular moons orbit PROGRADE in Caelus's right-handed frame,
 * then sample system.moons[i].getWorldPosition() at t=0 and t=5s once after `ready`
 * to build the matching Caelus SyntheticSystem + secPerDay.
 */
```

---

## 7. Reproducibility

From `lab/experiments/exp-planet-renderer-spike/`:

```bash
npm install
node build.mjs          # builds dist/*.mjs bundles + dist/bundle-report.json
node verify-node.mjs    # static three@0.187.0 API/chunk audit + moon reverse-mapping stress test
node verify-browser.mjs # runs both HTML harnesses in local headless Chrome WebGL2 -> dist/results-browser.json + PNGs
```
