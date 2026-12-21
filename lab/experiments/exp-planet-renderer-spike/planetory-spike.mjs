/**
 * Standalone browser ESM spike harness: Planetory 0.2.0 driven by Caelus v0.27
 * against Three.js 0.187.0.
 */
import * as THREE from "three";
import { configurePlanetory, createPlanetSystem } from "planetory";
import {
  AU_KM,
  DEG,
  J2000,
  caelusSiteToThreeLocal,
  createBenchmarkWorld,
  eclToThree,
  inEclipse,
  mirrorPlanetoryMoonsToCaelus,
  riseSet,
  sceneGeometry,
  sunDirectionThreeWorld,
  threeToEcl,
  topocentricWorldAzAlt,
  when,
  worldOrientationQuaternion,
  worldTopocentricSeparationDeg,
} from "./caelus-bridge.mjs";

configurePlanetory({
  surfaceWorker: () => new Worker(new URL("./planetory-worker.mjs", import.meta.url), { type: "module" }),
});

/**
 * Sample RGB luminance at the projected screen pixel of a world-space point on
 * the front face of the planet, reading directly from the WebGL2 framebuffer.
 */
function sampleWorldPointRgb(renderer, camera, worldPoint, patchHalf = 2) {
  const ndc = worldPoint.clone().project(camera);
  const w = renderer.domElement.width;
  const h = renderer.domElement.height;
  const cx = Math.round(((ndc.x + 1) * 0.5) * (w - 1));
  const cy = Math.round(((ndc.y + 1) * 0.5) * (h - 1));
  const gl = renderer.getContext();
  const side = patchHalf * 2 + 1;
  const x0 = Math.max(0, Math.min(w - side, cx - patchHalf));
  const y0 = Math.max(0, Math.min(h - side, cy - patchHalf));
  const buf = new Uint8Array(side * side * 4);
  gl.readPixels(x0, y0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let r = 0, g = 0, b = 0;
  const n = side * side;
  for (let i = 0; i < n; i++) {
    r += buf[i * 4];
    g += buf[i * 4 + 1];
    b += buf[i * 4 + 2];
  }
  r /= n; g /= n; b /= n;
  const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return { r: Math.round(r), g: Math.round(g), b: Math.round(b), luma, px: cx, py: cy };
}

/** Position camera looking directly at a world-space unit normal on the globe. */
function aimCameraAtNormal(camera, worldNormal, distance) {
  camera.position.copy(worldNormal).multiplyScalar(distance);
  const up = Math.abs(worldNormal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  camera.up.copy(up);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
}

export async function mountPlanetorySpike(canvas) {
  const errors = [];
  const warnings = [];
  const origErr = console.error;
  const origWarn = console.warn;
  console.error = (...args) => { errors.push(args.map(String).join(" ")); origErr(...args); };
  console.warn = (...args) => { warnings.push(args.map(String).join(" ")); origWarn(...args); };

  const width = canvas.width || 512;
  const height = canvas.height || 512;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);

  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const webglInfo = {
    version: gl.getParameter(gl.VERSION),
    shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
    vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    threeRevision: THREE.REVISION,
  };

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.5, 500);
  camera.position.set(0, 0, 42);

  // Host-owned mutable vectors/quaternions read by Planetory on every update()
  const sunWorld = new THREE.Vector3(1, 0, 0);
  const orientation = new THREE.Quaternion();
  // Ecliptic plane normal (+Y in Three.js) so moons orbit in the ecliptic plane
  // and cast regular eclipses on the planet!
  const companionPlane = new THREE.Vector3(0, 1, 0);

  // Low clouds + low air density keeps surface albedo clean for luminance checks,
  // while still exercising Planetory's real solid shader + moons + analytic shadows.
  const worldDesc = {
    kind: "continents",
    seed: 1337,
    moons: 2,
    moonSize: 1.5,
    moonDistance: 1.0,
    cloudCover: 0.0,
    airDensity: 0.25,
    ambient: 0.0,
  };

  const t0 = performance.now();
  const planetSystem = createPlanetSystem(renderer, worldDesc, {
    quality: "low",
    sky: false,
    sun: sunWorld,
    orientation,
    companionPlane,
    shadows: true,
  });
  await planetSystem.ready;
  const readyMs = performance.now() - t0;

  // Build Caelus worlds (vacuum geometric benchmark + atmospheric Earth-like)
  const vacuumBench = createBenchmarkWorld({ atmosphere: null, flattening: 0.0 });
  const atmoBench = createBenchmarkWorld({
    atmosphere: {
      model: "earth_saemundsson",
      pressureHpa: 1013.25,
      tempC: 15,
    },
    flattening: 0.00335281,
  });

  // Reverse-map Planetory's moons into a Caelus SyntheticSystem
  const mirrored = mirrorPlanetoryMoonsToCaelus({
    system: planetSystem,
    camera,
    baseWorldOpts: {
      atmosphere: null,
      flattening: 0.0,
      obliquityDeg: 0.0, // Keep spin axis aligned with ecliptic for clean equatorial eclipse verification
      starRadiusKm: 696340.0, // 1 R_sun -> ~0.266 deg angular radius at 1 AU
    },
    dtSeconds: 5.0,
    epochJd: J2000,
  });

  function renderAt(engine, jdUt, clockSec = 0, aimSite = null) {
    sunDirectionThreeWorld(engine, "sol_spike", jdUt, sunWorld);
    worldOrientationQuaternion(engine.world, jdUt, engine.worldSystem, orientation);
    if (aimSite) {
      const localN = caelusSiteToThreeLocal(aimSite.lat, aimSite.lon);
      const worldN = localN.clone().applyQuaternion(orientation).normalize();
      aimCameraAtNormal(camera, worldN, planetSystem.radius * 3.4);
    }
    planetSystem.update(camera, clockSec);
    planetSystem.render(camera);
    return {
      sunWorld: sunWorld.toArray(),
      uSunLocal: planetSystem.planet.material.uniforms.uSun.value.toArray(),
    };
  }

  /**
   * Verify terminator alignment against Caelus riseSet() across multiple sites
   * and seasons, checking BOTH:
   *  1. Exact shader uniform dot(n_local, uSun) -> solar elevation angle in deg
   *  2. Actual WebGL2 rendered pixel luminance before / at / after riseSet()
   */
  function verifyTerminator() {
    const sites = [
      { name: "mid_north_east", lat: 35.0, lon: 42.0, jdStart: J2000 + 80 },
      { name: "equator_west", lat: 0.0, lon: -110.0, jdStart: J2000 + 172 },
      { name: "south_mid", lat: -41.3, lon: 174.8, jdStart: J2000 + 265 },
      { name: "high_north_summer", lat: 60.0, lon: 15.0, jdStart: J2000 + 172 },
    ];
    const results = [];
    for (const s of sites) {
      for (const kind of ["rise", "set"]) {
        const jdEvent = riseSet(vacuumBench.engine, "sol_spike", s.jdStart, s.lat, s.lon, kind, {
          discCenter: true,
        });
        const sg = sceneGeometry(vacuumBench.engine, jdEvent, s.lat, s.lon);
        const topo = topocentricWorldAzAlt(vacuumBench.engine, "sol_spike", jdEvent, s.lat, s.lon);

        renderAt(vacuumBench.engine, jdEvent, 0, s);
        const localN = caelusSiteToThreeLocal(s.lat, s.lon);
        const uSun = planetSystem.planet.material.uniforms.uSun.value;
        const shaderAltDeg = Math.asin(Math.max(-1, Math.min(1, localN.dot(uSun)))) / DEG;
        const errDeg = Math.abs(shaderAltDeg - topo.altitudeTrueDeg);

        // Also check the naive (+lonEast) bug to quantify how big the wrong-sign error is
        const naiveLocalN = new THREE.Vector3(
          Math.cos(s.lat * DEG) * Math.cos(s.lon * DEG),
          Math.sin(s.lat * DEG),
          Math.cos(s.lat * DEG) * Math.sin(s.lon * DEG),
        );
        const naiveAltDeg = Math.asin(Math.max(-1, Math.min(1, naiveLocalN.dot(uSun)))) / DEG;

        // Sample actual WebGL2 pixel brightness (5x5 average) at -40 min, 0 min, +40 min (~10 deg solar alt swing)
        const dtDay = 40 / 1440;
        const worldPtAt = (jd) => {
          renderAt(vacuumBench.engine, jd, 0, s);
          const worldN = localN.clone().applyQuaternion(orientation).normalize();
          return sampleWorldPointRgb(renderer, camera, worldN.multiplyScalar(planetSystem.radius));
        };
        const pxBefore = worldPtAt(jdEvent - dtDay);
        const pxAt = worldPtAt(jdEvent);
        const pxAfter = worldPtAt(jdEvent + dtDay);

        // Check atmospheric + disc-limb offset for completeness
        const jdAtmo = riseSet(atmoBench.engine, "sol_spike", s.jdStart, s.lat, s.lon, kind);
        renderAt(atmoBench.engine, jdAtmo, 0, s);
        const atmoShaderAltDeg = Math.asin(
          Math.max(-1, Math.min(1, localN.dot(planetSystem.planet.material.uniforms.uSun.value))),
        ) / DEG;

        results.push({
          site: s.name,
          lat: s.lat,
          lon: s.lon,
          kind,
          jdEvent,
          caelusAltTrueDeg: topo.altitudeTrueDeg,
          caelusSceneStage: sg.sun.twilightStage,
          shaderAltDeg,
          errorDeg: errDeg,
          naiveUnflippedLonAltDeg: naiveAltDeg,
          atmoLimbShaderAltDeg: atmoShaderAltDeg,
          pixelLumaBefore: pxBefore.luma,
          pixelLumaAt: pxAt.luma,
          pixelLumaAfter: pxAfter.luma,
          visualTransitionCorrect: kind === "rise"
            ? pxAfter.luma > pxBefore.luma + 0.05
            : pxBefore.luma > pxAfter.luma + 0.05,
        });
      }
    }
    const maxErrorDeg = Math.max(...results.map((r) => r.errorDeg));
    const allVisualOk = results.every((r) => r.visualTransitionCorrect);
    return { maxErrorDeg, allVisualOk, samples: results };
  }

  /**
   * Verify Planetory's analytic moon shadow alignment vs Caelus inEclipse()
   * using the reverse-mapped SyntheticSystem!
   */
  function verifyEclipse() {
    // Test moon position agreement across multiple future epochs first (0..5 orbits)
    const moon0 = mirrored.moons[0];
    const orbitChecks = [];
    for (const frac of [0, 0.25, 0.73, 1.5, 4.2]) {
      const jd = mirrored.epochJd + frac * moon0.periodDays;
      const clockSec = (jd - mirrored.epochJd) * mirrored.secPerDay;
      planetSystem.update(camera, clockSec);
      const pScene = new THREE.Vector3();
      planetSystem.moons[0].getWorldPosition(pScene);
      const pSceneEcl = threeToEcl(pScene);
      const uScene = pSceneEcl.map((c) => c / Math.hypot(...pSceneEcl));

      const sPlanet = mirrored.engine.inertialState6("terra_spike", jd);
      const sMoon = mirrored.engine.inertialState6(moon0.id, jd);
      const dCaelus = [sMoon[0] - sPlanet[0], sMoon[1] - sPlanet[1], sMoon[2] - sPlanet[2]];
      const uCaelus = dCaelus.map((c) => c / Math.hypot(...dCaelus));
      const dot = Math.max(-1, Math.min(1, uScene[0] * uCaelus[0] + uScene[1] * uCaelus[1] + uScene[2] * uCaelus[2]));
      const angErrDeg = Math.acos(dot) / DEG;
      orbitChecks.push({ orbitFraction: frac, jd, angularErrorDeg: angErrDeg });
    }

    // Now scan for a real eclipse of sol_spike by moon0 at an equatorial site (lat=0, lon=0)
    const site = { lat: 0, lon: 0 };
    const pred = inEclipse("sol_spike", moon0.id, site.lat, site.lon);
    // Search over 5 days (planet rotates 5x, moon orbits ~15-20x)
    const windows = when(mirrored.engine, pred, mirrored.epochJd, mirrored.epochJd + 5.0);
    if (!windows.length) {
      return {
        found: false,
        orbitChecks,
        note: "No eclipse window found at (0,0) in 5 days",
      };
    }

    const [winStart, winEnd] = windows[0];
    const jdPeak = 0.5 * (winStart + winEnd);
    const clockPeak = (jdPeak - mirrored.epochJd) * mirrored.secPerDay;

    // Render at peak eclipse
    renderAt(mirrored.engine, jdPeak, clockPeak, site);
    const localN = caelusSiteToThreeLocal(site.lat, site.lon);
    const worldN = localN.clone().applyQuaternion(orientation).normalize();
    const posVicinity = worldN.clone().multiplyScalar(planetSystem.radius);

    // Evaluate Planetory's exact GLSL vicinitySphereShade formula from its live uniforms
    const uMoons = planetSystem.planet.material.uniforms.uMoons.value;
    const uSunDir = planetSystem.planet.material.uniforms.uSunDirection.value;
    const moonU = uMoons[0];
    const toCenter = new THREE.Vector3(moonU.x, moonU.y, moonU.z).sub(posVicinity);
    const along = toCenter.dot(uSunDir);
    const perpOffset = Math.sqrt(Math.max(toCenter.lengthSq() - along * along, 0));
    const smoothstep = (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const planetoryAnalyticShade = along > 0
      ? smoothstep(moonU.w * 0.86, moonU.w * 1.14, perpOffset)
      : 1.0;

    // Angular offset between moon center and sun from the surface point in Planetory vs Caelus
    const planetoryCenterOffsetDeg = Math.atan2(perpOffset, along) / DEG;
    const [caelusSepDeg, caelusAltSunDeg, caelusDistSunAu, caelusDistMoonAu] =
      worldTopocentricSeparationDeg(mirrored.engine, "sol_spike", moon0.id, jdPeak, site.lat, site.lon);

    // Read actual WebGL2 pixel brightness at the eclipsed site vs with moon hidden (baseline)
    const pxEclipsed = sampleWorldPointRgb(renderer, camera, posVicinity);
    planetSystem.moons[0].visible = false;
    planetSystem.update(camera, clockPeak);
    planetSystem.render(camera);
    const pxUneclipsed = sampleWorldPointRgb(renderer, camera, posVicinity);
    planetSystem.moons[0].visible = true;
    planetSystem.update(camera, clockPeak);
    planetSystem.render(camera);

    // Also evaluate Planetory analytic shade at Caelus eclipse contact edges (winStart, winEnd)
    const edgeChecks = [
      { label: "caelus_start", jd: winStart },
      { label: "caelus_peak", jd: jdPeak },
      { label: "caelus_end", jd: winEnd },
    ].map(({ label, jd }) => {
      const cSec = (jd - mirrored.epochJd) * mirrored.secPerDay;
      renderAt(mirrored.engine, jd, cSec, site);
      const wn = localN.clone().applyQuaternion(orientation).normalize();
      const pv = wn.clone().multiplyScalar(planetSystem.radius);
      const mu = planetSystem.planet.material.uniforms.uMoons.value[0];
      const sd = planetSystem.planet.material.uniforms.uSunDirection.value;
      const tc = new THREE.Vector3(mu.x, mu.y, mu.z).sub(pv);
      const al = tc.dot(sd);
      const off = Math.sqrt(Math.max(tc.lengthSq() - al * al, 0));
      const shade = al > 0 ? smoothstep(mu.w * 0.86, mu.w * 1.14, off) : 1.0;
      const [sepD] = worldTopocentricSeparationDeg(mirrored.engine, "sol_spike", moon0.id, jd, site.lat, site.lon);
      return {
        label,
        jd,
        caelusSepDeg: sepD,
        planetoryOffsetRadii: off / mu.w,
        planetoryAnalyticShade: shade,
        pixelLuma: sampleWorldPointRgb(renderer, camera, pv).luma,
      };
    });

    // Test flipping companionPlane to (0, -1, 0) to verify whether moons become prograde
    companionPlane.set(0, -1, 0);
    const progradeTest = mirrorPlanetoryMoonsToCaelus({
      system: planetSystem,
      camera,
      baseWorldOpts: { atmosphere: null, flattening: 0.0, obliquityDeg: 0.0 },
      dtSeconds: 5.0,
      epochJd: J2000,
    });
    companionPlane.set(0, 1, 0);

    // Re-render at peak eclipse for screenshot capture
    renderAt(mirrored.engine, jdPeak, clockPeak, site);

    return {
      found: true,
      windowsFoundIn5Days: windows.length,
      secPerDay: mirrored.secPerDay,
      maxSecPerDayRelSpread: mirrored.maxSecPerDayRelSpread,
      moonsMirrored: mirrored.moons,
      progradeFlipCheck: {
        companionPlane: [0, -1, 0],
        moon0IncDeg: progradeTest.moons[0]?.incDeg,
        moon0Retrograde: progradeTest.moons[0]?.retrograde,
        diagnosticsValid: progradeTest.diagnostics.valid,
      },
      diagnostics: mirrored.diagnostics,
      orbitChecks,
      peak: {
        jdPeak,
        durationMinutes: (winEnd - winStart) * 1440,
        caelusSepDeg,
        planetoryCenterOffsetDeg,
        centerAlignmentErrorDeg: Math.abs(caelusSepDeg - planetoryCenterOffsetDeg),
        caelusAltSunDeg,
        caelusDistSunAu,
        caelusDistMoonAu,
        planetoryOffsetRadii: perpOffset / moonU.w,
        planetoryAnalyticShade,
        pixelLumaEclipsed: pxEclipsed.luma,
        pixelLumaUneclipsed: pxUneclipsed.luma,
        pixelDropFraction: pxUneclipsed.luma > 0
          ? (pxUneclipsed.luma - pxEclipsed.luma) / pxUneclipsed.luma
          : 0,
      },
      edgeChecks,
    };
  }

  // Initial render for interactive view
  renderAt(vacuumBench.engine, J2000 + 80, 0, { lat: 35, lon: 42 });

  const api = {
    rendererName: "planetory@0.2.0",
    webglInfo,
    readyMs,
    getErrors: () => ({ errors, warnings }),
    renderAt: (jd, lat = 35, lon = 42, clockSec = 0) => renderAt(vacuumBench.engine, jd, clockSec, { lat, lon }),
    verifyTerminator,
    verifyEclipse,
    dispose: () => {
      planetSystem.dispose();
      renderer.dispose();
    },
  };
  window.__spike = api;
  return api;
}
