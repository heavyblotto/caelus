/**
 * Standalone browser ESM spike harness: Procedural Planets 0.7.0 driven by
 * Caelus v0.27 against Three.js 0.187.0.
 */
import * as THREE from "three";
import { Planet, PlanetRenderer, directionToLatLon, latLonToDirection } from "procedural-planets";
import {
  DEG,
  J2000,
  caelusSiteToThreeLocal,
  createBenchmarkWorld,
  riseSet,
  sceneGeometry,
  sunDirectionThreeWorld,
  topocentricWorldAzAlt,
  worldOrientationQuaternion,
} from "./caelus-bridge.mjs";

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

function aimCameraAtNormal(camera, worldNormal, distance) {
  camera.position.copy(worldNormal).multiplyScalar(distance);
  const up = Math.abs(worldNormal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  camera.up.copy(up);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
}

export async function mountProceduralPlanetsSpike(canvas) {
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

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, width / height, 50, 50000);
  camera.position.set(0, 0, 7200);

  const sunWorld = new THREE.Vector3(1, 0, 0);

  // Use valid PP radius range (600..6000, default 2000) and gentle relief (20 = 1% of R)
  // so local canyon walls do not self-shadow flat-horizon terminator luminance checks.
  const planet = new Planet({
    preset: "desert",
    seed: 1337,
    radius: 2000,
    heightScale: 20,
    cloudsEnabled: false,
    treesEnabled: false,
    lightSource: sunWorld,
  });
  scene.add(planet);

  const planetRenderer = new PlanetRenderer(renderer, {
    background: "stars",
    autoUpdate: false,
    impostors: false,
  });

  const t0 = performance.now();
  await planetRenderer.prepare(planet, camera);
  const readyMs = performance.now() - t0;

  const vacuumBench = createBenchmarkWorld({ atmosphere: null, flattening: 0.0 });
  const atmoBench = createBenchmarkWorld({
    atmosphere: {
      model: "earth_saemundsson",
      pressureHpa: 1013.25,
      tempC: 15,
    },
    flattening: 0.00335281,
  });

  function renderAt(engine, jdUt, aimSite = null) {
    sunDirectionThreeWorld(engine, "sol_spike", jdUt, sunWorld);
    worldOrientationQuaternion(engine.world, jdUt, engine.worldSystem, planet.quaternion);
    planet.updateMatrixWorld(true);
    if (aimSite) {
      const localN = caelusSiteToThreeLocal(aimSite.lat, aimSite.lon);
      const worldN = localN.clone().applyQuaternion(planet.quaternion).normalize();
      aimCameraAtNormal(camera, worldN, planet.surfaceRadius * 3.4);
    }
    renderer.clear();
    planetRenderer.render(planet, camera, { delta: 0 });
    return {
      sunWorld: sunWorld.toArray(),
      uSunDirLocal: planet.uniforms.uSunDir.value.toArray(),
    };
  }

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

        renderAt(vacuumBench.engine, jdEvent, s);
        // Verify latLonToDirection(lat, -lonEast) matches caelusSiteToThreeLocal(lat, lonEast)
        const localN = caelusSiteToThreeLocal(s.lat, s.lon);
        const ppNegLon = latLonToDirection(s.lat, -s.lon);
        const ppPosLon = latLonToDirection(s.lat, s.lon);
        const helperMatchDist = localN.distanceTo(ppNegLon);

        const uSun = planet.uniforms.uSunDir.value;
        const shaderAltDeg = Math.asin(Math.max(-1, Math.min(1, localN.dot(uSun)))) / DEG;
        const errDeg = Math.abs(shaderAltDeg - topo.altitudeTrueDeg);
        const naiveAltDeg = Math.asin(Math.max(-1, Math.min(1, ppPosLon.dot(uSun)))) / DEG;

        // Verify getSurfacePoint works on three@0.187.0
        const surfPt = planet.getSurfacePoint(localN);

        const dtDay = 40 / 1440;
        const sampleAtJd = (jd) => {
          renderAt(vacuumBench.engine, jd, s);
          const pt = planet.getSurfacePoint(localN);
          return sampleWorldPointRgb(renderer, camera, pt);
        };
        const pxBefore = sampleAtJd(jdEvent - dtDay);
        const pxAt = sampleAtJd(jdEvent);
        const pxAfter = sampleAtJd(jdEvent + dtDay);

        // Atmospheric + disc-limb offset
        const jdAtmo = riseSet(atmoBench.engine, "sol_spike", s.jdStart, s.lat, s.lon, kind);
        renderAt(atmoBench.engine, jdAtmo, s);
        const atmoShaderAltDeg = Math.asin(
          Math.max(-1, Math.min(1, localN.dot(planet.uniforms.uSunDir.value))),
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
          latLonNegHelperDelta: helperMatchDist,
          surfacePointRadius: surfPt.length(),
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
    return {
      maxErrorDeg,
      allVisualOk,
      directionRoundTripCheck: directionToLatLon(latLonToDirection(35, -42)),
      samples: results,
    };
  }

  /**
   * Verify multi-body capability (one star + one planet + two moons) on three@0.187.0
   * and check whether moon-on-planet shadow exists (documented non-feature).
   */
  async function verifyMultiBody() {
    const moon = new Planet({
      preset: "moon",
      seed: 42,
      radius: 600,
      heightScale: 20,
      lightSource: sunWorld,
    });
    moon.scale.setScalar(0.5); // effective world radius 300 next to planet radius 2000
    // Place inside 36 deg vertical FOV at distance 11000
    moon.position.set(2200, 0, 1200);
    scene.add(moon);
    await planetRenderer.prepare([planet, moon], camera);
    sunWorld.set(1, 0.15, 0.3).normalize();
    planet.quaternion.identity();
    planet.updateMatrixWorld(true);
    moon.updateMatrixWorld(true);
    aimCameraAtNormal(camera, new THREE.Vector3(0.2, 0.15, 0.96).normalize(), 11000);
    renderer.clear();
    planetRenderer.render([planet, moon], camera, { delta: 0 });
    const info = { ...planetRenderer.info };

    // Also empirically verify whether a moon directly between sun and planet casts ANY shadow in PP
    sunWorld.set(1, 0, 0);
    planet.quaternion.identity();
    planet.updateMatrixWorld(true);
    moon.position.set(5000, 0, 0); // directly on sun-planet line
    moon.updateMatrixWorld(true);
    // Aim at sub-solar point (1, 0, 0) from slightly off-axis so moon does not occlude camera
    aimCameraAtNormal(camera, new THREE.Vector3(0.92, 0.38, 0).normalize(), 8000);
    renderer.clear();
    planetRenderer.render([planet, moon], camera, { delta: 0 });
    const ptSubsolar = planet.getSurfacePoint(new THREE.Vector3(1, 0, 0));
    const pxWithMoon = sampleWorldPointRgb(renderer, camera, ptSubsolar);
    moon.visible = false;
    renderer.clear();
    planetRenderer.render([planet, moon], camera, { delta: 0 });
    const pxWithoutMoon = sampleWorldPointRgb(renderer, camera, ptSubsolar);

    scene.remove(moon);
    moon.dispose();
    // Re-render a clean sunrise terminator shot at mid_north_east for screenshot capture
    const jdShot = riseSet(vacuumBench.engine, "sol_spike", J2000 + 80, 35, 42, "rise", { discCenter: true });
    renderAt(vacuumBench.engine, jdShot, { lat: 35, lon: 42 });
    return {
      multiBodyRendered: info.planets === 2,
      renderInfo: info,
      moonShadowTest: {
        lumaWithMoonBetweenSunAndPlanet: pxWithMoon.luma,
        lumaWithoutMoon: pxWithoutMoon.luma,
        lumaDelta: Math.abs(pxWithMoon.luma - pxWithoutMoon.luma),
        castsShadow: Math.abs(pxWithMoon.luma - pxWithoutMoon.luma) > 0.02,
      },
    };
  }

  renderAt(vacuumBench.engine, J2000 + 80, { lat: 35, lon: 42 });

  const api = {
    rendererName: "procedural-planets@0.7.0",
    webglInfo,
    readyMs,
    renderInfo: { ...planetRenderer.info },
    getErrors: () => ({ errors, warnings }),
    renderAt: (jd, lat = 35, lon = 42) => renderAt(vacuumBench.engine, jd, { lat, lon }),
    verifyTerminator,
    verifyMultiBody,
    dispose: () => {
      planet.dispose();
      planetRenderer.dispose();
      renderer.dispose();
    },
  };
  window.__spike = api;
  return api;
}
