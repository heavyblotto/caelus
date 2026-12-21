#!/usr/bin/env node
/**
 * EXP-014: Guest Stars annals, checked against the Caelus sky.
 *
 * Input: records.json, a snapshot of the dated sky records compiled by Guest
 * Stars (https://guillochon.github.io/guest-stars/), made by import.mjs.
 * Runs offline and deterministically (seeded PRNG) against the built engine
 * in packages/caelus/dist.
 *
 * Three physical tests, each against a null baseline of the same records
 * moved to random dates:
 *
 *   T1 Venus by day. For each "Venus seen by day" record, does Caelus's
 *      naked-eye visibility model (visibility(): sky brightness, extinction,
 *      limiting magnitude) put Venus above the daylight limit at some hour of
 *      the recorded day(s) from the recording court?
 *   T2 Meteor storms. Does the Sun's J2000 ecliptic longitude on the night
 *      of a "stars fell like rain" record land near a known annual shower?
 *      Control: every other day-dated record from the same cultures, which
 *      carries the same calendar and weather seasonality.
 *   T3 Named sky region. For comets, novae, supernovae and guest stars that
 *      name a region of sky, was the region's center at least 10 degrees up
 *      in a dark sky (Sun below -6 degrees) on the recorded date(s)?
 *
 * Every dated, located record also gets a "scene": an instant, observer and
 * aim that the /lab/guest-stars page hands to skyView() to draw that sky.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = process.env.LAB_EXP_DIR ?? dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const DIST = join(ROOT, "packages", "caelus", "dist", "src");
const caelus = await import(join(DIST, "index.js"));
const { embeddedData } = await import(join(DIST, "data-embedded.js"));
const {
  Engine, julianDay, visibility, pheno, azAlt, precessEcliptic, jdTT, VERSION,
} = caelus;

const t0 = performance.now();
const engine = new Engine(embeddedData);
const DEG = Math.PI / 180;
const J2000 = 2451545.0;
const EPS_J2000 = 23.4392911 * DEG;

const input = JSON.parse(readFileSync(join(HERE, "records.json"), "utf8"));
const records = input.records;

// ------------------------------------------------------------------ PRNG

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = 14;
const rand = mulberry32(SEED);

// ------------------------------------------------------------------ dates

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const MON = Object.keys(MONTHS).join("|");
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Guest Stars counts 687 BCE as -687; astronomical years have a year 0. */
const astroYear = (y) => (y < 0 ? y + 1 : y);
const calendarOf = (y, m, d) =>
  y < 1582 || (y === 1582 && (m < 10 || (m === 10 && d < 15))) ? "julian" : "gregorian";
/** JD of 0h UT on a civil date, in the calendar in force (Julian before 15 Oct 1582). */
const jd0 = (y, m, d) => julianDay(y, m, d, 0, 0, 0, calendarOf(y, m, d));

/**
 * Parse a Guest Stars "when" string into a window of local civil days.
 * Returns { precision, startJd, endJd } (0h UT of the first day, 0h UT after
 * the last), or { precision: "year" | "season" | "other" } when it cannot.
 */
function parseWhen(rec) {
  const y = astroYear(rec.year);
  const w = rec.when;
  let m;
  if (!w) return { precision: "year" };
  if ((m = w.match(new RegExp(`^(${MON}) (\\d+)$`)))) {
    const s = jd0(y, MONTHS[m[1]], +m[2]);
    return { precision: "day", startJd: s, endJd: s + 1 };
  }
  if ((m = w.match(new RegExp(`^(\\d+) (${MON})$`)))) {
    const s = jd0(y, MONTHS[m[2]], +m[1]);
    return { precision: "day", startJd: s, endJd: s + 1 };
  }
  if ((m = w.match(new RegExp(`^(${MON}) (\\d+)-(\\d+)$`)))) {
    const s = jd0(y, MONTHS[m[1]], +m[2]);
    const e = jd0(y, MONTHS[m[1]], +m[3]) + 1;
    return { precision: e - s <= 3 ? "day" : "month", startJd: s, endJd: e };
  }
  if ((m = w.match(new RegExp(`^(${MON}) (\\d+)-(${MON}) (\\d+)$`)))) {
    const m1 = MONTHS[m[1]];
    const m2 = MONTHS[m[3]];
    const s = jd0(y, m1, +m[2]);
    const e = jd0(m2 < m1 ? y + 1 : y, m2, +m[4]) + 1;
    return { precision: e - s <= 3 ? "day" : "month", startJd: s, endJd: e };
  }
  if ((m = w.match(new RegExp(`^(${MON})(?:-(${MON}))?$`)))) {
    const m1 = MONTHS[m[1]];
    const m2 = m[2] ? MONTHS[m[2]] : m1;
    const y2 = m2 < m1 ? y + 1 : y;
    const s = jd0(y, m1, 1);
    const e = jd0(y2, m2, DAYS_IN[m2 - 1] === 29 ? 28 : DAYS_IN[m2 - 1]) + 1;
    return { precision: "month", startJd: s, endJd: e };
  }
  if (/^(spring|summer|autumn|winter)$/.test(w)) return { precision: "season" };
  return { precision: "other" };
}

// ------------------------------------------------------------------ observers

/**
 * A representative observing site for a recording culture in a given year:
 * the court or chief city whose astronomers or annalists kept the record.
 * Era-aware for China, Korea and Japan, whose capitals moved. Cultures with
 * no single site (Europe at large, the Americas) return null and are not
 * located. Coordinates: degrees, latitude north, longitude east.
 */
function observerFor(culture, year) {
  const y = year;
  switch (culture) {
    case "China":
      if (y < -221) return { site: "Qufu (Lu)", lat: 35.6, lon: 117.0 };
      if (y < 25) return { site: "Chang'an", lat: 34.27, lon: 108.94 };
      if (y < 581) return { site: "Luoyang", lat: 34.62, lon: 112.45 };
      if (y < 960) return { site: "Chang'an", lat: 34.27, lon: 108.94 };
      if (y < 1127) return { site: "Kaifeng", lat: 34.8, lon: 114.31 };
      if (y < 1271) return { site: "Hangzhou", lat: 30.27, lon: 120.16 };
      if (y >= 1368 && y < 1421) return { site: "Nanjing", lat: 32.06, lon: 118.8 };
      return { site: "Beijing", lat: 39.9, lon: 116.4 };
    case "Korea":
      if (y < 935) return { site: "Gyeongju", lat: 35.84, lon: 129.21 };
      if (y < 1392) return { site: "Kaesong", lat: 37.97, lon: 126.55 };
      return { site: "Hanseong (Seoul)", lat: 37.57, lon: 126.98 };
    case "Japan":
      if (y < 794) return { site: "Nara", lat: 34.68, lon: 135.8 };
      if (y < 1869) return { site: "Kyoto", lat: 35.01, lon: 135.77 };
      return { site: "Tokyo", lat: 35.68, lon: 139.69 };
    case "Ryukyu": return { site: "Shuri", lat: 26.22, lon: 127.72 };
    case "Vietnam": return { site: "Thang Long (Hanoi)", lat: 21.03, lon: 105.85 };
    case "Islamic world": return { site: "Baghdad", lat: 33.31, lon: 44.36 };
    case "Syria": return { site: "Damascus", lat: 33.51, lon: 36.29 };
    case "Babylonia": return { site: "Babylon", lat: 32.54, lon: 44.42 };
    case "Assyria": return { site: "Nineveh", lat: 36.36, lon: 43.15 };
    case "Egypt": return { site: "Cairo", lat: 30.04, lon: 31.24 };
    case "Persia": return { site: "Isfahan", lat: 32.65, lon: 51.67 };
    case "Armenia": return { site: "Dvin", lat: 40.0, lon: 44.58 };
    case "Judea": return { site: "Jerusalem", lat: 31.78, lon: 35.23 };
    case "Byzantium": return { site: "Constantinople", lat: 41.01, lon: 28.98 };
    case "Greece": return { site: "Athens", lat: 37.98, lon: 23.73 };
    case "Rome": return { site: "Rome", lat: 41.9, lon: 12.5 };
    case "Rus": return { site: "Kyiv", lat: 50.45, lon: 30.52 };
    case "England": return { site: "London", lat: 51.51, lon: -0.13 };
    case "Ireland": return { site: "Armagh", lat: 54.35, lon: -6.65 };
    case "Francia": return { site: "Paris", lat: 48.86, lon: 2.35 };
    case "Nahua": return { site: "Tenochtitlan", lat: 19.43, lon: -99.13 };
    default: return null;
  }
}

function locate(rec) {
  for (const c of rec.cultures) {
    const o = observerFor(c, rec.year);
    if (o) return { ...o, culture: c };
  }
  return null;
}

// ------------------------------------------------------------------ geometry

/** J2000 equatorial (deg) -> apparent-frame ecliptic of date (deg). */
function eclOfDateFromJ2000(raDeg, decDeg, jdUt) {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  const lon = Math.atan2(
    Math.sin(a) * Math.cos(EPS_J2000) + Math.tan(d) * Math.sin(EPS_J2000), Math.cos(a),
  );
  const lat = Math.asin(
    Math.sin(d) * Math.cos(EPS_J2000) - Math.cos(d) * Math.sin(EPS_J2000) * Math.sin(a),
  );
  const [l2, b2] = precessEcliptic(lon, lat, J2000, jdTT(jdUt));
  return [((l2 / DEG) % 360 + 360) % 360, b2 / DEG];
}

/** Azimuth/true altitude (deg) of a J2000 RA/Dec point for an observer. */
function azAltJ2000(raDeg, decDeg, jdUt, obs) {
  const [lon, lat] = eclOfDateFromJ2000(raDeg, decDeg, jdUt);
  return azAlt(engine.data, lon, lat, jdUt, obs.lat, obs.lon);
}

function sunAzAlt(jdUt, obs) {
  const p = engine.position("sun", jdUt);
  return azAlt(engine.data, p.lon, p.lat, jdUt, obs.lat, obs.lon);
}

/** Sun's ecliptic longitude referred to the J2000 equinox, deg. */
function sunLonJ2000(jdUt) {
  const p = engine.position("sun", jdUt);
  const [l] = precessEcliptic(p.lon * DEG, p.lat * DEG, jdTT(jdUt), J2000);
  return ((l / DEG) % 360 + 360) % 360;
}

/** Angular separation between two J2000 RA/Dec-like points, deg. */
function sepDeg(lon1, lat1, lon2, lat2) {
  const c = Math.sin(lat1 * DEG) * Math.sin(lat2 * DEG)
    + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.cos((lon1 - lon2) * DEG);
  return Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
}

/** Local mean-time midnight (as JD UT) that opens civil day `jd0Ut`. */
const localMidnight = (jd0Ut, obs) => jd0Ut - obs.lon / 360;

const round = (x, n = 2) => (x === null || x === undefined ? null : Number(x.toFixed(n)));

// ------------------------------------------------------------------ T1 Venus

/** Best daylight visibility margin for Venus on one local civil day. */
function venusDay(dayJd0, obs) {
  const mid = localMidnight(dayJd0, obs);
  const el = pheno(engine, "venus", mid + 0.5).elongation;
  let best = null;
  if (el < 10) return { margin: -99, elong: el, best };
  for (let h = 6; h <= 18; h += 0.5) {
    const jd = mid + h / 24;
    const v = visibility(engine, "venus", jd, obs.lat, obs.lon);
    if (v.sunAltitude <= 0 || v.margin === null) continue;
    if (!best || v.margin > best.margin) best = { ...v, jd };
  }
  return { margin: best ? best.margin : -99, elong: el, best };
}

function venusWindow(win, obs, step) {
  let top = null;
  for (let jd = win.startJd; jd < win.endJd; jd += step) {
    const r = venusDay(jd, obs);
    if (!top || r.margin > top.margin) top = r;
  }
  return top;
}

// ------------------------------------------------------------------ T3 regions

/** Highest altitude of a J2000 point with the Sun at or below -6 deg, over
 *  one local night (17:00 to 07:00 local mean time). */
function regionNight(dayJd0, obs, ra, dec) {
  const mid = localMidnight(dayJd0, obs);
  let best = null;
  for (let h = 17; h <= 31; h += 0.5) {
    const jd = mid + h / 24;
    const [, sAlt] = sunAzAlt(jd, obs);
    if (sAlt > -6) continue;
    const [az, alt] = azAltJ2000(ra, dec, jd, obs);
    if (!best || alt > best.alt) best = { jd, az, alt, sunAlt: sAlt };
  }
  return best;
}

function regionWindow(win, obs, ra, dec, step) {
  let top = null;
  for (let jd = win.startJd; jd < win.endJd; jd += step) {
    const r = regionNight(jd, obs, ra, dec);
    if (r && (!top || r.alt > top.alt)) top = r;
  }
  return top;
}

/** Elongation of a J2000 point from the Sun at the window's midpoint, deg. */
function solarElongation(win, ra, dec) {
  const jd = (win.startJd + win.endJd) / 2;
  const p = engine.position("sun", jd);
  const [lon, lat] = eclOfDateFromJ2000(ra, dec, jd);
  return sepDeg(p.lon, p.lat, lon, lat);
}

// ------------------------------------------------------------------ T2 showers

/** Annual showers: peak solar longitude (J2000) and radiant (J2000), from the
 *  IMO working list. Ancient nodes sit a few degrees off these. */
const SHOWERS = [
  { code: "QUA", name: "Quadrantids", lon: 283.2, ra: 230, dec: 49 },
  { code: "LYR", name: "Lyrids", lon: 32.3, ra: 271, dec: 34 },
  { code: "ETA", name: "eta Aquariids", lon: 45.5, ra: 338, dec: -1 },
  { code: "PER", name: "Perseids", lon: 140.0, ra: 48, dec: 58 },
  { code: "DRA", name: "Draconids", lon: 195.4, ra: 262, dec: 54 },
  { code: "ORI", name: "Orionids", lon: 208.0, ra: 95, dec: 16 },
  { code: "LEO", name: "Leonids", lon: 235.3, ra: 152, dec: 22 },
  { code: "GEM", name: "Geminids", lon: 262.2, ra: 112, dec: 33 },
  { code: "URS", name: "Ursids", lon: 270.7, ra: 217, dec: 76 },
];
const SHOWER_TOL = 5;
const STORM_RE = /like rain|fell like|flew like|stars (fell|flew|scattered|wavered|fall)|many stars|countless|shower|storm|locusts|hundreds of meteors|thousands of meteors|meteors? fell in great numbers/i;

function nearestShower(lon) {
  let best = null;
  for (const s of SHOWERS) {
    const d = Math.abs(((lon - s.lon + 540) % 360) - 180);
    if (!best || d < best.d) best = { ...s, d };
  }
  return best;
}

// ------------------------------------------------------------------ run

const rows = [];
const venus = { rec: [], base: [] };
const regions = { rec: [], base: [] };
const storms = [];
const control = [];
const parsedById = new Map();

const randomShift = (minDays, maxDays) => {
  const mag = minDays + rand() * (maxDays - minDays);
  return Math.round(rand() < 0.5 ? -mag : mag);
};

const BASELINE_DRAWS = 2;
let located = 0;
let dated = 0;

for (const rec of records) {
  if (rec.computed) continue;
  const win = parseWhen(rec);
  parsedById.set(rec.id, win);
  const obs = locate(rec);
  if (win.startJd !== undefined) dated++;
  if (obs) located++;
  if (win.startJd === undefined || !obs) continue;

  const step = win.precision === "day" ? 1 : 2;
  const row = {
    id: rec.id,
    precision: win.precision,
    site: obs.site,
    lat: obs.lat,
    lon: obs.lon,
    culture: obs.culture,
    test: null,
    verdict: "untested",
    numbers: {},
    scene: null,
  };

  if (rec.type === "planet" && /venus/i.test(rec.title)) {
    const r = venusWindow(win, obs, 1);
    const pass = r.margin > 0;
    venus.rec.push(pass);
    row.test = "T1";
    row.verdict = pass ? "consistent" : "inconsistent";
    row.numbers = {
      margin: round(r.margin), elongation: round(r.elong, 1),
      magnitude: r.best ? round(r.best.magnitude) : null,
      altitude: r.best ? round(r.best.altitude, 1) : null,
    };
    if (r.best) {
      row.scene = { jd: round(r.best.jd, 5), aimAz: round(r.best.azimuth, 1), aimAlt: round(Math.max(10, Math.min(70, r.best.altitude)), 1), target: "venus" };
    } else {
      // Venus too near the Sun to test: show local noon, aimed at Venus.
      const jd = localMidnight(win.startJd, obs) + 0.5;
      const p = engine.position("venus", jd);
      const [az, alt] = azAlt(engine.data, p.lon, p.lat, jd, obs.lat, obs.lon);
      row.scene = { jd: round(jd, 5), aimAz: round(az, 1), aimAlt: round(Math.max(10, Math.min(70, alt)), 1), target: "venus" };
    }
    for (let k = 0; k < BASELINE_DRAWS; k++) {
      const shift = randomShift(200, 1460);
      const b = venusWindow({ startJd: win.startJd + shift, endJd: win.endJd + shift }, obs, 1);
      venus.base.push(b.margin > 0);
    }
  } else if (["comet", "nova", "supernova", "uncertain"].includes(rec.type) && rec.sky.length) {
    const s = rec.sky[0];
    const r = regionWindow(win, obs, s.ra, s.dec, step);
    const pass = Boolean(r && r.alt >= 10);
    regions.rec.push(pass);
    row.test = "T3";
    row.verdict = pass ? "consistent" : "inconsistent";
    row.numbers = {
      region: s.name, maxDarkAlt: r ? round(r.alt, 1) : null,
      solarElongation: round(solarElongation(win, s.ra, s.dec), 1),
    };
    const jdScene = r ? r.jd : localMidnight(win.startJd, obs) + 22 / 24;
    const [azS, altS] = r ? [r.az, r.alt] : azAltJ2000(s.ra, s.dec, jdScene, obs);
    row.scene = { jd: round(jdScene, 5), aimAz: round(azS, 1), aimAlt: round(Math.max(10, Math.min(70, altS)), 1), region: s };
    for (let k = 0; k < BASELINE_DRAWS; k++) {
      const shift = randomShift(45, 320);
      const b = regionWindow({ startJd: win.startJd + shift, endJd: win.endJd + shift }, obs, s.ra, s.dec, step);
      regions.base.push(Boolean(b && b.alt >= 10));
    }
  } else if (rec.type === "meteor" && win.precision === "day" && STORM_RE.test(rec.title)) {
    // The night that ends the recorded day's evening: 04:00 local next morning.
    const jd = localMidnight(win.startJd, obs) + 1 + 4 / 24;
    const lon = sunLonJ2000(jd);
    const near = nearestShower(lon);
    const pass = near.d <= SHOWER_TOL;
    storms.push({ lon, pass, code: near.code });
    row.test = "T2";
    row.verdict = pass ? "consistent" : "inconclusive";
    row.numbers = { sunLonJ2000: round(lon, 1), shower: near.name, offset: round(near.d, 1) };
    const region = pass ? { name: `${near.name} radiant`, ra: near.ra, dec: near.dec, r: 4 } : null;
    const aim = region ? azAltJ2000(region.ra, region.dec, jd, obs) : [90, 30];
    row.scene = { jd: round(jd, 5), aimAz: round(aim[0], 1), aimAlt: round(Math.max(15, Math.min(70, aim[1])), 1), region };
  } else {
    // Untested record: still give it a sky, 22:00 local on the first day,
    // aimed at its region when it names one.
    const jd = localMidnight(win.startJd, obs) + 22 / 24;
    const s = rec.sky[0] ?? null;
    const aim = s ? azAltJ2000(s.ra, s.dec, jd, obs) : [180, 30];
    row.scene = { jd: round(jd, 5), aimAz: round(aim[0], 1), aimAlt: round(Math.max(10, Math.min(70, aim[1])), 1), region: s };
  }

  if (win.precision === "day" && rec.type !== "meteor" && !row.test) {
    control.push(nearestShower(sunLonJ2000(localMidnight(win.startJd, obs) + 1 + 4 / 24)).d <= SHOWER_TOL);
  }
  rows.push(row);
}

// ------------------------------------------------------------------ stats

const rate = (a) => (a.length ? a.filter(Boolean).length / a.length : 0);
/** Two-proportion z score (pooled). */
function zScore(a, b) {
  const p1 = rate(a);
  const p2 = rate(b);
  const p = (a.filter(Boolean).length + b.filter(Boolean).length) / (a.length + b.length);
  const se = Math.sqrt(p * (1 - p) * (1 / a.length + 1 / b.length));
  return se > 0 ? (p1 - p2) / se : 0;
}

const showerCounts = {};
for (const s of storms) if (s.pass) showerCounts[s.code] = (showerCounts[s.code] ?? 0) + 1;

const t1 = { n: venus.rec.length, rate: rate(venus.rec), baselineN: venus.base.length, baselineRate: rate(venus.base), z: zScore(venus.rec, venus.base) };
const t2 = { n: storms.length, rate: rate(storms.map((s) => s.pass)), baselineN: control.length, baselineRate: rate(control), z: zScore(storms.map((s) => s.pass), control) };
const t3 = { n: regions.rec.length, rate: rate(regions.rec), baselineN: regions.base.length, baselineRate: rate(regions.base), z: zScore(regions.rec, regions.base) };

// Success bar: every test beats its baseline by >= 15 percentage points at z >= 3.
const beats = (t) => t.rate - t.baselineRate >= 0.15 && t.z >= 3;
const passed = [t1, t2, t3].filter(beats).length;
const status = passed === 3 ? "pass" : passed === 0 ? "fail" : "inconclusive";

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const fmt = (t) => `${pct(t.rate)} of ${t.n} vs ${pct(t.baselineRate)} null (z ${t.z.toFixed(1)})`;

let gitSha = "unknown";
try {
  gitSha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
} catch { /* not a checkout */ }

const results = {
  id: "EXP-014-guest-stars-annals",
  run_at: new Date().toISOString(),
  git_sha: gitSha,
  status,
  summary:
    `Caelus ${VERSION} checks ${records.length} Guest Stars records. T1 Venus by day: ${fmt(t1)}. `
    + `T2 meteor storms within ${SHOWER_TOL} deg of an annual shower: ${fmt(t2)}. `
    + `T3 named region up in a dark sky: ${fmt(t3)}.`,
  metrics: {
    records: records.length,
    dated_records: dated,
    located_records: located,
    scenes: rows.filter((r) => r.scene).length,
    t1_venus_n: t1.n,
    t1_venus_rate: round(t1.rate, 4),
    t1_venus_null_rate: round(t1.baselineRate, 4),
    t1_venus_z: round(t1.z, 2),
    t2_storm_n: t2.n,
    t2_storm_rate: round(t2.rate, 4),
    t2_storm_null_rate: round(t2.baselineRate, 4),
    t2_storm_z: round(t2.z, 2),
    t3_region_n: t3.n,
    t3_region_rate: round(t3.rate, 4),
    t3_region_null_rate: round(t3.baselineRate, 4),
    t3_region_z: round(t3.z, 2),
    runtime_ms: round(performance.now() - t0, 1),
  },
  verdict:
    status === "pass"
      ? "PASS: all three physical tests separate the recorded dates from randomly moved dates by at least 15 points at z >= 3, so Caelus geometry carries real signal about these annals."
      : `${status.toUpperCase()}: ${passed} of 3 tests clear the bar (>= 15 points over the null at z >= 3).`,
  parameters: {
    seed: SEED,
    baseline_draws_per_record: BASELINE_DRAWS,
    t1_shift_days: [200, 1460],
    t3_shift_days: [45, 320],
    t3_min_altitude_deg: 10,
    t3_sun_max_altitude_deg: -6,
    shower_tolerance_deg: SHOWER_TOL,
    showers: SHOWERS,
  },
  source: input.source,
  tests: { t1, t2, t3, showerCounts },
  rows,
};

// Rows stay one line each so the receipt diffs per record.
const { rows: rowList, ...head } = results;
const body = JSON.stringify(head, null, 2).replace(/\n}$/, "");
writeFileSync(
  join(HERE, "results.json"),
  `${body},\n  "rows": [\n${rowList.map((r) => `    ${JSON.stringify(r)}`).join(",\n")}\n  ]\n}\n`,
);
console.log(results.summary);
console.log(`status ${status}; ${rows.length} rows; ${results.metrics.runtime_ms} ms`);
