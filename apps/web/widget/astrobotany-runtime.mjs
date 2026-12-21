/**
 * Standalone browser runtime for the Caelus x AstrobotanyJS live world showcase.
 *
 * Bundled by `scripts/build-astrobotany-demo.mjs` into
 * `apps/web/public/demos/astrobotany-runtime.mjs` and lazy-loaded only on
 * `/worlds`, so Three.js WebGPU and AstrobotanyJS add zero bytes to SSR,
 * Cloudflare Workers, or any other page on the site.
 *
 * Procedural flora engine: AstrobotanyJS by Adam Sturrock (MIT).
 * Earth tree kin recipes: ProcThreeTree by SamG-Coder (MIT).
 * Sky, orbits, multi-sun vectors, eclipses, and seasons: Caelus v0.27 (MIT).
 */
import * as THREE from "three/webgpu";
import { emissive, mrt, output, pass } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  PLANETS,
  clock,
  createField,
  grow,
  layerOf,
  layoutWorld,
  plantWorld,
  setSeason,
  step,
  world as astroWorld,
  worldOf,
} from "../../../third_party/astrobotanyjs/src/three/index.js";
import { Rng } from "../../../third_party/astrobotanyjs/src/core/rng.js";
import { selectFlora } from "./sky-selection.mjs";

const DEG = Math.PI / 180;
const SKY_RADIUS = 260;

/**
 * Convert Caelus topocentric horizontal coordinates (azimuth clockwise from North,
 * altitude above horizon) into Three.js right-handed Y-up unit vector:
 * East = +X, Up = +Y, North = -Z.
 */
function enuAzAltToVec3(azDeg, altDeg, out) {
  const az = azDeg * DEG;
  const alt = altDeg * DEG;
  const cosAlt = Math.cos(alt);
  return out.set(cosAlt * Math.sin(az), Math.sin(alt), -cosAlt * Math.cos(az));
}

/** Approximate blackbody RGB tint for stellar temperatures 2500..12000 K. */
function tempToRgb(tempK, out) {
  const t = Math.max(2200, Math.min(14000, tempK)) / 100;
  let r;
  let g;
  let b;
  if (t <= 66) {
    r = 1;
    g = Math.max(0, Math.min(1, (99.4708025861 * Math.log(t) - 161.1195681661) / 255));
    b = t <= 19 ? 0 : Math.max(0, Math.min(1, (138.5177312231 * Math.log(t - 10) - 305.0447927307) / 255));
  } else {
    r = Math.max(0, Math.min(1, (329.698727446 * Math.pow(t - 60, -0.1332047592)) / 255));
    g = Math.max(0, Math.min(1, (288.1221695283 * Math.pow(t - 60, -0.0755148492)) / 255));
    b = 1;
  }
  return out.setRGB(r, g, b);
}

/**
 * Plant a chosen list of genomes over the ground. AstrobotanyJS's plantWorld() draws
 * its own species at random and takes no list, so this follows its steps (several
 * individuals per species, layoutWorld for where they stand, one instanced field per
 * individual) with the species supplied by the caller. Adapted from plantWorld in
 * AstrobotanyJS src/three/forest.js (MIT, Adam Sturrock).
 */
function plantGenomes(worldDef, genomes, area, { seed = 1, individuals = 3, density = 1, gaps = 0.3, detail = 0.2, vary = 0.12, tint = 0.06, most = 3000, triangles = 2e6 } = {}) {
  const r = new Rng("forest:" + seed);
  // The list arrives best-fitted first, so the best-fitted species are the common ones.
  const kinds = genomes.map((g, i) => {
    const ds = Array.from({ length: Math.max(1, individuals) }, (_, j) =>
      grow(j ? { ...g, seed: g.seed + 7919 * j } : g, { detail }),
    );
    const radius = ds.reduce((s, d) => s + Math.max(0.05, Math.max(d.max[0] - d.min[0], d.max[2] - d.min[2]) * 0.45), 0) / ds.length;
    return {
      genome: g,
      ds,
      radius,
      height: ds.reduce((s, d) => s + d.height, 0) / ds.length,
      share: 0.62 ** i,
      triangles: ds.reduce((s, d) => s + d.triangles, 0) / ds.length,
    };
  });
  const tallest = Math.max(...kinds.map((k) => k.height));
  // layoutWorld's own thinning scales every species by one factor, so a small ground plant that wants
  // thousands of copies rounds the trees down to none. Lay out unthinned instead, then keep copies
  // layer by layer: tall plants get their triangles first, and what a layer leaves passes down.
  const placed = layoutWorld(kinds.map((k) => ({ ...k, triangles: 0 })), area, { seed, density, gaps, most: 4000, triangles: Infinity });
  const byKind = kinds.map(() => []);
  for (const p of placed) byKind[p.kind].push(p);
  const layers = kinds.map((k) => layerOf(k.height, tallest));
  const keep = kinds.map(() => 0);
  let carry = 0;
  [0.45, 0.3, 0.25].forEach((part, L) => {
    const budget = triangles * part + carry;
    const mine = kinds.map((_, i) => i).filter((i) => layers[i] === L && byKind[i].length);
    const shares = mine.reduce((sum, i) => sum + kinds[i].share, 0);
    let spent = 0;
    for (const i of mine) {
      const allow = Math.max(1, Math.floor((budget * kinds[i].share) / shares / Math.max(1, kinds[i].triangles)));
      // No one species takes more than two fifths of the patch, however cheap it is to draw.
      keep[i] = Math.min(byKind[i].length, allow, Math.ceil(most * 0.4));
      spent += keep[i] * kinds[i].triangles;
    }
    carry = Math.max(0, budget - spent);
  });
  // Too many copies in all: thin the low layer first, then the middle, never below one of a species.
  for (const L of [2, 1, 0]) {
    const total = keep.reduce((sum, n) => sum + n, 0);
    const mine = keep.reduce((sum, n, i) => sum + (layers[i] === L ? n : 0), 0);
    if (total <= most || !mine) continue;
    const f = Math.max(0, 1 - (total - most) / mine);
    keep.forEach((n, i) => { if (layers[i] === L && n) keep[i] = Math.max(1, Math.round(n * f)); });
  }
  // An even stride through each species' spots, so the copies kept still cover the whole patch.
  const spots = [];
  byKind.forEach((list, i) => {
    for (let n = 0; n < keep[i]; n++) spots.push(list[Math.floor((n * list.length) / keep[i])]);
  });
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const copies = kinds.map((k) => k.ds.map(() => []));
  for (const p of spots) {
    const k = p.kind;
    const j = r.int(0, kinds[k].ds.length - 1);
    const sc = Math.min(1 + vary * 2, Math.max(1 - vary * 2, 1 + r.gauss() * vary));
    copies[k][j].push({
      m: m.compose(new THREE.Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, r.range(0, Math.PI * 2)), new THREE.Vector3(sc, sc, sc)).clone(),
      shade: r.gauss(),
      warm: r.gauss(),
    });
  }
  kinds.forEach((k, i) =>
    k.ds.forEach((d, j) => {
      const list = copies[i][j];
      if (!list.length) return;
      const field = createField(d, list.map((x) => x.m));
      field.name = `${d.genome.name.common} ${j + 1}`;
      if (tint > 0) {
        list.forEach((x, n) => {
          const v = 1 + x.shade * tint;
          const h = x.warm * tint * 0.4;
          field.setColorAt(n, c.setRGB(v * (1 + h), v, v * (1 - h)));
        });
        field.instanceColor.needsUpdate = true;
      }
      group.add(field);
    }),
  );
  group.name = "forest";
  group.userData = {
    planet: worldDef.planet,
    species: kinds.map((k, i) => ({
      genome: k.genome,
      layer: layerOf(k.height, tallest),
      individuals: k.ds.length,
      copies: copies[i].reduce((s, l) => s + l.length, 0),
    })),
    copies: spots.length,
  };
  return group;
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Build a soft radial glow texture for stellar coronas on an offscreen canvas. */
function makeGlowTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(255,250,240,0.82)");
    g.addColorStop(0.45, "rgba(255,235,210,0.22)");
    g.addColorStop(1.0, "rgba(255,220,190,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic starfield on the celestial sphere. */
function makeStarfield() {
  const count = 680;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let state = 13374209;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const sinPhi = Math.max(0.03, v);
    const cosPhi = Math.sqrt(Math.max(0, 1 - sinPhi * sinPhi));
    const r = SKY_RADIUS * 1.06;
    positions[i * 3] = r * cosPhi * Math.cos(theta);
    positions[i * 3 + 1] = r * sinPhi;
    positions[i * 3 + 2] = r * cosPhi * Math.sin(theta);
    const temp = 3600 + rand() * 7400;
    tempToRgb(temp, col);
    const lum = 0.45 + 0.55 * Math.pow(rand(), 2);
    colors[i * 3] = col.r * lum;
    colors[i * 3 + 1] = col.g * lum;
    colors[i * 3 + 2] = col.b * lum;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsNodeMaterial({
    size: 2.2,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    fog: false,
  });
  const points = new THREE.Points(geom, material);
  points.frustumCulled = false;
  return { points, material };
}

export async function mountAstrobotanyStage(container) {
  const width = Math.max(320, container.clientWidth || 960);
  const height = Math.max(320, container.clientHeight || 560);

  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  const isWebGPU = Boolean(renderer.backend?.isWebGPUBackend);
  const backend = isWebGPU ? "WebGPU" : "WebGL2";

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 600);
  camera.position.set(0, 4.4, 21);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 3.4, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 6;
  controls.maxDistance = 72;
  controls.maxPolarAngle = Math.PI * 0.492;
  controls.update();

  const bgColor = new THREE.Color("#0b0f1b");
  const fogColor = new THREE.Color("#131a2c");
  scene.background = bgColor;
  const fog = new THREE.Fog(fogColor, 34, 155);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight("#89a9d4", "#1b1d24", 1.0);
  scene.add(hemiLight);

  const groundMat = new THREE.MeshStandardNodeMaterial({
    color: "#22242a",
    roughness: 0.94,
    metalness: 0.04,
  });
  const groundMesh = new THREE.Mesh(
    new THREE.CircleGeometry(180, 96).rotateX(-Math.PI / 2),
    groundMat,
  );
  groundMesh.position.y = -0.02;
  scene.add(groundMesh);

  const glowTex = makeGlowTexture();
  const { points: starPoints, material: starMat } = makeStarfield();
  scene.add(starPoints);

  const sunVisuals = [];
  const sunGeom = new THREE.SphereGeometry(1, 24, 18);
  for (let i = 0; i < 2; i++) {
    const light = new THREE.DirectionalLight("#ffffff", i === 0 ? 3.0 : 0);
    light.position.set(-20, 30, 15);
    scene.add(light);

    const discMat = new THREE.MeshBasicNodeMaterial({
      color: "#fff8eb",
      fog: false,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(sunGeom, discMat);
    disc.visible = false;
    disc.renderOrder = 1;
    scene.add(disc);

    const haloMat = new THREE.SpriteNodeMaterial({
      map: glowTex,
      color: "#ffd9a8",
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.visible = false;
    halo.renderOrder = 2;
    scene.add(halo);

    sunVisuals.push({ light, disc, discMat, halo, haloMat });
  }

  const moonVisuals = [];
  const moonGeom = new THREE.SphereGeometry(1, 24, 18);
  const rimGeom = new THREE.RingGeometry(1.0, 1.18, 40);
  for (let i = 0; i < 2; i++) {
    const discMat = new THREE.MeshBasicNodeMaterial({
      color: "#2a2d38",
      fog: false,
    });
    const disc = new THREE.Mesh(moonGeom, discMat);
    disc.visible = false;
    disc.renderOrder = 3;
    scene.add(disc);

    const rimMat = new THREE.MeshBasicNodeMaterial({
      color: "#ff9b52",
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const rim = new THREE.Mesh(rimGeom, rimMat);
    rim.visible = false;
    rim.renderOrder = 4;
    scene.add(rim);

    moonVisuals.push({ disc, discMat, rim, rimMat });
  }

  // MRT + bloom post-processing runs on WebGPU only. On WebGL2 fallback,
  // Three.js RenderPipeline MRT blits trigger repeated GPU ReadPixels stalls.
  let pipeline = null;
  if (isWebGPU) {
    try {
      const rp = new THREE.RenderPipeline(renderer);
      const view = pass(scene, camera, { samples: 4 });
      view.setMRT(mrt({ output, emissive }));
      const halo = bloom(view.getTextureNode("emissive"), 0.58, 0.55, 0);
      rp.outputNode = view.getTextureNode("output").add(halo);
      pipeline = rp;
    } catch {
      pipeline = null;
    }
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();
  let lastStepMs = 0;

  const onPointerMove = (e) => {
    const now = performance.now();
    if (now - lastStepMs < 90) return;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(groundPlane, hitPt)) {
      if (hitPt.lengthSq() < 1600) {
        step(hitPt.x, hitPt.z, 0.9);
        lastStepMs = now;
      }
    }
  };
  renderer.domElement.addEventListener("pointermove", onPointerMove, { passive: true });

  let forestGroup = null;
  let currentWorldDef = worldOf(PLANETS["Red dwarf jungle"]);
  let disposed = false;

  const disposeGroup = (group) => {
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
  };

  const tmpVec = new THREE.Vector3();
  const tmpSunCol = new THREE.Color();
  const tmpSkyDay = new THREE.Color();
  const tmpFogDay = new THREE.Color();
  const tmpGround = new THREE.Color();
  const tmpSkyNight = new THREE.Color("#050814");
  const tmpTwilight = new THREE.Color("#c95a38");
  const tmpEclipseSky = new THREE.Color("#0b1024");
  const tmpEclipseTint = new THREE.Color("#d86128");
  const tmpHemiGround = new THREE.Color();
  const tmpMoonLit = new THREE.Color("#9aa3b8");
  const tmpMoonDark = new THREE.Color("#090b12");
  const defaultStaticSunDir = new THREE.Vector3(-0.62, 1.15, 0.75).normalize();

  const applySky = (frame) => {
    if (disposed) return;

    tmpSkyDay.set(currentWorldDef.sky);
    tmpFogDay.set(currentWorldDef.low);
    tmpGround.set(currentWorldDef.ground);

    if (frame.mode === "static") {
      const night = frame.staticNight;
      const T = currentWorldDef.planet.starTemperature ?? 5772;
      sunVisuals[0].light.color.setRGB(
        1,
        Math.min(1, 0.6 + T / 15000),
        Math.min(1, 0.35 + T / 9000),
      );
      sunVisuals[0].light.position.set(-20, 30, 15);
      sunVisuals[0].light.intensity = night ? 0.2 : 3.0;
      sunVisuals[0].disc.visible = false;
      sunVisuals[0].halo.visible = false;

      sunVisuals[1].light.intensity = 0;
      sunVisuals[1].disc.visible = false;
      sunVisuals[1].halo.visible = false;

      for (const mv of moonVisuals) {
        mv.disc.visible = false;
        mv.rim.visible = false;
      }

      hemiLight.color.copy(tmpSkyDay);
      hemiLight.groundColor.copy(tmpGround);
      hemiLight.intensity = night ? 0.08 : 1.2;

      bgColor.copy(night ? tmpSkyNight : tmpSkyDay);
      fog.color.copy(night ? tmpSkyNight : tmpFogDay);
      starMat.opacity = night ? 0.72 : 0.0;

      astroWorld.sun.value.copy(defaultStaticSunDir);
      astroWorld.glow.value = night ? 2.6 : 1.0;
      setSeason(1);
      return;
    }

    const dep = frame.effectiveDepressionDeg;
    const dayFactor = 1 - smoothstep(-1.5, 11.5, dep);
    const twilightPeak = Math.exp(-Math.pow((dep - 2.2) / 4.8, 2));
    const ecl = clamp01(frame.eclipseFraction);
    const eclDarken = smoothstep(0.05, 0.98, ecl);

    let domSunIdx = -1;
    let bestWeight = -1;
    let totalAboveFlux = 0;

    for (let i = 0; i < sunVisuals.length; i++) {
      const sv = sunVisuals[i];
      const s = frame.suns[i];
      if (!s) {
        sv.light.intensity = 0;
        sv.disc.visible = false;
        sv.halo.visible = false;
        continue;
      }

      enuAzAltToVec3(s.azimuthDeg, s.altitudeApparentDeg, tmpVec);
      sv.light.position.copy(tmpVec).multiplyScalar(80);

      tempToRgb(s.effectiveTempK, tmpSunCol);
      const lowAltFactor = 1 - smoothstep(0, 18, s.altitudeApparentDeg);
      tmpSunCol.lerp(tmpTwilight, lowAltFactor * 0.45);
      if (s.eclipseFraction > 0.25) {
        tmpSunCol.lerp(tmpEclipseTint, smoothstep(0.25, 0.98, s.eclipseFraction) * 0.55);
      }

      const horizonFade = smoothstep(-2.0, 5.0, s.altitudeApparentDeg);
      const unocculted = 1 - clamp01(s.eclipseFraction) * 0.96;
      const intensity = 3.2 * Math.max(0.15, s.fluxWeight) * horizonFade * unocculted;

      sv.light.color.copy(tmpSunCol);
      sv.light.intensity = intensity;

      if (s.aboveHorizon) {
        totalAboveFlux += s.fluxWeight * unocculted;
      }
      if (s.fluxWeight * horizonFade > bestWeight) {
        bestWeight = s.fluxWeight * horizonFade;
        domSunIdx = i;
      }

      const visVisible = s.altitudeApparentDeg > -6;
      sv.disc.visible = visVisible;
      sv.halo.visible = visVisible;
      if (visVisible) {
        const angRad = Math.max(1.15, Math.min(8.5, s.angularDiameterDeg * 1.45)) * 0.5 * DEG;
        const radius = SKY_RADIUS * Math.tan(angRad);
        sv.disc.position.copy(tmpVec).multiplyScalar(SKY_RADIUS);
        sv.disc.scale.setScalar(radius);
        sv.discMat.color.copy(tmpSunCol).multiplyScalar(1.35);

        sv.halo.position.copy(tmpVec).multiplyScalar(SKY_RADIUS - 2);
        const haloScale = radius * (7.2 - 3.0 * clamp01(s.eclipseFraction));
        sv.halo.scale.set(haloScale, haloScale, 1);
        sv.haloMat.color.copy(tmpSunCol);
        sv.haloMat.opacity = (0.78 - 0.35 * clamp01(s.eclipseFraction)) * smoothstep(-4, 2, s.altitudeApparentDeg);
      }
    }

    if (domSunIdx >= 0) {
      const ds = frame.suns[domSunIdx];
      enuAzAltToVec3(ds.azimuthDeg, ds.altitudeApparentDeg, astroWorld.sun.value).normalize();
    }

    for (let i = 0; i < moonVisuals.length; i++) {
      const mv = moonVisuals[i];
      const m = frame.moons[i];
      if (!m || m.altitudeApparentDeg < -6) {
        mv.disc.visible = false;
        mv.rim.visible = false;
        continue;
      }
      enuAzAltToVec3(m.azimuthDeg, m.altitudeApparentDeg, tmpVec);
      const moonR = SKY_RADIUS - 16;
      const angRad = Math.max(1.25, Math.min(9.0, m.angularDiameterDeg * 1.45)) * 0.5 * DEG;
      const radius = moonR * Math.tan(angRad);

      mv.disc.visible = true;
      mv.disc.position.copy(tmpVec).multiplyScalar(moonR);
      mv.disc.scale.setScalar(radius);

      const litShare = clamp01(m.illum) * (1 - eclDarken * 0.92);
      mv.discMat.color.copy(tmpMoonDark).lerp(tmpMoonLit, litShare);

      const showCorona = ecl > 0.35;
      mv.rim.visible = showCorona;
      if (showCorona) {
        mv.rim.position.copy(tmpVec).multiplyScalar(moonR - 0.4);
        mv.rim.scale.setScalar(radius);
        mv.rim.lookAt(camera.position);
        mv.rimMat.opacity = smoothstep(0.35, 0.96, ecl) * 0.72;
      }
    }

    bgColor.copy(tmpSkyNight).lerp(tmpSkyDay, dayFactor);
    bgColor.lerp(tmpTwilight, twilightPeak * 0.52 * (1 - eclDarken * 0.65));
    bgColor.lerp(tmpEclipseSky, eclDarken * 0.88);

    fog.color.copy(tmpSkyNight).lerp(tmpFogDay, dayFactor);
    fog.color.lerp(tmpTwilight, twilightPeak * 0.6 * (1 - eclDarken * 0.6));
    fog.color.lerp(tmpEclipseSky, eclDarken * 0.85);

    hemiLight.color.copy(bgColor);
    tmpHemiGround.copy(tmpGround).multiplyScalar(0.35 + 0.65 * dayFactor * (1 - eclDarken * 0.8));
    hemiLight.groundColor.copy(tmpHemiGround);
    hemiLight.intensity = 0.14 + 1.15 * dayFactor * (1 - eclDarken * 0.84) + 0.18 * twilightPeak;

    const darkness = clamp01(Math.max(1 - dayFactor, eclDarken * 0.92, totalAboveFlux < 0.05 ? 0.85 : 0));
    starMat.opacity = smoothstep(0.22, 0.88, darkness) * 0.88;

    const boost = frame.glowBoost ?? 1.0;
    astroWorld.glow.value = (0.72 + 2.35 * smoothstep(0.15, 0.92, darkness)) * boost;

    setSeason(((frame.season % 4) + 4) % 4);
  };

  // sky: { pressures } from apps/web/lib/sky-pressures.ts. With it the species are selected
  // under that sky and the star colour comes from the light that reaches the site; without
  // it AstrobotanyJS draws them at random as before.
  const loadPlanet = async (planetName, seed = 4, sky = null) => {
    const t0 = performance.now();
    const basePlanet = PLANETS[planetName] ?? PLANETS["Red dwarf jungle"];
    const skyTempK = sky?.pressures?.starTempK;
    const planetSpec = skyTempK ? { ...basePlanet, starTemperature: Math.round(skyTempK) } : basePlanet;
    currentWorldDef = worldOf(planetSpec);

    if (forestGroup) {
      scene.remove(forestGroup);
      disposeGroup(forestGroup);
      forestGroup = null;
    }

    groundMat.color.set(currentWorldDef.ground);

    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

    const fieldOpts = {
      seed,
      individuals: 2,
      detail: 0.2,
      density: 0.95,
      gaps: 0.34,
      most: 240,
      triangles: 550_000,
      // No per-copy shade. A tint goes through three's instance colour, which costs the plant
      // material a 17th fragment input on its two-sided lists (16 outputs plus front_facing), one
      // over WebGPU's limit: the pipeline fails and every frame that uses it is dropped.
      tint: 0,
    };
    const picked = sky?.pressures ? selectFlora(currentWorldDef, sky.pressures, seed, { species: 7 }) : null;
    const forest = picked
      ? plantGenomes(currentWorldDef, picked.species, 56, fieldOpts)
      : plantWorld(currentWorldDef, 56, { ...fieldOpts, species: 7 });
    // A load that started while another was still growing: drop what that one planted.
    if (forestGroup) {
      scene.remove(forestGroup);
      disposeGroup(forestGroup);
    }
    scene.add(forest);
    forestGroup = forest;

    const ud = forest.userData ?? {};
    const speciesList = (ud.species ?? []).map((s, i) => ({
      common: s.genome.name.common,
      latin: s.genome.name.latin,
      family: s.genome.family,
      copies: s.copies,
      layer: s.layer,
      planetFit: picked ? picked.scores[i].planet : null,
      skyFit: picked ? picked.scores[i].sky : null,
    }));

    return {
      planetName,
      backend,
      totalPlants: ud.copies ?? 0,
      species: speciesList,
      selection: picked ? { baseline: picked.baseline, selected: picked.selected } : null,
      skyHex: currentWorldDef.sky,
      groundHex: currentWorldDef.ground,
      starTempK: currentWorldDef.planet.starTemperature ?? 5772,
      gravityG: currentWorldDef.planet.gravity ?? 1,
      buildMs: Math.round(performance.now() - t0),
    };
  };

  const frameCameraToAzimuth = (azimuthDeg, elevationDeg = 12) => {
    const az = (azimuthDeg + 180) * DEG;
    const dist = 22;
    const camX = dist * Math.sin(az);
    const camZ = -dist * Math.cos(az);
    camera.position.set(camX, 4.4, camZ);
    const lookAz = azimuthDeg * DEG;
    const lookY = 2.6 + Math.sin(Math.max(4, Math.min(26, elevationDeg)) * DEG) * 9;
    controls.target.set(Math.sin(lookAz) * 10, lookY, -Math.cos(lookAz) * 10);
    controls.update();
  };

  const setPaused = (paused) => {
    clock.rate = paused ? 0 : 1;
  };

  const resize = () => {
    if (disposed) return;
    const w = Math.max(320, container.clientWidth || 960);
    const h = Math.max(320, container.clientHeight || 560);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const onResize = () => resize();
  window.addEventListener("resize", onResize);

  // Callers waiting for a drawn frame (the pages cross-fade from a still once one exists).
  let frameWaiters = [];

  const renderFrame = () => {
    if (disposed) return;
    controls.update();
    if (pipeline) {
      try {
        pipeline.render();
      } catch {
        pipeline = null;
        renderer.render(scene, camera);
      }
    } else {
      renderer.render(scene, camera);
    }
    if (frameWaiters.length) {
      const done = frameWaiters;
      frameWaiters = [];
      for (const fn of done) fn();
    }
  };

  let rendering = true;
  renderer.setAnimationLoop(renderFrame);

  /** Stop or restart drawing. A stage nobody can see should cost no GPU or battery. */
  const setRendering = (on) => {
    if (disposed || rendering === Boolean(on)) return;
    rendering = Boolean(on);
    renderer.setAnimationLoop(rendering ? renderFrame : null);
  };

  /** Resolves once the next frame has been drawn (never while drawing is stopped). */
  const nextFrame = () => new Promise((resolve) => frameWaiters.push(resolve));

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    frameWaiters = [];
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", onResize);
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    controls.dispose();
    if (forestGroup) {
      scene.remove(forestGroup);
      disposeGroup(forestGroup);
      forestGroup = null;
    }
    glowTex.dispose();
    sunGeom.dispose();
    moonGeom.dispose();
    rimGeom.dispose();
    renderer.dispose();
  };

  return {
    loadPlanet,
    applySky,
    frameCameraToAzimuth,
    setPaused,
    setRendering,
    nextFrame,
    resize,
    dispose,
  };
}
