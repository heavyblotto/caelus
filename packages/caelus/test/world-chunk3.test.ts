/**
 * Cross-runtime parity + Gates G1 & G3 verification for v0.27 Chunk 3:
 * WorldFrame, dual-mode orientation (earth_builtin | authored_obliquity | iau_icrf),
 * exact Cody erfcx refraction, and Engine.withWorld().
 *
 * Replays packages/caelus/test/world-chunk3-golden.json exported from Python
 * and python/world_horizons_cache.json (JPL Horizons Mars Jezero Crater &
 * Luna Tranquility Base, 2020-2030) directly in TypeScript.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEG, deltaT, jdTT, julianDay, mod } from "../src/core.js";
import { Engine } from "../src/chart.js";
import { loadNodeData } from "../src/node-loader.js";
import { azAlt } from "../src/pheno.js";
import type { SyntheticSystem } from "../src/synthetic.js";
import {
  EARTH_WORLD_FRAME,
  LUNA_VACUUM_FRAME,
  MARS_SYNTHETIC_MOONS,
  MARS_WORLD_FRAME,
  WorldFrame,
  erfcx,
  horizonDipDeg,
  refractWorldApparentToTrue,
  refractWorldTrueToApparent,
  topocentricWorldAzAlt,
  validateWorldFrame,
  worldHorizonAltitudeDeg,
  worldSurfaceFrameEcl,
} from "../src/world.js";

const here = dirname(fileURLToPath(import.meta.url));
const G = JSON.parse(readFileSync(join(here, "../../test/world-chunk3-golden.json"), "utf8"));
const HORIZONS = JSON.parse(
  readFileSync(join(here, "../../../../python/world_horizons_cache.json"), "utf8"),
);
const eng = new Engine(loadNodeData(join(here, "../../data"), "embedded", "full"));

let checks = 0;
let failures = 0;
let worstAngleDeg = 0;
let worstScalar = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function leaf(id: string, got: any, want: any, tol = 1e-11, isAngle = false): void {
  checks++;
  if (typeof want === "number") {
    const d = Math.abs(got - want);
    if (isAngle && d > worstAngleDeg) worstAngleDeg = d;
    if (!isAngle && d > worstScalar) worstScalar = d;
    if (typeof got !== "number" || !(d <= tol)) {
      failures++;
      console.error(`FAIL ${id}: ${got} vs ${want} (diff ${d}, tol ${tol})`);
    }
  } else if (got !== want) {
    failures++;
    console.error(`FAIL ${id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function deepCmp(id: string, got: any, want: any, tol = 1e-11): void {
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      checks++; failures++;
      console.error(`FAIL ${id}: length ${got?.length} vs ${want.length}`);
      return;
    }
    for (let i = 0; i < want.length; i++) deepCmp(`${id}[${i}]`, got[i], want[i], tol);
  } else if (want !== null && typeof want === "object") {
    for (const k of Object.keys(want)) {
      const isAng = k === "azimuthDeg" || k === "altitudeTrueDeg" || k === "altitudeApparentDeg"
        || k === "raDeg" || k === "decDeg" || k === "lonDeg" || k === "latDeg"
        || k === "lon" || k === "lat" || k === "ra" || k === "dec";
      const kTol = (k === "speed" || k === "lat_speed") ? Math.max(tol, 1e-7) : tol;
      if (want[k] !== null && typeof want[k] === "object") {
        deepCmp(`${id}.${k}`, got?.[k], want[k], kTol);
      } else {
        leaf(`${id}.${k}`, got?.[k], want[k], kTol, isAng);
      }
    }
  } else {
    leaf(id, got, want, tol);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapPosToPython(p: ReturnType<Engine["position"]>): Record<string, any> {
  return {
    lon: p.lon,
    speed: p.speed,
    retrograde: p.retrograde,
    sign: p.sign,
    sign_deg: p.signDeg,
    lat: p.lat,
    lat_speed: p.latSpeed,
    dist: p.dist,
    ra: p.ra,
    dec: p.dec,
  };
}

// ---- 1. Replay all Python -> TS parity golden fixtures ----
// eslint-disable-next-line @typescript-eslint/no-explicit-any
for (const c of G.cases as any[]) {
  switch (c.type) {
    case "erfcx": {
      const got = (c.xs as number[]).map((x) => erfcx(x));
      deepCmp(c.id, got, c.result, 1e-14);
      break;
    }
    case "refract": {
      const w = c.world as WorldFrame;
      const elev = c.elevationM as number;
      const alts = c.alts as number[];
      const t2a = alts.map((h) => refractWorldTrueToApparent(h, w, { elevationM: elev }));
      const a2t = t2a.map((h) => refractWorldApparentToTrue(h, w, { elevationM: elev }));
      const got = {
        trueToApp: t2a,
        appToTrue: a2t,
        dip2000: horizonDipDeg(w, 2000.0),
        h0NoDip: worldHorizonAltitudeDeg(w, { elevationM: elev, includeDip: false }),
        h0Dip2000: worldHorizonAltitudeDeg(w, { elevationM: 2000.0, includeDip: true }),
      };
      deepCmp(c.id, got, c.result, 1e-13);
      break;
    }
    case "preset_world": {
      const w = c.preset === "mars" ? MARS_WORLD_FRAME : LUNA_VACUUM_FRAME;
      const sys = c.withMarsMoons ? MARS_SYNTHETIC_MOONS : undefined;
      const wEng = eng.withWorld(w, sys);
      const got = (c.jds as number[]).map((jd) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const entry: Record<string, any> = { jdUt: jd, topo: {}, pos: {}, topoPos: {}, lon: {} };
        for (const b of c.bodies as string[]) {
          entry.topo[b] = topocentricWorldAzAlt(wEng, b, jd, c.lat, c.lon, {
            elevationM: c.elevationM, includeDip: false,
          });
          entry.pos[b] = mapPosToPython(wEng.position(b, jd));
          entry.topoPos[b] = mapPosToPython(wEng.position(b, jd, {
            topocentric: true, observer: { lat: c.lat, lonEast: c.lon, altM: c.elevationM },
          }));
          entry.lon[b] = wEng.longitude(b, jd);
        }
        return entry;
      });
      // < 1.0 nano-arcsecond = 2.78e-13 deg
      deepCmp(c.id, got, c.result, 2.5e-13);
      break;
    }
    case "authored_world": {
      const w = c.world as WorldFrame;
      const sys = c.system as SyntheticSystem;
      const wEng = eng.withWorld(w, sys);
      const got = (c.ts as number[]).map((tv) => {
        const frame = worldSurfaceFrameEcl(w, tv, c.lat, c.lon, c.elevationM, sys);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const row: Record<string, any> = {
          t: tv,
          frame: {
            rSurfEcl: frame.rSurfEcl,
            vSurfEcl: frame.vSurfEcl,
            eastEcl: frame.eastEcl,
            northEcl: frame.northEcl,
            upEcl: frame.upEcl,
            wRad: frame.wRad,
            wDotRadDay: frame.wDotRadDay,
          },
          topo: {},
          pos: {},
        };
        for (const b of c.targets as string[]) {
          row.topo[b] = topocentricWorldAzAlt(wEng, b, tv, c.lat, c.lon, {
            elevationM: c.elevationM, includeDip: true,
          });
          row.pos[b] = mapPosToPython(wEng.position(b, tv));
        }
        return row;
      });
      deepCmp(c.id, got, c.result, 2.5e-13);
      break;
    }
    case "validate_world": {
      const got = validateWorldFrame(c.world as WorldFrame, {
        system: (c.system ?? undefined) as SyntheticSystem | undefined,
      });
      deepCmp(c.id, got, c.result, 1e-12);
      break;
    }
    default:
      failures++;
      console.error(`FAIL unknown golden type: ${c.type}`);
  }
}

// ---- 2. Gate G3 directly in TypeScript against cached JPL Horizons Mars & Luna ----
function jdUtFromTt(tTt: number): number {
  let u = tTt - deltaT(tTt) / 86400.0;
  for (let i = 0; i < 3; i++) u -= (jdTT(u) - tTt);
  return u;
}

{
  const marsEng = eng.withWorld(MARS_WORLD_FRAME);
  const lunaEng = eng.withWorld(LUNA_VACUUM_FRAME);
  const worldMap: Record<string, Engine> = { mars: marsEng, luna: lunaEng };

  const worstBySite: Record<string, number> = {};
  for (const [siteKey, siteData] of Object.entries(HORIZONS.sites) as Array<[string, {
    world_id: string; lat_deg: number; lon_east_deg: number; elevation_m: number;
    targets: Record<string, Array<[number, number, number]>>;
  }]>) {
    const wEng = worldMap[siteData.world_id];
    let siteWorst = 0;
    for (const [body, rows] of Object.entries(siteData.targets)) {
      for (const [tTt, azH, altH] of rows) {
        const got = topocentricWorldAzAlt(
          wEng, body, jdUtFromTt(tTt), siteData.lat_deg, siteData.lon_east_deg,
          { elevationM: siteData.elevation_m },
        );
        const dazC = (mod(got.azimuthDeg - azH + 180.0, 360.0) - 180.0)
          * Math.cos(altH * DEG) * 3600.0;
        const dalt = (got.altitudeTrueDeg - altH) * 3600.0;
        const sep = Math.sqrt(dazC * dazC + dalt * dalt);
        if (sep > siteWorst) siteWorst = sep;
        checks++;
        if (!(sep < 5.0)) {
          failures++;
          console.error(`FAIL Gate G3 TS ${siteKey}->${body} @ ${tTt}: sep=${sep.toFixed(3)}" >= 5.0"`);
        }
        if (siteData.world_id === "luna") {
          checks++;
          if (got.refractionDeg !== 0.0 || got.altitudeApparentDeg !== got.altitudeTrueDeg) {
            failures++;
            console.error(`FAIL Gate G3 TS vacuum refraction on Luna ${body}: ${got.refractionDeg}`);
          }
        }
      }
    }
    worstBySite[siteKey] = siteWorst;
  }
  console.log(
    `Gate G3 TS: mars_jezero worst=${worstBySite.mars_jezero.toFixed(3)}", `
    + `luna_tranquility worst=${worstBySite.luna_tranquility.toFixed(3)}" (< 5.0")`,
  );
}

// ---- 3. Non-mutating Engine.withWorld, Earth identity, and deferred guards ----
{
  const jd = julianDay(2026, 6, 15, 12, 0, 0);
  const marsEng = eng.withWorld(MARS_WORLD_FRAME, MARS_SYNTHETIC_MOONS);
  checks++;
  if (eng.world !== EARTH_WORLD_FRAME || eng.bodies().includes("phobos") || !marsEng.bodies().includes("phobos")) {
    failures++;
    console.error("FAIL Engine.withWorld mutated parent or failed to bind MARS_SYNTHETIC_MOONS");
  }

  // Exact Gate G1 bit-identity on EARTH_WORLD_FRAME view
  const earthView = eng.withWorld(EARTH_WORLD_FRAME);
  for (const b of ["sun", "moon", "mars", "venus"] as const) {
    const p0 = eng.position(b, jd);
    const p1 = earthView.position(b, jd);
    deepCmp(`g1_earth_view.${b}`, p1, p0, 0.0);
    leaf(`g1_earth_view_lon.${b}`, earthView.longitude(b, jd), eng.longitude(b, jd), 0.0);
  }
  const rE = topocentricWorldAzAlt(earthView, "sun", jd, 40.71, -74.01);
  const pE = eng.position("sun", jd, { topocentric: true, observer: { lat: 40.71, lonEast: -74.01, altM: 0 } });
  const [azE, altE] = azAlt(eng.data, pE.lon, pE.lat, jd, 40.71, -74.01);
  leaf("g1_earth_topo.az", rE.azimuthDeg, azE, 0.0);
  leaf("g1_earth_topo.alt", rE.altitudeTrueDeg, altE, 0.0);

  // Deferred Earth-only methods must throw RangeError on non-Earth WorldFrame
  const mustThrow: Array<[string, () => unknown]> = [
    ["chartAt_on_mars", () => marsEng.chartAt(jd, 18.38, 77.58)],
    ["chart_on_mars", () => marsEng.chart(2026, 6, 15, 12, 0, 0, 18.38, 77.58)],
    ["sidereal_pos_on_mars", () => marsEng.position("sun", jd, { zodiac: "sidereal:lahiri" })],
    ["sidereal_lon_on_mars", () => marsEng.longitude("sun", jd, { zodiac: "sidereal:lahiri" })],
    ["self_observe_mars", () => marsEng.position("mars", jd)],
  ];
  for (const [name, fn] of mustThrow) {
    checks++;
    let threw = false;
    try {
      fn();
    } catch (err) {
      threw = err instanceof RangeError;
    }
    if (!threw) {
      failures++;
      console.error(`FAIL expected RangeError for ${name}`);
    }
  }
}

console.log(`\nworld-chunk3: ${checks} checks, ${failures} failures`);
console.log(`worst angular TS/Python diff: ${(worstAngleDeg * 3600 * 1e9).toFixed(4)} nano-arcsec (${worstAngleDeg.toExponential(2)} deg)`);
console.log(`worst scalar TS/Python diff:  ${worstScalar.toExponential(2)}`);
process.exit(failures ? 1 : 0);
