/**
 * Shared Caelus v0.27 <-> Three.js coordinate-frame bridge for the planet
 * renderer compatibility spike (Planetory 0.2.0 vs Procedural Planets 0.7.0).
 *
 * Frame conventions verified empirically in this spike:
 *   Caelus ecliptic J2000 (right-handed, +Z ecliptic north):
 *     eclToThree([x, y, z]) = [x, z, -y]   (det = +1, +Z_ecl -> +Y_three)
 *     threeToEcl([X, Y, Z]) = [X, -Z, Y]
 *
 *   Body-fixed site (latDeg, lonEastDeg) on a Three.js planet with +Y north:
 *     In Caelus, East is prograde (+Y_body at lon=90E, with X_body x Y_body = Z_body).
 *     Mapping (X_body, Z_body, -Y_body) -> (+X_3, +Y_3, +Z_3) preserves det = +1.
 *     Therefore a site at (latDeg, lonEastDeg) has planet-local unit normal:
 *       n_local = [cos(lat)*cos(lonEast), sin(lat), -cos(lat)*sin(lonEast)]
 *     CRITICAL: Both Planetory (blueprint.js) and Procedural Planets
 *     (latLonToDirection) define lon = atan2(z, x), which is WEST-positive
 *     when +Y is North! Passing lon_renderer = -lonEast aligns East/West
 *     and sunrise/sunset with Caelus riseSet().
 */
import * as THREE from "three";
import {
  AU_KM,
  DEG,
  Engine,
  J2000,
  deriveKeplerPeriodDays,
  diagnoseSyntheticSystem,
  evaluateSyntheticSystem6,
  inEclipse,
  riseSet,
  sceneGeometry,
  topocentricWorldAzAlt,
  validateWorldFrame,
  when,
  worldApparentDirection,
  worldSurfaceFrameEcl,
  worldTimeToJde,
  worldTopocentricSeparationDeg,
} from "../../../packages/caelus/src/index.ts";

export {
  AU_KM,
  DEG,
  Engine,
  J2000,
  deriveKeplerPeriodDays,
  diagnoseSyntheticSystem,
  evaluateSyntheticSystem6,
  inEclipse,
  riseSet,
  sceneGeometry,
  topocentricWorldAzAlt,
  validateWorldFrame,
  when,
  worldApparentDirection,
  worldSurfaceFrameEcl,
  worldTimeToJde,
  worldTopocentricSeparationDeg,
};

/** Right-handed rotation from Caelus ecliptic J2000 (+Z north) to Three.js (+Y north). */
export function eclToThree(v, target = new THREE.Vector3()) {
  return target.set(v[0], v[2], -v[1]);
}

/** Inverse right-handed rotation from Three.js (+Y north) to Caelus ecliptic J2000 (+Z north). */
export function threeToEcl(v) {
  return [v.x, -v.z, v.y];
}

/**
 * Planet-local unit normal in Three.js (+Y north, +X prime meridian, -Z 90E)
 * corresponding to Caelus geographic coordinates (latDeg, lonEastDeg).
 */
export function caelusSiteToThreeLocal(latDeg, lonEastDeg, target = new THREE.Vector3()) {
  const lat = latDeg * DEG;
  const lon = lonEastDeg * DEG;
  const cLat = Math.cos(lat);
  return target.set(cLat * Math.cos(lon), Math.sin(lat), -cLat * Math.sin(lon));
}

/**
 * Exact Three.js planet orientation Quaternion from Caelus WorldFrame at Julian
 * Date `jdUt`. Maps planet-local (+X prime meridian, +Y north pole, +Z 90W)
 * into Three.js world space (eclToThree).
 */
export function worldOrientationQuaternion(world, jdUt, system = null, target = new THREE.Quaternion()) {
  const jde = worldTimeToJde(world, jdUt);
  // Evaluating at (lat=0, lonEast=0) yields the exact body-fixed basis:
  //   upEcl    = B_x (prime meridian)
  //   eastEcl  = B_y (90 deg East)
  //   northEcl = B_z (North pole)
  const frame = worldSurfaceFrameEcl(world, jde, 0, 0, 0, system);
  const tx = eclToThree(frame.upEcl, new THREE.Vector3());
  const ty = eclToThree(frame.northEcl, new THREE.Vector3());
  const tz = eclToThree(frame.eastEcl, new THREE.Vector3()).negate();
  const mat = new THREE.Matrix4().makeBasis(tx, ty, tz);
  return target.setFromRotationMatrix(mat).normalize();
}

/**
 * Unit vector from observer planet toward `sunId` in Three.js world space,
 * using Caelus's apparent direction (light-time + aberration).
 */
export function sunDirectionThreeWorld(engine, sunId, jdUt, target = new THREE.Vector3()) {
  const app = worldApparentDirection(engine, sunId, jdUt);
  return eclToThree(app.uApp, target).normalize();
}

/**
 * Pure geometric (non-aberrated, instantaneous) unit vector from observer body
 * to target body in Three.js world space, for comparing against apparent direction.
 */
export function geometricDirectionThreeWorld(engine, targetId, jdUt, target = new THREE.Vector3()) {
  const jde = worldTimeToJde(engine.world, jdUt);
  const sObs = engine.inertialState6(engine.world.observerBodyId, jde);
  const sTgt = engine.inertialState6(targetId, jde);
  return eclToThree([sTgt[0] - sObs[0], sTgt[1] - sObs[1], sTgt[2] - sObs[2]], target).normalize();
}

/**
 * Create a synthetic benchmark world for testing terminator accuracy:
 * - G-type star at barycenter
 * - Eccentric (e=0.08), tilted (23.4 deg obliquity) terrestrial planet
 * - 1.0-day prograde rotation
 * Supports `vacuum` (atmosphere: null, spherical f=0) for exact geometric
 * terminator check AND `atmospheric` (Earth-like atmosphere + flattening) to
 * measure the refraction/disc-radius delta against geometric shaders.
 */
export function createBenchmarkWorld({
  atmosphere = null,
  flattening = 0.0,
  obliquityDeg = 23.4,
  planetRadiusKm = 6371.0,
  planetGmKm3S2 = 398600.4418,
  starRadiusKm = 696340.0,
  starGmKm3S2 = 1.3271244e11,
  orbitAu = 1.0,
  eccentricity = 0.08,
  extraBodies = [],
  moonIds = [],
} = {}) {
  const yearDays = deriveKeplerPeriodDays(orbitAu, starGmKm3S2 + planetGmKm3S2);
  const system = {
    id: "spike-benchmark-system",
    observer: "terra_spike",
    bodies: [
      {
        id: "sol_spike",
        mode: "barycenter",
        physical: {
          radiusKm: starRadiusKm,
          gmKm3S2: starGmKm3S2,
          luminositySolar: 1.0,
          effectiveTempK: 5778,
        },
      },
      {
        id: "terra_spike",
        mode: "kepler",
        parentId: "sol_spike",
        a: orbitAu,
        e: eccentricity,
        i: 0.0,
        node: 0.0,
        peri: 15.0,
        M0: 35.0,
        periodDays: yearDays,
        epoch: J2000,
        physical: {
          radiusKm: planetRadiusKm,
          gmKm3S2: planetGmKm3S2,
        },
        spinOrientation: {
          obliquityDeg,
          equinoxLonDeg: 25.0,
        },
      },
      ...extraBodies,
    ],
  };

  const world = {
    id: "spike_benchmark_world",
    observerBodyId: "terra_spike",
    ellipsoid: { equatorialRadiusKm: planetRadiusKm, flattening },
    orientation: {
      mode: "authored_obliquity",
      obliquityDeg,
      equinoxLonDeg: 25.0,
      epochJd: J2000,
      primeMeridianDeg: 18.0,
      rotationPeriodDays: 1.0,
    },
    timescale: "linear_t",
    atmosphere,
    emitters: {
      suns: ["sol_spike"],
      moons: moonIds,
    },
  };

  const engine = new Engine({}).withWorld(world, system);
  return { engine, system, world, yearDays };
}

/**
 * Reverse-map Planetory's internal circular coplanar moons into a matching
 * Caelus SyntheticSystem by sampling each moon's world position at t=0 and
 * t=dtSeconds via system.update(camera, t).
 *
 * Returns { engine, system, world, secPerDay, moons, diagnostics } where
 * planetoryClockSec(jd) = (jd - epochJd) * secPerDay keeps every moon in
 * lockstep between Planetory and Caelus.
 */
export function mirrorPlanetoryMoonsToCaelus({
  system: planetorySystem,
  camera,
  baseWorldOpts = {},
  dtSeconds = 5.0,
  epochJd = J2000,
}) {
  const planetRadiusKm = baseWorldOpts.planetRadiusKm ?? 6371.0;
  const planetGmKm3S2 = baseWorldOpts.planetGmKm3S2 ?? 398600.4418;
  const scenePlanetRadius = planetorySystem.radius;

  // Sample t = 0
  planetorySystem.update(camera, 0);
  const p0World = planetorySystem.moons.map((mesh) => {
    const v = new THREE.Vector3();
    mesh.getWorldPosition(v);
    mesh.geometry.computeBoundingSphere();
    const rScene = mesh.geometry.boundingSphere.radius * mesh.scale.x;
    return { pos: v, rScene };
  });

  // Sample t = dtSeconds
  planetorySystem.update(camera, dtSeconds);
  const p1World = planetorySystem.moons.map((mesh) => {
    const v = new THREE.Vector3();
    mesh.getWorldPosition(v);
    return v;
  });

  const extraBodies = [];
  const moonIds = [];
  const moonMeta = [];
  const secPerDaySamples = [];

  for (let i = 0; i < p0World.length; i++) {
    const p0Ecl = threeToEcl(p0World[i].pos);
    const p1Ecl = threeToEcl(p1World[i]);

    const r0 = Math.hypot(p0Ecl[0], p0Ecl[1], p0Ecl[2]);
    const r1 = Math.hypot(p1Ecl[0], p1Ecl[1], p1Ecl[2]);
    const u0 = [p0Ecl[0] / r0, p0Ecl[1] / r0, p0Ecl[2] / r0];
    const u1 = [p1Ecl[0] / r1, p1Ecl[1] / r1, p1Ecl[2] / r1];

    // Cross product u0 x u1 gives orbital angular momentum direction h_hat
    const cx = u0[1] * u1[2] - u0[2] * u1[1];
    const cy = u0[2] * u1[0] - u0[0] * u1[2];
    const cz = u0[0] * u1[1] - u0[1] * u1[0];
    const sinDt = Math.hypot(cx, cy, cz);
    const cosDt = u0[0] * u1[0] + u0[1] * u1[1] + u0[2] * u1[2];
    const dTheta = Math.atan2(sinDt, cosDt);
    const omegaRadSec = dTheta / dtSeconds;
    const periodSec = (2 * Math.PI) / omegaRadSec;

    const hHat = [cx / sinDt, cy / sinDt, cz / sinDt];
    const incRad = Math.acos(Math.max(-1, Math.min(1, hHat[2])));
    const incDeg = incRad / DEG;

    let nodeDeg = 0;
    let m0Deg = 0;
    if (Math.abs(Math.sin(incRad)) > 1e-6) {
      // Ascending node: k x hHat = (-hHat.y, hHat.x, 0)
      const nx = -hHat[1];
      const ny = hHat[0];
      const nLen = Math.hypot(nx, ny);
      const eNode = [nx / nLen, ny / nLen, 0];
      // ePerp = hHat x eNode
      const ePerp = [
        hHat[1] * eNode[2] - hHat[2] * eNode[1],
        hHat[2] * eNode[0] - hHat[0] * eNode[2],
        hHat[0] * eNode[1] - hHat[1] * eNode[0],
      ];
      nodeDeg = Math.atan2(eNode[1], eNode[0]) / DEG;
      const cosU = u0[0] * eNode[0] + u0[1] * eNode[1] + u0[2] * eNode[2];
      const sinU = u0[0] * ePerp[0] + u0[1] * ePerp[1] + u0[2] * ePerp[2];
      m0Deg = Math.atan2(sinU, cosU) / DEG;
    } else if (hHat[2] >= 0) {
      nodeDeg = 0;
      m0Deg = Math.atan2(u0[1], u0[0]) / DEG;
    } else {
      // Retrograde equatorial/ecliptic (i = 180 deg): Rx(180) maps (cos u, sin u, 0) -> (cos u, -sin u, 0)
      nodeDeg = 0;
      m0Deg = Math.atan2(-u0[1], u0[0]) / DEG;
    }

    const aRadii = r0 / scenePlanetRadius;
    const aKm = aRadii * planetRadiusKm;
    const rMoonKm = (p0World[i].rScene / scenePlanetRadius) * planetRadiusKm;
    // Realistic rocky moon density (~0.6x planet density -> ~3.3 g/cm3 for Earth-like planet)
    // so diagnoseSyntheticSystem evaluates true physical Roche limit instead of artificial low-density gas!
    const moonGm = planetGmKm3S2 * ((rMoonKm / planetRadiusKm) ** 3) * 0.6;
    // Keep Kepler period matched to Planetory's test-mass a^-1.5 law
    const periodDays = deriveKeplerPeriodDays(aKm / AU_KM, planetGmKm3S2);
    const secPerDay = periodSec / periodDays;
    secPerDaySamples.push(secPerDay);

    const id = `planetory_moon_${i}`;
    moonIds.push(id);
    extraBodies.push({
      id,
      mode: "kepler",
      parentId: "terra_spike",
      aKm,
      e: 0.0,
      i: incDeg,
      node: ((nodeDeg % 360) + 360) % 360,
      peri: 0.0,
      M0: ((m0Deg % 360) + 360) % 360,
      periodDays,
      epoch: epochJd,
      referencePlane: "system",
      physical: {
        radiusKm: rMoonKm,
        gmKm3S2: moonGm,
        albedo: 0.14,
      },
    });
    moonMeta.push({
      id,
      aRadii,
      aKm,
      rScene: p0World[i].rScene,
      rMoonKm,
      incDeg,
      nodeDeg: ((nodeDeg % 360) + 360) % 360,
      m0Deg: ((m0Deg % 360) + 360) % 360,
      periodSec,
      periodDays,
      secPerDay,
      hHat,
      retrograde: hHat[2] < 0,
    });
  }

  const secPerDay = secPerDaySamples.length
    ? secPerDaySamples.reduce((a, b) => a + b, 0) / secPerDaySamples.length
    : 1.0;
  const maxSecPerDayRelSpread = secPerDaySamples.length > 1
    ? (Math.max(...secPerDaySamples) - Math.min(...secPerDaySamples)) / secPerDay
    : 0;

  const built = createBenchmarkWorld({
    ...baseWorldOpts,
    extraBodies,
    moonIds,
  });

  const sysDiag = diagnoseSyntheticSystem(built.system);
  const worldDiag = validateWorldFrame(built.world, { system: built.system });

  return {
    ...built,
    secPerDay,
    maxSecPerDayRelSpread,
    moons: moonMeta,
    epochJd,
    diagnostics: {
      valid: sysDiag.valid && worldDiag.valid,
      issues: [...sysDiag.issues, ...worldDiag.issues],
    },
  };
}
