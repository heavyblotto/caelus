/**
 * MCP integration test: spawns the real server over stdio and asserts, for
 * every call, that (1) the response validates against the exported output
 * schema in server.ts and (2) canonical inputs deep-equal the committed
 * golden payloads. Adds an edge-case matrix (polar, historical, southern,
 * equator, default-time paths) and an invalid-input matrix (out-of-range
 * lat/lon, bad ISO, >50yr range, missing target) that must return isError.
 *
 * Complements verify_tools.mjs: that suite checks MCP-vs-engine *values*
 * against the in-process oracle; this suite checks payload *shape* and frozen
 * *format* so the two drift sources are independently gated.
 *
 * Hosted mode: set CAELUS_MCP_URL to a Streamable HTTP endpoint (the
 * Cloudflare Worker under `wrangler dev`, or the deployed /api/mcp) and the
 * same matrix runs over HTTP instead of stdio:
 *
 *   CAELUS_MCP_URL=http://127.0.0.1:8787/api/mcp node packages/caelus-mcp/integration.test.mjs
 *
 * The committed goldens were minted on the stdio server's full data tier,
 * and the hosted endpoint serves the embedded tier, so in hosted mode the
 * reference payloads come from the same server core built in this process on
 * the embedded tier. Equality then says the hosted runtime and transport
 * return exactly what the code returns under Node.
 *
 * Emits {suite, checks, failures} to CAELUS_STATS_OUT when set.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { OUTPUT_SCHEMAS } from "./dist/src/server.js";
import { GOLDEN_CASES, ENGINE_KEY, engineFingerprint, diffPaths } from "../../scripts/export-mcp-golden.mjs";

const REMINT = "node scripts/export-mcp-golden.mjs";

let checks = 0;
let failures = 0;
function assert(cond, msg) {
  checks++;
  if (!cond) { failures++; console.error(`FAIL ${msg}`); }
}

const goldenPath = fileURLToPath(new URL("./test/golden-mcp.json", import.meta.url));
const golden = JSON.parse(readFileSync(goldenPath, "utf8"));

const HOSTED_URL = process.env.CAELUS_MCP_URL;

/** Connect a client to a core server built in this process on the embedded tier. */
async function embeddedReferenceClient() {
  const [{ InMemoryTransport }, { Engine }, { embeddedData }, { buildServer }] = await Promise.all([
    import("@modelcontextprotocol/sdk/inMemory.js"),
    import("caelus"),
    import("caelus/data-embedded"),
    import("./dist/src/core.js"),
  ]);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await buildServer(new Engine(embeddedData)).connect(serverSide);
  const reference = new Client({ name: "integration-reference", version: "0.0.1" });
  await reference.connect(clientSide);
  return reference;
}

let transport;
let reference = null; // hosted mode only: the in-process embedded-tier server
if (HOSTED_URL) {
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  transport = new StreamableHTTPClientTransport(new URL(HOSTED_URL));
  reference = await embeddedReferenceClient();
  console.log(`hosted mode: ${HOSTED_URL} (reference: in-process core on the embedded tier)`);
} else {
  const serverPath = fileURLToPath(new URL("./dist/src/server.js", import.meta.url));
  transport = new StdioClientTransport({ command: "node", args: [serverPath] });
}
const client = new Client({ name: "integration", version: "0.0.1" });
await client.connect(transport);

const raw = async (name, args) => client.callTool({ name, arguments: args });
const call = async (name, args) => {
  const res = await raw(name, args);
  if (res.isError) throw new Error(`${name}: ${res.content[0].text}`);
  return JSON.parse(res.content[0].text);
};

// --------------------------------------------------------- schema validation
// Every golden case: response must validate against the tool's output schema.
// Hosted mode only: cases the embedded tier cannot serve (a date_sky search
// before 1000 CE needs the era packs). The endpoint must refuse them with the
// same message the embedded-tier reference gives; they have no payload to
// validate or compare.
const tierLimited = new Set();
for (const c of GOLDEN_CASES) {
  if (reference) {
    const res = await raw(c.tool, c.args);
    if (res.isError) {
      const ref = await reference.callTool({ name: c.tool, arguments: c.args });
      assert(ref.isError === true && ref.content[0].text === res.content[0].text,
        `tier limit ${c.id} (${c.tool}): hosted error matches the embedded-tier reference: ${res.content[0].text}`);
      tierLimited.add(c.id);
      continue;
    }
  }
  const payload = await call(c.tool, c.args);
  const schema = OUTPUT_SCHEMAS[c.tool];
  const parsed = schema.safeParse(payload);
  assert(parsed.success, `schema ${c.id} (${c.tool}): ${parsed.success ? "" : JSON.stringify(parsed.error.issues)}`);
}

// ------------------------------------------------------- engine fingerprint
// The payloads below are only comparable against the data tier that minted
// them. Checking the tier first means a tier change reports itself by name
// instead of surfacing as a wall of unexplained value diffs -- which is how
// the precise-Moon switch sat red through a whole release cycle.
const goldenEngine = reference ? await engineFingerprint(reference) : golden[ENGINE_KEY];
const liveEngine = await engineFingerprint(client);
if (!goldenEngine) {
  assert(false, `${ENGINE_KEY} missing from the golden file -- re-mint with: ${REMINT}`);
} else {
  const engineDiffs = diffPaths(liveEngine, goldenEngine, "engine");
  assert(engineDiffs.length === 0, `engine fingerprint drift (payload diffs below follow from this)`);
  for (const d of engineDiffs) {
    console.error(`  ${d.path}: server ${JSON.stringify(d.actual)} | golden ${JSON.stringify(d.expected)}`);
  }
  if (engineDiffs.length) {
    console.error(`  the golden payloads were minted on a different engine tier.`);
    console.error(`  if the change is intended, re-mint and review the diff: ${REMINT}`);
  }
}

// --------------------------------------------------------- frozen golden format
// Same inputs must deep-equal the committed payloads (catches key renames,
// rounding changes, fallback-string drift the engine oracle can't see).
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const MAX_SHOWN = 4;
const expectedPayload = async (c) => {
  if (!reference) return golden[c.id].payload;
  const res = await reference.callTool({ name: c.tool, arguments: c.args });
  if (res.isError) throw new Error(`reference ${c.id}: ${res.content[0].text}`);
  return JSON.parse(res.content[0].text);
};
for (const c of GOLDEN_CASES) {
  if (tierLimited.has(c.id)) continue;
  const payload = await call(c.tool, c.args);
  const expected = await expectedPayload(c);
  const ok = deepEq(payload, expected);
  assert(ok, `golden format ${c.id} (${c.tool})`);
  // A bare pass/fail told a reader nothing about what moved, so every red run
  // needed a bespoke diff script before it could be judged. Print the paths.
  if (!ok) {
    const diffs = diffPaths(payload, expected, c.id);
    for (const d of diffs.slice(0, MAX_SHOWN)) {
      console.error(`  ${d.path}: got ${JSON.stringify(d.actual)} | golden ${JSON.stringify(d.expected)}`);
    }
    if (diffs.length > MAX_SHOWN) console.error(`  ... and ${diffs.length - MAX_SHOWN} more leaf diffs`);
  }
}
if (failures && !reference) console.error(`\nIf these changes are intended, re-mint and review the diff: ${REMINT}`);

// --------------------------------------------------------- edge-case behavior
{
  // Polar: Placidus falls back to whole_sign with a reported reason.
  const p = await call("natal_chart", { date: "1985-12-01T09:00:00Z", lat: 78.2, lon: 15.6 });
  assert(p.houses === "whole_sign", "polar: houses == whole_sign");
  assert(p.houses_requested === "placidus", "polar: houses_requested == placidus");
  assert(typeof p.houses_fallback_reason === "string", "polar: fallback reason present");

  // Non-polar: no fallback fields.
  const np = await call("natal_chart", { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 });
  assert(np.houses_requested === undefined, "non-polar: no houses_requested");
  assert(np.houses_fallback_reason === undefined, "non-polar: no fallback reason");

  // Historical (1855): within engine range, full valid payload.
  const hist = await call("natal_chart", { date: "1855-07-04T12:00:00Z", lat: 48.85, lon: 2.35 });
  assert(Object.keys(hist.bodies).length === 13, "historical 1855: 13 bodies");
  assert(hist.cusps.length === 12, "historical 1855: 12 cusps");

  // Southern hemisphere sanity.
  const south = await call("natal_chart", { date: "1995-09-15T03:20:00Z", lat: -33.87, lon: 151.21 });
  assert(south.houses === "placidus", "southern: placidus computed");

  // Equator (lat 0) sanity.
  const eq = await call("current_sky", { date: "2010-03-20T17:32:00Z", lat: 0, lon: -78.45, house_system: "whole_sign" });
  assert(eq.houses === "whole_sign", "equator: whole_sign computed");

  // Default-time paths: current_sky / transits with omitted date must compute.
  const skyNow = await call("current_sky", { lat: 51.48, lon: 0 });
  assert(typeof skyNow.utc === "string", "current_sky default-now: utc present");
  const transNow = await call("transits", { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 });
  assert(Array.isArray(transNow.aspects_to_natal), "transits default-now: aspect list present");

  // current_sky with no lat/lon defaults to geocentric 0,0 (documented footgun, still computes).
  const skyDefault = await call("current_sky", { date: "2000-01-01T12:00:00Z" });
  assert(typeof skyDefault.utc === "string", "current_sky default-loc: computes at 0,0");
}

// --------------------------------------------------------- invalid input matrix
// These must surface as isError at the MCP boundary, never silently compute.
{
  const badLat = await raw("current_sky", { date: "2000-01-01T12:00:00Z", lat: 999, lon: 0 });
  assert(badLat.isError === true, "guard: current_sky lat 999 rejected");

  const badLatNatal = await raw("natal_chart", { date: "2000-01-01T12:00:00Z", lat: 999, lon: 0 });
  assert(badLatNatal.isError === true, "guard: natal_chart lat 999 rejected");

  const badLon = await raw("natal_chart", { date: "2000-01-01T12:00:00Z", lat: 0, lon: 400 });
  assert(badLon.isError === true, "guard: natal_chart lon 400 rejected");

  const badLatGrid = await raw("rectification_grid", { date: "1990-06-10T00:00:00Z", lat: 200, lon: 0 });
  assert(badLatGrid.isError === true, "guard: rectification_grid lat 200 rejected");

  const badDate = await raw("natal_chart", { date: "not-a-date", lat: 27.95, lon: -82.46 });
  assert(badDate.isError === true, "guard: invalid ISO rejected");

  const hugeRange = await raw("find_aspect_dates", {
    body: "saturn", aspect: "conjunction", target_lon: 100,
    start: "1900-01-01T00:00:00Z", end: "2000-01-01T00:00:00Z",
  });
  assert(hugeRange.isError === true, "guard: >50yr range rejected");

  const noTarget = await raw("find_aspect_dates", {
    body: "saturn", aspect: "conjunction",
    start: "2026-01-01T00:00:00Z", end: "2027-01-01T00:00:00Z",
  });
  assert(noTarget.isError === true, "guard: find_aspect_dates missing target rejected");

  const badChronoLat = await raw("chronosense_tick", { date: "2026-11-22T14:30:00Z", lat: 120, lon: 0 });
  assert(badChronoLat.isError === true, "guard: chronosense_tick lat 120 rejected");

  const badAuditCtx = await raw("audit_chronosense_cursor", { cursor: { clock_id: "deadbeef", turn: 1 } });
  assert(badAuditCtx.isError === true, "guard: audit_chronosense_cursor missing envelope and coords rejected");

  // Waves 4-10 guards
  const natalBase = { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 };
  for (const flag of ["include_solar_return", "include_lunar_return", "include_progressions", "include_solar_arc", "include_node_transits"]) {
    const missingTarget = await raw("chart_facts", { ...natalBase, [flag]: true });
    assert(missingTarget.isError === true, `guard: chart_facts ${flag} without target_date rejected`);
  }
  const halfReloc = await raw("chart_facts", { ...natalBase, relocated_lat: 40.71 });
  assert(halfReloc.isError === true, "guard: chart_facts relocated_lat without relocated_lon rejected");
  const halfSr = await raw("chart_facts", { ...natalBase, target_date: "2026-08-01T00:00:00Z", solar_return_lat: 40.71 });
  assert(halfSr.isError === true, "guard: chart_facts solar_return_lat without solar_return_lon rejected");
  const halfLr = await raw("chart_facts", { ...natalBase, target_date: "2026-08-01T00:00:00Z", lunar_return_lat: 40.71 });
  assert(halfLr.isError === true, "guard: chart_facts lunar_return_lat without lunar_return_lon rejected");
  const badAspect = await raw("transits", { ...natalBase, transit_date: "2026-06-12T00:00:00Z", aspects: ["not_an_aspect"] });
  assert(badAspect.isError === true, "guard: transits invalid aspect name rejected");
}

// --------------------------------------------------------- Waves 4-10 MCP parity
{
  const ada = { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 };
  const ben = { date: "1988-03-21T06:00:00Z", lat: 40.71, lon: -74.01 };
  const transitDate = "2026-06-12T00:00:00Z";
  const nodalReturnDate = "2009-01-19T14:30:00Z";

  // 1. transits: minor aspects (tier_a, tier_b, explicit list) + include_node + schema validation
  const trDef = await call("transits", { ...ada, transit_date: transitDate });
  const trMaj = await call("transits", { ...ada, transit_date: transitDate, aspects: "major" });
  assert(deepEq(trDef, trMaj), "waves4-10 transits: aspects='major' deep-equals default");

  for (const preset of ["tier_a", "tier_b", ["semisextile", "quincunx"]]) {
    const tr = await call("transits", { ...ada, transit_date: transitDate, aspects: preset });
    const parsed = OUTPUT_SCHEMAS.transits.safeParse(tr);
    assert(parsed.success, `waves4-10 transits schema (${JSON.stringify(preset)}): ${parsed.success ? "" : JSON.stringify(parsed.error.issues)}`);
  }
  const trTierA = await call("transits", { ...ada, transit_date: transitDate, aspects: "tier_a" });
  const trTierB = await call("transits", { ...ada, transit_date: transitDate, aspects: "tier_b" });
  assert(trTierA.aspects_to_natal.length > trDef.aspects_to_natal.length, "waves4-10 transits: tier_a adds minor hits");
  assert(trTierB.aspects_to_natal.length > trTierA.aspects_to_natal.length, "waves4-10 transits: tier_b adds more minor hits");
  assert(trTierA.aspects_to_natal.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"), "waves4-10 transits: tier_a emits semisextile/quincunx");
  assert(trTierB.aspects_to_natal.some((h) => ["semisquare", "quintile", "sesquiquadrate", "biquintile"].includes(h.aspect)),
    "waves4-10 transits: tier_b emits Tier B minor aspects");

  const trNodeTrue = await call("transits", { ...ada, transit_date: nodalReturnDate, orb: 5, include_node: true, aspects: "tier_a" });
  const trNodeFalse = await call("transits", { ...ada, transit_date: nodalReturnDate, orb: 5, include_node: false, aspects: "tier_a" });
  assert(OUTPUT_SCHEMAS.transits.safeParse(trNodeTrue).success, "waves4-10 transits include_node=true validates");
  assert(OUTPUT_SCHEMAS.transits.safeParse(trNodeFalse).success, "waves4-10 transits include_node=false validates");
  assert("true_node" in trNodeTrue.transiting && !("mean_node" in trNodeTrue.transiting),
    "waves4-10 transits include_node=true: single true_node in transiting");
  assert(trNodeTrue.aspects_to_natal.some((h) => h.t === "true_node" && h.n === "true_node" && h.aspect === "conjunction"),
    "waves4-10 transits include_node=true: emits nodal return conjunction");
  assert(!("true_node" in trNodeFalse.transiting) && !("mean_node" in trNodeFalse.transiting),
    "waves4-10 transits include_node=false: excludes transiting nodes");
  assert(!trNodeFalse.aspects_to_natal.some((h) => h.t === "true_node" || h.t === "mean_node"),
    "waves4-10 transits include_node=false: no transiting node aspects");

  // 2. synastry: minor aspects (tier_a, tier_b) + include_node + schema validation
  const synDef = await call("synastry", { a: ada, b: ben });
  const synMaj = await call("synastry", { a: ada, b: ben, aspects: "major", include_node: false });
  assert(deepEq(synDef, synMaj), "waves4-10 synastry: major + include_node=false deep-equals default");

  const synTierA = await call("synastry", { a: ada, b: ben, aspects: "tier_a" });
  const synTierB = await call("synastry", { a: ada, b: ben, aspects: "tier_b" });
  const synNode = await call("synastry", { a: ada, b: ben, include_node: true });
  assert(OUTPUT_SCHEMAS.synastry.safeParse(synTierA).success, "waves4-10 synastry tier_a validates");
  assert(OUTPUT_SCHEMAS.synastry.safeParse(synTierB).success, "waves4-10 synastry tier_b validates");
  assert(OUTPUT_SCHEMAS.synastry.safeParse(synNode).success, "waves4-10 synastry include_node validates");
  assert(synTierA.inter_aspects.length > synDef.inter_aspects.length
    && synTierA.inter_aspects.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"),
    "waves4-10 synastry: tier_a adds minor inter-aspects");
  assert(synTierB.inter_aspects.length > synTierA.inter_aspects.length
    && synTierB.inter_aspects.some((h) => ["semisquare", "quintile", "sesquiquadrate", "biquintile"].includes(h.aspect)),
    "waves4-10 synastry: tier_b adds Tier B inter-aspects");
  assert(synNode.inter_aspects.some((h) => h.a === "true_node" || h.b === "true_node")
    && !synNode.inter_aspects.some((h) => h.a === "mean_node" || h.b === "mean_node"),
    "waves4-10 synastry: include_node adds true_node without mean_node duplicate");
  assert(synTierA.total_facts > synDef.total_facts && synNode.total_facts > synDef.total_facts,
    "waves4-10 synastry: minor aspects and node expand total_facts");

  // 3. composite: opt-in composite_aspects with major / tier_a / tier_b + schema validation
  const compDef = await call("composite", { a: ada, b: ben });
  assert(compDef.composite_aspects === undefined, "waves4-10 composite: default omits composite_aspects");
  const compMaj = await call("composite", { a: ada, b: ben, include_aspects: true });
  const compTierA = await call("composite", { a: ada, b: ben, aspects: "tier_a" });
  const compTierB = await call("composite", { a: ada, b: ben, aspects: "tier_b" });
  assert(OUTPUT_SCHEMAS.composite.safeParse(compMaj).success, "waves4-10 composite include_aspects validates");
  assert(OUTPUT_SCHEMAS.composite.safeParse(compTierA).success, "waves4-10 composite tier_a validates");
  assert(OUTPUT_SCHEMAS.composite.safeParse(compTierB).success, "waves4-10 composite tier_b validates");
  assert(Array.isArray(compMaj.composite_aspects) && compMaj.composite_aspects.length > 0,
    "waves4-10 composite: include_aspects returns composite_aspects");
  assert(compTierA.composite_aspects.length > compMaj.composite_aspects.length
    && compTierA.composite_aspects.some((h) => h.aspect === "semisextile" || h.aspect === "quincunx"),
    "waves4-10 composite: tier_a adds minor composite_aspects");
  assert(compTierB.composite_aspects.length > compTierA.composite_aspects.length
    && compTierB.composite_aspects.some((h) => ["semisquare", "quintile", "sesquiquadrate", "biquintile"].includes(h.aspect)),
    "waves4-10 composite: tier_b adds Tier B composite_aspects");

  // 4. chart_facts: returnChart, locational, progression, solarArc, south_node, lilith, custom aspects, node transits
  const cfBase = await call("chart_facts", { ...ada, limit: 200 });
  assert(!cfBase.facts.some((f) => f.kind === "returnChart" || f.kind === "locational" || f.kind === "progression" || f.kind === "solarArc"),
    "waves4-10 chart_facts: default omits Waves 4-10 projection kinds");
  assert(!cfBase.facts.some((f) => f.id === "placement:south_node"), "waves4-10 chart_facts: default omits south_node");
  assert(!cfBase.facts.some((f) => f.id.includes("lilith")), "waves4-10 chart_facts: default omits lilith");

  // Solar + Lunar return charts
  const cfRet = await call("chart_facts", {
    ...ada,
    target_date: "2026-08-01T00:00:00Z",
    include_solar_return: true,
    solar_return_lat: 51.5, solar_return_lon: -0.12,
    include_lunar_return: true,
    lunar_return_lat: 35.68, lunar_return_lon: 139.69,
    kinds: ["returnChart"],
    limit: 20,
  });
  assert(typeof cfRet.solar_return_utc === "string" && typeof cfRet.lunar_return_utc === "string",
    "waves4-10 chart_facts: reports solar_return_utc and lunar_return_utc");
  assert(cfRet.facts.length === 5
    && ["returnChart:solar:asc", "returnChart:solar:sun", "returnChart:solar:moon", "returnChart:lunar:asc", "returnChart:lunar:moon"]
      .every((id) => cfRet.facts.some((f) => f.id === id)),
    `waves4-10 chart_facts: emits all 5 returnChart atoms (got ${cfRet.facts.map((f) => f.id).join(", ")})`);

  // Locational (relocated + ACG lines)
  const cfLoc = await call("chart_facts", {
    ...ada,
    relocated_lat: 40.71, relocated_lon: -74.01, acg_max_orb: 5,
    kinds: ["locational"],
    limit: 50,
  });
  assert(cfLoc.facts.some((f) => f.id === "locational:relocated:asc")
    && cfLoc.facts.some((f) => f.id === "locational:relocated:mc"),
    "waves4-10 chart_facts: emits relocated asc and mc atoms");

  // Progressions + Solar Arc
  const cfProgSa = await call("chart_facts", {
    ...ada,
    target_date: "2026-06-10T14:30:00Z",
    include_progressions: true, prog_max_orb: 3,
    include_solar_arc: true, solar_arc_max_orb: 3,
    kinds: ["progression", "solarArc"],
    limit: 100,
  });
  assert(typeof cfProgSa.progressed_jd_utc === "string" && typeof cfProgSa.solar_arc_deg === "number",
    "waves4-10 chart_facts: reports progressed_jd_utc and solar_arc_deg");
  assert(cfProgSa.facts.some((f) => f.id === "progression:sun")
    && cfProgSa.facts.some((f) => f.id === "progression:moon")
    && cfProgSa.facts.some((f) => f.id === "progression:lunation"),
    "waves4-10 chart_facts: emits progression sun, moon, lunation");
  assert(cfProgSa.facts.some((f) => f.kind === "solarArc"),
    "waves4-10 chart_facts: emits solarArc atoms");

  // South node + Lilith + Tier B aspects + node transits
  const cfNodes = await call("chart_facts", {
    ...ada,
    target_date: nodalReturnDate,
    include_south_node: true,
    include_lilith_aspects: true,
    lilith_aspects: "tier_b",
    aspects: "tier_b",
    include_node_transits: true,
    limit: 300,
  });
  assert(cfNodes.facts.some((f) => f.id === "placement:south_node"),
    "waves4-10 chart_facts: include_south_node emits placement:south_node");
  assert(cfNodes.facts.some((f) => f.kind === "aspect" && f.id.includes("mean_lilith")),
    "waves4-10 chart_facts: include_lilith_aspects emits mean_lilith aspect atoms");
  assert(cfNodes.facts.some((f) => f.kind === "transit" && f.id.startsWith("transit:true_node~")),
    "waves4-10 chart_facts: include_node_transits emits transiting true_node atoms");
  assert(cfNodes.facts.some((f) => f.kind === "transitHouse" && f.id.startsWith("transitHouse:true_node:")),
    "waves4-10 chart_facts: include_node_transits emits transitHouse:true_node atom");
  assert(cfNodes.facts.some((f) => f.kind === "transit" && /(semisextile|quincunx|semisquare|quintile|sesquiquadrate|biquintile)$/.test(f.id)),
    "waves4-10 chart_facts: aspects='tier_b' emits minor transit atoms");
}

// --------------------------------------------------------- chart widget (MCP Apps)
{
  const list = await client.listResources();
  const widget = list.resources.find((r) => r.uri === "ui://widget/chart.html");
  assert(widget !== undefined, "widget: ui://widget/chart.html is listed");
  assert(widget?.mimeType === "text/html;profile=mcp-app", "widget: MCP Apps UI mime type");

  const read = await client.readResource({ uri: "ui://widget/chart.html" });
  const html = read.contents[0].text;
  assert(read.contents[0].mimeType === "text/html;profile=mcp-app", "widget: content mime type");
  assert(/\/embed\/chart-widget\.js/.test(html), "widget: shell loads the chart-widget bundle");
  assert(/id="caelus-chart-root"/.test(html), "widget: shell has the wheel mount point");
  assert(!/<iframe/i.test(html), "widget: shell renders directly (no iframe)");

  // The two chart tools carry structuredContent equal to their text payload, so
  // UI hosts can render the wheel; non-UI clients still read content[0].text.
  for (const name of ["natal_chart", "current_sky"]) {
    const res = await raw(name, { date: "1990-06-10T14:30:00Z", lat: 27.95, lon: -82.46 });
    assert(res.structuredContent !== undefined, `widget: ${name} returns structuredContent`);
    assert(deepEq(res.structuredContent, JSON.parse(res.content[0].text)), `widget: ${name} structuredContent == text payload`);
  }
}

await client.close();
if (reference) await reference.close();
console.log(`\n${checks} checks, ${failures} failures`);

if (process.env.CAELUS_STATS_OUT) {
  writeFileSync(process.env.CAELUS_STATS_OUT, JSON.stringify({
    suite: "mcp-integration",
    checks,
    failures,
    generatedAt: new Date().toISOString(),
  }, null, 2) + "\n");
}

process.exit(failures ? 1 : 0);
