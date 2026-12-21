/**
 * Standalone browser WebGL2 runtime for Instrument I-06: World Almanac.
 *
 * Bundled by `scripts/build-planetory-demo.mjs` into
 * `apps/web/public/demos/planetory-runtime.mjs` (+ companion worker
 * `planetory-worker.mjs`) and lazy-loaded only in the browser, so Three.js and
 * Planetory 0.2.0 add zero bytes to SSR or Cloudflare Workers.
 *
 * Coordinate-frame conventions verified in
 * lab/experiments/exp-planet-renderer-spike/REPORT.md:
 *   - Caelus ecliptic J2000 (+Z north) -> Three.js (+Y north):
 *       eclToThree([x, y, z]) = (x, z, -y)    (det = +1)
 *       threeToEcl(v)         = [v.x, -v.z, v.y]
 *   - Body-fixed site (latDeg, lonEastDeg) on a Three.js globe with +Y north:
 *       n_local = (cos(lat)*cos(lonEast), sin(lat), -cos(lat)*sin(lonEast))
 *     Negating lonEast matches Planetory's west-positive atan2(z, x) convention.
 *   - Companion plane = (0, -1, 0) flips Planetory's circular moons to prograde
 *     motion in Caelus's right-handed ecliptic frame.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { configurePlanetory, createPlanetSystem } from "planetory";

const DEG = Math.PI / 180;
const UP_Y = new THREE.Vector3(0, 1, 0);

configurePlanetory({
  surfaceWorker: () =>
    new Worker(new URL("./planetory-worker.mjs", import.meta.url), { type: "module" }),
});

/** Right-handed Caelus ecliptic J2000 (+Z north) -> Three.js (+Y north). */
function eclToThree(v, out = new THREE.Vector3()) {
  return out.set(v[0], v[2], -v[1]);
}

/** Inverse right-handed rotation from Three.js (+Y north) -> Caelus ecliptic J2000 (+Z north). */
function threeToEcl(v) {
  return [v.x, -v.z, v.y];
}

/**
 * Planet-local unit normal for Caelus geographic coordinates (latDeg, lonEastDeg).
 * Negates lonEast (lon_renderer = -lonEast) so East/West and terminator timing
 * agree with Caelus riseSet() and worldAlmanac().
 */
function caelusSiteToPlanetoryLocal(latDeg, lonEastDeg, out = new THREE.Vector3()) {
  const lat = latDeg * DEG;
  const lon = lonEastDeg * DEG;
  const cLat = Math.cos(lat);
  return out.set(cLat * Math.cos(lon), Math.sin(lat), -cLat * Math.sin(lon));
}

/** Build a high-visibility vermilion surface site pin + reticle attached to the planet mesh. */
function createSitePin(planetRadius) {
  const group = new THREE.Group();
  group.name = "caelus-site-pin";

  const vermilionMat = new THREE.MeshBasicMaterial({
    color: 0xe24928,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const whiteMat = new THREE.MeshBasicMaterial({
    color: 0xfcfcf9,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  // Outer reticle ring hovering just clear of terrain relief
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(planetRadius * 0.044, planetRadius * 0.06, 40),
    vermilionMat,
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = planetRadius * 0.012;
  group.add(ring);

  // Inner crisp white collar ring for legibility inside eclipse umbra or night side
  const collar = new THREE.Mesh(
    new THREE.RingGeometry(planetRadius * 0.024, planetRadius * 0.036, 32),
    whiteMat,
  );
  collar.rotation.x = -Math.PI / 2;
  collar.position.y = planetRadius * 0.014;
  group.add(collar);

  // Vertical beacon stalk
  const stalkH = planetRadius * 0.13;
  const stalk = new THREE.Mesh(
    new THREE.CylinderGeometry(planetRadius * 0.008, planetRadius * 0.008, stalkH, 12),
    whiteMat,
  );
  stalk.position.y = planetRadius * 0.012 + stalkH * 0.5;
  group.add(stalk);

  // Vermilion beacon head
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(planetRadius * 0.026, 16, 12),
    vermilionMat,
  );
  head.position.y = planetRadius * 0.012 + stalkH;
  group.add(head);

  group.userData.dispose = () => {
    ring.geometry.dispose();
    collar.geometry.dispose();
    stalk.geometry.dispose();
    head.geometry.dispose();
    vermilionMat.dispose();
    whiteMat.dispose();
  };
  return group;
}

function positionSitePin(pin, planetRadius, latDeg, lonEastDeg) {
  const localN = caelusSiteToPlanetoryLocal(latDeg, lonEastDeg, new THREE.Vector3()).normalize();
  pin.position.copy(localN).multiplyScalar(planetRadius * 1.003);
  pin.quaternion.setFromUnitVectors(UP_Y, localN);
}

/**
 * Mount the interactive Planetory 0.2.0 WebGL2 stage inside `container`.
 */
export async function mountPlanetoryStage(container) {
  const width = Math.max(320, container.clientWidth || 640);
  const height = Math.max(240, container.clientHeight || 420);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  container.replaceChildren(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.5, 600);
  camera.position.set(0, 8, 38);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 18;
  controls.maxDistance = 120;
  controls.target.set(0, 0, 0);

  // Host-owned mutable pose buffers read by Planetory on every update()
  const sunWorld = new THREE.Vector3(1, 0, 0);
  const orientation = new THREE.Quaternion();
  const companionPlane = new THREE.Vector3(0, -1, 0);
  const tx = new THREE.Vector3();
  const ty = new THREE.Vector3();
  const tz = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();

  let planetSystem = null;
  let sitePin = null;
  let clockSec = 0;
  let siteLat = 0;
  let siteLonEast = 0;
  let rendering = true;
  let disposed = false;
  let loadSerial = 0;
  let rafId = 0;

  // Smooth camera transition target (cancelled when user drags)
  let aimTargetPos = null;
  let aimFramesLeft = 0;
  controls.addEventListener("start", () => {
    aimTargetPos = null;
    aimFramesLeft = 0;
  });

  function applyPoseData(pose) {
    if (!pose) return;
    if (pose.sunEcl) {
      eclToThree(pose.sunEcl, sunWorld).normalize();
    }
    if (pose.upEcl && pose.eastEcl && pose.northEcl) {
      eclToThree(pose.upEcl, tx);
      eclToThree(pose.northEcl, ty);
      eclToThree(pose.eastEcl, tz).negate();
      basisMat.makeBasis(tx, ty, tz);
      orientation.setFromRotationMatrix(basisMat).normalize();
    }
    if (Number.isFinite(pose.clockSec)) {
      clockSec = pose.clockSec;
    }
  }

  function renderFrame() {
    if (disposed || !planetSystem) return;
    if (aimTargetPos && aimFramesLeft > 0) {
      camera.position.lerp(aimTargetPos, 0.22);
      aimFramesLeft -= 1;
      if (aimFramesLeft === 0 || camera.position.distanceTo(aimTargetPos) < 0.08) {
        camera.position.copy(aimTargetPos);
        aimTargetPos = null;
        aimFramesLeft = 0;
      }
    }
    controls.update();
    planetSystem.update(camera, clockSec);
    planetSystem.render(camera);
  }

  function tick() {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    if (rendering && planetSystem) {
      renderFrame();
    }
  }
  rafId = requestAnimationFrame(tick);

  const resize = () => {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (planetSystem) renderFrame();
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  function computeSiteCameraPos(latDeg, lonEastDeg, distanceMul = 3.5) {
    const r = planetSystem ? planetSystem.radius : 10;
    const localN = caelusSiteToPlanetoryLocal(latDeg, lonEastDeg, new THREE.Vector3()).normalize();
    const worldN = localN.applyQuaternion(orientation).normalize();
    // Slight angular offset keeps the site pin centered while giving 3D relief
    // and showing moon discs/shadows clearly across the globe.
    const tangent = new THREE.Vector3(0, 1, 0).cross(worldN);
    if (tangent.lengthSq() < 1e-4) tangent.set(1, 0, 0);
    tangent.normalize();
    const camDir = worldN.clone().addScaledVector(tangent, 0.12).normalize();
    return camDir.multiplyScalar(r * distanceMul);
  }

  async function loadWorld({ worldDesc, companionPlane: planeArr, site, pose, quality = "medium" }) {
    const serial = ++loadSerial;
    if (planeArr && planeArr.length === 3) {
      companionPlane.set(planeArr[0], planeArr[1], planeArr[2]).normalize();
    } else {
      companionPlane.set(0, -1, 0);
    }
    if (site) {
      siteLat = site.lat;
      siteLonEast = site.lonEast;
    }
    applyPoseData(pose);

    // Tear down previous planet system cleanly
    if (planetSystem) {
      if (sitePin) {
        planetSystem.planet.remove(sitePin);
        sitePin.userData.dispose?.();
        sitePin = null;
      }
      const prev = planetSystem;
      planetSystem = null;
      await prev.dispose().catch(() => {});
    }
    if (disposed || serial !== loadSerial) return null;

    const t0 = performance.now();
    const nextSystem = createPlanetSystem(renderer, worldDesc, {
      quality,
      sky: true,
      sun: sunWorld,
      orientation,
      companionPlane,
      shadows: true,
      initialTime: clockSec,
    });
    await nextSystem.ready;

    if (disposed || serial !== loadSerial) {
      await nextSystem.dispose().catch(() => {});
      return null;
    }

    planetSystem = nextSystem;
    controls.minDistance = planetSystem.radius * 1.85;
    controls.maxDistance = planetSystem.radius * 10.5;

    // Sample Planetory's live moon positions at t=0 so the host can verify
    // lockstep alignment (< 0.01 deg) against the Caelus SyntheticSystem.
    planetSystem.update(camera, 0);
    const sampledMoonsEcl = planetSystem.moons.map((mesh) => {
      const p = new THREE.Vector3();
      mesh.getWorldPosition(p);
      return threeToEcl(p);
    });

    // Attach surface site pin directly to the rotating planet mesh
    sitePin = createSitePin(planetSystem.radius);
    positionSitePin(sitePin, planetSystem.radius, siteLat, siteLonEast);
    planetSystem.planet.add(sitePin);

    // Aim camera directly at the active site for immediate visual context
    aimTargetPos = null;
    aimFramesLeft = 0;
    camera.position.copy(computeSiteCameraPos(siteLat, siteLonEast, 3.6));
    controls.target.set(0, 0, 0);
    controls.update();

    // Restore active clock pose and draw first live frame
    planetSystem.update(camera, clockSec);
    planetSystem.render(camera);

    const readyMs = Math.round(performance.now() - t0);
    return {
      readyMs,
      radius: planetSystem.radius,
      moonsCount: planetSystem.moons.length,
      sampledMoonsEcl,
    };
  }

  function setPose(pose) {
    applyPoseData(pose);
    if (planetSystem && !rendering) {
      renderFrame();
    }
  }

  function setSite(latDeg, lonEastDeg) {
    siteLat = latDeg;
    siteLonEast = lonEastDeg;
    if (planetSystem && sitePin) {
      positionSitePin(sitePin, planetSystem.radius, siteLat, siteLonEast);
      renderFrame();
    }
  }

  function aimAtSite(latDeg, lonEastDeg, pose, { immediate = false, distanceMul = 3.5 } = {}) {
    siteLat = latDeg;
    siteLonEast = lonEastDeg;
    if (pose) applyPoseData(pose);
    if (planetSystem && sitePin) {
      positionSitePin(sitePin, planetSystem.radius, siteLat, siteLonEast);
    }
    const target = computeSiteCameraPos(siteLat, siteLonEast, distanceMul);
    if (immediate) {
      aimTargetPos = null;
      aimFramesLeft = 0;
      camera.position.copy(target);
      controls.target.set(0, 0, 0);
      controls.update();
      if (planetSystem) renderFrame();
    } else {
      aimTargetPos = target;
      aimFramesLeft = 24;
    }
  }

  function setRendering(enabled) {
    rendering = Boolean(enabled);
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    ro?.disconnect();
    controls.dispose();
    if (planetSystem) {
      if (sitePin) {
        planetSystem.planet.remove(sitePin);
        sitePin.userData.dispose?.();
        sitePin = null;
      }
      const prev = planetSystem;
      planetSystem = null;
      await prev.dispose().catch(() => {});
    }
    renderer.dispose();
  }

  return {
    loadWorld,
    setPose,
    setSite,
    aimAtSite,
    setRendering,
    dispose,
  };
}
