/**
 * Unit tests for zero-GPL world hand-off and calendar export utilities
 * (apps/web/lib/world-exports.ts). Run by scripts/test-web-libs.mjs.
 */
import { J2000, skyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import {
  WORLD_DEMO_PRESETS,
  buildWorldEngine,
  type WorldDemoPreset,
} from "./astrobotany-worlds";
import {
  EXOPLASIM_LIMITS,
  PLANET_CLIMATE_SANDBOX_BASE_URL,
  WEB_EXOPLASIM_URL,
  exoPlaSimSettings,
  planetClimateSandboxUrl,
  seasonsAndStarsPack,
} from "./world-exports";

let checks = 0;
let failures = 0;

function ok(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL ${msg}`);
  }
}

function near(actual: number, expected: number, tol: number, msg: string) {
  ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${msg} (got ${actual}, expected ${expected} +/- ${tol})`,
  );
}

const byId = new Map<string, WorldDemoPreset>(WORLD_DEMO_PRESETS.map((p) => [p.id, p]));

for (const preset of WORLD_DEMO_PRESETS) {
  const engine = buildWorldEngine(embeddedData, preset);
  const climate = skyClimate(engine, preset.lat, preset.lon, {
    elevationM: preset.elevationM,
    bins: 12,
    samplesPerDay: 8,
  });

  // --- 1. Planet Climate Sandbox deep link ---
  const pcs1 = planetClimateSandboxUrl(preset, climate);
  const pcs2 = planetClimateSandboxUrl(preset, climate);
  ok(pcs1.url === pcs2.url, `${preset.id}: PCS URL is deterministic`);
  ok(
    pcs1.url.startsWith(`${PLANET_CLIMATE_SANDBOX_BASE_URL}#`),
    `${preset.id}: PCS URL targets upstream base URL with hash`,
  );

  const hash = pcs1.url.split("#")[1] ?? "";
  const hashParams = new URLSearchParams(hash);
  for (const key of ["insolation", "starTemp", "rotationHours", "tidallyLocked", "obliquity"]) {
    ok(hashParams.has(key), `${preset.id}: PCS hash includes ${key}`);
  }
  ok(
    hashParams.get("tidallyLocked") === String(pcs1.params.tidallyLocked),
    `${preset.id}: PCS tidallyLocked matches boolean string`,
  );
  ok(
    pcs1.caveats.some((c) => /18-band/i.test(c) && /unreviewed/i.test(c)),
    `${preset.id}: PCS caveats state unreviewed 18-band EBM`,
  );
  ok(
    pcs1.caveats.some((c) => /single-star/i.test(c)),
    `${preset.id}: PCS caveats state single-star approximation`,
  );
  ok(
    pcs1.caveats.some((c) => /circular orbit/i.test(c)),
    `${preset.id}: PCS caveats state circular orbit`,
  );
  ok(
    pcs1.caveats.every((c) => !c.includes("\u2014")),
    `${preset.id}: PCS caveats contain no em-dashes`,
  );

  // --- 2. web-exoplasim settings table ---
  const exo1 = exoPlaSimSettings(preset, climate);
  const exo2 = exoPlaSimSettings(preset, climate);
  ok(exo1.copyText === exo2.copyText, `${preset.id}: ExoPlaSim copyText is deterministic`);
  ok(exo1.appUrl === WEB_EXOPLASIM_URL, `${preset.id}: ExoPlaSim URL points to upstream app`);

  const rowKeys = new Set(exo1.rows.map((r) => r.key));
  for (const k of [
    "fluxWm2",
    "starTemperatureK",
    "yearDays",
    "eccentricity",
    "obliquityDeg",
    "rotationPeriodDays",
    "periapseLongitudeDeg",
    "synchronous",
    "keplerian",
  ]) {
    ok(rowKeys.has(k), `${preset.id}: ExoPlaSim table includes ${k}`);
  }
  ok(
    exo1.params.periapseLongitudeDeg >= 0 && exo1.params.periapseLongitudeDeg < 360,
    `${preset.id}: ExoPlaSim periapseLongitudeDeg in [0, 360)`,
  );
  near(
    exo1.params.rotationHours,
    exo1.params.rotationPeriodDays * 24,
    0.1,
    `${preset.id}: ExoPlaSim rotationHours matches rotationPeriodDays * 24`,
  );
  ok(
    exo1.warnings.every((w) => !w.includes("\u2014")),
    `${preset.id}: ExoPlaSim warnings contain no em-dashes`,
  );

  // --- 3. Foundry VTT Seasons & Stars calendar JSON pack ---
  const ss1 = seasonsAndStarsPack(preset, engine);
  const ss2 = seasonsAndStarsPack(preset, engine);
  ok(ss1.json === ss2.json, `${preset.id}: Seasons & Stars JSON is deterministic`);

  const parsed = JSON.parse(ss1.json);
  ok(parsed.id === `caelus-${preset.id}`, `${preset.id}: calendar id matches preset`);
  ok(
    /^[a-z0-9-]+$/.test(parsed.id) && parsed.id.length <= 50,
    `${preset.id}: calendar id matches calendar-v1.0.0.json pattern`,
  );
  ok(typeof parsed.translations?.en?.label === "string", `${preset.id}: translations.en.label present`);
  ok(
    Number.isInteger(parsed.time?.hoursInDay) &&
      parsed.time.hoursInDay >= 1 &&
      parsed.time.hoursInDay <= 48,
    `${preset.id}: time.hoursInDay is integer in 1..48`,
  );
  ok(parsed.time.minutesInHour === 60 && parsed.time.secondsInMinute === 60, `${preset.id}: standard 60m/60s clock`);

  // Upstream calendar-v1.0.0.json strict schema checks (additionalProperties: false + bounds)
  const allowedRootKeys = new Set([
    "id",
    "translations",
    "sources",
    "year",
    "leapYear",
    "months",
    "weekdays",
    "intercalary",
    "seasons",
    "moons",
    "time",
  ]);
  ok(
    Object.keys(parsed).every((k) => allowedRootKeys.has(k)),
    `${preset.id}: root keys match calendar-v1.0.0.json`,
  );

  for (const src of parsed.sources) {
    if (typeof src === "string") {
      ok(/^https?:\/\/.+/.test(src), `${preset.id}: string source is valid URI (${src})`);
    } else {
      const srcKeys = Object.keys(src);
      ok(
        typeof src.citation === "string" &&
          src.citation.length >= 1 &&
          srcKeys.every((k) => k === "citation" || k === "notes"),
        `${preset.id}: citation object matches calendar-v1.0.0.json`,
      );
    }
  }

  if (parsed.leapYear.rule === "custom") {
    ok(
      Number.isInteger(parsed.leapYear.interval) &&
        parsed.leapYear.interval >= 2 &&
        parsed.leapYear.interval <= 1000,
      `${preset.id}: custom leapYear.interval in 2..1000`,
    );
    ok(
      Number.isInteger(parsed.leapYear.extraDays) &&
        parsed.leapYear.extraDays >= 1 &&
        parsed.leapYear.extraDays <= 10,
      `${preset.id}: custom leapYear.extraDays in 1..10 (got ${parsed.leapYear.extraDays})`,
    );
    ok(
      parsed.months.some((m: { name: string }) => m.name === parsed.leapYear.month),
      `${preset.id}: leapYear.month matches a defined month`,
    );
  } else {
    ok(parsed.leapYear.rule === "none", `${preset.id}: leapYear.rule is none or custom`);
  }

  const totalMonthDays = parsed.months.reduce((acc: number, m: { days: number }) => acc + m.days, 0);
  ok(
    totalMonthDays === ss1.summary.wholeYearDays,
    `${preset.id}: sum of month days (${totalMonthDays}) equals wholeYearDays (${ss1.summary.wholeYearDays})`,
  );
  ok(
    parsed.months.length >= 1 &&
      parsed.months.length <= 24 &&
      parsed.months.every((m: { days: number }) => Number.isInteger(m.days) && m.days >= 1 && m.days <= 500),
    `${preset.id}: months count (1..24) and days (1..500) within schema bounds`,
  );
  ok(parsed.weekdays.length === 7, `${preset.id}: 7 weekdays defined`);
  ok(parsed.seasons.length === 4, `${preset.id}: 4 seasons defined`);
  const allowedSeasonKeys = new Set([
    "name",
    "startMonth",
    "startDay",
    "endMonth",
    "endDay",
    "icon",
    "iconUrl",
    "description",
    "sunrise",
    "sunset",
  ]);
  for (const s of parsed.seasons) {
    ok(
      Object.keys(s).every((k) => allowedSeasonKeys.has(k)),
      `${preset.id}/season ${s.name}: only schema-allowed keys (no color)`,
    );
  }
  ok(
    parsed.seasons[0].startMonth === 1 &&
      parsed.seasons[parsed.seasons.length - 1].endMonth === parsed.months.length,
    `${preset.id}: seasons cover months 1..N`,
  );
  ok(
    parsed.moons.length === preset.world.emitters.moons.length,
    `${preset.id}: moon count matches world emitters (${preset.world.emitters.moons.length})`,
  );

  for (const moon of parsed.moons) {
    ok(
      moon.cycleLength >= 0.1 && moon.cycleLength <= 1000,
      `${preset.id}/${moon.name}: cycleLength in 0.1..1000`,
    );
    ok(moon.phases.length === 8, `${preset.id}/${moon.name}: 8 lunar phases`);
    ok(
      moon.phases.every((ph: { length: number }) => ph.length >= 0.1),
      `${preset.id}/${moon.name}: every phase length >= 0.1 (calendar-v1.0.0.json minimum)`,
    );
    const phaseSum = moon.phases.reduce((acc: number, ph: { length: number }) => acc + ph.length, 0);
    near(phaseSum, moon.cycleLength, 0.01, `${preset.id}/${moon.name}: phase lengths sum to cycleLength`);
    ok(
      moon.firstNewMoon.year === 1 &&
        moon.firstNewMoon.month >= 1 &&
        moon.firstNewMoon.month <= parsed.months.length &&
        moon.firstNewMoon.day >= 1 &&
        moon.firstNewMoon.day <= parsed.months[moon.firstNewMoon.month - 1].days,
      `${preset.id}/${moon.name}: firstNewMoon is a valid calendar date`,
    );
  }
}

// --- Preset-specific physics & range-warning assertions ---

// 1. Red dwarf jungle: short year (~56.45 d < 60 d ExoPlaSim limit), fast moon (~2.8 d)
{
  const preset = byId.get("red-dwarf-eclipse")!;
  const eng = buildWorldEngine(embeddedData, preset);
  const clim = skyClimate(eng, preset.lat, preset.lon, { bins: 12, samplesPerDay: 8 });
  const exo = exoPlaSimSettings(preset, clim);
  const pcs = planetClimateSandboxUrl(preset, clim);
  const ss = seasonsAndStarsPack(preset, eng);

  ok(exo.params.yearDays < EXOPLASIM_LIMITS.yearDays[0], "red-dwarf: yearDays below 60 d");
  ok(
    exo.warnings.some((w) => w.includes("yearDays") && w.includes("60–720")),
    "red-dwarf: warns yearDays below ExoPlaSim 60-720 d slider range",
  );
  ok(exo.params.synchronous === false, "red-dwarf: not tidally locked");
  near(exo.params.fluxWm2, (0.04 / (0.18 * 0.18)) * 1361, 1.0, "red-dwarf: fluxWm2 matches L/a^2 * 1361");
  near(pcs.params.insolation, 1.235, 0.005, "red-dwarf: PCS orbit-mean insolation ~1.235");
  ok(ss.calendar.moons.length === 1 && ss.calendar.moons[0].cycleLength < 4, "red-dwarf: fast moon synodic cycle < 4 d");
}

// 2. Ice moon binary: multi-star flux collapse, low flux (< 800 W/m2), exomoon host-planet phase
{
  const preset = byId.get("ice-moon-binary")!;
  const eng = buildWorldEngine(embeddedData, preset);
  const clim = skyClimate(eng, preset.lat, preset.lon, { bins: 12, samplesPerDay: 8 });
  const exo = exoPlaSimSettings(preset, clim);
  const pcs = planetClimateSandboxUrl(preset, clim);
  const ss = seasonsAndStarsPack(preset, eng);

  ok(exo.params.fluxWm2 < EXOPLASIM_LIMITS.fluxWm2[0], "ice-moon: fluxWm2 below 800 W/m2");
  ok(
    exo.warnings.some((w) => w.includes("fluxWm2") && w.includes("800–2000")),
    "ice-moon: warns fluxWm2 below ExoPlaSim 800-2000 W/m2 slider range",
  );
  ok(
    exo.warnings.some((w) => w.includes("2-star")),
    "ice-moon: warns single-star collapse for binary pair",
  );
  ok(
    pcs.caveats.some((c) => c.includes("2-star")),
    "ice-moon: PCS caveats explain 2-star collapse",
  );
  ok(
    ss.summary.moonCycles.length === 1 &&
      ss.summary.moonCycles[0].id === "frost_giant" &&
      ss.summary.moonCycles[0].siderealDays < 10,
    "ice-moon: frost_giant phase uses ice_moon's ~4.7 d orbit around giant, not the 548 d stellar year",
  );
  ok(ss.calendar.time.hoursInDay === 30, "ice-moon: 30-hour solar day");
}

// 3. Blue star meadow: long year (~1478 d > 720 d ExoPlaSim limit), hot star (9800 K > 9000 K PCS limit)
{
  const preset = byId.get("blue-star-seasons")!;
  const eng = buildWorldEngine(embeddedData, preset);
  const clim = skyClimate(eng, preset.lat, preset.lon, { bins: 12, samplesPerDay: 8 });
  const exo = exoPlaSimSettings(preset, clim);
  const pcs = planetClimateSandboxUrl(preset, clim);

  ok(exo.params.yearDays > EXOPLASIM_LIMITS.yearDays[1], "blue-star: yearDays above 720 d");
  ok(
    exo.warnings.some((w) => w.includes("yearDays") && w.includes("60–720")),
    "blue-star: warns yearDays above ExoPlaSim 60-720 d slider range",
  );
  ok(
    pcs.caveats.some((c) => c.includes("9800 K") && c.includes("2300–9000 K")),
    "blue-star: PCS warns 9800 K exceeds 9000 K slider range",
  );
}

// 4. Copper desert: tidally locked, synchronous=true, eccentric orbit-mean scaling, 0 moons
{
  const preset = byId.get("copper-terminator")!;
  const eng = buildWorldEngine(embeddedData, preset);
  const clim = skyClimate(eng, preset.lat, preset.lon, { bins: 12, samplesPerDay: 8 });
  const exo = exoPlaSimSettings(preset, clim);
  const pcs = planetClimateSandboxUrl(preset, clim);
  const ss = seasonsAndStarsPack(preset, eng);

  ok(pcs.params.tidallyLocked === true, "copper: PCS tidallyLocked=true");
  ok(exo.params.synchronous === true, "copper: ExoPlaSim synchronous=true");
  ok(
    pcs.params.insolation > exo.params.fluxWm2 / 1361,
    "copper: eccentric orbit-mean insolation exceeds circular-a flux by 1/sqrt(1-e^2)",
  );
  ok(ss.summary.isTidallyLocked === true, "copper: calendar marks tidally locked");
  ok(ss.calendar.time.hoursInDay === 24, "copper: tidally locked calendar uses 24-hour standard days");
  ok(ss.calendar.moons.length === 0, "copper: 0 moons");
}

// 5. Multi-moon synthetic system test (verifies multi-moon Seasons & Stars pack)
{
  const base = byId.get("red-dwarf-eclipse")!;
  const twoMoonPreset: WorldDemoPreset = {
    ...base,
    id: "two-moon-test",
    system: {
      ...base.system,
      bodies: [
        ...base.system.bodies,
        {
          id: "outer_slate_moon",
          mode: "kepler",
          parentId: "jungle_world",
          aKm: 210_000,
          e: 0.01,
          i: 1.5,
          node: 20,
          peri: 10,
          M0: 45,
          periodDays: 9.8,
          epoch: J2000,
          physical: { radiusKm: 900, gmKm3S2: 800, albedo: 0.2 },
        },
      ],
    },
    world: {
      ...base.world,
      emitters: {
        suns: base.world.emitters.suns,
        moons: ["crimson_moon", "outer_slate_moon"],
      },
    },
  };
  const eng = buildWorldEngine(embeddedData, twoMoonPreset);
  const pack = seasonsAndStarsPack(twoMoonPreset, eng);
  ok(pack.calendar.moons.length === 2, "multi-moon: exports both moons");
  ok(
    pack.calendar.moons[0].name === "Crimson Moon" &&
      pack.calendar.moons[1].name === "Outer Slate Moon",
    "multi-moon: formats human-readable moon names",
  );
  ok(
    pack.calendar.moons[1].cycleLength > pack.calendar.moons[0].cycleLength,
    "multi-moon: outer moon has longer synodic cycle than inner moon",
  );
}

if (failures > 0) {
  console.error(`world-exports: ${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`world-exports: ${checks} checks passed`);
