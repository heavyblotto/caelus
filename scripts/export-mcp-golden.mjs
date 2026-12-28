/**
 * Mint committed MCP golden payloads. Spawns the real server over stdio, calls
 * each tool with a fixed canonical input set, and records the exact payload to
 * packages/caelus-mcp/test/golden-mcp.json. The integration test re-runs these
 * calls and deep-equals the result, catching payload-FORMAT drift (key renames,
 * rounding changes, the houses_fallback_reason string) that the engine-oracle
 * checks in verify_tools.mjs cannot see.
 *
 * Alongside the payloads it records an engine fingerprint (`__engine`): the
 * data tier the server was serving when they were minted. A payload is only
 * comparable against its own tier, so the integration test checks the
 * fingerprint first and reports a tier change by name. Without that, a tier
 * switch appears only as unexplained value drift across a dozen unrelated
 * tools, which is how the precise-Moon switch stayed red for a release cycle.
 *
 * Regenerate deliberately, like the engine goldens:
 *   npm run build -w caelus && npm run build -w caelus-mcp
 *   node scripts/export-mcp-golden.mjs
 * Review the diff before committing. A re-mint that also moves the fingerprint
 * is claiming the tier changed on purpose; confirm that before committing it.
 *
 * Time-dependent tools (current_sky/transits defaulting to now) are always
 * called with an explicit date so the golden is reproducible.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";

/** Reserved top-level key: the engine fingerprint, not a golden case. */
export const ENGINE_KEY = "__engine";

/**
 * The engine facts that decide what the payloads contain. A golden payload is
 * only meaningful next to the data tier that produced it: the precise-Moon
 * Chebyshev tier and the analytic ELP series disagree by ~10", which is enough
 * to move a displayed arcminute and, through the Moon's position inside its
 * nakshatra, to move every dasha boundary by hours.
 *
 * Recording this turns "14 payloads differ" into "the server changed Moon
 * tier", which is the sentence someone actually needs to decide whether to
 * re-mint or to fix a regression. Read over MCP rather than computed in
 * process, so it describes the engine the server really loaded.
 */
export async function engineFingerprint(client) {
  const res = await client.readResource({ uri: "caelus://accuracy" });
  const info = JSON.parse(res.contents[0].text).engine_info;
  const sources = {};
  for (const b of info.bodies) sources[b.body] = b.source;
  return {
    headlineLabel: info.headlineLabel,
    moonTier: info.moonTier,
    plutoTier: info.plutoTier,
    // Sorted so the fingerprint is stable across body-registration order.
    sources: Object.fromEntries(Object.keys(sources).sort().map((k) => [k, sources[k]])),
  };
}

/** Leaf-level JSON path differences, so a failure can name what moved. */
export function diffPaths(actual, expected, path = "", out = []) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return out;
  const bothObjects = actual && expected && typeof actual === "object" && typeof expected === "object";
  if (bothObjects && Array.isArray(actual) === Array.isArray(expected)) {
    for (const k of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
      diffPaths(actual[k], expected[k], `${path}.${k}`, out);
    }
    return out;
  }
  out.push({ path, actual, expected });
  return out;
}

export const GOLDEN_CASES = [
  // --- happy path, one per tool ---
  { id: "natal-tampa", tool: "natal_chart",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },
  { id: "sky-events-week", tool: "sky_events",
    args: { start: "1990-06-10T00:00:00Z", end: "1990-06-17T00:00:00Z",
      kinds: ["rise", "set", "phase"], body: "sun", lat: 27.95, lon: -82.46 } },
  { id: "sky-events-station-crossing", tool: "sky_events",
    args: { start: "1990-06-10T00:00:00Z", end: "1990-12-10T00:00:00Z",
      kinds: ["station", "crossing"], body: "mercury", target_lon: 123.45 } },
  { id: "sky-events-eclipses", tool: "sky_events",
    args: { start: "2026-01-01T00:00:00Z", end: "2026-12-31T00:00:00Z",
      kinds: ["solar_eclipse", "lunar_eclipse"] } },
  { id: "natal-sidereal-koch", tool: "natal_chart",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46,
      house_system: "koch", zodiac: "sidereal:lahiri" } },
  { id: "current-sky-j2000", tool: "current_sky",
    args: { date: "2000-01-01T12:00:00Z", lat: 51.48, lon: 0 } },
  { id: "transits-2026", tool: "transits",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, transit_date: "2026-06-12T00:00:00Z" } },
  { id: "synastry-pair", tool: "synastry",
    args: { a: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 },
            b: { date: "1988-03-21T06:00:00Z", lat: 40.71, lon: -74.01 } } },
  { id: "find-saturn-sq-moon", tool: "find_aspect_dates",
    args: { body: "saturn", aspect: "square", target_lon: 283.28,
            start: "2026-01-01T00:00:00Z", end: "2027-01-01T00:00:00Z" } },
  { id: "rectification-tampa", tool: "rectification_grid",
    args: { date: "1990-06-10T00:00:00Z", lat: 27.95, lon: -82.46, step_minutes: 20 } },
  { id: "patterns-tampa", tool: "aspect_patterns",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },
  { id: "parans-tampa", tool: "parans",
    args: { date: "1990-06-10T00:00:00Z", lat: 27.95, tolerance_min: 30 } },
  { id: "signature-tampa", tool: "chart_signature",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },
  { id: "similar-skies-1990", tool: "similar_skies",
    args: { reference_date: "1990-06-10T14:30:00Z", start: "1985-01-01T00:00:00Z",
            end: "1995-01-01T00:00:00Z", step_days: 5, limit: 5 } },
  { id: "search-aspects-transit", tool: "search_aspects",
    args: { charts: [{ id: "tampa", date: "1990-06-10T14:30:00Z", transit_date: "2026-06-01T00:00:00Z" }],
            clauses: [{ a: "natal.?a", b: "natal.?b", aspect: "opposition" },
                      { a: "transit.?t", b: "natal.?a", aspect: "square" },
                      { a: "transit.?t", b: "natal.?b", aspect: "square" }] } },
  { id: "search-aspects-synastry-angles", tool: "search_aspects",
    args: { charts: [{ date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46,
                       partner: { date: "1988-02-03T06:15:00Z", lat: 51.5, lon: -0.12 } }],
            clauses: [{ a: ["a.asc", "a.mc"], b: "b.*" }], bodies: ["sun", "moon", "venus", "mars", "asc", "mc"] } },
  { id: "aspect-pattern-dates-2026", tool: "aspect_pattern_dates",
    args: { natal: { date: "1990-06-10T14:30:00Z" }, transit_bodies: ["jupiter", "saturn", "uranus"],
            clauses: [{ a: "transit.?x", b: "natal.moon" }],
            start: "2026-01-01T00:00:00Z", end: "2028-01-01T00:00:00Z" } },
  { id: "similar-charts-synastry", tool: "similar_charts",
    args: { target: { date: "1990-06-10T14:30:00Z", partner: { date: "1988-02-03T06:15:00Z" } },
            charts: [{ id: "reversed", date: "1988-02-03T06:15:00Z", partner: { date: "1990-06-10T14:30:00Z" } },
                     { id: "other", date: "1991-11-22T21:05:00Z", partner: { date: "1965-04-30T03:40:00Z" } }],
            discount_common: false } },
  { id: "similar-aspect-dates-2026", tool: "similar_aspect_dates",
    args: { natal: { date: "1990-06-10T14:30:00Z" }, reference_date: "2026-06-01T00:00:00Z",
            transit_bodies: ["sun", "mars", "jupiter", "saturn"],
            start: "2026-07-01T00:00:00Z", end: "2028-07-01T00:00:00Z", limit: 3 } },
  { id: "aspect-statistics-natal", tool: "aspect_statistics",
    args: { charts: [{ date: "1990-06-10T14:30:00Z" }, { date: "1988-02-03T06:15:00Z" }, { date: "1991-11-22T21:05:00Z" }],
            together: true, limit: 5 } },
  { id: "electional-moon-venus", tool: "electional_search",
    args: { start: "2026-06-01T00:00:00Z", end: "2026-06-20T00:00:00Z",
            wanted: [{ a: "moon", b: "venus", aspect: "trine" }], step_hours: 12, limit: 3 } },
  { id: "cosmic-weather-2026", tool: "cosmic_weather",
    args: { date: "2026-06-10T00:00:00Z" } },
  { id: "date-sky-babylon-410bce", tool: "date_sky",
    args: { constraints: [
      { body: "jupiter", sign: "Pisces" }, { body: "venus", sign: "Taurus" },
      { body: "saturn", sign: "Cancer" }, { body: "mars", sign: "Gemini" },
    ], start_year: -499, end_year: -300 } },
  { id: "chart-stability-quarter-hour", tool: "chart_stability",
    args: { date: "1990-06-10T18:30:00Z", lat: 27.95, lon: -82.46, uncertainty_minutes: 15 } },
  { id: "chart-stability-no-place", tool: "chart_stability",
    args: { date: "1990-06-10T18:30:00Z", uncertainty_minutes: 120 } },
  { id: "date-sky-venus-first-seen", tool: "date_sky",
    args: { constraints: [
      { body: "jupiter", sign: "Leo" },
      { visibility: { target: "venus", kind: "evening_first", lat: 32.54, lon: 44.42 } },
    ], start_year: -649, end_year: -600 } },
  { id: "heliacal-sirius-139", tool: "heliacal",
    args: { target: "Sirius", lat: 29.85, lon: 31.25, start_year: 139 } },
  { id: "heliacal-venus-babylon", tool: "heliacal",
    args: { target: "venus", lat: 32.54, lon: 44.42, start_year: -599 } },
  { id: "heliacal-new-crescent", tool: "heliacal",
    args: { target: "moon", lat: 21.42, lon: 39.83, start_year: 2025, start_month: 3, kind: "evening_first" } },
  { id: "heliacal-jupiter-arcus", tool: "heliacal",
    args: { target: "jupiter", lat: 32.54, lon: 44.42, start_year: 2020, method: "arcus", arcus_visionis: 7 } },
  { id: "date-sky-waning-scorpio-moon", tool: "date_sky",
    args: { constraints: [
      { elongation: ["moon", "sun"], from: 180, to: 360 },
      { body: "moon", sign: "Scorpio" }, { body: "mars", lon: 112.5, orb: 10 },
    ], start_year: 2020, end_year: 2026, limit: 5 } },

  // --- edge cases (format must stay stable across these too) ---
  { id: "natal-polar-svalbard", tool: "natal_chart",
    args: { date: "1985-12-01T09:00:00Z", lat: 78.2, lon: 15.6 } },
  { id: "natal-historical-1855", tool: "natal_chart",
    args: { date: "1855-07-04T12:00:00Z", lat: 48.85, lon: 2.35 } },
  { id: "natal-southern", tool: "natal_chart",
    args: { date: "1995-09-15T03:20:00Z", lat: -33.87, lon: 151.21 } },
  { id: "natal-equator", tool: "natal_chart",
    args: { date: "2010-03-20T17:32:00Z", lat: 0, lon: -78.45, house_system: "whole_sign" } },
  { id: "find-mars-conj-jupiter", tool: "find_aspect_dates",
    args: { body: "mars", aspect: "conjunction", target_body: "jupiter",
            start: "2020-01-01T00:00:00Z", end: "2024-01-01T00:00:00Z" } },

  // --- derived-chart harvest (returns, progressions, composite, dignities) ---
  { id: "solar-return-2025", tool: "returns",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, body: "sun",
            search_start: "2025-01-01T00:00:00Z", search_end: "2026-01-01T00:00:00Z" } },
  { id: "progressions-2025", tool: "progressions",
    args: { date: "1990-06-10T14:30:00Z", target_date: "2025-06-10T00:00:00Z" } },
  { id: "composite-pair", tool: "composite",
    args: { a: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 },
            b: { date: "1988-03-21T06:00:00Z", lat: 40.71, lon: -74.01 } } },
  { id: "dignities-tampa", tool: "dignities",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },

  // --- Hellenistic time-lords harvest (Phase 1) ---
  { id: "lots-tampa", tool: "lots",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },
  { id: "profections-2026", tool: "profections",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, target_date: "2026-06-10T00:00:00Z" } },
  { id: "firdaria-2026", tool: "firdaria",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, target_date: "2026-06-10T00:00:00Z" } },
  { id: "releasing-spirit-2026", tool: "releasing",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, target_date: "2026-06-10T00:00:00Z", max_level: 2, horizon_years: 40 } },
  { id: "directions-naibod", tool: "directions",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, key: "naibod", max_years: 90 } },
  { id: "directions-mundane", tool: "directions",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, key: "naibod", max_years: 60, include_mundane: true } },

  // --- Vedic / Jyotish harvest (Phase 2) ---
  { id: "nakshatras-tampa", tool: "nakshatras",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },
  { id: "dasha-vimshottari-2026", tool: "dasha",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, system: "vimshottari", target_date: "2026-06-10T00:00:00Z" } },
  { id: "dasha-yogini-2026", tool: "dasha",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, system: "yogini", target_date: "2026-06-10T00:00:00Z" } },
  { id: "dasha-ashtottari-2026", tool: "dasha",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46, system: "ashtottari", target_date: "2026-06-10T00:00:00Z" } },
  { id: "vargas-tampa", tool: "vargas",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },
  { id: "yogas-tampa", tool: "yogas",
    args: { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 } },

  // --- physical observation, verification, chronolocation, geolocation ---
  { id: "verify-obs-oracle-nyc", tool: "verify_observation",
    args: {
      date: "2026-06-21T18:00:00Z", lat: 40.7128, lon: -74.006,
      camera_aim_az_deg: 180, camera_aim_alt_deg: 5,
      prev_date: "2026-06-20T22:48:00Z", deadline_date: "2026-06-21T18:45:00Z",
    } },
  { id: "verify-obs-authentic-nyc", tool: "verify_observation",
    args: {
      date: "2026-06-21T18:00:00Z", lat: 40.7128, lon: -74.006,
      observed: {
        shadow_bearing_deg: 41.7537, shadow_length_ratio: 0.3966,
        sun_azimuth_deg: 221.7537, sun_altitude_deg: 68.3652,
        twilight: "day", sun_visible: true, moon_visible: true,
        moon_illum: 0.4844, moon_waxing: true, moon_bright_limb_deg: 71.0737,
        shadow_sweep: { dt_minutes: 30, delta_bearing_deg: 13.4597 },
      },
    } },
  { id: "verify-obs-spoof-india", tool: "verify_observation",
    args: {
      date: "2026-03-21T10:00:00Z", lat: 28.6139, lon: 77.209,
      observed: { shadow_bearing_deg: 302.108, shadow_length_ratio: 1.0137 },
    } },
  { id: "chronolocate-nyc-30d", tool: "chronolocate",
    args: {
      lat: 40.7128, lon: -74.006,
      start: "2026-06-06T18:00:00Z", end: "2026-07-06T18:00:00Z",
      observed: {
        shadow_bearing_deg: 41.7537, shadow_length_ratio: 0.3966,
        moon_illum: 0.4844, moon_waxing: true,
      },
    } },
  { id: "geolocate-analytical-nyc", tool: "geolocate",
    args: {
      date: "2026-06-21T18:00:00Z",
      observed: { shadow_bearing_deg: 41.7537, shadow_length_ratio: 0.3966 },
    } },
  { id: "geolocate-grid-fiji", tool: "geolocate",
    args: {
      date: "2026-06-21T02:00:00Z",
      observed: {
        sun_altitude_deg: 40.5413, moon_altitude_deg: 36.2613,
        tolerances: { sun_altitude_deg: 1.5, moon_altitude_deg: 1.5 },
      },
    } },

  // --- chronosense read-write middleware and cursor auditor (FACT-002) ---
  { id: "chronosense-tick-nyc", tool: "chronosense_tick",
    args: {
      date: "2026-11-22T14:30:00Z", lat: 40.7128, lon: -74.006,
      turn: 14, prev_date: "2026-11-21T23:00:00Z",
      deadline_date: "2026-11-22T15:15:00Z", deadline_label: "ship_pr",
    } },
  { id: "chronosense-tick-svalbard-polar", tool: "chronosense_tick",
    args: {
      date: "2026-12-21T12:00:00Z", lat: 78.2232, lon: 15.6267, turn: 2,
    } },
  { id: "audit-chronosense-cursor-drift", tool: "audit_chronosense_cursor",
    args: {
      date: "2026-11-22T14:30:00Z", lat: 40.7128, lon: -74.006,
      turn: 14, prev_date: "2026-11-21T23:00:00Z",
      deadline_date: "2026-11-22T15:15:00Z", deadline_label: "ship_pr",
      cursor: {
        clock_id: "00000000", turn: 13, night_crossed_ack: false,
        deadline_eta_min: 10, cited_facts: { sun_alt_deg: -40 },
      },
    } },
];

async function run() {
  const serverPath = fileURLToPath(new URL("../packages/caelus-mcp/dist/src/server.js", import.meta.url));
  const transport = new StdioClientTransport({ command: "node", args: [serverPath] });
  const client = new Client({ name: "mint", version: "0.0.1" });
  await client.connect(transport);

  const out = { [ENGINE_KEY]: await engineFingerprint(client) };
  for (const c of GOLDEN_CASES) {
    if (c.id === ENGINE_KEY) throw new Error(`case id "${ENGINE_KEY}" is reserved for the engine fingerprint`);
    const res = await client.callTool({ name: c.tool, arguments: c.args });
    if (res.isError) throw new Error(`${c.id}: server returned error: ${res.content[0].text}`);
    out[c.id] = { tool: c.tool, args: c.args, payload: JSON.parse(res.content[0].text) };
  }
  await client.close();
  return out;
}

// When run directly, write the golden file. When imported, expose GOLDEN_CASES.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = await run();
  const path = fileURLToPath(new URL("../packages/caelus-mcp/test/golden-mcp.json", import.meta.url));
  writeFileSync(path, JSON.stringify(out, null, 2) + "\n");
  const fp = out[ENGINE_KEY];
  console.log(`wrote ${Object.keys(out).length - 1} golden payloads to ${path}`);
  console.log(`engine: moon=${fp.moonTier} pluto=${fp.plutoTier} headline=${fp.headlineLabel}`);
}
