/**
 * caelus-mcp core -- the MCP server for Caelus astrology computation, with no
 * dependency on Node.
 *
 * Design (per 2026 MCP practice): one bounded context (chart computation),
 * a small curated tool surface (48 chart tools, not API wrappers),
 * and token-frugal outputs (positions to 0.01 deg, terse keys, no prose --
 * the model does the interpreting, the server does the math).
 *
 * This module registers every tool, resource, and prompt, and imports no
 * `node:*` module and reads no `process` global, so it runs unchanged in
 * Node, a browser, or a Cloudflare Worker. Whatever a host would read from
 * disk (the package version, the accuracy tables, the city gazetteer) is
 * passed in through BuildServerOptions. The Node entry point, ./server.ts,
 * supplies those from the filesystem and runs the stdio transport; hosted
 * mounts (Streamable HTTP on ephemengine.com) import this file directly and
 * inject an embedded-tier engine.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  Engine, BODIES, Body, AlwaysBody, julianDay, mod,
  riseSet, crossings, lunarPhases, stations, RiseKind,
  lunarEclipses, solarEclipses, solarEclipseWhere, solarEclipseLocal, solarEclipseLimits,
  lunarEclipseLocal,
  ASPECTS, DEFAULT_ORBS, SIGNS as SIGN_NAMES, dignities, normalizeHouseSystem,
  QUERY_ASPECTS,
  transitAspects, transitHouses, synastryAspects, compositeAspects,
  solarPhase, planetaryHour, voidOfCourse,
  CAZIMI_DEG, COMBUST_DEG, UNDER_BEAMS_DEG,
  solarReturn, lunarReturn, progressedLongitude, directedLongitude,
  solarArc, progressedJd, compositeLongitudes, davisonParams, midpointLon,
  dignityOf, isDayChart, planetarySect, inSect,
  lots, HERMETIC_LOTS,
  profectionAt, firdaria, firdariaActive,
  zrRelease, zrActive, lotSpirit, lotFortune,
  primaryDirections, mundaneDirections,
  nakshatra, vimshottariDashas, vimshottariAt,
  yoginiDashas, yoginiAt, ashtottariDashas, ashtottariAt,
  varga, VARGA_DIVISIONS,
  yogasAt, kemadrumaAt, rajaYogasAt, dhanaYogasAt,
  detectPatterns, detectPatternsIn, chartSignature, parans,
  chartFeatures, searchConfigurations,
  aspectSet, skyLayer, matchAspects, aspectPattern, aspectSimilarity, rankAspectSets,
  searchSimilarAspects, aspectStats, aspectCooccurrence, when,
  NOT_ASPECTABLE, TRANSIT_ORB, SYNASTRY_ORB,
  dignityScore, aspectBetween,
  interpretationContext, chartBrief, realize, realmFraming, isoToJd, counterfactual,
  enrichContextOptions, enrichSynastryOptions,
  skyView, skyViewSequence, LENS_NAMES,
  validateSyntheticSystem, syntheticPositions, syntheticEphemeris,
  registerSyntheticSystem, engineCapabilities,
  canonicalChart, canonicalDigest, canonicalTimeMs, quantizeUnit,
  canonicalChartWithRemainders,
  dateSky, calendarDate, validatedSpanFor, chartStability, heliacal, localDay,
  sceneGeometry, verifyObservation, chronolocate, geolocate,
  chronosenseEnvelope, auditChronosenseCursor, photoperiodVector, phaseStratumKey,
  type SyntheticSystem, type CanonicalGrid, type RemainderGrid,
  type BodyId, type FactKind,
  type SkyConstraint, type HeliacalKind,
  type ObservedConstraints, type ObservationTolerances,
  type ObservationVerification, type ChronolocateResult, type GeolocateResult,
  type SceneGeometry, type ChronosenseEnvelope, type ChronosenseCursor,
  type AspectClause, type AspectEdge, type AspectLayer, type AspectSet,
} from "caelus";

/** Ephemeral engine for synthetic registration (does not mutate the default). */
function forkEngine(base: Engine): Engine {
  return new Engine(base.data);
}

const DEFAULT_SKY_BODIES = [
  "sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
] as const;

// ---------------------------------------------------------------- helpers
const r2 = (x: number) => Math.round(x * 100) / 100;
const SIGNS = ["Ari", "Tau", "Gem", "Cnc", "Leo", "Vir", "Lib", "Sco", "Sgr", "Cap", "Aqr", "Psc"];
// The traditional Chaldean ruler order (slowest to fastest), fixed by tradition
// -- used only to label the 24-hour sequence from the day ruler the validated
// engine returns. Not a computed quantity, so no golden pins it.
const CHALDEAN_ORDER = ["saturn", "jupiter", "mars", "sun", "venus", "mercury", "moon"];
const fmt = (lon: number) => {
  const norm = mod(lon, 360);
  const d = mod(norm, 30);
  return `${Math.floor(d)}°${String(Math.floor(mod(d, 1) * 60)).padStart(2, "0")}'${SIGNS[Math.floor(norm / 30)]}`;
};

const latSchema = z.number().min(-90).max(90).describe("Latitude, north positive");
const lonSchema = z.number().min(-180).max(180).describe("Longitude, EAST positive (Americas are negative)");
const birth = {
  date: z.string().describe("UTC date-time, ISO 8601, e.g. 1990-06-10T14:30:00Z. Convert local birth time to UTC first."),
  lat: latSchema,
  lon: lonSchema,
};
const HOUSE_SYSTEMS = [
  "placidus", "whole_sign", "equal", "porphyry", "koch", "regiomontanus",
  "campanus", "alcabitius", "morinus", "meridian", "polich_page", "vehlow",
] as const;
// Lenient on input: the engine's normalizeHouseSystem() accepts any case,
// spaces/hyphens, and aliases ("whole sign", "Placidus", "whole" -> whole_sign),
// so agents don't trip the strict enum. The output `houses` stays canonical.
const houseSys = z.string().default("placidus").describe(
  `House system (default placidus). Case- and spacing-insensitive; valid: ${HOUSE_SYSTEMS.join(", ")} (aliases like "whole sign" also work).`,
);
const ZODIACS = [
  "tropical", "sidereal:lahiri", "sidereal:fagan_bradley",
  "sidereal:krishnamurti", "sidereal:raman", "sidereal:yukteshwar",
  "sidereal:galcent_0sag", "sidereal:true_citra",
] as const;
const zodiacSchema = z.enum(ZODIACS).default("tropical")
  .describe("tropical (default) or sidereal:<ayanamsa>");
const separationSchema = z.enum(["longitude", "spatial"]).default("longitude")
  .describe("Aspect separation: 'longitude' (default, the zodiacal aspect) or "
    + "'spatial' (true great-circle separation accounting for ecliptic "
    + "latitude — differs for the Moon, Pluto, and bodies far off the ecliptic)");
const outputSchema = z.enum(["float", "canonical"]).default("float")
  .describe("'float' (default) returns the usual floating-point payload. "
    + "'canonical' returns integers on a declared grid plus a sha256 digest: "
    + "stable across machines/browsers/languages, hashable for caching and "
    + "dedupe, precision-honest, with sign/house/aspects re-derived from the "
    + "quantized values so displayed numbers and facts always agree");
const gridSchema = z.enum(["arcsec", "milliarcsec", "centideg", "dms", "accuracy"])
  .default("arcsec")
  .describe("Canonical grid (with output:'canonical'): arcsec (default), "
    + "milliarcsec, centideg, dms ([deg,min,sec] triples), or accuracy "
    + "(each body snapped to its measured validated accuracy — the most "
    + "portable choice for cross-platform content addressing)");
const remaindersSchema = z.enum(["auto", "arcsec", "milliarcsec"]).optional()
  .describe("With output:'canonical': also return the remainder set — the "
    + "integer sub-quantum residues quantization discarded, keyed by leaf "
    + "path and bound to the payload digest. 'auto' picks one grid finer "
    + "than the base; or name the refinement grid (must be strictly finer). "
    + "Residues telescope: composeRemainders(payload, remainders) rebuilds "
    + "the finer-grid payload exactly. Time residues are integer "
    + "microseconds, distance residues integer nano-AU");
// Jyotish techniques (nakshatras, vargas, dashas, yogas) are sidereal by
// definition; default these tools to Lahiri rather than tropical.
const siderealZodiac = z.enum(ZODIACS).default("sidereal:lahiri")
  .describe("sidereal ayanamsa (default sidereal:lahiri); these are sidereal techniques");
type ZodiacT = (typeof ZODIACS)[number];

// ----------------------------------------------------- resource payloads
/** The two accuracy tables served by the caelus://accuracy resource. */
export type AccuracyTables = { swiss: unknown; jpl: unknown };

/** An option given either as its value or as a function that loads it on
 *  first use, so a host can defer a disk read until a tool needs it. */
type Lazy<T> = T | (() => T);
function resolveLazy<T>(value: Lazy<T>): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

// ------------------------------------------------------------- aspect sets
// The five aspect tools share one input vocabulary: a chart entry (natal,
// natal + transit, or synastry) and a clause.
const ASPECT_POINTS = [...BODIES, "mean_lilith", "true_lilith", "asc", "mc"] as const;
const FAST_BODIES = new Set(["moon", "mean_node", "true_node", "mean_lilith", "true_lilith"]);
const MAX_CHARTS = 500;
const MAJOR_ASPECT_NAMES = ["conjunction", "sextile", "square", "trine", "opposition"] as const;
const ALL_ASPECT_NAMES = [
  "conjunction", "semisextile", "semisquare", "sextile", "quintile",
  "square", "trine", "sesquiquadrate", "biquintile", "quincunx", "opposition",
] as const;
const TIER_B_ASPECTS: Record<string, number> = {
  conjunction: 0,
  semisextile: 30,
  semisquare: 45,
  sextile: 60,
  quintile: 72,
  square: 90,
  trine: 120,
  sesquiquadrate: 135,
  biquintile: 144,
  quincunx: 150,
  opposition: 180,
};
const MINOR_ASPECT_ORB = 2;
const majorAspectName = z.enum(MAJOR_ASPECT_NAMES);
export const aspectName = z.enum(ALL_ASPECT_NAMES);
const ASPECT_PRESETS = ["major", "tier_a", "tier_b"] as const;
const aspectSelectionSchema = z.union([
  z.enum(ASPECT_PRESETS),
  z.array(aspectName).min(1),
]).optional().describe(
  "Aspect set: 'major' (default: conjunction, sextile, square, trine, opposition), "
  + "'tier_a' (majors + semisextile 30°, quincunx 150°), "
  + "'tier_b' (majors + Tier A + semisquare 45°, quintile 72°, sesquiquadrate 135°, biquintile 144°), "
  + "or an explicit list of aspect names",
);
type AspectSelection = z.infer<typeof aspectSelectionSchema>;

function resolveAspectTable(selection: AspectSelection): Record<string, number> | undefined {
  if (selection === undefined || selection === "major") return undefined;
  if (selection === "tier_a") return QUERY_ASPECTS;
  if (selection === "tier_b") return TIER_B_ASPECTS;
  const out: Record<string, number> = {};
  for (const name of selection) {
    const angle = TIER_B_ASPECTS[name];
    if (angle === undefined) throw new Error(`unknown aspect '${name}'`);
    out[name] = angle;
  }
  return out;
}

function orbsForAspectTable(table: Record<string, number>): Record<string, number> {
  const orbs: Record<string, number> = {};
  for (const name of Object.keys(table)) {
    orbs[name] = DEFAULT_ORBS[name] ?? MINOR_ASPECT_ORB;
  }
  return orbs;
}

const FACT_KINDS = [
  "placement", "aspect", "pattern", "signature", "angle", "angleContact",
  "dispositor", "reception", "star", "lot", "degree",
  "transit", "transitHouse", "station",
  "synastry", "composite", "compositeAspect", "timelord", "dignity",
  "nakshatra", "varga", "yoga",
  "parallel", "outOfBounds",
  "return", "lunation", "solarPhase",
  "returnChart", "locational",
  "progression", "solarArc",
] as const;

const pointsSchema = z.array(z.enum(ASPECT_POINTS as unknown as [string, ...string[]])).min(1).max(20);
const personSchema = z.object({
  date: z.string().describe("UTC ISO birth date-time (convert from local first)"),
  lat: latSchema.optional().describe("Needed only when bodies includes asc or mc"),
  lon: lonSchema.optional().describe("EAST positive. Needed only when bodies includes asc or mc"),
});
const chartEntrySchema = personSchema.extend({
  id: z.string().max(80).optional().describe("Your label, echoed in results; defaults to the position in the list"),
  transit_date: z.string().optional().describe("Makes this a natal + transit entry, with charts 'natal' and 'transit'"),
  partner: personSchema.optional().describe("Makes this a synastry entry: this person is chart 'a', the partner is 'b'"),
}).describe("One chart: natal alone (chart name 'natal'), natal + transit, or synastry");
const chartListSchema = z.array(chartEntrySchema).min(1).max(MAX_CHARTS)
  .describe("Charts to work on, all of the same kind (natal, natal + transit, or synastry)");
const selectorSchema = z.union([z.string().max(60), z.array(z.string().max(60)).min(1).max(20)]);
const clauseSchema = z.object({
  a: selectorSchema.optional().describe("One end: 'sun' (any chart), 'natal.sun', 'natal.*', '*', a list of these, or a variable '?x' / 'natal.?x'"),
  b: selectorSchema.optional().describe("The other end; a and b match either way round"),
  aspect: z.union([majorAspectName, z.array(majorAspectName).min(1)]).optional().describe("Omit for any major aspect"),
  max_orb: z.number().min(0).max(10).optional(),
  phase: z.enum(["applying", "separating", "exact"]).optional(),
  absent: z.boolean().optional().describe("true: no aspect may fit this clause"),
});
const clausesSchema = z.array(clauseSchema).min(1).max(6)
  .describe("Conditions that must all hold. A variable is the same point in every clause; different variables are different points. T-square: ?a opposition ?b, ?c square ?a, ?c square ?b");
const dateClausesSchema = z.array(clauseSchema.omit({ phase: true }).strict()).min(1).max(6)
  .describe("Conditions that must all hold, with the same selectors and variables as search_aspects. Charts are 'transit' and, when natal is given, 'natal'. phase is not available here");
const crossOrbSchema = z.number().min(0.1).max(10).optional()
  .describe("Max orb between charts, degrees: default 3 for transits, 4 for synastry. Aspects within one chart use orbs of 8/4/7/7/8 (conjunction/sextile/square/trine/opposition)");
const aspectBodies = pointsSchema.optional()
  .describe("Points to use; default sun–pluto and chiron. Nodes, Lilith, asc, and mc only when named here");
const scopeSchema = z.enum(["between", "all"]).default("between")
  .describe("For two-chart entries: only aspects between the charts (default), or each chart's own as well");

type PersonIn = z.infer<typeof personSchema>;
type ChartEntryIn = z.infer<typeof chartEntrySchema>;
type EntryKind = "natal" | "transit" | "synastry";

/** One person's points as a layer. The location only matters for the angles. */
function personLayer(engine: Engine, p: PersonIn, zodiac: ZodiacT, bodies?: string[]): AspectLayer {
  const placed = p.lat !== undefined && p.lon !== undefined;
  if (!placed && bodies?.some((b) => b === "asc" || b === "mc")) {
    throw new Error("asc and mc need lat and lon on every chart");
  }
  const extra = bodies?.filter((b) => b.endsWith("_lilith"));
  const c = engine.chartAt(jdFromIso(p.date), p.lat ?? 0, p.lon ?? 0, {
    zodiac, ...(extra?.length ? { bodies: extra } : {}),
  });
  return { bodies: c.bodies, zodiac, ...(placed ? { angles: c.angles } : {}) };
}

function entryKind(entries: ChartEntryIn[]): EntryKind {
  const kinds = new Set(entries.map((e): EntryKind => {
    if (e.partner && e.transit_date) throw new Error("A chart takes transit_date or partner, not both");
    return e.partner ? "synastry" : e.transit_date ? "transit" : "natal";
  }));
  if (kinds.size > 1) throw new Error("Charts must all be the same kind: natal, natal + transit, or synastry");
  return [...kinds][0];
}

interface SetPolicy { bodies?: string[]; orb?: number; zodiac: ZodiacT; scope: "between" | "all" }

function buildAspectSets(engine: Engine, entries: ChartEntryIn[], p: SetPolicy) {
  const kind = entryKind(entries);
  const sets = entries.map((e, i): AspectSet => {
    const id = e.id ?? String(i);
    const own = personLayer(engine, e, p.zodiac, p.bodies);
    if (kind === "natal") return aspectSet({ natal: own }, { bodies: p.bodies, id });
    const [x, y] = kind === "transit" ? ["natal", "transit"] : ["a", "b"];
    // The transiting sky has no location here, so its angles never take part.
    const other = kind === "transit"
      ? personLayer(engine, { date: e.transit_date! }, p.zodiac, p.bodies?.filter((b) => b !== "asc" && b !== "mc"))
      : personLayer(engine, e.partner!, p.zodiac, p.bodies);
    return aspectSet({ [x]: own, [y]: other }, {
      bodies: p.bodies, id,
      crossOrb: p.orb ?? (kind === "transit" ? TRANSIT_ORB : SYNASTRY_ORB),
      ...(kind === "transit" ? { moving: ["transit"] } : {}),
      ...(p.scope === "between" ? { pairs: [[x, y]] } : {}),
    });
  });
  return { kind, sets };
}

const toClause = ({ max_orb, ...c }: z.infer<typeof clauseSchema>): AspectClause =>
  ({ ...c, ...(max_orb !== undefined ? { maxOrb: max_orb } : {}) });
const edgeOut = (e: AspectEdge) => ({
  a: `${e.chartA}.${e.a}`, b: `${e.chartB}.${e.b}`, aspect: e.aspect, orb: r2(e.orb),
  ...(e.phase ? { phase: e.phase } : {}),
});
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** The transiting bodies for a date search. A default body whose data does not
 *  cover the range is left out and reported; one the caller named is an error. */
function movingBodies(engine: Engine, named: string[] | undefined, jd0: number, jd1: number) {
  const wanted = named ?? BODIES.filter((b) => !NOT_ASPECTABLE.has(b));
  const unavailable: string[] = [];
  const bodies = wanted.filter((b) => {
    if (b === "asc" || b === "mc") return false;
    try {
      engine.longitude(b, jd0);
      engine.longitude(b, jd1);
      return true;
    } catch (err) {
      if (named) throw err;
      unavailable.push(b);
      return false;
    }
  });
  if (!bodies.length) throw new Error("transit_bodies needs at least one body other than asc and mc");
  return { bodies, unavailable };
}

function dateRange(start: string, end: string): [number, number] {
  const jd0 = jdFromIso(start);
  const jd1 = jdFromIso(end);
  if (jd1 <= jd0) throw new Error("end must be after start");
  return [jd0, jd1];
}

// The seven classical planets: all analytic, so always present in a chart.
const TRADITIONAL: readonly AlwaysBody[] = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"];
const GLOSSARY = {
  aspects: Object.fromEntries(Object.entries(ASPECTS).map(
    ([k, deg]) => [k, { degrees: deg, default_orb: DEFAULT_ORBS[k] ?? null }])),
  signs: SIGN_NAMES,
  bodies: BODIES,
  house_systems: HOUSE_SYSTEMS,
  dignities: Object.fromEntries(TRADITIONAL.map((b) => [b, Object.fromEntries(
    SIGN_NAMES.map((s, i) => [s, dignities(b, i)])
      .filter(([, d]) => (d as string[]).length))])),
  electional: {
    solar_phase: {
      cazimi_deg: CAZIMI_DEG, combust_deg: COMBUST_DEG, under_beams_deg: UNDER_BEAMS_DEG,
      note: "Ecliptic-longitude separation from the Sun; cazimi <= combust <= under_beams.",
    },
    planetary_hours: {
      chaldean_order: CHALDEAN_ORDER,
      day_rulers: ["sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn"],
      note: "day_rulers index 0 = Sunday; hours run sunrise..sunset and sunset..sunrise, twelve each.",
    },
    void_of_course: "Moon makes no further Ptolemaic aspect to Sun..Saturn before leaving its current sign.",
    aspect_phase: "applying = orb to exact is closing; separating = opening; from longitude speeds.",
  },
};

function jdFromIso(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  return julianDay(
    d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(),
  );
}

/** Julian Day (UT) -> ISO-8601 UTC string to the second. */
function isoFromJd(jd: number): string {
  return new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 19) + "Z";
}

function chartPayload(
  engine: Engine,
  iso: string, lat: number, lon: number, hs: string,
  zodiac: ZodiacT = "tropical",
  separation: "longitude" | "spatial" = "longitude",
) {
  const reqHs = normalizeHouseSystem(hs);
  const d = new Date(iso);
  const jd = jdFromIso(iso);
  const c = engine.chart(
    d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), lat, lon,
    { houseSystem: reqHs, zodiac, separation },
  );
  const cusps = c.cusps;
  const bodies: Record<string, unknown> = {};
  for (const b of BODIES) {
    const p = c.bodies[b];
    // Outside its fitted range at this date (reported in c.unavailable); skip it
    // rather than dereferencing an absent position.
    if (!p) continue;
    // solar phase: nearness to the Sun by ecliptic longitude (cazimi within
    // 17', combust within 8.5deg, under the beams within 15deg). Omitted when
    // the body is far from the Sun (and always for the Sun itself).
    const sp = solarPhase(engine, b as Body, jd, zodiac);
    // house + essential dignities come straight from the engine's ChartBody;
    // dignity is omitted when peregrine (and for bodies without rulerships) to
    // stay token-frugal, like rx/solar.
    bodies[b] = {
      lon: r2(p.lon), pos: fmt(p.lon), house: p.house,
      ...(p.retrograde ? { rx: true } : {}),
      ...(p.dignities.length ? { dignity: p.dignities } : {}),
      speed: r2(p.speed),
      ...(sp ? { solar: sp } : {}),
    };
  }
  return {
    utc: iso, houses: c.houseSystem,
    ...(zodiac !== "tropical" ? { zodiac } : {}),
    ...(c.houseSystem !== reqHs ? { houses_requested: reqHs, houses_fallback_reason: `${reqHs} undefined above polar circles` } : {}),
    bodies,
    angles: { asc: r2(c.angles.asc), ascPos: fmt(c.angles.asc), mc: r2(c.angles.mc), mcPos: fmt(c.angles.mc) },
    cusps: cusps.map(r2),
    ...(c.unavailable.length ? { unavailable: c.unavailable } : {}),
    // Validity statements: bodies outside their measured validated span and
    // the delta-T uncertainty at historical epochs. Absent for modern dates,
    // so existing payloads (and their frozen goldens) are unchanged.
    ...(c.warnings.length ? { warnings: c.warnings } : {}),
    // Engine Aspect objects already carry an applying/separating/exact phase
    // (from the two bodies' longitude speeds) and a normalized strength. The
    // extra keys are additive, so the payload still feeds caelus-wheel's
    // <ChartWheel> without adaptation.
    aspects: c.aspects,
  };
}

const text = (obj: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(obj) }] });

// ---------------------------------------------------------- canonical output
// output: "canonical" returns integers on a declared grid plus a sha256
// digest over the canonical body -- stable across machines and languages
// (the canonical-golden pins TS == Python by equality), hashable, and
// precision-honest. The digest covers everything EXCEPT itself.
function canonicalChartPayload(
  engine: Engine,
  iso: string, lat: number, lon: number, hs: string,
  zodiac: ZodiacT, separation: "longitude" | "spatial" | undefined,
  grid: CanonicalGrid,
  remainders?: "auto" | RemainderGrid,
) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`);
  const c = engine.chart(
    d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), lat, lon,
    { houseSystem: normalizeHouseSystem(hs), zodiac, separation },
  );
  if (remainders !== undefined) {
    // Refinement residues only over MCP -- bits mode is engine-API-only
    // (platform-local doubles have no business on a portable surface). The
    // sidecar sits beside the digest, OUTSIDE the digested body, and binds
    // to it via its `for` field.
    const { payload, remainders: rem } = canonicalChartWithRemainders(c, {
      grid, separation,
      remainder: remainders === "auto" ? undefined : remainders,
    });
    return { ...payload, digest: canonicalDigest(payload), remainders: rem };
  }
  const cc = canonicalChart(c, { grid, separation });
  return { ...cc, digest: canonicalDigest(cc) };
}

// ---------------------------------------------------------------- gazetteer
// The city gazetteer (GeoNames via all-the-cities; see
// scripts/build-gazetteer.mjs) resolves `named` place anchors in chart_facts:
// "Paris" or "Paris, FR" -> a centroid GeoPlace. The host supplies the rows
// (the Node entry reads data/gazetteer.json); a host that supplies none simply
// resolves named places to null (reported, never silent).
export type GazetteerRow = [string, string, number, number]; // name, country, lat, lon

/** Build the "Name" / "Name, CC" resolver over the host's rows. Rows are
 *  population-ordered, so the first case-insensitive match is the most
 *  important city of that name. The rows are loaded on first lookup. */
function makeGazetteerLookup(source: Lazy<GazetteerRow[] | null> | undefined) {
  let rows: GazetteerRow[] | null | undefined;
  return (placeId: string): { lat: number; lonEast: number } | null => {
    if (rows === undefined) rows = source === undefined ? null : resolveLazy(source);
    if (!rows) return null;
    const m = placeId.match(/^(.*?)(?:,\s*([A-Za-z]{2}))?$/);
    const name = (m?.[1] ?? placeId).trim().toLowerCase();
    const country = m?.[2]?.toUpperCase();
    for (const [n, c, lat, lon] of rows) {
      if (n.toLowerCase() === name && (!country || c === country)) {
        return { lat, lonEast: lon };
      }
    }
    return null;
  };
}

// ---------------------------------------------------------------- chart widget (MCP Apps / Apps SDK)
// natal_chart and current_sky can render the chart wheel in-host (ChatGPT and
// other MCP-UI / Apps-SDK hosts). The widget loads a self-contained bundle
// (apps/web/widget -> /embed/chart-widget.js) directly in the host's own
// sandbox — no nested iframe — and mounts caelus-wheel from the tool's
// structuredContent. Server-side half only; see docs/mcp-app-wiring.md.
// Where the widget bundle is served from; a host can override it through
// BuildServerOptions.embedOrigin (the Node entry reads CAELUS_EMBED_ORIGIN).
const DEFAULT_EMBED_ORIGIN = "https://www.ephemengine.com";
const CHART_WIDGET_URI = "ui://widget/chart.html";
// The MCP Apps UI MIME type (current). Hosts only enable the UI bridge for it;
// ChatGPT additionally honours the legacy openai/* _meta aliases set below.
const CHART_WIDGET_MIME = "text/html;profile=mcp-app";

// Bind the two chart tools to the widget. Both the standard (_meta.ui.resourceUri)
// and the ChatGPT compatibility alias (openai/outputTemplate) point at the same
// resource, so the binding survives across hosts.
const CHART_TOOL_META = {
  ui: { resourceUri: CHART_WIDGET_URI },
  "openai/outputTemplate": CHART_WIDGET_URI,
};

// The widget shell: a root element plus the bundle loaded directly from the
// embed origin (a script, not an iframe — so the CSP needs only resourceDomains,
// never the heavily-scrutinised frameDomains). The bundle reads the chart from
// the MCP Apps tool-result message / window.openai.toolOutput. `version` is a
// cache-buster so a release always loads fresh JS.
const chartWidgetHtml = (embedOrigin: string, version: string) => `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#0e0e14}#caelus-chart-root{position:fixed;inset:0;display:grid;place-items:center;overflow:hidden}</style>
<div id="caelus-chart-root"></div>
<script src="${embedOrigin}/embed/chart-widget.js?v=${encodeURIComponent(version)}"></script>`;

// Tool result for the two chart tools: the existing text payload (unchanged for
// non-UI clients) plus structuredContent, which UI hosts hand to the widget as
// its tool output. The two carry the same object.
const chartResult = (payload: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(payload) }],
  structuredContent: payload as Record<string, unknown>,
});

// ---------------------------------------------------------------- output schemas
// Exported so the integration test validates responses against the same shape
// the server promises. Kept permissive on optional keys (rx, fallback fields).
const bodyOut = z.object({
  lon: z.number(), pos: z.string(), house: z.number().int().min(1).max(12),
  speed: z.number(), rx: z.boolean().optional(),
  dignity: z.array(z.enum(["domicile", "exaltation", "detriment", "fall"])).optional(),
  solar: z.enum(["cazimi", "combust", "under_beams"]).optional(),
});
const aspectPhaseName = z.enum(["applying", "separating", "exact"]);
const aspectOut = z.object({
  a: z.string(), b: z.string(), aspect: aspectName, orb: z.number(),
  phase: aspectPhaseName.optional(),
  strength: z.number().optional(),
});
export const chartOut = z.object({
  utc: z.string(),
  houses: z.enum(HOUSE_SYSTEMS),
  zodiac: z.enum(ZODIACS).optional(),
  houses_requested: z.enum(HOUSE_SYSTEMS).optional(),
  houses_fallback_reason: z.string().optional(),
  bodies: z.record(z.string(), bodyOut),
  angles: z.object({ asc: z.number(), ascPos: z.string(), mc: z.number(), mcPos: z.string() }),
  cusps: z.array(z.number()).length(12),
  aspects: z.array(aspectOut),
  unavailable: z.array(z.string()).optional(),
  warnings: z.array(z.object({
    kind: z.enum(["outside_validated_range", "delta_t_uncertain"]),
    text: z.string(),
  }).passthrough()).optional(),
});
export const transitsOut = z.object({
  transit_utc: z.string(),
  transiting: z.record(z.string(), z.object({
    pos: z.string(), natal_house: z.number().int().min(1).max(12), rx: z.boolean().optional(),
  })),
  aspects_to_natal: z.array(z.object({
    t: z.string(), n: z.string(), aspect: aspectName, orb: z.number(), applying: z.boolean(),
  })),
});
export const synastryOut = z.object({
  a: chartOut, b: chartOut,
  inter_aspects: z.array(aspectOut),
  a_planets_in_b_houses: z.record(z.string(), z.number().int().min(1).max(12)),
  b_planets_in_a_houses: z.record(z.string(), z.number().int().min(1).max(12)),
});
export const findAspectDatesOut = z.object({
  query: z.string(),
  hits: z.array(z.string()),
});
export const rectificationGridOut = z.object({
  date: z.string(),
  lat: z.number(), lon: z.number(),
  asc_sign_changes: z.array(z.string()),
  grid: z.array(z.object({ utc: z.string(), asc: z.string(), mc: z.string() })),
});
export const skyEventsOut = z.object({
  start: z.string(),
  end: z.string(),
  events: z.array(z.object({
    t: z.string(),
    kind: z.enum(["rise", "set", "mtransit", "itransit", "phase", "station",
      "crossing", "solar_eclipse", "lunar_eclipse"]),
    detail: z.string().optional(),
  })),
});
export const planetaryHoursOut = z.object({
  utc: z.string(),
  available: z.boolean().optional(),
  reason: z.string().optional(),
  day_ruler: z.string().optional(),
  hour: z.object({
    n: z.number().int().min(1).max(24),
    kind: z.enum(["day", "night"]),
    ruler: z.string(),
    start: z.string(), end: z.string(),
  }).optional(),
  ruler_sequence: z.array(z.string()).length(24).optional(),
});
export const voidOfCourseOut = z.object({
  utc: z.string(),
  moon_sign: z.string(),
  is_void: z.boolean(),
  sign_exit: z.string(),
  next_aspect: z.string().nullable(),
});
export const returnsOut = z.object({
  body: z.enum(["sun", "moon"]),
  natal_utc: z.string(),
  return_lat: z.number(),
  return_lon: z.number(),
  returns: z.array(z.string()),
  chart: chartOut.nullable(),
});
const progressedBody = z.object({
  secondary: z.number(), secondaryPos: z.string(),
  directed: z.number(), directedPos: z.string(),
});
export const progressionsOut = z.object({
  natal_utc: z.string(),
  target_utc: z.string(),
  progressed_jd_utc: z.string(),
  solar_arc: z.number(),
  bodies: z.record(z.string(), progressedBody),
});
export const compositeOut = z.object({
  composite: z.object({
    bodies: z.record(z.string(), z.object({ lon: z.number(), pos: z.string() })),
    angles: z.object({ asc: z.number(), ascPos: z.string(), mc: z.number(), mcPos: z.string() }),
  }),
  davison: chartOut,
  composite_aspects: z.array(aspectOut).optional(),
});
const dignityBody = z.object({
  sign: z.string(),
  dignity: z.array(z.enum(["domicile", "exaltation", "detriment", "fall"])),
  score: z.number(),
  peregrine: z.boolean().optional(),
  planetary_sect: z.enum(["diurnal", "nocturnal"]).nullable(),
  in_sect: z.boolean().nullable(),
});
export const dignitiesOut = z.object({
  utc: z.string(),
  sect: z.enum(["day", "night"]),
  bodies: z.record(z.string(), dignityBody),
});
export const lotsOut = z.object({
  utc: z.string(),
  sect: z.enum(["day", "night"]),
  lots: z.record(z.string(), z.object({ lon: z.number(), pos: z.string() })),
});
const profectedSignOut = z.object({
  sign: z.string(),
  sign_index: z.number(),
  house: z.number(),
  lord: z.string(),
});
export const profectionsOut = z.object({
  natal_utc: z.string(),
  target_utc: z.string(),
  age_years: z.number(),
  month: z.number(),
  annual: profectedSignOut,
  monthly: profectedSignOut,
});
const firdariaSubOut = z.object({ lord: z.string(), start: z.string(), end: z.string() });
const firdariaPeriodOut = z.object({
  lord: z.string(),
  years: z.number(),
  start: z.string(),
  end: z.string(),
  sub: z.array(firdariaSubOut),
});
export const firdariaOut = z.object({
  natal_utc: z.string(),
  sect: z.enum(["day", "night"]),
  periods: z.array(firdariaPeriodOut),
  active: z.object({
    target_utc: z.string(),
    major: z.string().nullable(),
    sub: z.string().nullable(),
  }).optional(),
});
const zrPeriodOut = z.object({
  level: z.number(),
  sign: z.string(),
  lord: z.string(),
  start: z.string(),
  end: z.string(),
  lb: z.boolean(),
});
export const releasingOut = z.object({
  natal_utc: z.string(),
  lot: z.enum(["spirit", "fortune"]),
  lot_sign: z.string(),
  sect: z.enum(["day", "night"]),
  periods: z.array(zrPeriodOut),
  active: z.object({
    target_utc: z.string(),
    l1: z.string().nullable(),
    l2: z.string().nullable(),
    l3: z.string().nullable(),
    l4: z.string().nullable(),
  }).optional(),
});
const directionOut = z.object({
  body: z.string(),
  angle: z.enum(["MC", "IC", "ASC", "DSC"]),
  arc: z.number(),
  years: z.number(),
  date: z.string(),
});
const mundaneDirectionOut = z.object({
  promissor: z.string(),
  significator: z.string(),
  arc: z.number(),
  years: z.number(),
  date: z.string(),
});
export const directionsOut = z.object({
  natal_utc: z.string(),
  key: z.enum(["ptolemy", "naibod"]),
  directions: z.array(directionOut),
  mundane: z.array(mundaneDirectionOut).optional(),
});
export const nakshatrasOut = z.object({
  natal_utc: z.string(),
  zodiac: z.enum(ZODIACS),
  points: z.record(z.string(), z.object({
    nakshatra: z.string(),
    pada: z.number().int().min(1).max(4),
    lord: z.string(),
    deg: z.number(),
  })),
});
const dashaSubOut = z.object({
  lord: z.string().optional(),
  yogini: z.string().optional(),
  start: z.string(),
  end: z.string(),
});
export const dashaOut = z.object({
  natal_utc: z.string(),
  system: z.enum(["vimshottari", "yogini", "ashtottari"]),
  moon_nakshatra: z.string(),
  start_lord: z.string().optional(),
  start_yogini: z.string().optional(),
  balance_years: z.number(),
  periods: z.array(z.object({
    lord: z.string().optional(),
    yogini: z.string().optional(),
    start: z.string(),
    end: z.string(),
    sub: z.array(dashaSubOut).optional(),
  })),
  active: z.object({
    target_utc: z.string(),
    maha: z.string().nullable(),
    antar: z.string().nullable(),
    pratyantar: z.string().nullable().optional(),
  }).optional(),
});
export const vargasOut = z.object({
  natal_utc: z.string(),
  zodiac: z.enum(ZODIACS),
  charts: z.record(z.string(), z.record(z.string(), z.object({
    sign: z.string(),
    sign_index: z.number().int().min(0).max(11),
    division: z.number().int(),
  }))),
});
const lordPairOut = z.object({ lords: z.array(z.string()), via: z.string() });
export const yogasOut = z.object({
  natal_utc: z.string(),
  zodiac: z.enum(ZODIACS),
  yogas: z.array(z.object({ yoga: z.string(), planets: z.array(z.string()) })),
  kemadruma: z.boolean(),
  raja_yogas: z.array(lordPairOut),
  dhana_yogas: z.array(lordPairOut),
  yogakarakas: z.array(z.string()),
});
export const paransOut = z.object({
  utc: z.string(),
  lat: z.number(),
  tolerance_min: z.number(),
  parans: z.array(z.object({
    a: z.string(),
    a_angle: z.enum(["rise", "mtransit", "set", "itransit"]),
    b: z.string(),
    b_angle: z.enum(["rise", "mtransit", "set", "itransit"]),
    utc: z.string(),
    gap_min: z.number(),
  })),
});
export const patternsOut = z.object({
  utc: z.string(),
  houses: z.enum(HOUSE_SYSTEMS),
  zodiac: z.enum(ZODIACS).optional(),
  patterns: z.array(z.object({
    kind: z.string(),
    bodies: z.array(z.string()),
    apex: z.string().optional(),
    sign: z.string().optional(),
    house: z.number().int().optional(),
    orb: z.number(),
  })),
});
const countMap = z.record(z.string(), z.number().int());
export const signatureOut = z.object({
  utc: z.string(),
  houses: z.enum(HOUSE_SYSTEMS),
  zodiac: z.enum(ZODIACS).optional(),
  signature: z.object({
    elements: countMap,
    modalities: countMap,
    angularity: countMap,
    quadrants: countMap,
    hemispheres: countMap,
    dominant: z.object({ element: z.string(), modality: z.string(), sign: z.string().nullable() }),
    ruler: z.string().nullable(),
    bodies: z.array(z.string()),
  }),
});
export const similarSkiesOut = z.object({
  reference_utc: z.string(),
  matches: z.array(z.object({ utc: z.string(), similarity: z.number() })),
});
const aspectEdgeOut = z.object({
  a: z.string(), b: z.string(), aspect: aspectName, orb: z.number(),
  phase: aspectPhaseName.optional(),
});
const entryKindOut = z.enum(["natal", "transit", "synastry"]);
export const searchAspectsOut = z.object({
  kind: entryKindOut,
  searched: z.number().int(),
  matched: z.number().int(),
  results: z.array(z.object({
    id: z.string(),
    matches: z.array(z.object({
      bindings: z.record(z.string(), z.string()).optional(),
      aspects: z.array(aspectEdgeOut),
    })),
    more: z.boolean().optional(),
  })),
});
export const aspectPatternDatesOut = z.object({
  transit_bodies: z.array(z.string()),
  unavailable: z.array(z.string()).optional(),
  intervals: z.array(z.object({ start: z.string(), end: z.string() })),
  more: z.boolean().optional(),
});
export const similarChartsOut = z.object({
  kind: entryKindOut,
  compared: z.number().int(),
  target_aspects: z.number().int(),
  results: z.array(z.object({
    id: z.string(), score: z.number(), swapped: z.boolean().optional(),
    shared: z.array(z.string()),
    only_target: z.number().int(), only_chart: z.number().int(),
  })),
});
export const similarAspectDatesOut = z.object({
  reference_utc: z.string(),
  transit_bodies: z.array(z.string()),
  unavailable: z.array(z.string()).optional(),
  matches: z.array(z.object({ utc: z.string(), score: z.number(), shared: z.array(z.string()) })),
});
export const aspectStatisticsOut = z.object({
  kind: entryKindOut,
  charts: z.number().int(),
  group_by: z.enum(["aspect", "pair", "kind", "point"]),
  distinct: z.number().int(),
  rows: z.array(z.object({
    key: z.string(), charts: z.number().int(), frequency: z.number(),
    total: z.number().int(), mean_orb: z.number(),
  })),
  together: z.array(z.object({
    a: z.string(), b: z.string(), charts: z.number().int(),
    expected: z.number(), lift: z.number(),
  })).optional(),
});
export const electionalOut = z.object({
  start: z.string(),
  end: z.string(),
  moments: z.array(z.object({
    utc: z.string(),
    score: z.number(),
    matched: z.array(z.object({
      a: z.string(), b: z.string(), aspect: aspectName, orb: z.number(),
      applying: z.boolean(),
    })),
  })),
});
const patternRow = z.object({
  kind: z.string(), bodies: z.array(z.string()),
  apex: z.string().optional(), sign: z.string().optional(),
  house: z.number().int().optional(), orb: z.number(),
});
export const cosmicWeatherOut = z.object({
  utc: z.string(),
  patterns: z.array(patternRow),
  stationing: z.array(z.object({ body: z.string(), utc: z.string(), direction: z.enum(["retrograde", "direct"]) })),
  moon_void_of_course: z.boolean(),
});
const skyStamp = z.object({
  jd: z.number(),
  calendar: z.enum(["julian", "gregorian"]),
  year: z.number().int(),
  era: z.string(),
  month: z.number().int(),
  day: z.number().int(),
  ut: z.string(),
});
const GREGORIAN_START_JD = 2299160.5; // 15 October 1582

/** A UT instant as a calendar stamp: Julian calendar before 15 October 1582,
 *  rounded to the nearest minute. */
function skyStampOf(jd: number): z.infer<typeof skyStamp> {
  const calendar = jd < GREGORIAN_START_JD ? "julian" as const : "gregorian" as const;
  // add half a minute and floor, so the stamp rounds to the nearest minute
  // and 23:59.7 rolls into the next day instead of printing 24:00
  const d = calendarDate(jd + 0.5 / 1440, calendar);
  const minutes = Math.min(1439, Math.floor(d.hour * 60));
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return {
    jd: Math.round(jd * 1e5) / 1e5,
    calendar,
    year: d.year,
    era: d.year > 0 ? `${d.year} CE` : `${1 - d.year} BCE`,
    month: d.month,
    day: d.day,
    ut: `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`,
  };
}
const heliacalEventOut = z.object({
  kind: z.string(), method: z.string(),
  date: skyStamp,
  local_date: z.object({ year: z.number().int(), month: z.number().int(), day: z.number().int() }),
  earliest: skyStamp.nullable().optional(),
  latest: skyStamp.nullable().optional(),
  window_days: z.number().int().nullable().optional(),
  conjunction: skyStamp,
  margin: z.number().optional(), magnitude: z.number().optional(),
  altitude: z.number().optional(), azimuth: z.number().optional(),
  sun_altitude: z.number().optional(), arcus_visionis: z.number().optional(),
  sun_depression: z.number().optional(),
  q: z.number().optional(), zone: z.string().optional(), lag_minutes: z.number().optional(),
  arcv: z.number().optional(), arcl: z.number().optional(), daz: z.number().optional(),
  width: z.number().optional(),
});
export const heliacalOut = z.object({
  target: z.string(),
  place: z.object({ lat: z.number(), lon: z.number(), altitude_m: z.number() }),
  searched_from: skyStamp,
  method: z.string(),
  atmosphere: z.object({ extinction: z.number(), spread: z.number() }).optional(),
  arcus_visionis: z.number().optional(),
  events: z.array(heliacalEventOut),
  not_found: z.array(z.string()),
});
const stabilityValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export const chartStabilityOut = z.object({
  utc: z.string(),
  window: z.object({ from_utc: z.string(), to_utc: z.string(), half_width_seconds: z.number() }),
  summary: z.object({
    facts: z.number().int(), stable: z.number().int(),
    by_kind: z.record(z.object({ facts: z.number().int(), stable: z.number().int() })),
  }),
  unstable: z.array(z.object({
    kind: z.string(), subject: z.string(), value: stabilityValue, share: z.number(),
    changes: z.array(z.object({ utc: z.string(), from: stabilityValue, to: stabilityValue })),
  })),
  stable: z.array(z.object({ kind: z.string(), subject: z.string(), value: stabilityValue })),
});
export const dateSkyOut = z.object({
  searched: z.object({
    start_year: z.number().int(), end_year: z.number().int(),
    zodiac: z.string(), pad: z.number(),
  }),
  windows: z.array(z.object({ start: skyStamp, end: skyStamp, days: z.number() })),
  truncated: z.boolean(),
  funnel: z.array(z.object({
    constraint: z.number().int(), label: z.string(),
    windows: z.number().int(), days: z.number(),
  })),
});
const syntheticRenderIn = z.object({
  sizeDeg: z.number().optional(),
  magnitude: z.number().optional(),
  color: z.string().optional(),
});
const syntheticBodyIn = z.discriminatedUnion("mode", [
  z.object({ id: z.string(), mode: z.literal("placement"), lonDeg: z.number() }),
  z.object({
    id: z.string(), mode: z.literal("periodic"),
    periodDays: z.number().positive(), phaseDeg: z.number(), epoch: z.number().optional(),
  }),
  z.object({
    id: z.string(), mode: z.literal("kepler"),
    a: z.number().positive(), e: z.number().min(0).lt(1),
    i: z.number(), node: z.number(), peri: z.number(), M0: z.number(),
    periodDays: z.number().positive(), epoch: z.number().optional(),
  }),
]);
const syntheticSystemIn = z.object({
  id: z.string(),
  bodies: z.array(syntheticBodyIn).min(1),
  observer: z.string().optional(),
  render: z.record(syntheticRenderIn).optional(),
});
export const syntheticDiagnosisOut = z.object({
  impossible: z.boolean(),
  problems: z.array(z.string()),
});
export const syntheticPositionsOut = syntheticDiagnosisOut.extend({
  t: z.number(),
  bodies: z.record(z.object({
    lonDeg: z.number(), latDeg: z.number(), r: z.number(),
    speed: z.number(), retrograde: z.boolean(),
  })),
});
export const skyViewBodyOut = z.object({
  id: z.string(), name: z.string(),
  azimuthDeg: z.number(), altitudeDeg: z.number(),
  x: z.number(), y: z.number(), inFrame: z.boolean(),
  sizePx: z.number(), angularDiameterDeg: z.number(),
  magnitude: z.number().nullable(), nakedEye: z.boolean(),
}).passthrough();
export const skyViewOut = z.object({
  instant: z.object({ jdUt: z.number(), utc: z.string() }),
  observer: z.object({ lat: z.number(), lonEast: z.number(), altM: z.number().optional() }),
  aim: z.object({ azimuthDeg: z.number(), altitudeDeg: z.number(), compass: z.string() }),
  lens: z.object({
    name: z.string(), focalLengthMm: z.number(), sensorWidthMm: z.number(),
    projection: z.enum(["rectilinear", "fisheye"]), hfovDeg: z.number(), vfovDeg: z.number(),
  }),
  image: z.object({ width: z.number(), height: z.number() }),
  sky: z.object({
    twilight: z.enum(["day", "civil", "nautical", "astronomical", "night"]),
    sunAltitudeDeg: z.number(), sunAzimuthDeg: z.number(), limitingMag: z.number(),
    moonAltitudeDeg: z.number().nullable(), moonIllum: z.number().nullable(),
    brightestAzimuthDeg: z.number().nullable(),
    zenithBrightness: z.number(), horizonBrightness: z.number(),
    horizonY: z.number().nullable(),
  }),
  bodies: z.array(skyViewBodyOut),
  offFrame: z.array(z.object({
    id: z.string(), name: z.string(), side: z.string(), deltaDeg: z.number(),
    azimuthDeg: z.number(), altitudeDeg: z.number(), magnitude: z.number().nullable(),
  })),
  occluded: z.array(z.object({
    id: z.string(), name: z.string(), azimuthDeg: z.number(),
    altitudeDeg: z.number(), skylineAltDeg: z.number(),
  })),
  milkyWay: z.object({
    visible: z.boolean(),
    inFrame: z.boolean(),
    entry: z.object({ x: z.number(), y: z.number() }).nullable(),
    exit: z.object({ x: z.number(), y: z.number() }).nullable(),
    galacticCenter: z.object({
      x: z.number(), y: z.number(), inFrame: z.boolean(),
      altitudeDeg: z.number(), side: z.string(),
    }).nullable(),
    note: z.string(),
  }),
  pole: z.object({
    which: z.enum(["north", "south"]),
    altitudeDeg: z.number(),
    x: z.number().nullable(), y: z.number().nullable(),
    inFrame: z.boolean(),
  }),
  starfield: z.object({
    source: z.enum(["deep", "named", "none"]),
    count: z.number(), complete: z.boolean(), limitingMag: z.number(),
  }),
  overlays: z.object({
    ecliptic: z.array(z.object({ label: z.string().optional(), points: z.array(z.object({ x: z.number(), y: z.number() })) })).nullable(),
    signs: z.array(z.object({ text: z.string(), x: z.number(), y: z.number() })).nullable(),
    houses: z.array(z.object({ text: z.string(), x: z.number(), y: z.number() })).nullable(),
    constellations: z.object({
      lines: z.array(z.object({ label: z.string().optional(), points: z.array(z.object({ x: z.number(), y: z.number() })) })),
      labels: z.array(z.object({ text: z.string(), x: z.number(), y: z.number() })),
    }).nullable(),
  }).nullable(),
  renderPlan: z.object({
    background: z.object({
      prompt: z.string(), width: z.number(), height: z.number(),
      constraints: z.array(z.string()),
    }),
    layers: z.array(z.object({
      kind: z.enum(["bodies", "stars", "milkyWay", "overlays"]),
      present: z.boolean(), count: z.number(), composite: z.string(),
    })),
    animation: z.object({
      strategy: z.enum(["static", "sequence-composite"]),
      rotationDegPerHour: z.number(),
      pole: z.object({
        which: z.enum(["north", "south"]), altitudeDeg: z.number(),
        x: z.number().nullable(), y: z.number().nullable(), inFrame: z.boolean(),
      }),
      notes: z.string(),
    }),
    postprocess: z.array(z.string()),
  }),
  directives: z.array(z.string()),
  prompt: z.string(),
});

// ------------------------------------------------ observation / forensics I/O
const rN = (x: number, scale: number) => {
  const v = Math.round(x * scale) / scale;
  return v === 0 ? 0 : v;
};
const r2Safe = (x: number) => rN(x, 100);
const r3Safe = (x: number) => rN(x, 1000);
const r4Safe = (x: number) => rN(x, 10000);
const r5Safe = (x: number) => rN(x, 100000);

const twilightObsEnum = z.enum([
  "day", "civil", "nautical", "astronomical", "night", "daylight", "dark",
]);
const visibleBodyEnum = z.enum([
  "sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune",
]);
const observationTolerancesIn = z.object({
  shadow_bearing_deg: z.number().positive().optional().describe("Shadow bearing tolerance in degrees (default 10)"),
  shadow_length_ratio: z.number().positive().optional().describe("Override total shadow length ratio tolerance"),
  shadow_length_ratio_rel: z.number().positive().optional().describe("Relative shadow length ratio tolerance (default 0.15)"),
  shadow_length_ratio_abs: z.number().positive().optional().describe("Absolute shadow length ratio tolerance floor (default 0.08)"),
  sun_azimuth_deg: z.number().positive().optional().describe("Sun azimuth tolerance in degrees (default 8)"),
  sun_altitude_deg: z.number().positive().optional().describe("Sun altitude tolerance in degrees (default 5)"),
  moon_azimuth_deg: z.number().positive().optional().describe("Moon azimuth tolerance in degrees (default 10)"),
  moon_altitude_deg: z.number().positive().optional().describe("Moon altitude tolerance in degrees (default 6)"),
  moon_illum: z.number().positive().optional().describe("Moon illuminated fraction tolerance (default 0.12)"),
  moon_bright_limb_deg: z.number().positive().optional().describe("Moon bright-limb zenith angle tolerance in degrees (default 18)"),
  shadow_sweep_deg: z.number().positive().optional().describe("Shadow sweep angle tolerance in degrees (default 5)"),
});
const shadowSweepIn = z.object({
  dt_minutes: z.number().positive().describe("Elapsed time interval in minutes (> 0)"),
  delta_bearing_deg: z.number().describe("Signed compass change of shadow bearing over dt_minutes (+ clockwise, - counterclockwise)"),
  tolerance_deg: z.number().positive().optional().describe("Sweep tolerance in degrees (default 5)"),
});
const observedConstraintsIn = z.object({
  shadow_bearing_deg: z.number().optional().describe("Compass bearing shadow points toward, degrees clockwise from true north (0=N, 90=E, 180=S, 270=W)"),
  shadow_length_ratio: z.number().nonnegative().optional().describe("Shadow length divided by vertical object height (L/H, >= 0)"),
  sun_azimuth_deg: z.number().optional().describe("Observed solar compass azimuth, degrees clockwise from true north"),
  sun_altitude_deg: z.number().min(-90).max(90).optional().describe("Observed apparent solar altitude above horizon in degrees"),
  twilight: twilightObsEnum.optional().describe("Lighting regime: day, civil, nautical, astronomical, night, daylight (day or civil), or dark (nautical through night)"),
  sun_visible: z.boolean().optional().describe("Whether the Sun is visible above the horizon"),
  moon_visible: z.boolean().optional().describe("Whether the Moon is visible above the horizon"),
  moon_azimuth_deg: z.number().optional().describe("Observed lunar compass azimuth, degrees clockwise from true north"),
  moon_altitude_deg: z.number().min(-90).max(90).optional().describe("Observed apparent lunar altitude above horizon in degrees"),
  moon_illum: z.number().min(0).max(1).optional().describe("Observed lunar illuminated fraction in [0, 1]"),
  moon_waxing: z.boolean().optional().describe("Whether the Moon is waxing (true) or waning (false)"),
  moon_bright_limb_deg: z.number().optional().describe("Zenith-frame bright-limb angle in degrees (0=right, 90=up, 180=left, 270=down)"),
  bodies_visible: z.array(visibleBodyEnum).optional().describe("Celestial bodies reported visible in the scene"),
  shadow_sweep: shadowSweepIn.optional().describe("Observed shadow rotation over a video or time-lapse interval"),
  tolerances: observationTolerancesIn.optional().describe("Optional per-field measurement tolerance overrides"),
});
type ObservedConstraintsInput = z.infer<typeof observedConstraintsIn>;

function toObservedConstraints(input?: ObservedConstraintsInput): ObservedConstraints | undefined {
  if (!input) return undefined;
  const out: ObservedConstraints = {};
  if (input.shadow_bearing_deg !== undefined) out.shadowBearingDeg = input.shadow_bearing_deg;
  if (input.shadow_length_ratio !== undefined) out.shadowLengthRatio = input.shadow_length_ratio;
  if (input.sun_azimuth_deg !== undefined) out.sunAzimuthDeg = input.sun_azimuth_deg;
  if (input.sun_altitude_deg !== undefined) out.sunAltitudeDeg = input.sun_altitude_deg;
  if (input.twilight !== undefined) out.twilight = input.twilight;
  if (input.sun_visible !== undefined) out.sunVisible = input.sun_visible;
  if (input.moon_visible !== undefined) out.moonVisible = input.moon_visible;
  if (input.moon_azimuth_deg !== undefined) out.moonAzimuthDeg = input.moon_azimuth_deg;
  if (input.moon_altitude_deg !== undefined) out.moonAltitudeDeg = input.moon_altitude_deg;
  if (input.moon_illum !== undefined) out.moonIllum = input.moon_illum;
  if (input.moon_waxing !== undefined) out.moonWaxing = input.moon_waxing;
  if (input.moon_bright_limb_deg !== undefined) out.moonBrightLimbDeg = input.moon_bright_limb_deg;
  if (input.bodies_visible !== undefined) out.bodiesVisible = input.bodies_visible;
  if (input.shadow_sweep !== undefined) {
    out.shadowSweep = {
      dtMinutes: input.shadow_sweep.dt_minutes,
      deltaBearingDeg: input.shadow_sweep.delta_bearing_deg,
      ...(input.shadow_sweep.tolerance_deg !== undefined ? { toleranceDeg: input.shadow_sweep.tolerance_deg } : {}),
    };
  }
  if (input.tolerances !== undefined) {
    const t: ObservationTolerances = {};
    const ti = input.tolerances;
    if (ti.shadow_bearing_deg !== undefined) t.shadowBearingDeg = ti.shadow_bearing_deg;
    if (ti.shadow_length_ratio !== undefined) t.shadowLengthRatio = ti.shadow_length_ratio;
    if (ti.shadow_length_ratio_rel !== undefined) t.shadowLengthRatioRel = ti.shadow_length_ratio_rel;
    if (ti.shadow_length_ratio_abs !== undefined) t.shadowLengthRatioAbs = ti.shadow_length_ratio_abs;
    if (ti.sun_azimuth_deg !== undefined) t.sunAzimuthDeg = ti.sun_azimuth_deg;
    if (ti.sun_altitude_deg !== undefined) t.sunAltitudeDeg = ti.sun_altitude_deg;
    if (ti.moon_azimuth_deg !== undefined) t.moonAzimuthDeg = ti.moon_azimuth_deg;
    if (ti.moon_altitude_deg !== undefined) t.moonAltitudeDeg = ti.moon_altitude_deg;
    if (ti.moon_illum !== undefined) t.moonIllum = ti.moon_illum;
    if (ti.moon_bright_limb_deg !== undefined) t.moonBrightLimbDeg = ti.moon_bright_limb_deg;
    if (ti.shadow_sweep_deg !== undefined) t.shadowSweepDeg = ti.shadow_sweep_deg;
    out.tolerances = t;
  }
  return out;
}

const CHECK_FIELD_MAP: Record<string, string> = {
  shadowBearingDeg: "shadow_bearing_deg",
  shadowLengthRatio: "shadow_length_ratio",
  sunAzimuthDeg: "sun_azimuth_deg",
  sunAltitudeDeg: "sun_altitude_deg",
  twilight: "twilight",
  sunVisible: "sun_visible",
  moonVisible: "moon_visible",
  moonAzimuthDeg: "moon_azimuth_deg",
  moonAltitudeDeg: "moon_altitude_deg",
  moonIllum: "moon_illum",
  moonWaxing: "moon_waxing",
  moonBrightLimbDeg: "moon_bright_limb_deg",
  shadowSweep: "shadow_sweep",
};

function checkFieldToSnake(field: string): string {
  if (field.startsWith("bodyVisible:")) return `body_visible:${field.slice("bodyVisible:".length)}`;
  return CHECK_FIELD_MAP[field] ?? field;
}

const observationVerdictEnum = z.enum([
  "consistent", "marginal", "inconsistent", "impossible", "unconstrained",
]);
const checkStatusEnum = z.enum([
  "consistent", "marginal", "inconsistent", "impossible", "indeterminate",
]);
const sceneGeometryOut = z.object({
  utc: z.string(),
  jd_ut: z.number(),
  lat: z.number(),
  lon: z.number(),
  elevation_m: z.number(),
  sun: z.object({
    azimuth_deg: z.number(),
    compass16: z.string(),
    altitude_true_deg: z.number(),
    altitude_apparent_deg: z.number(),
    airmass: z.number(),
    extinction_mag: z.number(),
    twilight_stage: z.enum(["day", "civil", "nautical", "astronomical", "night"]),
    is_day: z.boolean(),
    trend: z.enum(["rising", "culminating", "setting", "nadir"]),
    rate_alt_deg_per_min: z.number(),
    rate_az_deg_per_min: z.number(),
    angular_diameter_deg: z.number(),
  }),
  shadow: z.object({
    cast: z.boolean(),
    self_shadowed: z.boolean(),
    bearing_deg: z.number().nullable(),
    compass16: z.string().nullable(),
    length_ratio: z.number().nullable(),
    horizontal_length_ratio: z.number().nullable(),
    rate_bearing_deg_per_min: z.number().nullable(),
    rate_length_ratio_per_min: z.number().nullable(),
    penumbra_deg: z.number().nullable(),
    slope_deg: z.number(),
    slope_azimuth_deg: z.number(),
  }),
  lighting: z.object({
    camera_aim_az_deg: z.number(),
    camera_aim_alt_deg: z.number(),
    sun_relative_az_deg: z.number(),
    shadow_screen_az_deg: z.number().nullable(),
    sun_camera_angle_deg: z.number(),
    glare_risk: z.enum(["direct", "high", "moderate", "none"]),
  }).nullable(),
  moon: z.object({
    visible: z.boolean(),
    azimuth_deg: z.number(),
    compass16: z.string(),
    altitude_true_deg: z.number(),
    altitude_apparent_deg: z.number(),
    illum: z.number(),
    phase_name: z.string(),
    waxing: z.boolean(),
    elongation_deg: z.number(),
    magnitude: z.number(),
    bright_limb_zenith_deg: z.number().nullable(),
    bright_limb_clock: z.string().nullable(),
    shadow_cast: z.boolean(),
    shadow_bearing_deg: z.number().nullable(),
    shadow_length_ratio: z.number().nullable(),
  }),
  visible_planets: z.array(z.object({
    id: z.string(),
    azimuth_deg: z.number(),
    compass16: z.string(),
    altitude_apparent_deg: z.number(),
    magnitude: z.number(),
    naked_eye: z.boolean(),
  })),
  diurnal: z.object({
    sunrise_utc: z.string().nullable(),
    solar_noon_utc: z.string().nullable(),
    sunset_utc: z.string().nullable(),
    minutes_to_next_twilight: z.number().nullable(),
    next_transition_kind: z.enum(["sunrise", "sunset", "civil_dawn", "civil_dusk"]).nullable(),
    planetary_hour: z.object({
      n: z.number().int().min(1).max(24),
      kind: z.enum(["day", "night"]),
      ruler: z.string(),
      day_ruler: z.string(),
      start_utc: z.string(),
      end_utc: z.string(),
    }).nullable(),
  }),
  chronosense: z.object({
    moon_lon_deg: z.number(),
    asc_deg: z.number(),
    night_crossed: z.boolean(),
    deadline: z.object({
      minutes_remaining: z.number(),
      phase: z.enum(["applying", "exact", "separating"]),
    }).nullable(),
    line: z.string(),
  }),
});

export const verifyObservationOut = z.object({
  verdict: observationVerdictEnum,
  consistency_score: z.number().nullable(),
  checks: z.array(z.object({
    field: z.string(),
    status: checkStatusEnum,
    observed: z.union([z.number(), z.string(), z.boolean(), z.null()]),
    expected: z.union([z.number(), z.string(), z.boolean(), z.null()]),
    residual: z.number().nullable(),
    tolerance: z.number().nullable(),
    normalized_residual: z.number().nullable(),
    note: z.string().nullable(),
  })),
  scene: sceneGeometryOut,
  diagnostics: z.object({
    time_shift: z.object({
      utc: z.string(),
      offset_minutes: z.number(),
      nearest_whole_hour_offset: z.number(),
      fit_score: z.number(),
      verdict: observationVerdictEnum,
    }),
    hemisphere_flip: z.object({
      lat: z.number(),
      lon: z.number(),
      fit_score: z.number(),
      verdict: observationVerdictEnum,
    }),
    date_shift: z.object({
      utc: z.string(),
      offset_days: z.number(),
      fit_score: z.number(),
      verdict: observationVerdictEnum,
    }).nullable(),
    summary: z.string(),
  }).nullable(),
});

export const chronolocateOut = z.object({
  place: z.object({
    lat: z.number(),
    lon: z.number(),
    elevation_m: z.number(),
    slope_deg: z.number(),
    slope_azimuth_deg: z.number(),
  }),
  start_utc: z.string(),
  end_utc: z.string(),
  days_scanned: z.number().int(),
  days_pruned: z.number().int(),
  truncated: z.boolean(),
  windows: z.array(z.object({
    start_utc: z.string(),
    end_utc: z.string(),
    best_utc: z.string(),
    duration_minutes: z.number(),
    fit_score: z.number(),
    max_normalized_residual: z.number(),
  })),
});

export const geolocateOut = z.object({
  utc: z.string(),
  jd_ut: z.number(),
  method: z.enum(["analytical", "grid"]),
  subsolar: z.object({ lat: z.number(), lon: z.number() }),
  sublunar: z.object({ lat: z.number(), lon: z.number() }),
  candidates: z.array(z.object({
    lat: z.number(),
    lon: z.number(),
    fit_score: z.number(),
    max_normalized_residual: z.number(),
    radius_km: z.number(),
    lat_range: z.tuple([z.number(), z.number()]),
    lon_range: z.tuple([z.number(), z.number()]),
    region_kind: z.enum(["point", "arc", "band"]),
  })),
});

function formatScene(s: SceneGeometry): z.infer<typeof sceneGeometryOut> {
  return {
    utc: isoFromJd(s.jdUt),
    jd_ut: r5Safe(s.jdUt),
    lat: s.lat,
    lon: s.lonEast,
    elevation_m: s.elevationM,
    sun: {
      azimuth_deg: r2Safe(s.sun.azimuthDeg),
      compass16: s.sun.compass16,
      altitude_true_deg: r2Safe(s.sun.altitudeTrueDeg),
      altitude_apparent_deg: r2Safe(s.sun.altitudeApparentDeg),
      airmass: r3Safe(s.sun.airmass),
      extinction_mag: r3Safe(s.sun.extinctionMag),
      twilight_stage: s.sun.twilightStage,
      is_day: s.sun.isDay,
      trend: s.sun.trend,
      rate_alt_deg_per_min: r4Safe(s.sun.rateAltDegPerMin),
      rate_az_deg_per_min: r4Safe(s.sun.rateAzDegPerMin),
      angular_diameter_deg: r3Safe(s.sun.angularDiameterDeg),
    },
    shadow: {
      cast: s.shadow.cast,
      self_shadowed: s.shadow.selfShadowed,
      bearing_deg: s.shadow.bearingDeg === null ? null : r2Safe(s.shadow.bearingDeg),
      compass16: s.shadow.compass16,
      length_ratio: s.shadow.lengthRatio === null ? null : r3Safe(s.shadow.lengthRatio),
      horizontal_length_ratio: s.shadow.horizontalLengthRatio === null ? null : r3Safe(s.shadow.horizontalLengthRatio),
      rate_bearing_deg_per_min: s.shadow.rateBearingDegPerMin === null ? null : r4Safe(s.shadow.rateBearingDegPerMin),
      rate_length_ratio_per_min: s.shadow.rateLengthRatioPerMin === null ? null : r4Safe(s.shadow.rateLengthRatioPerMin),
      penumbra_deg: s.shadow.penumbraDeg === null ? null : r3Safe(s.shadow.penumbraDeg),
      slope_deg: s.shadow.slopeDeg,
      slope_azimuth_deg: s.shadow.slopeAzimuthDeg,
    },
    lighting: s.lighting === null ? null : {
      camera_aim_az_deg: r2Safe(s.lighting.cameraAimAzDeg),
      camera_aim_alt_deg: r2Safe(s.lighting.cameraAimAltDeg),
      sun_relative_az_deg: r2Safe(s.lighting.sunRelativeAzDeg),
      shadow_screen_az_deg: s.lighting.shadowScreenAzDeg === null ? null : r2Safe(s.lighting.shadowScreenAzDeg),
      sun_camera_angle_deg: r2Safe(s.lighting.sunCameraAngleDeg),
      glare_risk: s.lighting.glareRisk,
    },
    moon: {
      visible: s.moon.visible,
      azimuth_deg: r2Safe(s.moon.azimuthDeg),
      compass16: s.moon.compass16,
      altitude_true_deg: r2Safe(s.moon.altitudeTrueDeg),
      altitude_apparent_deg: r2Safe(s.moon.altitudeApparentDeg),
      illum: r4Safe(s.moon.illum),
      phase_name: s.moon.phaseName,
      waxing: s.moon.waxing,
      elongation_deg: r2Safe(s.moon.elongationDeg),
      magnitude: r2Safe(s.moon.magnitude),
      bright_limb_zenith_deg: s.moon.brightLimbZenithDeg === null ? null : r2Safe(s.moon.brightLimbZenithDeg),
      bright_limb_clock: s.moon.brightLimbClock,
      shadow_cast: s.moon.shadowCast,
      shadow_bearing_deg: s.moon.shadowBearingDeg === null ? null : r2Safe(s.moon.shadowBearingDeg),
      shadow_length_ratio: s.moon.shadowLengthRatio === null ? null : r3Safe(s.moon.shadowLengthRatio),
    },
    visible_planets: s.visiblePlanets.map((p) => ({
      id: p.id,
      azimuth_deg: r2Safe(p.azimuthDeg),
      compass16: p.compass16,
      altitude_apparent_deg: r2Safe(p.altitudeApparentDeg),
      magnitude: r2Safe(p.magnitude),
      naked_eye: p.nakedEye,
    })),
    diurnal: {
      sunrise_utc: s.diurnal.sunriseJd === null ? null : isoFromJd(s.diurnal.sunriseJd),
      solar_noon_utc: s.diurnal.solarNoonJd === null ? null : isoFromJd(s.diurnal.solarNoonJd),
      sunset_utc: s.diurnal.sunsetJd === null ? null : isoFromJd(s.diurnal.sunsetJd),
      minutes_to_next_twilight: s.diurnal.minutesToNextTwilight === null ? null : r2Safe(s.diurnal.minutesToNextTwilight),
      next_transition_kind: s.diurnal.nextTransitionKind,
      planetary_hour: s.diurnal.planetaryHour === null ? null : {
        n: s.diurnal.planetaryHour.hour,
        kind: s.diurnal.planetaryHour.kind,
        ruler: s.diurnal.planetaryHour.ruler,
        day_ruler: s.diurnal.planetaryHour.dayRuler,
        start_utc: isoFromJd(s.diurnal.planetaryHour.start),
        end_utc: isoFromJd(s.diurnal.planetaryHour.end),
      },
    },
    chronosense: {
      moon_lon_deg: r2Safe(s.chronosense.moonLonDeg),
      asc_deg: r2Safe(s.chronosense.ascDeg),
      night_crossed: s.chronosense.nightCrossed,
      deadline: s.chronosense.deadline === null ? null : {
        minutes_remaining: r2Safe(s.chronosense.deadline.minutesRemaining),
        phase: s.chronosense.deadline.phase,
      },
      line: s.chronosense.line,
    },
  };
}

function formatVerification(res: ObservationVerification): z.infer<typeof verifyObservationOut> {
  return {
    verdict: res.verdict,
    consistency_score: res.consistencyScore === null ? null : r4Safe(res.consistencyScore),
    checks: res.checks.map((ch) => ({
      field: checkFieldToSnake(ch.field),
      status: ch.status,
      observed: typeof ch.observed === "number" ? r4Safe(ch.observed) : ch.observed,
      expected: typeof ch.expected === "number" ? r4Safe(ch.expected) : ch.expected,
      residual: ch.residual === null ? null : r4Safe(ch.residual),
      tolerance: ch.tolerance === null ? null : r4Safe(ch.tolerance),
      normalized_residual: ch.normalizedResidual === null ? null : r4Safe(ch.normalizedResidual),
      note: ch.note,
    })),
    scene: formatScene(res.scene),
    diagnostics: res.diagnostics === null ? null : {
      time_shift: {
        utc: isoFromJd(res.diagnostics.timeShift.jdUt),
        offset_minutes: r2Safe(res.diagnostics.timeShift.offsetMinutes),
        nearest_whole_hour_offset: res.diagnostics.timeShift.nearestWholeHourOffset,
        fit_score: r4Safe(res.diagnostics.timeShift.fitScore),
        verdict: res.diagnostics.timeShift.verdict,
      },
      hemisphere_flip: {
        lat: r4Safe(res.diagnostics.hemisphereFlip.lat),
        lon: r4Safe(res.diagnostics.hemisphereFlip.lonEast),
        fit_score: r4Safe(res.diagnostics.hemisphereFlip.fitScore),
        verdict: res.diagnostics.hemisphereFlip.verdict,
      },
      date_shift: res.diagnostics.dateShift === null ? null : {
        utc: isoFromJd(res.diagnostics.dateShift.jdUt),
        offset_days: res.diagnostics.dateShift.offsetDays,
        fit_score: r4Safe(res.diagnostics.dateShift.fitScore),
        verdict: res.diagnostics.dateShift.verdict,
      },
      summary: res.diagnostics.summary,
    },
  };
}

function formatChronolocate(res: ChronolocateResult): z.infer<typeof chronolocateOut> {
  return {
    place: {
      lat: res.place.lat,
      lon: res.place.lonEast,
      elevation_m: res.place.elevationM,
      slope_deg: res.place.slopeDeg,
      slope_azimuth_deg: res.place.slopeAzimuthDeg,
    },
    start_utc: isoFromJd(res.jdStart),
    end_utc: isoFromJd(res.jdEnd),
    days_scanned: res.daysScanned,
    days_pruned: res.daysPruned,
    truncated: res.truncated,
    windows: res.windows.map((w) => ({
      start_utc: isoFromJd(w.jdStart),
      end_utc: isoFromJd(w.jdEnd),
      best_utc: isoFromJd(w.bestJd),
      duration_minutes: r2Safe(w.durationMinutes),
      fit_score: r4Safe(w.fitScore),
      max_normalized_residual: r4Safe(w.maxNormalizedResidual),
    })),
  };
}

function formatGeolocate(res: GeolocateResult): z.infer<typeof geolocateOut> {
  return {
    utc: isoFromJd(res.jdUt),
    jd_ut: r5Safe(res.jdUt),
    method: res.method,
    subsolar: { lat: r4Safe(res.subsolar.lat), lon: r4Safe(res.subsolar.lon) },
    sublunar: { lat: r4Safe(res.sublunar.lat), lon: r4Safe(res.sublunar.lon) },
    candidates: res.candidates.map((c) => ({
      lat: r4Safe(c.lat),
      lon: r4Safe(c.lon),
      fit_score: r4Safe(c.fitScore),
      max_normalized_residual: r4Safe(c.maxNormalizedResidual),
      radius_km: r2Safe(c.radiusKm),
      lat_range: [r4Safe(c.latRange[0]), r4Safe(c.latRange[1])],
      lon_range: [r4Safe(c.lonRange[0]), r4Safe(c.lonRange[1])],
      region_kind: c.regionKind,
    })),
  };
}

// ------------------------------------------------ chronosense middleware I/O
const r6Safe = (x: number) => rN(x, 1000000);

const chronosenseTwilightEnum = z.enum([
  "daylight", "civil", "nautical", "astronomical", "night",
]);
const chronosenseSunTrendEnum = z.enum(["rising", "culminating", "setting"]);
const chronosenseDaySlotSchema = z.union([
  z.number().int().min(1).max(12),
  z.enum(["polar_day", "polar_night"]),
]);
const chronosenseDeadlineStateEnum = z.enum(["none", "applying", "due", "overdue"]);
const wavefrontQuadrantEnum = z.enum(["initiate", "execute", "review", "consolidate"]);
const twilightTransitionEnum = z.enum(["sunrise", "sunset", "civil_dawn", "civil_dusk"]);
const chronosenseFactValueIn = z.union([z.number(), z.string(), z.boolean(), z.null()]);

export const chronosenseEnvelopeOut = z.object({
  clockId: z.string(),
  chartDigest: z.string(),
  genesisDigest: z.string().nullable(),
  turn: z.number().int().min(1),
  jdUt: z.number(),
  utcIso: z.string(),
  lat: z.number(),
  lonEast: z.number(),
  elevationM: z.number(),
  sunAltDeg: z.number(),
  sunTrend: chronosenseSunTrendEnum,
  twilight: chronosenseTwilightEnum,
  daySlot: chronosenseDaySlotSchema,
  isDay: z.boolean(),
  nightCrossed: z.boolean(),
  horizonEvent: twilightTransitionEnum.nullable(),
  horizonEtaMin: z.number().nullable(),
  deadlineLabel: z.string().nullable(),
  deadlineEtaMin: z.number().nullable(),
  deadlineState: chronosenseDeadlineStateEnum,
  moonLonDeg: z.number(),
  moonIllumPct: z.number(),
  moonWaxing: z.boolean(),
  dtPrevMin: z.number().nullable(),
  wavefrontQuadrant: wavefrontQuadrantEnum,
  header: z.string(),
});

export const chronosenseTickOut = z.object({
  envelope: chronosenseEnvelopeOut,
  header: z.string(),
  photoperiodVector: z.array(z.number()).length(10),
  phaseStratumKey: z.string(),
});

export const auditChronosenseCursorOut = z.object({
  ok: z.boolean(),
  driftFlags: z.array(z.string()),
  correctivePrompt: z.string().nullable(),
});

const chronosenseCursorIn = z.object({
  clockId: z.string().nullable().optional().describe("8-character hex clock id from [CAELUS-CHRONO clock=...]"),
  clock_id: z.string().nullable().optional().describe("Snake-case alias for clockId"),
  turn: z.number().int().nullable().optional().describe("Monotonic turn counter matching the authoritative header"),
  nightCrossedAck: z.boolean().nullable().optional().describe("Must be true whenever night_crossed=true in the envelope"),
  night_crossed_ack: z.boolean().nullable().optional().describe("Snake-case alias for nightCrossedAck"),
  deadlineEtaMin: z.number().nullable().optional().describe("Signed minutes remaining to active deadline, or null when no deadline is active"),
  deadline_eta_min: z.number().nullable().optional().describe("Snake-case alias for deadlineEtaMin"),
  citedFacts: z.record(z.string(), chronosenseFactValueIn).nullable().optional().describe("Optional map of cited envelope fact keys to claimed values"),
  cited_facts: z.record(z.string(), chronosenseFactValueIn).nullable().optional().describe("Snake-case alias for citedFacts"),
}).describe("Agent write-back cursor (accepts camelCase or snake_case keys)");

function formatChronosenseEnvelope(env: ChronosenseEnvelope): z.infer<typeof chronosenseEnvelopeOut> {
  return {
    clockId: env.clockId,
    chartDigest: env.chartDigest,
    genesisDigest: env.genesisDigest,
    turn: env.turn,
    jdUt: r6Safe(env.jdUt),
    utcIso: env.utcIso,
    lat: env.lat,
    lonEast: env.lonEast,
    elevationM: env.elevationM,
    sunAltDeg: r4Safe(env.sunAltDeg),
    sunTrend: env.sunTrend,
    twilight: env.twilight,
    daySlot: env.daySlot,
    isDay: env.isDay,
    nightCrossed: env.nightCrossed,
    horizonEvent: env.horizonEvent,
    horizonEtaMin: env.horizonEtaMin === null ? null : r4Safe(env.horizonEtaMin),
    deadlineLabel: env.deadlineLabel,
    deadlineEtaMin: env.deadlineEtaMin === null ? null : r4Safe(env.deadlineEtaMin),
    deadlineState: env.deadlineState,
    moonLonDeg: r4Safe(env.moonLonDeg),
    moonIllumPct: r4Safe(env.moonIllumPct),
    moonWaxing: env.moonWaxing,
    dtPrevMin: env.dtPrevMin === null ? null : r4Safe(env.dtPrevMin),
    wavefrontQuadrant: env.wavefrontQuadrant,
    header: env.header,
  };
}

function normalizeEnvelopeInput(raw: Record<string, unknown>): ChronosenseEnvelope {
  const pick = (camel: string, snake?: string) =>
    raw[camel] !== undefined ? raw[camel] : (snake !== undefined ? raw[snake] : undefined);
  const clockId = pick("clockId", "clock_id");
  const turn = pick("turn");
  const header = pick("header");
  if (typeof clockId !== "string" || typeof turn !== "number" || !Number.isInteger(turn) || turn < 1 || typeof header !== "string") {
    throw new Error("audit_chronosense_cursor: invalid envelope object (requires clockId, integer turn >= 1, and header)");
  }
  const deadlineState = (pick("deadlineState", "deadline_state") ?? "none") as ChronosenseEnvelope["deadlineState"];
  return {
    clockId,
    chartDigest: String(pick("chartDigest", "chart_digest") ?? clockId),
    genesisDigest: (pick("genesisDigest", "genesis_digest") as string | null | undefined) ?? null,
    turn,
    jdUt: Number(pick("jdUt", "jd_ut") ?? 0),
    utcIso: String(pick("utcIso", "utc_iso") ?? ""),
    lat: Number(pick("lat") ?? 0),
    lonEast: Number(pick("lonEast", "lon_east") ?? pick("lon") ?? 0),
    elevationM: Number(pick("elevationM", "elevation_m") ?? 0),
    sunAltDeg: Number(pick("sunAltDeg", "sun_alt_deg") ?? 0),
    sunTrend: (pick("sunTrend", "sun_trend") ?? "rising") as ChronosenseEnvelope["sunTrend"],
    twilight: (pick("twilight") ?? "daylight") as ChronosenseEnvelope["twilight"],
    daySlot: (pick("daySlot", "day_slot") ?? 1) as ChronosenseEnvelope["daySlot"],
    isDay: Boolean(pick("isDay", "is_day") ?? false),
    nightCrossed: Boolean(pick("nightCrossed", "night_crossed") ?? false),
    horizonEvent: (pick("horizonEvent", "horizon_event") as ChronosenseEnvelope["horizonEvent"] | undefined) ?? null,
    horizonEtaMin: (pick("horizonEtaMin", "horizon_eta_min") as number | null | undefined) ?? null,
    deadlineLabel: (pick("deadlineLabel", "deadline_label") as string | null | undefined) ?? null,
    deadlineEtaMin: (pick("deadlineEtaMin", "deadline_eta_min") as number | null | undefined) ?? null,
    deadlineState,
    moonLonDeg: Number(pick("moonLonDeg", "moon_lon_deg") ?? 0),
    moonIllumPct: Number(pick("moonIllumPct", "moon_illum_pct") ?? 0),
    moonWaxing: Boolean(pick("moonWaxing", "moon_waxing") ?? false),
    dtPrevMin: (pick("dtPrevMin", "dt_prev_min") as number | null | undefined) ?? null,
    wavefrontQuadrant: (pick("wavefrontQuadrant", "wavefront_quadrant") ?? "execute") as ChronosenseEnvelope["wavefrontQuadrant"],
    header,
  };
}

export const OUTPUT_SCHEMAS = {
  natal_chart: chartOut,
  current_sky: chartOut,
  sky_view: skyViewOut,
  sky_view_sequence: z.object({
    count: z.number(), stepMinutes: z.number(), durationMinutes: z.number(),
    rotationDegPerHour: z.number(), rotationDegPerStep: z.number(),
    pole: z.object({
      which: z.enum(["north", "south"]), altitudeDeg: z.number(),
      x: z.number().nullable(), y: z.number().nullable(), inFrame: z.boolean(),
    }),
    frames: z.array(z.object({
      utc: z.string(), twilight: z.string(),
      sunAltitudeDeg: z.number(), moonAltitudeDeg: z.number().nullable(),
      moonIllum: z.number().nullable(), moonBrightLimbClock: z.string().nullable(),
      milkyWayInFrame: z.boolean(),
    })),
  }),
  synthetic_validate: syntheticDiagnosisOut,
  synthetic_positions: syntheticPositionsOut,
  synthetic_sky_view: skyViewOut.extend({ impossible: z.boolean(), problems: z.array(z.string()) }),
  transits: transitsOut,
  synastry: synastryOut,
  find_aspect_dates: findAspectDatesOut,
  rectification_grid: rectificationGridOut,
  sky_events: skyEventsOut,
  planetary_hours: planetaryHoursOut,
  void_of_course: voidOfCourseOut,
  returns: returnsOut,
  progressions: progressionsOut,
  composite: compositeOut,
  dignities: dignitiesOut,
  lots: lotsOut,
  profections: profectionsOut,
  firdaria: firdariaOut,
  releasing: releasingOut,
  directions: directionsOut,
  nakshatras: nakshatrasOut,
  dasha: dashaOut,
  vargas: vargasOut,
  yogas: yogasOut,
  aspect_patterns: patternsOut,
  parans: paransOut,
  chart_signature: signatureOut,
  similar_skies: similarSkiesOut,
  search_aspects: searchAspectsOut,
  aspect_pattern_dates: aspectPatternDatesOut,
  similar_charts: similarChartsOut,
  similar_aspect_dates: similarAspectDatesOut,
  aspect_statistics: aspectStatisticsOut,
  electional_search: electionalOut,
  cosmic_weather: cosmicWeatherOut,
  date_sky: dateSkyOut,
  chart_stability: chartStabilityOut,
  heliacal: heliacalOut,
  verify_observation: verifyObservationOut,
  chronolocate: chronolocateOut,
  geolocate: geolocateOut,
  chronosense_tick: chronosenseTickOut,
  audit_chronosense_cursor: auditChronosenseCursorOut,
} as const;

// ---------------------------------------------------------------- server
export interface BuildServerOptions {
  // Everything a host would otherwise read from disk or the environment. The
  // Node entry (./server.ts) fills these from the filesystem; a hosted bundle
  // (a serverless function, a Cloudflare Worker) passes what it has bundled.
  /** Server version reported to clients; defaults to "0.0.0". */
  version?: string;
  /** Tables for the caelus://accuracy resource; both null when omitted. */
  accuracy?: Lazy<AccuracyTables>;
  /** City rows that resolve `named` places in chart_facts; without them a
   *  named place resolves to null and is reported as unresolved. */
  gazetteer?: Lazy<GazetteerRow[] | null>;
  /** Origin serving /embed/chart-widget.js for the in-host chart widget. */
  embedOrigin?: string;
}

export function buildServer(
  engine: Engine,
  opts: BuildServerOptions = {},
): McpServer {
  const version = opts.version ?? "0.0.0";
  const embedOrigin = opts.embedOrigin ?? DEFAULT_EMBED_ORIGIN;
  const gazetteerLookup = makeGazetteerLookup(opts.gazetteer);
  let accuracy: AccuracyTables | undefined;
  const accuracyPayload = (): AccuracyTables =>
    (accuracy ??= opts.accuracy === undefined ? { swiss: null, jpl: null } : resolveLazy(opts.accuracy));
  const server = new McpServer({ name: "caelus", version });

  server.registerTool("natal_chart", {
    description:
      "A person's birth chart. Requires their exact birth date+time and birthplace (all three: date, lat, lon). Use this — not current_sky — whenever the question is about someone's natal/birth chart. Returns 13 bodies (sun–pluto, chiron, nodes) with sign, house, retrograde, speed; ASC/MC; cusps; major aspects with orb, applying/separating phase, and strength (1=exact). Vs Swiss Ephemeris (1850–2150): Sun–Saturn ≤1″, Uranus ≤1.9″, Neptune ≤4.6″, Moon ≤2.5″, Pluto ≤3.4″ (Chebyshev pack), Chiron ≤1″, mean node ≤1″, true node ≤ 1′ vs SE's built-in ephemeris.",
    inputSchema: {
      ...birth, house_system: houseSys, zodiac: zodiacSchema,
      separation: separationSchema,
      output: outputSchema, grid: gridSchema, remainders: remaindersSchema,
    },
    _meta: CHART_TOOL_META,
  }, async ({ date, lat, lon, house_system, zodiac, separation, output, grid, remainders }) =>
    output === "canonical"
      ? text(canonicalChartPayload(engine, date, lat, lon, house_system, zodiac, separation, grid, remainders))
      : chartResult(chartPayload(engine, date, lat, lon, house_system, zodiac, separation)));

  server.registerTool("current_sky", {
    description:
      "The sky at a moment and place — not tied to any person. Use for \"what's the sky/transits right now\" or the chart of a non-birth event. Date defaults to now; lat/lon default to 0,0 (geocentric on the equator at the prime meridian), where houses and ASC/MC are nominal — pass a real location if houses matter. For a specific person's birth chart use natal_chart instead. Returns positions, houses, retrogrades, aspects.",
    inputSchema: {
      date: z.string().optional().describe("UTC ISO date-time (convert from local first); omit for now"),
      lat: latSchema.default(0).describe("Latitude, north positive; default 0 makes houses nominal"),
      lon: lonSchema.default(0).describe("Longitude, EAST positive (Americas are negative); default 0 makes houses nominal"),
      house_system: houseSys,
      zodiac: zodiacSchema,
      separation: separationSchema,
      output: outputSchema, grid: gridSchema, remainders: remaindersSchema,
    },
    _meta: CHART_TOOL_META,
  }, async ({ date, lat, lon, house_system, zodiac, separation, output, grid, remainders }) =>
    output === "canonical"
      ? text(canonicalChartPayload(engine, date ?? new Date().toISOString(), lat, lon, house_system, zodiac, separation, grid, remainders))
      : chartResult(chartPayload(engine, date ?? new Date().toISOString(), lat, lon, house_system, zodiac, separation)));

  server.registerTool("sky_view", {
    description:
      "Where the visible bodies land in a framed photo of the sky, for an image prompt. Give a place, a moment, an aim (compass direction and altitude), a lens, and an image size; get each in-frame body's pixel position, apparent size, brightness, the Moon's phase orientation, a sky-state summary (twilight, limiting magnitude, horizon row), the bright bodies just outside the frame, a ready-to-use prompt, and a machine-readable `renderPlan` (a body-free background-plate prompt plus the computed layers to composite locally, for a hybrid render pipeline). Caelus computes the geometry and photometry; it does NOT render the image. For \"at sunset\", first find the set time with sky_events, then pass it as date.",
    inputSchema: {
      date: z.string().optional().describe("UTC ISO date-time (convert from local first); omit for now"),
      lat: latSchema,
      lon: lonSchema,
      elevation_m: z.number().optional().describe("Eye height above ground in meters (e.g. 9 for a third-floor window)"),
      azimuth: z.union([z.number(), z.string()]).describe("Center compass direction: degrees from true north (east positive) or a 16-point name like \"W\" or \"WNW\""),
      altitude: z.number().min(-10).max(90).default(5).describe("Center altitude in degrees: 0 looks at the horizon, positive tilts up"),
      lens: z.enum(LENS_NAMES as [string, ...string[]]).default("normal").describe("Lens preset; sets field of view and projection (ultrawide is fisheye, the rest rectilinear)"),
      width: z.number().int().positive().default(1024).describe("Output image width in pixels"),
      height: z.number().int().positive().default(683).describe("Output image height in pixels"),
      bortle: z.number().int().min(1).max(9).optional().describe("Dark-sky class, 1 (pristine) to 9 (inner city). Sets the night naked-eye limit and drives background star density and Milky Way visibility. Omit for a suburban default"),
      deep_field: z.boolean().default(false).describe("Pin the complete deep naked-eye star field (thousands of stars at exact pixels) instead of the bright catalog. Larger response; great for control images"),
      overlays: z.array(z.enum(["ecliptic", "signs", "houses", "constellations"])).optional().describe("Reference-frame overlays to project (annotations, not photoreal): the ecliptic line, the zodiac signs, house cusps and angles, and constellation figures. Exact pixels returned in `overlays`"),
      include_stars: z.boolean().default(true).describe("Include bright catalog stars when a star catalog is loaded"),
      max_star_mag: z.number().optional().describe("Brightest-magnitude cutoff for stars (smaller is brighter); default 2.5, or the limiting magnitude when bortle is set"),
    },
  }, async ({ date, lat, lon, elevation_m, azimuth, altitude, lens, width, height, bortle, deep_field, overlays, include_stars, max_star_mag }) => {
    const jd = jdFromIso(date ?? new Date().toISOString());
    const ov = overlays && overlays.length
      ? Object.fromEntries(overlays.map((k) => [k, true]))
      : undefined;
    return text(skyView(engine, jd, {
      observer: { lat, lonEast: lon, ...(elevation_m !== undefined ? { altM: elevation_m } : {}) },
      aim: { azimuth, altitude },
      lens,
      image: { width, height },
    }, { bortle, deepField: deep_field, overlays: ov, includeStars: include_stars, maxStarMag: max_star_mag }));
  });

  server.registerTool("sky_view_sequence", {
    description:
      "A time sequence of sky frames for an animation: the same place, aim, and lens stepped through time. Returns a compact per-frame timeline (instant, twilight, Sun/Moon altitude, Moon phase + bright-limb, whether the Milky Way is in frame) plus the fixed celestial pole and the sky's sidereal rotation per frame. Each frame's full pixel-accurate spec comes from calling sky_view at that instant; this tool plans the timeline. Use for sunset-to-night transitions, star-trail planning, or Moon-phase progressions.",
    inputSchema: {
      date: z.string().optional().describe("First frame, UTC ISO date-time; omit for now"),
      lat: latSchema,
      lon: lonSchema,
      azimuth: z.union([z.number(), z.string()]).describe("Center direction: degrees from true north or a compass name like \"W\""),
      altitude: z.number().min(-10).max(90).default(20).describe("Center altitude in degrees"),
      lens: z.enum(LENS_NAMES as [string, ...string[]]).default("normal"),
      frames: z.number().int().min(2).max(60).describe("Number of frames (2-60)"),
      step_minutes: z.number().positive().describe("Minutes between frames"),
      bortle: z.number().int().min(1).max(9).optional().describe("Dark-sky class 1-9"),
      width: z.number().int().positive().default(1024),
      height: z.number().int().positive().default(683),
    },
  }, async ({ date, lat, lon, azimuth, altitude, lens, frames, step_minutes, bortle, width, height }) => {
    const startJdUt = jdFromIso(date ?? new Date().toISOString());
    const seq = skyViewSequence(engine, {
      observer: { lat, lonEast: lon }, aim: { azimuth, altitude }, lens, image: { width, height },
    }, { startJdUt, frames, stepMinutes: step_minutes }, { bortle, includeStars: false });
    return text({
      count: seq.count,
      stepMinutes: seq.stepMinutes,
      durationMinutes: seq.durationMinutes,
      rotationDegPerHour: seq.rotationDegPerHour,
      rotationDegPerStep: seq.rotationDegPerStep,
      pole: seq.frames[0].pole,
      frames: seq.frames.map((f) => {
        const moon = f.bodies.find((b) => b.id === "moon");
        return {
          utc: f.instant.utc,
          twilight: f.sky.twilight,
          sunAltitudeDeg: f.sky.sunAltitudeDeg,
          moonAltitudeDeg: f.sky.moonAltitudeDeg,
          moonIllum: f.sky.moonIllum,
          moonBrightLimbClock: moon?.brightLimbClock ?? null,
          milkyWayInFrame: f.milkyWay.inFrame,
        };
      }),
    });
  });

  server.registerTool("synthetic_validate", {
    description:
      "Check an authored synthetic celestial system for ill-defined inputs: duplicate body ids, non-positive periods, out-of-range eccentricity, or a dangling observer. Returns `impossible` and a list of problems — the same honesty pattern as compileForm.",
    inputSchema: { system: syntheticSystemIn },
  }, async ({ system }) => text(validateSyntheticSystem(system as SyntheticSystem)));

  server.registerTool("synthetic_positions", {
    description:
      "Positions of every body in an authored synthetic system at one instant. Three body modes: `placement` (fixed longitude), `periodic` (uniform motion), `kepler` (constant elements). With `observer` set on the system, positions are geocentric/apparent from that body (outer bodies can show retrograde). Pass `t_days` for abstract day units, or `date` (UT ISO) when body `epoch` values are Julian Days. Returns speed and retrograde per body.",
    inputSchema: {
      system: syntheticSystemIn,
      date: z.string().optional().describe("UT instant as ISO 8601; used as t when t_days is omitted"),
      t_days: z.number().optional().describe("Time in the same day units as each body's periodDays/epoch (abstract world frame)"),
    },
  }, async ({ system, date, t_days }) => {
    const sys = system as SyntheticSystem;
    const diag = validateSyntheticSystem(sys);
    const t = t_days ?? jdFromIso(date ?? new Date().toISOString());
    const eph = syntheticEphemeris(sys);
    const bodies: Record<string, {
      lonDeg: number; latDeg: number; r: number; speed: number; retrograde: boolean;
    }> = {};
    for (const b of sys.bodies) {
      const p = eph.position(b.id, t);
      bodies[b.id] = {
        lonDeg: p.lonDeg, latDeg: p.latDeg, r: p.r,
        speed: p.speed, retrograde: p.retrograde,
      };
    }
    return text({ ...diag, t, bodies });
  });

  server.registerTool("synthetic_sky_view", {
    description:
      "Sky View for a mix of real and synthetic bodies: register the authored system on an ephemeral engine, then frame the visible sky like sky_view. Synthetic bodies can carry render attributes (sizeDeg, magnitude, color) that flow into the pixel spec and prompt. Real Sun/Moon/planets stay for twilight and context unless omitted from `bodies`.",
    inputSchema: {
      system: syntheticSystemIn,
      date: z.string().optional().describe("UTC ISO date-time; omit for now"),
      lat: latSchema,
      lon: lonSchema,
      elevation_m: z.number().optional().describe("Eye height above ground in meters"),
      azimuth: z.union([z.number(), z.string()]).describe("Center direction: degrees from true north or a compass name"),
      altitude: z.number().min(-10).max(90).default(5).describe("Center altitude in degrees"),
      lens: z.enum(LENS_NAMES as [string, ...string[]]).default("normal"),
      width: z.number().int().positive().default(1024),
      height: z.number().int().positive().default(683),
      bortle: z.number().int().min(1).max(9).optional(),
      bodies: z.array(z.string()).optional().describe("Body ids to draw; defaults to Sun, Moon, planets, and every synthetic body"),
      include_stars: z.boolean().default(false).describe("Include catalog stars (usually off for fictional skies)"),
    },
  }, async ({
    system, date, lat, lon, elevation_m, azimuth, altitude, lens, width, height,
    bortle, bodies, include_stars,
  }) => {
    const sys = system as SyntheticSystem;
    const diag = validateSyntheticSystem(sys);
    const eph = forkEngine(engine);
    registerSyntheticSystem(eph, sys);
    const jd = jdFromIso(date ?? new Date().toISOString());
    const synIds = sys.bodies.map((b) => b.id);
    const defaultSet = new Set<string>(DEFAULT_SKY_BODIES);
    const bodyList = bodies ?? [...DEFAULT_SKY_BODIES, ...synIds.filter((id) => !defaultSet.has(id))];
    const view = skyView(eph, jd, {
      observer: { lat, lonEast: lon, ...(elevation_m !== undefined ? { altM: elevation_m } : {}) },
      aim: { azimuth, altitude },
      lens,
      image: { width, height },
    }, { bortle, bodies: bodyList, includeStars: include_stars, render: sys.render });
    return text({ ...diag, ...view });
  });

  server.registerTool("transits", {
    description:
      "Transiting planets vs natal chart: aspects within orb (applying/separating), natal house per transiting body. Optional `aspects` selects major (default), tier_a (adds semisextile/quincunx), tier_b (adds semisquare/quintile/sesquiquadrate/biquintile), or an explicit aspect list. Optional `include_node` uses engine transitAspects/transitHouses semantics (`true` includes one transiting lunar node without double-counting, `false` excludes transiting nodes; omit to preserve legacy all-BODIES output).",
    inputSchema: {
      ...birth,
      transit_date: z.string().optional().describe("UTC ISO date-time of transit moment (convert from local first); omit for now"),
      orb: z.number().min(0.5).max(10).default(3).describe("Max orb in degrees"),
      house_system: houseSys,
      zodiac: zodiacSchema,
      aspects: aspectSelectionSchema,
      include_node: z.boolean().optional().describe(
        "Use engine transitAspects/transitHouses node policy: true includes a single transiting lunar node (true_node, else mean_node); false excludes transiting lunar nodes; omit for legacy all-BODIES output",
      ),
    },
  }, async ({ date, lat, lon, transit_date, orb, house_system, zodiac, aspects, include_node }) => {
    const tIso = transit_date ?? new Date().toISOString();
    const jdT = jdFromIso(tIso);
    const aspectTable = resolveAspectTable(aspects);
    if (include_node !== undefined) {
      const natalChart = engine.chartAt(jdFromIso(date), lat, lon, {
        houseSystem: normalizeHouseSystem(house_system), zodiac,
      });
      const tHouses = transitHouses(natalChart, engine, jdT, { zodiac, includeNode: include_node });
      const transiting: Record<string, unknown> = {};
      for (const th of tHouses) {
        const tp = engine.position(th.body as Body, jdT, { zodiac });
        transiting[th.body] = {
          pos: fmt(th.lon),
          natal_house: th.house,
          ...(tp.retrograde ? { rx: true } : {}),
        };
      }
      const tHits = transitAspects(natalChart, engine, jdT, {
        maxOrb: orb,
        zodiac,
        ...(aspectTable ? { aspects: aspectTable } : {}),
        includeNode: include_node,
      });
      const hits = tHits.map((h) => ({
        t: h.transit,
        n: h.natal,
        aspect: h.aspect,
        orb: r2(h.orb),
        applying: h.phase === "applying",
      }));
      return text({ transit_utc: tIso, transiting, aspects_to_natal: hits });
    }
    const natal = chartPayload(engine, date, lat, lon, house_system, zodiac);
    const ASP: Array<[string, number]> = Object.entries(aspectTable ?? ASPECTS);
    const hits: Array<{ t: string; n: string; aspect: string; orb: number; applying: boolean }> = [];
    const cusps = natal.cusps as number[];
    const houseOf = (bl: number) => {
      for (let i = 0; i < 12; i++) {
        if (mod(bl - cusps[i], 360) < mod(cusps[(i + 1) % 12] - cusps[i], 360)) return i + 1;
      }
      return 12;
    };
    const transiting: Record<string, unknown> = {};
    for (const tb of BODIES) {
      const tp = engine.position(tb as Body, jdT, { zodiac });
      transiting[tb] = { pos: fmt(tp.lon), natal_house: houseOf(tp.lon), ...(tp.retrograde ? { rx: true } : {}) };
      for (const nb of BODIES) {
        const nBody = (natal.bodies as Record<string, { lon: number } | undefined>)[nb];
        if (!nBody) continue;
        const nLon = nBody.lon;
        const sep = Math.abs(mod(tp.lon - nLon + 180, 360) - 180);
        for (const [name, angle] of ASP) {
          const o = Math.abs(sep - angle);
          if (o <= orb) {
            const future = Math.abs(mod(tp.lon + tp.speed * 0.5 - nLon + 180, 360) - 180);
            const applying = Math.abs(future - angle) < o;
            hits.push({ t: tb, n: nb, aspect: name, orb: r2(o), applying });
          }
        }
      }
    }
    return text({ transit_utc: tIso, transiting, aspects_to_natal: hits });
  });

  server.registerTool("synastry", {
    description:
      "Compare two people's birth charts: inter-chart aspects with orbs, house overlays both ways, plus ranked citable fact atoms and a ready `brief` (synastry/composite ids for auditCitations). Each person needs date+lat+lon. House overlays always use Placidus (not configurable here). Optional `aspects` enables minor aspects (tier_a/tier_b/list) for synastry and composite facts; `include_node: true` adds lunar-node inter-aspects (true_node, else mean_node).",
    inputSchema: {
      a: z.object(birth).describe("Person A birth data (UTC date, lat, lon)"),
      b: z.object(birth).describe("Person B birth data (UTC date, lat, lon)"),
      orb: z.number().min(0.5).max(10).default(4).describe("Max orb in degrees"),
      zodiac: zodiacSchema,
      aspects: aspectSelectionSchema,
      include_node: z.boolean().default(false).describe("Include lunar-node synastry inter-aspects (true_node per chart, else mean_node)"),
    },
  }, async ({ a, b, orb, zodiac, aspects, include_node }) => {
    const jdA = jdFromIso(a.date);
    const jdB = jdFromIso(b.date);
    if (jdA === null || jdB === null) throw new Error("invalid birth date");
    const chartA = engine.chartAt(jdA, a.lat, a.lon, { houseSystem: "placidus", zodiac });
    const chartB = engine.chartAt(jdB, b.lat, b.lon, { houseSystem: "placidus", zodiac });
    const aspectTable = resolveAspectTable(aspects);
    const syn = enrichSynastryOptions(engine, chartA, chartB, { orb, zodiac });
    if (aspectTable !== undefined || include_node) {
      syn.synastry!.aspects = synastryAspects(chartA, chartB, orb, DEFAULT_ORBS, {
        ...(aspectTable ? { aspects: aspectTable } : {}),
        ...(include_node ? { includeNode: true } : {}),
      });
    }
    if (aspectTable !== undefined) {
      syn.compositeAspects = compositeAspects(
        engine, chartA.jdUt, chartB.jdUt, BODIES as unknown as BodyId[],
        { zodiac, aspects: aspectTable },
      );
    }
    const inter = syn.synastry!.aspects!.map((h) => ({ a: h.a, b: h.b, aspect: h.aspect, orb: r2(h.orb) }));
    const aInB = syn.synastry!.overlays!.aInB;
    const bInA = syn.synastry!.overlays!.bInA;
    const stars = engine.starConjunctions(chartA, { orb: 1 });
    const lots = engine.lots(chartA).filter((l) => l.lot === "fortune" || l.lot === "spirit");
    const ctx = interpretationContext(chartA, { stars, lots, ...syn });
    const brief = chartBrief(ctx, { limit: 24 });
    const ca = chartPayload(engine, a.date, a.lat, a.lon, "placidus", zodiac);
    const cb = chartPayload(engine, b.date, b.lat, b.lon, "placidus", zodiac);
    return text({
      a: ca, b: cb, inter_aspects: inter,
      a_planets_in_b_houses: aInB, b_planets_in_a_houses: bInA,
      total_facts: ctx.atoms.length, facts: brief.facts, brief: brief.prompt,
    });
  });

  server.registerTool("find_aspect_dates", {
    description:
      "Exact dates a transiting body makes an aspect, within a range: to a fixed longitude OR to another transiting body. Provide exactly one of target_lon / target_body. Includes retrograde re-hits. Body names are snake_case (mean_node, true_node).",
    inputSchema: {
      body: z.enum(BODIES as unknown as [string, ...string[]]).describe("Transiting body (snake_case, e.g. saturn, true_node)"),
      aspect: z.enum(["conjunction", "sextile", "square", "trine", "opposition"]),
      target_lon: z.number().min(0).max(360).optional().describe("Fixed natal longitude in degrees. Provide this OR target_body, not both."),
      target_body: z.enum(BODIES as unknown as [string, ...string[]]).optional().describe("Another transiting body. Provide this OR target_lon, not both."),
      start: z.string().describe("UTC ISO start date (convert from local first)"),
      end: z.string().describe("UTC ISO end date (convert from local first); range <= 50 years"),
      zodiac: zodiacSchema.describe("Zodiac for body and target_lon longitudes; tropical (default) or sidereal:<ayanamsa>"),
    },
  }, async ({ body, aspect, target_lon, target_body, start, end, zodiac }) => {
    const angle = { conjunction: 0, sextile: 60, square: 90, trine: 120, opposition: 180 }[aspect];
    const jd0 = jdFromIso(start);
    const jd1 = jdFromIso(end);
    if (jd1 - jd0 > 50 * 366) throw new Error("Range too large (max 50 years)");
    if (target_lon === undefined && target_body === undefined) {
      throw new Error("Provide target_lon or target_body");
    }
    // A non-axial aspect (sextile/square/trine) is exact at BOTH +angle and
    // -angle separation; conjunction/opposition have a single geometry.
    const offsets = angle === 0 || angle === 180 ? [angle] : [angle, -angle];
    const mkF = (off: number) => (jd: number) => {
      const tl = target_body !== undefined
        ? engine.longitude(target_body as Body, jd, { zodiac })
        : (target_lon as number);
      return mod(engine.longitude(body as Body, jd, { zodiac }) - tl - off + 180, 360) - 180;
    };
    const hitsJd: number[] = [];
    const step = 1.0;
    for (const off of offsets) {
      const f = mkF(off);
      let prev = f(jd0);
      for (let jd = jd0 + step; jd <= jd1 && hitsJd.length < 120; jd += step) {
        const cur = f(jd);
        if (prev * cur < 0 && Math.abs(cur - prev) < 180) {
          let a = jd - step;
          let bj = jd;
          for (let i = 0; i < 40; i++) {  // bisection to ~1 minute
            const m = (a + bj) / 2;
            if (f(a) * f(m) <= 0) bj = m; else a = m;
          }
          hitsJd.push((a + bj) / 2);
        }
        prev = cur;
      }
    }
    hitsJd.sort((x, y) => x - y);
    const hits = hitsJd.slice(0, 60).map(
      (t) => new Date((t - 2440587.5) * 86400000).toISOString().slice(0, 16) + "Z",
    );
    return text({ query: `${body} ${aspect} ${target_body ?? target_lon}`, hits });
  });

  server.registerTool("rectification_grid", {
    description:
      "Rectification sweep: ASC/MC at each step across a window of UTC hours on one date, with ASC sign-change times. Use when the birth time is unknown and you want candidate times. The sweep runs over window_start_hour..window_end_hour (UTC hours of the given date); the date's time portion is ignored.",
    inputSchema: {
      date: z.string().describe("Birth DATE (UTC) as ISO; only the calendar date is used, the time portion is ignored (the window_*_hour fields set the times swept)"),
      lat: latSchema, lon: lonSchema,
      window_start_hour: z.number().min(0).max(24).default(0).describe("First UTC hour of the date to sweep"),
      window_end_hour: z.number().min(0).max(24).default(24).describe("Last UTC hour of the date to sweep"),
      step_minutes: z.number().min(5).max(120).default(20).describe("Minutes between grid rows"),
    },
  }, async ({ date, lat, lon, window_start_hour, window_end_hour, step_minutes }) => {
    const d = new Date(date);
    const grid: Array<{ utc: string; asc: string; mc: string }> = [];
    const boundaries: string[] = [];
    let lastAscSign = -1;
    for (let m = window_start_hour * 60; m <= window_end_hour * 60; m += step_minutes) {
      const iso = new Date(Date.UTC(
        d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, m, 0,
      )).toISOString();
      const c = chartPayload(engine, iso, lat, lon, "whole_sign");
      const ascLon = (c.angles as { asc: number }).asc;
      const ascSign = Math.floor(ascLon / 30);
      if (lastAscSign >= 0 && ascSign !== lastAscSign) {
        boundaries.push(`Asc enters ${SIGNS[ascSign]} ~${iso.slice(11, 16)} UTC`);
      }
      lastAscSign = ascSign;
      grid.push({
        utc: iso.slice(11, 16),
        asc: (c.angles as { ascPos: string }).ascPos,
        mc: (c.angles as { mcPos: string }).mcPos,
      });
    }
    return text({ date: date.slice(0, 10), lat, lon, asc_sign_changes: boundaries, grid });
  });

  server.registerTool("sky_events", {
    description:
      "Sky events in a UTC date range: rise/set/meridian transits (need lat+lon+body), lunar phases (new/quarters/full), solar and lunar eclipses, stations (body turns retrograde/direct; needs body), zodiac degree crossings (needs body + target_lon). Solar eclipses report global circumstances (type, magnitude, gamma) plus the greatest-eclipse location and path width; add lat+lon to also get local circumstances (type seen, magnitude, obscuration, contact times C1-C4). Lunar eclipses report type and magnitude; add lat+lon to learn whether the Moon is above the horizon there. Times to the second vs Swiss Ephemeris (stations to ~1 min: ill-conditioned by nature). Range <= 370 days.",
    inputSchema: {
      start: z.string().describe("UTC ISO start date (convert from local first)"),
      end: z.string().describe("UTC ISO end date; range <= 370 days"),
      kinds: z.array(z.enum(["rise", "set", "mtransit", "itransit", "phase",
        "station", "crossing", "solar_eclipse", "lunar_eclipse"]))
        .min(1).describe("Event kinds to include"),
      body: z.enum(BODIES as unknown as [string, ...string[]]).optional()
        .describe("Required for rise/set/transit/station/crossing"),
      lat: latSchema.optional().describe("Required for rise/set/transit"),
      lon: lonSchema.optional().describe("Required for rise/set/transit"),
      target_lon: z.number().min(0).max(360).optional()
        .describe("Zodiac longitude for 'crossing', degrees"),
      zodiac: zodiacSchema.describe("Zodiac for 'crossing' longitudes"),
    },
  }, async ({ start, end, kinds, body, lat, lon, target_lon, zodiac }) => {
    const jd0 = jdFromIso(start);
    const jd1 = jdFromIso(end);
    if (jd1 - jd0 > 370) throw new Error("Range too large (max 370 days)");
    const iso = (jd: number) =>
      new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 19) + "Z";
    const events: Array<{
      t: string; kind: string; detail?: string;
      local?: { type: string; magnitude?: number; obscuration?: number;
        c1?: string; c2?: string; max?: string; c3?: string; c4?: string };
    }> = [];
    const riseKinds = kinds.filter((k) =>
      k === "rise" || k === "set" || k === "mtransit" || k === "itransit");
    if (riseKinds.length) {
      if (body === undefined || lat === undefined || lon === undefined) {
        throw new Error("rise/set/transit need body, lat, lon");
      }
      for (const k of riseKinds) {
        let t = jd0;
        while (t < jd1 && events.length < 200) {
          const hit = riseSet(engine, body as Body, t, lat, lon, k as RiseKind);
          if (hit === null || hit > jd1) break;
          events.push({ t: iso(hit), kind: k });
          t = hit + 1e-4;
        }
      }
    }
    if (kinds.includes("phase")) {
      for (const [t, name] of lunarPhases(engine, jd0, jd1)) {
        events.push({ t: iso(t), kind: "phase", detail: name });
      }
    }
    if (kinds.includes("station")) {
      if (body === undefined) throw new Error("station needs body");
      for (const [t, dir] of stations(engine, body as Body, jd0, jd1)) {
        events.push({ t: iso(t), kind: "station", detail: dir });
      }
    }
    if (kinds.includes("lunar_eclipse")) {
      for (const e of lunarEclipses(engine, jd0, jd1)) {
        let detail = `${e.type}, mag ${e.magUmbral > 0 ? e.magUmbral.toFixed(2) : e.magPenumbral.toFixed(2) + " penumbral"}`;
        // A lunar eclipse is simultaneous worldwide; with a place, say whether
        // the Moon is up to see it.
        if (lat !== undefined && lon !== undefined) {
          const ll = lunarEclipseLocal(engine, e.tMax, lat, lon);
          detail += ll.visible ? `, Moon ${ll.altitude.toFixed(0)}° up` : ", Moon below horizon";
        }
        events.push({ t: iso(e.tMax), kind: "lunar_eclipse", detail });
      }
    }
    if (kinds.includes("solar_eclipse")) {
      const fmtLat = (v: number) => `${Math.abs(v).toFixed(1)}°${v >= 0 ? "N" : "S"}`;
      const fmtLon = (v: number) => `${Math.abs(v).toFixed(1)}°${v >= 0 ? "E" : "W"}`;
      for (const e of solarEclipses(engine, jd0, jd1)) {
        const w = solarEclipseWhere(engine, e.tMax);
        let detail = `${e.type}, gamma ${e.gamma.toFixed(2)}`;
        if (w) {
          detail += `, greatest at ${fmtLat(w.lat)} ${fmtLon(w.lonEast)}`;
          const path = solarEclipseLimits(engine, e.tMax);
          if (path?.widthKm) detail += `, path ${path.widthKm.toFixed(0)} km wide`;
        }
        const ev: (typeof events)[number] = { t: iso(e.tMax), kind: "solar_eclipse", detail };
        // Local circumstances at the observer, when a place was given.
        if (lat !== undefined && lon !== undefined) {
          const loc = solarEclipseLocal(engine, e.tMax, lat, lon);
          ev.local = loc.type === "none"
            ? { type: "none" }
            : {
                type: loc.type,
                magnitude: Number(loc.magnitude.toFixed(3)),
                obscuration: Number(loc.obscuration.toFixed(3)),
                c1: loc.c1 ? iso(loc.c1) : undefined,
                c2: loc.c2 ? iso(loc.c2) : undefined,
                max: loc.maxTime ? iso(loc.maxTime) : undefined,
                c3: loc.c3 ? iso(loc.c3) : undefined,
                c4: loc.c4 ? iso(loc.c4) : undefined,
              };
        }
        events.push(ev);
      }
    }
    if (kinds.includes("crossing")) {
      if (body === undefined || target_lon === undefined) {
        throw new Error("crossing needs body and target_lon");
      }
      for (const t of crossings(engine, body as Body, target_lon, jd0, jd1, zodiac)) {
        events.push({ t: iso(t), kind: "crossing", detail: `${target_lon}°` });
      }
    }
    events.sort((a, b) => a.t.localeCompare(b.t));
    return text({ start, end, events });
  });

  server.registerTool("planetary_hours", {
    description:
      "Planetary hours for a moment and place: the unequal hour in effect (its ruler, day/night, hour number 1-24, start/end UTC), the ruler of the planetary day, and the full 24-hour ruler sequence. Hours split the day (sunrise to sunset) and night (sunset to next sunrise) into twelve each; the day ruler is the weekday ruler and the hours follow the Chaldean order. Needs lat+lon. Returns available:false above the polar circles when the Sun does not rise or set that day.",
    inputSchema: {
      date: z.string().optional().describe("UTC ISO date-time (convert from local first); omit for now"),
      lat: latSchema,
      lon: lonSchema,
    },
  }, async ({ date, lat, lon }) => {
    const isoStr = date ?? new Date().toISOString();
    const ph = planetaryHour(engine, jdFromIso(isoStr), lat, lon);
    if (ph === null) {
      return text({
        utc: isoStr, available: false,
        reason: "Sun does not rise and set on this date at this latitude (polar day/night)",
      });
    }
    const base = CHALDEAN_ORDER.indexOf(ph.dayRuler);
    const rulerSequence = Array.from({ length: 24 },
      (_, i) => CHALDEAN_ORDER[(base + i) % 7]);
    return text({
      utc: isoStr,
      day_ruler: ph.dayRuler,
      hour: {
        n: ph.hour, kind: ph.kind, ruler: ph.ruler,
        start: isoFromJd(ph.start), end: isoFromJd(ph.end),
      },
      ruler_sequence: rulerSequence,
    });
  });

  server.registerTool("void_of_course", {
    description:
      "Void-of-course Moon at a moment: whether the Moon makes no further Ptolemaic aspect to a traditional planet (Sun..Saturn) before it leaves its current sign. Returns the Moon's sign, the UTC time it exits that sign, and the UTC time of its next perfecting aspect (null when none remains -- i.e. void). Tropical by default.",
    inputSchema: {
      date: z.string().optional().describe("UTC ISO date-time (convert from local first); omit for now"),
      zodiac: zodiacSchema,
    },
  }, async ({ date, zodiac }) => {
    const isoStr = date ?? new Date().toISOString();
    const voc = voidOfCourse(engine, jdFromIso(isoStr), zodiac);
    return text({
      utc: isoStr,
      moon_sign: voc.sign,
      is_void: voc.isVoid,
      sign_exit: isoFromJd(voc.signExit),
      next_aspect: voc.nextAspect === null ? null : isoFromJd(voc.nextAspect),
    });
  });

  server.registerTool("returns", {
    description:
      "Solar or lunar return: the instant(s) a body returns to its natal longitude within a window, plus the full return chart for the first one. The Sun returns about yearly (the solar-return chart for the year), the Moon about monthly. Return chart is cast for the return moment at return_lat/return_lon (defaults to the birthplace; pass the current/relocated place for a relocated return).",
    inputSchema: {
      ...birth,
      body: z.enum(["sun", "moon"]).describe("sun for the solar return, moon for the lunar return"),
      search_start: z.string().describe("UTC ISO start of the window to search for returns"),
      search_end: z.string().describe("UTC ISO end of the window; range <= 2 years"),
      return_lat: latSchema.optional().describe("Latitude for the return chart; defaults to the birth latitude"),
      return_lon: lonSchema.optional().describe("Longitude (EAST positive) for the return chart; defaults to the birth longitude"),
      house_system: houseSys,
      zodiac: zodiacSchema,
      output: outputSchema, grid: gridSchema, remainders: remaindersSchema,
    },
  }, async ({ date, lat, lon, body, search_start, search_end, return_lat, return_lon, house_system, zodiac, output, grid, remainders }) => {
    const natalJd = jdFromIso(date);
    const jd0 = jdFromIso(search_start);
    const jd1 = jdFromIso(search_end);
    if (jd1 - jd0 > 2 * 366) throw new Error("Search window too large (max 2 years)");
    const fn = body === "sun" ? solarReturn : lunarReturn;
    const instants = fn(engine, natalJd, jd0, jd1, zodiac);
    const rLat = return_lat ?? lat;
    const rLon = return_lon ?? lon;
    if (output === "canonical") {
      // Return instants as integer ms; the return chart in full canonical
      // form; digest over the whole body. A requested remainder set is
      // lifted OUTSIDE the digested body (its `for` binds to chart.digest),
      // so asking for remainders never changes the outer digest.
      const chartFull = instants.length
        ? canonicalChartPayload(engine, isoFromJd(instants[0]), rLat, rLon, house_system, zodiac, undefined, grid, remainders)
        : null;
      let chartRem;
      let chartBody = chartFull;
      if (chartFull && "remainders" in chartFull) {
        const { remainders: r, ...rest } = chartFull;
        chartRem = r;
        chartBody = rest;
      }
      const payload = {
        format: "caelus-canonical", version: 1,
        units: { time: "ms since J2000.0 (JD 2451545.0 UT)", place: "centidegree" },
        body,
        natalTimeMs: canonicalTimeMs(natalJd),
        returnLatCentideg: quantizeUnit(rLat, 100),
        returnLonCentideg: quantizeUnit(rLon, 100),
        returnsMs: instants.map(canonicalTimeMs),
        chart: chartBody,
      };
      return text({
        ...payload, digest: canonicalDigest(payload),
        ...(chartRem !== undefined ? { remainders: chartRem } : {}),
      });
    }
    const returnsIso = instants.map(isoFromJd);
    const chart = instants.length
      ? chartPayload(engine, isoFromJd(instants[0]), rLat, rLon, house_system, zodiac)
      : null;
    return text({ body, natal_utc: date, return_lat: rLat, return_lon: rLon, returns: returnsIso, chart });
  });

  server.registerTool("progressions", {
    description:
      "Secondary progressions (day-for-a-year) and solar-arc directions of a natal chart to a target date. Returns, per body, the secondary-progressed longitude and the solar-arc-directed longitude, plus the solar arc itself. Longitudes only (no houses), so no birthplace is needed.",
    inputSchema: {
      date: birth.date,
      target_date: z.string().describe("UTC ISO date to progress/direct to (convert from local first)"),
      zodiac: zodiacSchema,
    },
  }, async ({ date, target_date, zodiac }) => {
    const natalJd = jdFromIso(date);
    const targetJd = jdFromIso(target_date);
    const bodies: Record<string, unknown> = {};
    for (const b of BODIES) {
      const sec = progressedLongitude(engine, b as Body, natalJd, targetJd, undefined, zodiac);
      const dir = directedLongitude(engine, b as Body, natalJd, targetJd, undefined, zodiac);
      bodies[b] = { secondary: r2(sec), secondaryPos: fmt(sec), directed: r2(dir), directedPos: fmt(dir) };
    }
    return text({
      natal_utc: date,
      target_utc: target_date,
      progressed_jd_utc: isoFromJd(progressedJd(natalJd, targetJd)),
      solar_arc: r2(solarArc(engine, natalJd, targetJd, undefined, zodiac)),
      bodies,
    });
  });

  server.registerTool("composite", {
    description:
      "Relationship charts for two people: the midpoint composite (each body and angle is the shorter-arc midpoint of the two natal positions) and the Davison chart (a real chart cast for the midpoint in time and place). Each person needs date+lat+lon. Pass `include_aspects: true` or `aspects` (major/tier_a/tier_b/list) to also compute `composite_aspects` among the composite bodies.",
    inputSchema: {
      a: z.object(birth).describe("Person A birth data (UTC date, lat, lon)"),
      b: z.object(birth).describe("Person B birth data (UTC date, lat, lon)"),
      house_system: houseSys,
      zodiac: zodiacSchema,
      include_aspects: z.boolean().optional().describe("Include aspects among the midpoint composite bodies (`composite_aspects`); automatically enabled when `aspects` is provided"),
      aspects: aspectSelectionSchema,
    },
  }, async ({ a, b, house_system, zodiac, include_aspects, aspects }) => {
    const jdA = jdFromIso(a.date);
    const jdB = jdFromIso(b.date);
    const compBodies = compositeLongitudes(engine, jdA, jdB, BODIES as unknown as Body[], zodiac);
    const ca = chartPayload(engine, a.date, a.lat, a.lon, "placidus", zodiac);
    const cb = chartPayload(engine, b.date, b.lat, b.lon, "placidus", zodiac);
    const asc = midpointLon(ca.angles.asc, cb.angles.asc);
    const mc = midpointLon(ca.angles.mc, cb.angles.mc);
    const bodies: Record<string, unknown> = {};
    for (const body of BODIES) bodies[body] = { lon: r2(compBodies[body]), pos: fmt(compBodies[body]) };
    const [midJd, midLat, midLon] = davisonParams(jdA, jdB, a.lat, a.lon, b.lat, b.lon);
    const davison = chartPayload(engine, isoFromJd(midJd), midLat, midLon, house_system, zodiac);
    const wantAspects = include_aspects ?? (aspects !== undefined);
    const aspectTable = wantAspects ? resolveAspectTable(aspects) : undefined;
    const compAspects = wantAspects
      ? compositeAspects(
        engine, jdA, jdB, BODIES as unknown as BodyId[],
        { zodiac, ...(aspectTable ? { aspects: aspectTable } : {}) },
      )
      : undefined;
    return text({
      composite: {
        bodies,
        angles: { asc: r2(asc), ascPos: fmt(asc), mc: r2(mc), mcPos: fmt(mc) },
      },
      davison,
      ...(compAspects !== undefined ? { composite_aspects: compAspects } : {}),
    });
  });

  server.registerTool("dignities", {
    description:
      "Essential dignity and sect for the seven traditional planets at a moment and place. Per planet: its sign, any essential dignity (domicile/exaltation/detriment/fall), its weighted essential-dignity score (Lilly: rulership 5, exaltation 4, triplicity 3, term 2, face 1; detriment -5, fall -4) with a peregrine flag, its planetary sect (diurnal/nocturnal, null for Mercury), and whether it is in sect given a day or night chart. The chart is day when the Sun is above the horizon — so lat+lon are required.",
    inputSchema: { ...birth, zodiac: zodiacSchema },
  }, async ({ date, lat, lon, zodiac }) => {
    const jd = jdFromIso(date);
    const dayChart = isDayChart(engine, jd, lat, lon);
    const bodies: Record<string, unknown> = {};
    for (const b of TRADITIONAL) {
      const lonB = engine.longitude(b as Body, jd, { zodiac });
      // Weighted essential-dignity score (Lilly) for this planet at its place.
      const ds = dignityScore(b, lonB, dayChart ? "day" : "night");
      bodies[b] = {
        sign: SIGNS[Math.floor(lonB / 30)],
        dignity: dignityOf(engine, b as Body, jd, zodiac),
        score: ds.total,
        ...(ds.peregrine ? { peregrine: true } : {}),
        planetary_sect: planetarySect(b),
        in_sect: inSect(b, dayChart),
      };
    }
    return text({ utc: date, sect: dayChart ? "day" : "night", bodies });
  });

  server.registerTool("lots", {
    description:
      "The seven Hermetic lots (Arabic parts) — Fortune, Spirit, Eros, Necessity, Courage, Victory, Nemesis — cast from the Ascendant and reversing direction by sect (a chart is day when the Sun is above the horizon). Per lot: its longitude and zodiacal position. Lots are anchored to the Ascendant, so an exact time and lat+lon are required. Fortune and Spirit are mirror images about the Ascendant. Tropical by default.",
    inputSchema: { ...birth, zodiac: zodiacSchema },
  }, async ({ date, lat, lon, zodiac }) => {
    const jd = jdFromIso(date);
    const l = lots(engine, jd, lat, lon, zodiac);
    const out: Record<string, { lon: number; pos: string }> = {};
    for (const name of HERMETIC_LOTS) {
      out[name] = { lon: r2(l[name]), pos: fmt(l[name]) };
    }
    return text({ utc: date, sect: l.day ? "day" : "night", lots: out });
  });

  server.registerTool("profections", {
    description:
      "Annual and monthly profections (a Hellenistic time-lord technique) at a target date. The natal Ascendant advances one whole sign per year of life; the profected sign's traditional ruler is the lord of the year, the single most important time-lord for that year. Returns the age in years, the month within the profection year, and the annual and monthly profected sign (with its whole-sign house from the natal Ascendant and its lord). Needs the birth time and place for the Ascendant.",
    inputSchema: {
      ...birth,
      target_date: z.string().describe("UTC ISO date to profect to (convert from local first)"),
      zodiac: zodiacSchema,
    },
  }, async ({ date, lat, lon, target_date, zodiac }) => {
    const natalJd = jdFromIso(date);
    const targetJd = jdFromIso(target_date);
    const p = profectionAt(engine, natalJd, targetJd, lat, lon, zodiac);
    return text({
      natal_utc: date,
      target_utc: target_date,
      age_years: p.age_years,
      month: p.month,
      annual: p.annual,
      monthly: p.monthly,
    });
  });

  server.registerTool("firdaria", {
    description:
      "Firdaria (firdariyyat): the Persian/medieval planetary time-lord periods. Life divides into nine major periods totalling 75 years — the seven planets (a day chart starts with the Sun, a night chart with the Moon) then the North and South Nodes — each planetary period split into seven sub-periods. Returns the full timeline (each period and sub-period with UTC start/end) and, when target_date is given, the major and sub lord active then. Sect is taken from the birth chart, so lat+lon are required; pure time arithmetic, no zodiac.",
    inputSchema: {
      ...birth,
      target_date: z.string().optional().describe("UTC ISO date to look up the active period for; omit for the timeline only"),
    },
  }, async ({ date, lat, lon, target_date }) => {
    const natalJd = jdFromIso(date);
    const day = isDayChart(engine, natalJd, lat, lon);
    const periods = firdaria(day, natalJd).map((p) => ({
      lord: p.lord,
      years: p.years,
      start: isoFromJd(p.start),
      end: isoFromJd(p.end),
      sub: p.sub.map((s) => ({ lord: s.lord, start: isoFromJd(s.start), end: isoFromJd(s.end) })),
    }));
    const payload: {
      natal_utc: string;
      sect: "day" | "night";
      periods: typeof periods;
      active?: { target_utc: string; major: string | null; sub: string | null };
    } = { natal_utc: date, sect: day ? "day" : "night", periods };
    if (target_date !== undefined) {
      const a = firdariaActive(day, natalJd, jdFromIso(target_date));
      payload.active = { target_utc: target_date, major: a.major, sub: a.sub };
    }
    return text(payload);
  });

  server.registerTool("releasing", {
    description:
      "Zodiacal releasing (aphesis), the Hellenistic time-lord technique from Vettius Valens, released from a Lot (Spirit by default, or Fortune). From the Lot's sign, periods release sign by sign with planetary minor-year lengths on the 360-day-year convention; each level is a twelfth of the one above (L1..L4), and a loop back to the starting sign looses the bond, jumping once to the opposite sign (+6). Returns the timeline down to max_level over the horizon and, when target_date is given, the L1..L4 lords active then. Anchored to the natal Lot, so an exact time and lat+lon are required.",
    inputSchema: {
      ...birth,
      target_date: z.string().optional().describe("UTC ISO date to read the active L1..L4 periods for; omit for the timeline only"),
      lot: z.enum(["spirit", "fortune"]).optional().describe("the Lot to release from (default spirit)"),
      max_level: z.number().int().min(1).max(4).optional().describe("deepest sub-period level in the timeline, 1..4 (default 2)"),
      horizon_years: z.number().positive().optional().describe("timeline length in 360-day years from birth (default 100)"),
      zodiac: zodiacSchema,
    },
  }, async ({ date, lat, lon, target_date, lot = "spirit", max_level = 2, horizon_years = 100, zodiac }) => {
    const natalJd = jdFromIso(date);
    const asc = engine.chartAt(natalJd, lat, lon, { zodiac }).angles.asc;
    const day = isDayChart(engine, natalJd, lat, lon);
    const sun = engine.longitude("sun", natalJd, { zodiac });
    const moon = engine.longitude("moon", natalJd, { zodiac });
    const lotLon = (lot === "spirit" ? lotSpirit : lotFortune)(asc, sun, moon, day);
    const lotSign = mod(Math.floor(lotLon / 30), 12);
    const periods = zrRelease(lotSign, natalJd, max_level, horizon_years).map((p) => ({
      level: p.level,
      sign: p.sign,
      lord: p.lord,
      start: isoFromJd(p.start),
      end: isoFromJd(p.end),
      lb: p.lb,
    }));
    const payload: {
      natal_utc: string;
      lot: "spirit" | "fortune";
      lot_sign: string;
      sect: "day" | "night";
      periods: typeof periods;
      active?: { target_utc: string; l1: string | null; l2: string | null; l3: string | null; l4: string | null };
    } = { natal_utc: date, lot, lot_sign: SIGN_NAMES[lotSign], sect: day ? "day" : "night", periods };
    if (target_date !== undefined) {
      const a = zrActive(lotSign, natalJd, jdFromIso(target_date));
      payload.active = {
        target_utc: target_date,
        l1: a?.l1 ?? null,
        l2: a?.l2 ?? null,
        l3: a?.l3 ?? null,
        l4: a?.l4 ?? null,
      };
    }
    return text(payload);
  });

  server.registerTool("directions", {
    description:
      "Primary (mundane) directions of the seven traditional planets to the four angles (MC, IC, Ascendant, Descendant), and optionally between the planets themselves. The diurnal rotation carries a body to the angle (or a promissor to a significator); the arc of rotation, converted by a time key (Naibod 0.9856473°/yr by default, or Ptolemy 1°/yr), gives the age of the direction. Returns the directions within max_years, sorted by age, each with its arc, age in years, and UTC date. With include_mundane, also returns the planet-to-planet (promissor → significator) directions. Circumpolar bodies have no Ascendant/Descendant directions. Needs the birth time and place; equatorial, so zodiac is irrelevant.",
    inputSchema: {
      ...birth,
      key: z.enum(["naibod", "ptolemy"]).optional().describe("time key: naibod (0.9856473°/yr, default) or ptolemy (1°/yr)"),
      max_years: z.number().positive().optional().describe("only directions reached within this many years of life (default 90)"),
      include_mundane: z.boolean().optional().describe("also return inter-planetary (promissor → significator) directions (default false)"),
    },
  }, async ({ date, lat, lon, key = "naibod", max_years = 90, include_mundane = false }) => {
    const natalJd = jdFromIso(date);
    const dirs = primaryDirections(engine, natalJd, lat, lon, undefined, key, max_years);
    const payload: {
      natal_utc: string;
      key: string;
      directions: Array<{ body: string; angle: string; arc: number; years: number; date: string }>;
      mundane?: Array<{ promissor: string; significator: string; arc: number; years: number; date: string }>;
    } = {
      natal_utc: date,
      key,
      directions: dirs.map((d) => ({
        body: d.body,
        angle: d.angle,
        arc: r2(d.arc),
        years: r2(d.years),
        date: isoFromJd(d.jd),
      })),
    };
    if (include_mundane) {
      const mundane = mundaneDirections(engine, natalJd, lat, lon, undefined, key, max_years);
      payload.mundane = mundane.map((d) => ({
        promissor: d.promissor,
        significator: d.significator,
        arc: r2(d.arc),
        years: r2(d.years),
        date: isoFromJd(d.jd),
      }));
    }
    return text(payload);
  });

  server.registerTool("nakshatras", {
    description:
      "The nakshatra (one of the 27 lunar mansions of 13°20′) of each classical point on the sidereal zodiac: the seven traditional planets and the Ascendant (lagna). Per point: the nakshatra name, its pada (quarter, 1–4), the ruling planet (the Vimshottari lord), and degrees into the nakshatra. The Moon's nakshatra (janma nakshatra) anchors the Vimshottari dasha. Sidereal by definition; Lahiri ayanamsa by default. Needs the birth time and place for the Ascendant.",
    inputSchema: { ...birth, zodiac: siderealZodiac },
  }, async ({ date, lat, lon, zodiac }) => {
    const natalJd = jdFromIso(date);
    const chart = engine.chartAt(natalJd, lat, lon, { zodiac });
    const desc = (lonDeg: number) => {
      const n = nakshatra(lonDeg);
      return { nakshatra: n.name, pada: n.pada, lord: n.lord, deg: r2(n.pos) };
    };
    const points: Record<string, ReturnType<typeof desc>> = {};
    for (const b of TRADITIONAL) points[b] = desc(chart.bodies[b].lon);
    points.asc = desc(chart.angles.asc);
    return text({ natal_utc: date, zodiac, points });
  });

  server.registerTool("dasha", {
    description:
      "Vedic dasha periods — planetary time-lord cycles started from the Moon's birth nakshatra. system selects Vimshottari (120-year, the standard), Yogini (36-year, eight yoginis), or Ashtottari (108-year). Returns the period timeline (mahadasha → antardasha) with UTC start/end, the balance of the first period at birth, and — when target_date is given — the lords active then (Vimshottari also gives the pratyantardasha). Sidereal; Lahiri by default. Needs the birth time and place.",
    inputSchema: {
      ...birth,
      system: z.enum(["vimshottari", "yogini", "ashtottari"]).default("vimshottari")
        .describe("dasha system: vimshottari (120y), yogini (36y), or ashtottari (108y)"),
      target_date: z.string().optional().describe("UTC ISO date to read the active lords for; omit for the timeline only"),
      levels: z.number().int().min(1).max(2).optional().describe("deepest timeline level: 1 (maha) or 2 (maha+antar, default)"),
      zodiac: siderealZodiac,
    },
  }, async ({ date, lat, lon, system, target_date, levels = 2, zodiac }) => {
    const natalJd = jdFromIso(date);
    const moonLon = engine.longitude("moon", natalJd, { zodiac });
    const moonNak = nakshatra(moonLon).name;
    const targetJd = target_date !== undefined ? jdFromIso(target_date) : undefined;
    const isoSub = (s: { lord: string; start: number; end: number }) =>
      ({ lord: s.lord, start: isoFromJd(s.start), end: isoFromJd(s.end) });
    switch (system) {
      case "vimshottari": {
        const tl = vimshottariDashas(moonLon, natalJd, levels);
        const periods = tl.dashas.map((d) => ({
          lord: d.lord, start: isoFromJd(d.start), end: isoFromJd(d.end),
          ...(levels >= 2 ? { sub: d.sub.map(isoSub) } : {}),
        }));
        const payload: Record<string, unknown> = {
          natal_utc: date, system, moon_nakshatra: moonNak,
          start_lord: tl.start_lord, balance_years: r2(tl.balance_years), periods,
        };
        if (targetJd !== undefined) {
          const a = vimshottariAt(engine, natalJd, targetJd, zodiac);
          payload.active = { target_utc: target_date, maha: a.maha ?? null, antar: a.antar ?? null, pratyantar: a.pratyantar ?? null };
        }
        return text(payload);
      }
      case "yogini": {
        const tl = yoginiDashas(moonLon, natalJd, levels);
        const periods = tl.dashas.map((d) => ({
          yogini: d.yogini, lord: d.lord, start: isoFromJd(d.start), end: isoFromJd(d.end),
          ...(levels >= 2 ? { sub: d.sub.map((s) => ({ yogini: s.yogini, lord: s.lord, start: isoFromJd(s.start), end: isoFromJd(s.end) })) } : {}),
        }));
        const payload: Record<string, unknown> = {
          natal_utc: date, system, moon_nakshatra: moonNak,
          start_yogini: tl.start_yogini, balance_years: r2(tl.balance_years), periods,
        };
        if (targetJd !== undefined) {
          const a = yoginiAt(engine, natalJd, targetJd, zodiac);
          payload.active = { target_utc: target_date, maha: a.maha ?? null, antar: a.antar ?? null };
        }
        return text(payload);
      }
      case "ashtottari": {
        const tl = ashtottariDashas(moonLon, natalJd, levels);
        const periods = tl.dashas.map((d) => ({
          lord: d.lord, start: isoFromJd(d.start), end: isoFromJd(d.end),
          ...(levels >= 2 ? { sub: d.sub.map(isoSub) } : {}),
        }));
        const payload: Record<string, unknown> = {
          natal_utc: date, system, moon_nakshatra: moonNak,
          start_lord: tl.start_lord, balance_years: r2(tl.balance_years), periods,
        };
        if (targetJd !== undefined) {
          const a = ashtottariAt(engine, natalJd, targetJd, zodiac);
          payload.active = { target_utc: target_date, maha: a.maha ?? null, antar: a.antar ?? null };
        }
        return text(payload);
      }
      default: {
        const _exhaustive: never = system;
        throw new Error(`unknown dasha system: ${String(_exhaustive)}`);
      }
    }
  });

  server.registerTool("vargas", {
    description:
      "Parashari divisional charts (vargas): the sign of each of the seven planets and the Ascendant in the requested D-charts — D1 rasi, D2 hora, D3 drekkana, D9 navamsa, D10 dasamsa, D12 dwadasamsa, D30 trimsamsa. Per point in each chart: the divisional sign and the division number within the rasi. The navamsa (D9) is the most consulted after the rasi. Sidereal; Lahiri by default. Needs the birth time and place for the Ascendant.",
    inputSchema: {
      ...birth,
      divisions: z.array(z.number().int().refine((n) => (VARGA_DIVISIONS as readonly number[]).includes(n), "unsupported division"))
        .optional().describe(`subset of ${VARGA_DIVISIONS.join("/")} (default all)`),
      zodiac: siderealZodiac,
    },
  }, async ({ date, lat, lon, divisions, zodiac }) => {
    const natalJd = jdFromIso(date);
    const chart = engine.chartAt(natalJd, lat, lon, { zodiac });
    const ns = divisions && divisions.length ? divisions : (VARGA_DIVISIONS as readonly number[]);
    const lons: Record<string, number> = { asc: chart.angles.asc };
    for (const b of TRADITIONAL) lons[b] = chart.bodies[b].lon;
    const charts: Record<string, Record<string, { sign: string; sign_index: number; division: number }>> = {};
    for (const n of ns) {
      const c: Record<string, { sign: string; sign_index: number; division: number }> = {};
      for (const [name, lonDeg] of Object.entries(lons)) {
        const v = varga(lonDeg, n);
        c[name] = { sign: v.sign, sign_index: v.sign_index, division: v.division };
      }
      charts[`D${n}`] = c;
    }
    return text({ natal_utc: date, zodiac, charts });
  });

  server.registerTool("yogas", {
    description:
      "Vedic yogas (planetary combinations) on the sidereal rasi chart: the five Pancha Mahapurusha yogas (Ruchaka, Bhadra, Hamsa, Malavya, Shasha), Gajakesari, Budha-Aditya, and Chandra-Mangala; whether Kemadruma (the isolated-Moon yoga) is present; the raja yogas (a kendra lord associating with a trikona lord) and dhana (wealth) yogas, each as the lord pair and how they associate (conjunction, aspect, or exchange); and the chart's yogakarakas (a planet ruling both a kendra and a trikona). Sidereal; Lahiri by default. Needs the birth time and place.",
    inputSchema: { ...birth, zodiac: siderealZodiac },
  }, async ({ date, lat, lon, zodiac }) => {
    const natalJd = jdFromIso(date);
    const placement = yogasAt(engine, natalJd, lat, lon, zodiac);
    const kema = kemadrumaAt(engine, natalJd, lat, lon, false, false, zodiac);
    const { raja, yogakarakas } = rajaYogasAt(engine, natalJd, lat, lon, zodiac);
    const dhana = dhanaYogasAt(engine, natalJd, lat, lon, zodiac);
    return text({
      natal_utc: date, zodiac,
      yogas: placement,
      kemadruma: kema.present,
      raja_yogas: raja,
      dhana_yogas: dhana,
      yogakarakas,
    });
  });

  server.registerTool("aspect_patterns", {
    description:
      "Classical aspect configurations in a chart: T-squares, grand trines, grand crosses, yods, kites, mystic rectangles, and stelliums by sign and by house. Each is a structured object with the participating bodies and the worst defining-aspect orb; T-squares and yods also name the apex, stelliums their sign or house. Reported patterns are maximal — a grand cross hides the T-squares it contains, a kite its grand trine. Pure geometry (engine orbs plus a quincunx for yods), no interpretation. Needs date, lat, lon.",
    inputSchema: { ...birth, house_system: houseSys, zodiac: zodiacSchema },
  }, async ({ date, lat, lon, house_system, zodiac }) => {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${date}`);
    const c = engine.chart(
      d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
      d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), lat, lon,
      { houseSystem: normalizeHouseSystem(house_system), zodiac },
    );
    return text({
      utc: date, houses: c.houseSystem,
      ...(zodiac !== "tropical" ? { zodiac } : {}),
      patterns: detectPatterns(c),
    });
  });

  server.registerTool("parans", {
    description:
      "Parans (paranatellonta): co-angular bodies over the 24 hours from a date at a latitude — every pair of bodies simultaneously on one of the four angles (rising, culminating, setting, anti-culminating) within a stated tolerance. The relationship behind Brady's fixed-star parans, computed for the moving bodies; pure positional astronomy over the validated rise/set/transit times. Longitude-independent: latitude alone fixes the geometry, so only lat is needed. Date defaults to now.",
    inputSchema: {
      date: z.string().optional().describe("UTC ISO date-time; the 24-hour window starts here. Omit for now"),
      lat: latSchema,
      bodies: z.array(z.string()).optional().describe("Bodies to consider; default the seven classical planets"),
      tolerance_min: z.number().positive().max(120).default(30).describe("Paran window in minutes: the two angle crossings must fall within this gap"),
      output: outputSchema,
    },
  }, async ({ date, lat, bodies, tolerance_min, output }) => {
    const iso = date ?? new Date().toISOString();
    const jd = jdFromIso(iso);
    const hits = parans(engine, jd, lat, bodies, tolerance_min);
    if (output === "canonical") {
      // Derived-surface canonical form: instants as integer ms since J2000,
      // gaps as integer centi-minutes, inputs quantized; digest over the body.
      const body = {
        format: "caelus-canonical", version: 1,
        units: {
          time: "ms since J2000.0 (JD 2451545.0 UT)", gap: "centi-minute",
          lat: "centidegree",
        },
        timeMs: canonicalTimeMs(jd),
        latCentideg: quantizeUnit(lat, 100),
        toleranceCentiMin: quantizeUnit(tolerance_min, 100),
        parans: hits.map((p) => ({
          a: p.a, a_angle: p.a_angle, b: p.b, b_angle: p.b_angle,
          timeMs: canonicalTimeMs(p.jd),
          gapCentiMin: quantizeUnit(p.gap_min, 100),
        })),
      };
      return text({ ...body, digest: canonicalDigest(body) });
    }
    return text({
      utc: iso, lat, tolerance_min,
      parans: hits.map((p) => ({
        a: p.a, a_angle: p.a_angle, b: p.b, b_angle: p.b_angle,
        utc: isoFromJd(p.jd), gap_min: Math.round(p.gap_min * 100) / 100,
      })),
    });
  });

  server.registerTool("chart_signature", {
    description:
      "A chart's structural signature as plain counts: element, modality, angularity, quadrant, and hemisphere distributions over the bodies; the dominant element, modality, and most-occupied sign; and the classical chart ruler (the ruler of the Ascendant's sign). Counts only, no interpretation — a compact summary for emphasis and comparison. Needs date, lat, lon.",
    inputSchema: { ...birth, house_system: houseSys, zodiac: zodiacSchema },
  }, async ({ date, lat, lon, house_system, zodiac }) => {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${date}`);
    const c = engine.chart(
      d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
      d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), lat, lon,
      { houseSystem: normalizeHouseSystem(house_system), zodiac },
    );
    return text({
      utc: date, houses: c.houseSystem,
      ...(zodiac !== "tropical" ? { zodiac } : {}),
      signature: chartSignature(c),
    });
  });

  server.registerTool("chart_facts", {
    description:
      "A chart's validated facts as ranked, citable atoms for interpretation. Each fact has a stable id (e.g. \"aspect:moon~neptune:conjunction\"), the bodies it concerns, a salience score (luminaries, angular placements, the chart ruler, tight/hard aspects, configurations rank high), and a plain-language statement. Facts span placements, aspects, configurations, the structural signature, dispositors and receptions, a body's tight conjunction with a bright fixed star (e.g. \"star:jupiter:Sirius\"), and the Part of Fortune and Spirit (e.g. \"lot:fortune\"). Read the facts, write the interpretation in your own words, and cite the [id] each statement rests on — do not introduce facts not listed. Returns the ranked facts plus a ready-to-interpret `brief`.\n\nBy default a real birth chart: pass date+lat+lon. The chart's grounding is first-class via `realm` (what it is: observed/forecast/fictional/mythic/archetypal/…) and the time: an exact `date`, an uncertain `earliest`+`latest` range (the brief then frames it as provisional and trusts the Moon/angles/houses less), `constraints` for an archetypal chart with no time (synthesized via the compiler), or a full structured `when` (relative-to-another-event or a narrative calendar). A `when` of kind `relative` looks its `anchorId` up in `anchors` (a map of id → UTC instant supplied in the request). Omit lat+lon for a placeless chart (nominal houses).",
    inputSchema: {
      date: z.string().optional().describe("Exact UTC instant, ISO 8601 (e.g. 1990-06-10T14:30:00Z); convert local to UTC first"),
      earliest: z.string().optional().describe("Start of an uncertain-time range (UTC ISO); use with `latest` instead of `date`"),
      latest: z.string().optional().describe("End of an uncertain-time range (UTC ISO)"),
      when: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("instant"), utc: z.string() }),
        z.object({ kind: z.literal("range"), earliest: z.string(), latest: z.string() }),
        z.object({ kind: z.literal("relative"), relation: z.enum(["before", "after", "during"]), anchorId: z.string(), offset: z.string().optional() }),
        z.object({ kind: z.literal("narrative"), calendar: z.string().optional(), value: z.string(), sequence: z.number().optional() }),
        z.object({ kind: z.literal("symbolic"), rationale: z.string() }),
        z.object({ kind: z.literal("none"), reason: z.enum(["atemporal", "time_irrelevant", "intentionally_unset"]) }),
      ]).optional().describe("Full structured temporal anchor; overrides date/earliest/latest. Use for relative or narrative time."),
      anchors: z.record(z.string()).optional()
        .describe("Reference instants for a `relative` when: { anchorId: UTC ISO }"),
      calendars: z.record(z.record(z.string())).optional()
        .describe("Calendar lookups for a `narrative` when: { calendarName: { value: UTC ISO } }. "
          + "The caller owns the mapping (a regnal year, a story epoch, a game calendar) — "
          + "the engine resolves through it, never invents it"),
      lat: latSchema.optional(),
      lon: lonSchema.optional(),
      place: z.string().optional()
        .describe("Named place, e.g. \"Paris\" or \"Springfield, US\" — resolved to a city "
          + "centroid via the bundled gazetteer (GeoNames) when lat/lon are not given. "
          + "Resolution is approximate by construction and reported as such"),
      where: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("geo"), lat: latSchema, lonEast: lonSchema, altM: z.number().optional() }),
        z.object({ kind: z.literal("named"), placeId: z.string() }),
        z.object({ kind: z.literal("region"), lat: latSchema, lonEast: lonSchema, radiusKm: z.number().positive() }),
        z.object({ kind: z.literal("fictional"), value: z.string() }),
        z.object({ kind: z.literal("relative"), relation: z.enum(["near", "at"]), anchorId: z.string() }),
        z.object({ kind: z.literal("none"), reason: z.enum(["heliocentric", "atemporal", "intentionally_unset"]) }),
      ]).optional()
        .describe("Full structured spatial anchor; overrides lat/lon and place. `fictional` "
          + "carries the narrative value only — a fictional place never resolves to "
          + "coordinates (the chart reads on the planetary layer, houseless), by design"),
      realm: z.enum(["observed", "reported", "planned", "forecast", "fictional",
        "mythic", "counterfactual", "archetypal", "conceptual"]).default("observed")
        .describe("What the chart is; frames the interpretation (default observed)"),
      constraints: z.array(z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("aspect"), a: z.string(), b: z.string(), angle: z.number(), weight: z.number().optional() }),
        z.object({ kind: z.literal("sign"), body: z.string(), sign: z.number().int().min(0).max(11), weight: z.number().optional() }),
        z.object({ kind: z.literal("degree"), body: z.string(), degree: z.number(), weight: z.number().optional() }),
        z.object({ kind: z.literal("declination"), body: z.string(), degree: z.number().min(-90).max(90), weight: z.number().optional() }),
        z.object({ kind: z.literal("parallel"), a: z.string(), b: z.string(), contra: z.boolean().optional(), weight: z.number().optional() }),
        z.object({ kind: z.literal("separation3d"), a: z.string(), b: z.string(), angle: z.number().min(0).max(180), weight: z.number().optional() }),
      ])).optional().describe("Geometric constraints for an archetypal/conceptual chart with no time (compiler synthesis). "
        + "Longitude kinds (aspect/sign/degree) plus the latitude-aware kinds: declination "
        + "(via the fixed J2000 obliquity), parallel/contraparallel of declination, and "
        + "separation3d (true great-circle separation)"),
      house_system: houseSys, zodiac: zodiacSchema,
      target_date: z.string().optional()
        .describe("UTC ISO instant for transits, time-lords, returns, progressions, and solar arc vs this natal chart; omit for natal-only facts"),
      include_vedic: z.boolean().optional()
        .describe("With target_date: project nakshatra/varga/yoga (default true when zodiac is sidereal)"),
      include_solar_return: z.boolean().optional()
        .describe("With target_date: project active Solar Return chart (`returnChart` atoms for asc/sun/moon)"),
      solar_return_lat: latSchema.optional()
        .describe("Latitude for Solar Return chart (defaults to natal place)"),
      solar_return_lon: lonSchema.optional()
        .describe("Longitude (EAST positive) for Solar Return chart (defaults to natal place)"),
      include_lunar_return: z.boolean().optional()
        .describe("With target_date: project active Lunar Return chart (`returnChart` atoms for asc/moon)"),
      lunar_return_lat: latSchema.optional()
        .describe("Latitude for Lunar Return chart (defaults to natal place)"),
      lunar_return_lon: lonSchema.optional()
        .describe("Longitude (EAST positive) for Lunar Return chart (defaults to natal place)"),
      relocated_lat: latSchema.optional()
        .describe("Latitude for relocated natal chart & astrocartography lines (`locational` atoms); use with relocated_lon"),
      relocated_lon: lonSchema.optional()
        .describe("Longitude (EAST positive) for relocated natal chart & astrocartography lines (`locational` atoms); use with relocated_lat"),
      acg_max_orb: z.number().min(0.1).max(10).optional()
        .describe("Max ecliptic-longitude orb (degrees) for astrocartography planet-on-angle lines (default 2.5)"),
      include_progressions: z.boolean().optional()
        .describe("With target_date: project secondary-progressed Sun/Moon, lunation phase, and inner-planet aspects (`progression` atoms)"),
      prog_max_orb: z.number().min(0.1).max(10).optional()
        .describe("Max orb (degrees) for progressed-to-natal aspects (default 1.0)"),
      include_solar_arc: z.boolean().optional()
        .describe("With target_date: project solar-arc directed planets on natal angles and hard aspects to natal planets (`solarArc` atoms)"),
      solar_arc_max_orb: z.number().min(0.1).max(10).optional()
        .describe("Max orb (degrees) for solar-arc contacts (default 1.0)"),
      include_south_node: z.boolean().optional()
        .describe("Emit derived `placement:south_node` placement atom 180° opposite the lunar node"),
      include_lilith_aspects: z.boolean().optional()
        .describe("Load Black Moon Lilith (mean_lilith/true_lilith) and project natal Lilith aspects"),
      lilith_aspects: aspectSelectionSchema
        .describe("Aspect set for natal Black Moon Lilith aspects (implicitly enables include_lilith_aspects)"),
      aspects: aspectSelectionSchema,
      include_node_transits: z.boolean().optional()
        .describe("With target_date: include transiting lunar node (true_node, else mean_node) in transitAspects and transitHouses"),
      kinds: z.array(z.enum(FACT_KINDS)).min(1).optional()
        .describe("Optional filter restricting returned facts to these atom kinds"),
      limit: z.number().int().min(1).max(300).default(24)
        .describe("max facts to return, highest salience first (default 24)"),
    },
  }, async ({
    date, earliest, latest, when: whenInput, anchors, calendars,
    lat, lon, place, where: whereInput, realm, constraints,
    house_system, zodiac, target_date, include_vedic,
    include_solar_return, solar_return_lat, solar_return_lon,
    include_lunar_return, lunar_return_lat, lunar_return_lon,
    relocated_lat, relocated_lon, acg_max_orb,
    include_progressions, prog_max_orb,
    include_solar_arc, solar_arc_max_orb,
    include_south_node, include_lilith_aspects, lilith_aspects,
    aspects, include_node_transits, kinds, limit,
  }) => {
    if ((solar_return_lat === undefined) !== (solar_return_lon === undefined)) {
      throw new Error("chart_facts: give both solar_return_lat and solar_return_lon, or neither");
    }
    if ((lunar_return_lat === undefined) !== (lunar_return_lon === undefined)) {
      throw new Error("chart_facts: give both lunar_return_lat and lunar_return_lon, or neither");
    }
    if ((relocated_lat === undefined) !== (relocated_lon === undefined)) {
      throw new Error("chart_facts: give both relocated_lat and relocated_lon, or neither");
    }
    const wantSolarReturn = include_solar_return ?? (solar_return_lat !== undefined);
    const wantLunarReturn = include_lunar_return ?? (lunar_return_lat !== undefined);
    const wantProgressions = include_progressions === true;
    const wantSolarArc = include_solar_arc === true;
    const wantNodeTransits = include_node_transits === true;
    if (!target_date) {
      if (wantSolarReturn) throw new Error("chart_facts: include_solar_return requires target_date");
      if (wantLunarReturn) throw new Error("chart_facts: include_lunar_return requires target_date");
      if (wantProgressions) throw new Error("chart_facts: include_progressions requires target_date");
      if (wantSolarArc) throw new Error("chart_facts: include_solar_arc requires target_date");
      if (wantNodeTransits) throw new Error("chart_facts: include_node_transits requires target_date");
    }
    const when = whenInput
      ?? (date ? { kind: "instant" as const, utc: date }
        : earliest && latest ? { kind: "range" as const, earliest, latest }
        : constraints?.length ? { kind: "symbolic" as const, rationale: "synthesized from constraints" }
        : null);
    if (when === null) throw new Error("Provide date, earliest+latest, when, or constraints");
    const instants: Record<string, number> = {};
    for (const [id, utc] of Object.entries(anchors ?? {})) {
      const jd = isoToJd(utc);
      if (jd !== null) instants[id] = jd;
    }
    // Calendar maps arrive as data ({ value: iso }); the registry wants
    // resolver functions. An unmapped value resolves to null (reported by the
    // provenance layer, never invented).
    const calendarFns: Record<string, (value: string) => number | null> = {};
    for (const [name, map] of Object.entries(calendars ?? {})) {
      calendarFns[name] = (value: string) => {
        const iso = map[value];
        return iso === undefined ? null : isoToJd(iso);
      };
    }
    const where = whereInput
      ?? (lat !== undefined && lon !== undefined
        ? { kind: "geo" as const, lat, lonEast: lon }
        : place !== undefined
          ? { kind: "named" as const, placeId: place }
          : { kind: "none" as const, reason: "intentionally_unset" as const });
    const reqHs = normalizeHouseSystem(house_system);
    const aspectTable = resolveAspectTable(aspects);
    const wantLilith = include_lilith_aspects ?? (lilith_aspects !== undefined);
    const r = realize(engine, { realm, when, where, constraints },
      { instants, calendars: calendarFns, gazetteer: gazetteerLookup },
      {
        houseSystem: reqHs,
        zodiac,
        ...(wantLilith ? { bodies: ["mean_lilith", "true_lilith"] } : {}),
        ...(aspectTable ? { aspects: aspectTable, orbs: orbsForAspectTable(aspectTable) } : {}),
      });
    if (r.via === "ephemeris" && r.chart) {
      // Enrich the projection with the Part of Fortune and its companion lots,
      // and any tight conjunction to a bright fixed star (both ranked by
      // salience, so they surface only when prominent).
      const stars = engine.starConjunctions(r.chart, { orb: 1 });
      // The two primary lots; the five derived lots are niche, so they are left
      // out of the default brief to avoid crowding it.
      const lots = engine.lots(r.chart).filter((l) => l.lot === "fortune" || l.lot === "spirit");
      const ctxOpts: Parameters<typeof interpretationContext>[1] = {
        provenance: { realm, certainty: r.time.certainty }, stars, lots,
      };
      if (include_south_node) ctxOpts.includeSouthNode = true;
      if (aspectTable !== undefined) ctxOpts.nodeAspects = aspectTable;
      if (wantLilith) {
        ctxOpts.includeLilithAspects = true;
        const lilithTable = lilith_aspects !== undefined
          ? resolveAspectTable(lilith_aspects)
          : aspectTable;
        if (lilithTable !== undefined) ctxOpts.lilithAspects = lilithTable;
      }
      const natalJd = r.time.jd!;
      const baseLat = r.place.place?.lat ?? 0;
      const baseLon = r.place.place?.lonEast ?? 0;
      if (relocated_lat !== undefined && relocated_lon !== undefined) {
        ctxOpts.relocated = engine.chartAt(natalJd, relocated_lat, relocated_lon, {
          houseSystem: reqHs, zodiac,
        });
        if (acg_max_orb !== undefined) ctxOpts.acgMaxOrb = acg_max_orb;
      }
      let targetUtc: string | undefined;
      let solarReturnUtc: string | undefined;
      let lunarReturnUtc: string | undefined;
      let progressedJdUtc: string | undefined;
      let solarArcDeg: number | undefined;
      if (target_date) {
        const targetJd = isoToJd(target_date);
        if (targetJd === null) throw new Error("invalid target_date");
        targetUtc = target_date;
        if (r.place.place) {
          Object.assign(ctxOpts, enrichContextOptions(engine, r.chart, {
            jd: targetJd, lat: r.place.place.lat, lonEast: r.place.place.lonEast, zodiac,
          }, { vedic: include_vedic ?? zodiac.startsWith("sidereal") }));
        }
        if (r.place.place || wantNodeTransits || aspectTable !== undefined) {
          if (aspectTable !== undefined || wantNodeTransits) {
            ctxOpts.transits = transitAspects(r.chart, engine, targetJd, {
              maxOrb: 3,
              zodiac,
              ...(aspectTable ? { aspects: aspectTable } : {}),
              ...(wantNodeTransits ? { includeNode: true } : {}),
            });
          }
          if (wantNodeTransits) {
            ctxOpts.transitHouses = transitHouses(r.chart, engine, targetJd, {
              zodiac,
              includeNode: true,
            }).map(({ body, house }) => ({ body, house }));
          }
        }
        if (wantSolarReturn) {
          const srHits = solarReturn(engine, natalJd, targetJd - 368, targetJd + 0.001, zodiac);
          const srJd = srHits.filter((jd) => jd <= targetJd + 1e-4).at(-1) ?? srHits[0];
          if (srJd !== undefined) {
            const srLat = solar_return_lat ?? baseLat;
            const srLon = solar_return_lon ?? baseLon;
            ctxOpts.solarReturn = engine.chartAt(srJd, srLat, srLon, {
              houseSystem: reqHs, zodiac,
            });
            solarReturnUtc = isoFromJd(srJd);
          }
        }
        if (wantLunarReturn) {
          const lrHits = lunarReturn(engine, natalJd, targetJd - 29, targetJd + 0.001, zodiac);
          const lrJd = lrHits.filter((jd) => jd <= targetJd + 1e-4).at(-1) ?? lrHits[0];
          if (lrJd !== undefined) {
            const lrLat = lunar_return_lat ?? baseLat;
            const lrLon = lunar_return_lon ?? baseLon;
            ctxOpts.lunarReturn = engine.chartAt(lrJd, lrLat, lrLon, {
              houseSystem: reqHs, zodiac,
            });
            lunarReturnUtc = isoFromJd(lrJd);
          }
        }
        if (wantProgressions) {
          const pJd = progressedJd(natalJd, targetJd);
          ctxOpts.progressed = engine.chartAt(pJd, baseLat, baseLon, {
            houseSystem: reqHs, zodiac,
          });
          if (prog_max_orb !== undefined) ctxOpts.progMaxOrb = prog_max_orb;
          progressedJdUtc = isoFromJd(pJd);
        }
        if (wantSolarArc) {
          solarArcDeg = solarArc(engine, natalJd, targetJd, undefined, zodiac);
          ctxOpts.solarArcDeg = solarArcDeg;
          if (solar_arc_max_orb !== undefined) ctxOpts.solarArcMaxOrb = solar_arc_max_orb;
        }
      }
      const ctx = interpretationContext(r.chart, ctxOpts);
      const brief = chartBrief(ctx, {
        limit,
        ...(kinds?.length ? { kinds: kinds as FactKind[] } : {}),
      });
      const framing = realmFraming(realm, r.time.certainty);
      return text({
        realm, via: r.via, certainty: r.time.certainty,
        utc: isoFromJd(r.time.jd!), houses: r.chart.houseSystem,
        // How the place resolved (a gazetteer centroid is approximate; a
        // fictional or absent place resolves to none and nominal houses).
        ...(r.place.place
          ? {
            place: {
              lat: r.place.place.lat, lonEast: r.place.place.lonEast,
              certainty: r.place.certainty,
              ...(r.place.note ? { note: r.place.note } : {}),
            },
          }
          : {}),
        ...(r.time.earliest !== undefined ? { range: { earliest: isoFromJd(r.time.earliest), latest: isoFromJd(r.time.latest!) } } : {}),
        ...(zodiac !== "tropical" ? { zodiac } : {}),
        ...(framing ? { framing } : {}),
        ...(targetUtc ? { target_utc: targetUtc } : {}),
        ...(solarReturnUtc ? { solar_return_utc: solarReturnUtc } : {}),
        ...(lunarReturnUtc ? { lunar_return_utc: lunarReturnUtc } : {}),
        ...(progressedJdUtc ? { progressed_jd_utc: progressedJdUtc } : {}),
        ...(solarArcDeg !== undefined ? { solar_arc_deg: r2(solarArcDeg) } : {}),
        total_facts: ctx.atoms.length, facts: brief.facts, brief: brief.prompt,
      });
    }
    if (r.via === "compiler" && r.form) {
      // latitudes ships only when some body left the ecliptic (a latitude-
      // aware constraint was present), so longitude-only payloads -- and
      // their frozen goldens -- are unchanged.
      const lats = r.form.latitudes ?? {};
      const offEcliptic = Object.values(lats).some((v) => v !== 0);
      return text({
        realm, via: r.via, note: r.note,
        longitudes: r.form.longitudes,
        ...(offEcliptic ? { latitudes: lats } : {}),
        residual: r.form.residual, impossible: r.form.impossible,
      });
    }
    return text({ realm, via: r.via, note: r.note });
  });

  server.registerTool("counterfactual_chart", {
    description:
      "A birth chart, perturbed — a 'what if'. Give a base chart (date+lat+lon) and an edit: `shift_time` (e.g. '1h', '-30m', 'P1D') moves the instant (\"born an hour later\"), `move_lat`+`move_lon` recompute at another place, and/or `set_longitudes` moves bodies to new ecliptic degrees (\"Mars in the next sign\"). Returns the diff vs the original: bodies that changed sign or house, aspects gained or lost, and angles that changed sign. A time/place edit rotates the houses and angles while planets stay put; a longitude splice moves only those bodies and recomputes their aspects.",
    inputSchema: {
      ...birth,
      shift_time: z.string().optional().describe("Duration to shift the instant: '1h', '-30m', 'P1Y'"),
      move_lat: latSchema.optional().describe("Recompute at this latitude instead of the birth latitude"),
      move_lon: lonSchema.optional().describe("Recompute at this longitude instead of the birth longitude"),
      set_longitudes: z.record(z.number()).optional()
        .describe("Move bodies to these ecliptic longitudes in degrees, e.g. { \"mars\": 45 }"),
      house_system: houseSys, zodiac: zodiacSchema,
    },
  }, async ({ date, lat, lon, shift_time, move_lat, move_lon, set_longitudes, house_system, zodiac }) => {
    const cf = counterfactual(engine, {
      realm: "counterfactual", when: { kind: "instant", utc: date }, where: { kind: "geo", lat, lonEast: lon },
    }, {
      ...(shift_time !== undefined ? { shiftTime: shift_time } : {}),
      ...(move_lat !== undefined && move_lon !== undefined ? { place: { lat: move_lat, lonEast: move_lon } } : {}),
      ...(set_longitudes ? { setLongitudes: set_longitudes } : {}),
    }, {}, { houseSystem: normalizeHouseSystem(house_system), zodiac });
    return text({ note: cf.note, diff: cf.diff });
  });

  server.registerTool("similar_skies", {
    description:
      "Find when the sky most resembled a reference moment. Builds a feature vector for the reference date's planetary configuration and scans a window for the closest matches by cosine similarity (1.0 = identical configuration). Answers 'when did the sky last look like this?' for transit echoes and historical analogues. Returns the top matches with their similarity, highest first.",
    inputSchema: {
      reference_date: z.string().describe("UTC ISO date whose sky is the target to match"),
      start: z.string().describe("UTC ISO start of the search window"),
      end: z.string().describe("UTC ISO end of the search window"),
      step_days: z.number().positive().default(1).describe("sampling step in days (default 1)"),
      limit: z.number().int().positive().default(10).describe("max matches to return (default 10)"),
    },
  }, async ({ reference_date, start, end, step_days, limit }) => {
    const target = chartFeatures(engine, jdFromIso(reference_date));
    const matches = searchConfigurations(engine, target, {
      start: jdFromIso(start), end: jdFromIso(end), step: step_days, limit,
    });
    return text({
      reference_utc: reference_date,
      matches: matches.map((m) => ({ utc: isoFromJd(m.jd), similarity: Math.round(m.score * 1e4) / 1e4 })),
    });
  });

  server.registerTool("search_aspects", {
    description:
      "Find specific aspects, or patterns of several aspects, in one chart or a collection. Works on natal charts, natal + transit, and synastry pairs. One clause finds single aspects ({a:'transit.saturn', b:'natal.moon', aspect:'square'}); several clauses joined by variables find patterns, e.g. a transiting planet squaring both ends of a natal opposition. For dates when a pattern holds use aspect_pattern_dates; for named configurations in one chart use aspect_patterns.",
    inputSchema: {
      charts: chartListSchema, clauses: clausesSchema,
      orb: crossOrbSchema, bodies: aspectBodies, zodiac: zodiacSchema,
      limit: z.number().int().min(1).max(MAX_CHARTS).default(25).describe("Max charts to return, in input order; matched counts them all"),
      limit_per_chart: z.number().int().min(1).max(100).default(10).describe("Max matches per chart; 'more' marks a chart that has others"),
    },
  }, async ({ charts, clauses, orb, bodies, zodiac, limit, limit_per_chart }) => {
    const { kind, sets } = buildAspectSets(engine, charts, { bodies, orb, zodiac, scope: "all" });
    const query = clauses.map(toClause);
    // One budget for the whole call, shared across the charts.
    const steps = Math.floor(20_000_000 / sets.length);
    const results = sets.flatMap((s) => {
      const found = matchAspects(s, query, limit_per_chart + 1, steps);
      if (!found.length) return [];
      return [{
        id: s.id!,
        matches: found.slice(0, limit_per_chart).map((m) => ({
          ...(Object.keys(m.bindings).length ? { bindings: m.bindings } : {}),
          aspects: m.aspects.map(edgeOut),
        })),
        ...(found.length > limit_per_chart ? { more: true } : {}),
      }];
    });
    return text({ kind, searched: sets.length, matched: results.length, results: results.slice(0, limit) });
  });

  const natalInput = personSchema.optional()
    .describe("Birth data for transits to a natal chart (chart name 'natal'); omit to search the sky alone");
  const transitBodies = pointsSchema.optional()
    .describe("Transiting bodies, when they differ from bodies. Leave out the moon and nodes to search a longer range");

  server.registerTool("aspect_pattern_dates", {
    description:
      "Find when an aspect pattern holds, as UTC intervals: transits to a natal chart, aspects in the sky alone, or both joined by variables. Takes the same clauses as search_aspects, e.g. when is one planet conjunct a natal planet while another squares it. Ranges up to 3 years when the transiting moon or a node can take part, otherwise 30 years. For the exact moments of one aspect use find_aspect_dates.",
    inputSchema: {
      clauses: dateClausesSchema, natal: natalInput,
      start: z.string().describe("UTC ISO start of the range"),
      end: z.string().describe("UTC ISO end of the range"),
      orb: crossOrbSchema, bodies: aspectBodies, transit_bodies: transitBodies, zodiac: zodiacSchema,
      limit: z.number().int().min(1).max(200).default(50),
    },
  }, async ({ clauses, natal, start, end, orb, bodies, transit_bodies, zodiac, limit }) => {
    const [jd0, jd1] = dateRange(start, end);
    const sky = movingBodies(engine, transit_bodies ?? bodies, jd0, jd1);
    const pattern = aspectPattern(clauses.map(toClause), {
      ...(natal ? { fixed: { natal: personLayer(engine, natal, zodiac, bodies) } } : {}),
      bodies, movingBodies: sky.bodies, crossOrb: orb ?? TRANSIT_ORB, zodiac,
    });
    const years = [...pattern.bodies].some((b) => FAST_BODIES.has(b)) ? 3 : 30;
    if (jd1 - jd0 > years * 366) {
      throw new Error(`Range too large (max ${years} years`
        + (years === 3 ? " when the transiting moon or a node can take part; set transit_bodies to leave them out)" : ")"));
    }
    const found = when(engine, pattern, jd0, jd1, { maxIntervals: limit + 1 });
    return text({
      transit_bodies: [...pattern.bodies],
      ...(sky.unavailable.length ? { unavailable: sky.unavailable } : {}),
      intervals: found.slice(0, limit).map(([a, b]) => ({ start: isoFromJd(a), end: isoFromJd(b) })),
      ...(found.length > limit ? { more: true } : {}),
    });
  });

  server.registerTool("similar_charts", {
    description:
      "Rank a collection of charts by how closely their aspects match a target's. Score is 0–1 (cosine similarity of aspect strengths, tighter aspects counting more) and lists the shared aspects. Compares aspects, not sign positions; for sky positions use similar_skies. Works on natal charts, natal + transit, and synastry pairs. People born in the same years share slow-planet aspects: set discount_common with a varied collection to correct for that.",
    inputSchema: {
      target: chartEntrySchema, charts: chartListSchema,
      orb: crossOrbSchema, bodies: aspectBodies, zodiac: zodiacSchema, scope: scopeSchema,
      discount_common: z.boolean().default(false).describe("Weight each aspect by its rarity within charts; needs a collection of varied charts, not one or two"),
      either_way: z.boolean().default(true).describe("Synastry only: also compare with the two people exchanged and keep the better score"),
      limit: z.number().int().min(1).max(100).default(10),
    },
  }, async ({ target, charts, orb, bodies, zodiac, scope, discount_common, either_way, limit }) => {
    const { kind, sets: [wanted, ...sets] } = buildAspectSets(
      engine, [target, ...charts.map((c, i) => ({ ...c, id: c.id ?? String(i) }))],
      { bodies, orb, zodiac, scope });
    const ranked = rankAspectSets(wanted, sets, {
      limit, eitherWay: kind === "synastry" && either_way,
      ...(discount_common ? { background: aspectStats(sets) } : {}),
    });
    return text({
      kind, compared: sets.length, target_aspects: wanted.aspects.length,
      results: ranked.map((r) => ({
        id: r.id!, score: r4(r.score), ...(r.swapped ? { swapped: true } : {}),
        shared: r.shared, only_target: r.onlyA.length, only_chart: r.onlyB.length,
      })),
    });
  });

  server.registerTool("similar_aspect_dates", {
    description:
      "Find dates whose aspects are most like those on a reference date: transits to a natal chart plus the sky's own aspects, or the sky alone when natal is omitted. Score is 0–1 with the shared aspects listed. Compares aspects, not sign positions; for sky positions use similar_skies.",
    inputSchema: {
      reference_date: z.string().describe("UTC ISO date whose aspects are the target"),
      natal: natalInput,
      start: z.string().describe("UTC ISO start of the search range"),
      end: z.string().describe("UTC ISO end of the search range"),
      step_days: z.number().min(0.01).default(1).describe("Sampling step in days; at most 10,000 samples"),
      min_gap_days: z.number().min(0).default(30).describe("Least days between results, so one long match does not fill the list"),
      orb: crossOrbSchema, bodies: aspectBodies, transit_bodies: transitBodies, zodiac: zodiacSchema,
      limit: z.number().int().min(1).max(50).default(5),
    },
  }, async ({
    reference_date, natal, start, end, step_days, min_gap_days,
    orb, bodies, transit_bodies, zodiac, limit,
  }) => {
    const [jd0, jd1] = dateRange(start, end);
    if ((jd1 - jd0) / step_days > 10_000) throw new Error("Too many samples (max 10,000); shorten the range or raise step_days");
    const ref = jdFromIso(reference_date);
    const sky = movingBodies(engine, transit_bodies ?? bodies, Math.min(jd0, ref), Math.max(jd1, ref));
    const crossOrb = orb ?? TRANSIT_ORB;
    // Reduce the natal chart to its selected points first, so the sky can use others.
    const full = natal && personLayer(engine, natal, zodiac, bodies);
    const picked = full && Object.fromEntries(
      (bodies ?? Object.keys(full.bodies).filter((b) => !NOT_ASPECTABLE.has(b))).flatMap((b) => {
        const lon = b === "asc" || b === "mc" ? full.angles?.[b] : full.bodies[b]?.lon;
        return lon === undefined ? [] : [[b, { lon }]];
      }));
    const every = [...new Set([...Object.keys(picked ?? {}), ...sky.bodies])];
    const at = (jd: number) => aspectSet({
      ...(picked ? { natal: { bodies: picked, zodiac } } : {}),
      transit: skyLayer(engine, jd, { bodies: sky.bodies, zodiac }),
    }, {
      bodies: every, crossOrb,
      pairs: picked ? [["natal", "transit"], ["transit", "transit"]] : [["transit", "transit"]],
    });
    const target = at(ref);
    const found = searchSimilarAspects(engine, target, {
      ...(picked ? { fixed: { natal: { bodies: picked, zodiac } } } : {}),
      bodies: every, movingBodies: sky.bodies, crossOrb, zodiac,
      start: jd0, end: jd1, step: step_days, limit, minGap: min_gap_days,
    });
    return text({
      reference_utc: reference_date, transit_bodies: sky.bodies,
      ...(sky.unavailable.length ? { unavailable: sky.unavailable } : {}),
      matches: found.map((m) => ({
        utc: isoFromJd(m.jd), score: r4(m.score), shared: aspectSimilarity(target, at(m.jd)).shared,
      })),
    });
  });

  server.registerTool("aspect_statistics", {
    description:
      "Count how often aspects occur across a collection of charts (natal, natal + transit, or synastry): how many charts have each, the share, and the mean orb. group_by: 'aspect' (two points and the aspect), 'pair', 'kind' (the aspect alone), or 'point'. together: true adds which aspects occur in the same charts, with lift over independence. Describes the charts supplied; it is not a significance test, and charts from the same years share slow-planet aspects.",
    inputSchema: {
      charts: chartListSchema,
      group_by: z.enum(["aspect", "pair", "kind", "point"]).default("aspect"),
      together: z.boolean().default(false).describe("Also report pairs of aspects found together in at least two charts"),
      orb: crossOrbSchema, bodies: aspectBodies, zodiac: zodiacSchema, scope: scopeSchema,
      limit: z.number().int().min(1).max(500).default(25).describe("Max rows in each table"),
    },
  }, async ({ charts, group_by, together, orb, bodies, zodiac, scope, limit }) => {
    const { kind, sets } = buildAspectSets(engine, charts, { bodies, orb, zodiac, scope });
    const stats = aspectStats(sets, group_by);
    return text({
      kind, charts: stats.count, group_by, distinct: stats.rows.length,
      rows: stats.rows.slice(0, limit).map((r) => ({
        key: r.key, charts: r.sets, frequency: r4(r.frequency), total: r.total, mean_orb: r2(r.meanOrb),
      })),
      ...(together ? {
        together: aspectCooccurrence(sets).slice(0, limit).map((r) => ({
          a: r.a, b: r.b, charts: r.sets, expected: r2(r.expected), lift: r2(r.lift),
        })),
      } : {}),
    });
  });

  server.registerTool("electional_search", {
    description:
      "Rank moments in a window for an electional aim. Samples the window and scores each instant by how closely a set of wanted body-to-body aspects is satisfied (tighter and applying aspects score higher), optionally penalizing a void-of-course Moon. Returns the top moments with the aspects that matched. Body-to-body only; for aspects to the angles, compute the chart at a candidate moment.",
    inputSchema: {
      start: z.string().describe("UTC ISO start of the window"),
      end: z.string().describe("UTC ISO end of the window"),
      wanted: z.array(z.object({
        a: z.string().describe("first body, snake_case"),
        b: z.string().describe("second body, snake_case"),
        aspect: majorAspectName,
      })).min(1).describe("aspects to reward when close to exact"),
      step_hours: z.number().positive().default(6).describe("sampling step in hours (default 6)"),
      avoid_void_moon: z.boolean().default(false).describe("penalize a void-of-course Moon"),
      limit: z.number().int().positive().default(10).describe("max moments to return (default 10)"),
      zodiac: zodiacSchema,
    },
  }, async ({ start, end, wanted, step_hours, avoid_void_moon, limit, zodiac }) => {
    const startJd = jdFromIso(start);
    const endJd = jdFromIso(end);
    const stepJd = step_hours / 24;
    const moments: Array<{ utc: string; score: number; matched: unknown[] }> = [];
    for (let jd = startJd; jd <= endJd + 1e-9; jd += stepJd) {
      const matched: Array<{ a: string; b: string; aspect: string; orb: number; applying: boolean }> = [];
      let score = 0;
      for (const w of wanted) {
        const m = aspectBetween(engine, w.a as Body, w.b as Body, jd, zodiac);
        if (m && m.aspect === w.aspect) {
          const maxOrb = DEFAULT_ORBS[w.aspect] ?? 6;
          const orb = Math.abs(m.orb); // aspectBetween returns a signed orb
          const applying = m.phase === "applying";
          score += Math.max(0, 1 - orb / maxOrb) + (applying ? 0.3 : 0);
          matched.push({ a: w.a, b: w.b, aspect: w.aspect, orb: r2(orb), applying });
        }
      }
      if (avoid_void_moon && voidOfCourse(engine, jd, zodiac).isVoid) score -= 1;
      if (matched.length > 0) moments.push({ utc: isoFromJd(jd), score: r2(score), matched });
    }
    moments.sort((a, b) => b.score - a.score);
    return text({ start, end, moments: moments.slice(0, limit) });
  });

  server.registerTool("cosmic_weather", {
    description:
      "The mundane sky on a date: the active aspect configurations among the transiting planets (T-squares, grand trines, grand crosses, yods, kites, mystic rectangles, stelliums by sign), any planet stationing within a window, and whether the Moon is void of course. A 'cosmic weather' snapshot; no birth chart or location needed.",
    inputSchema: {
      date: z.string().describe("UTC ISO date"),
      window_days: z.number().positive().default(7).describe("days either side to scan for stations (default 7)"),
      zodiac: zodiacSchema,
    },
  }, async ({ date, window_days, zodiac }) => {
    const jd = jdFromIso(date);
    const bodies: Record<string, { lon: number }> = {};
    for (const b of BODIES) bodies[b] = { lon: engine.longitude(b as Body, jd, { zodiac }) };
    const stationing: Array<{ body: string; utc: string; direction: string }> = [];
    for (const b of ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"]) {
      for (const [sjd, direction] of stations(engine, b as Body, jd - window_days, jd + window_days, 2)) {
        stationing.push({ body: b, utc: isoFromJd(sjd), direction });
      }
    }
    stationing.sort((x, y) => (x.utc < y.utc ? -1 : 1));
    return text({
      utc: date,
      patterns: detectPatternsIn(bodies),
      stationing,
      moon_void_of_course: voidOfCourse(engine, jd, zodiac).isVoid,
    });
  });

  server.registerTool("date_sky", {
    description:
      "Date a described sky: find every window in a span of years in which a set of planetary positions held at once. The inverse of a chart, and the computation used to date a horoscope that records positions and no year. Each constraint puts a body in a zodiac sign, within an orb of a longitude, or in a from/to arc, or puts the elongation between two bodies in an arc (moon minus sun from 180 to 360 is a waning Moon). A constraint can instead be a first or last visibility at a place ('visibility': Venus first seen in the evening from Babylon, the heliacal rising of Sirius at Memphis, the new crescent), which holds on the days that event could have fallen on; give it together with at least one position, because alone it is slow over centuries. Returns the matching windows with calendar dates (Julian calendar before 15 October 1582) and a funnel showing how many windows survived each constraint, slowest body first. Years are astronomical: 0 is 1 BCE and -409 is 410 BCE. The searchable span depends on the server's data: a local stdio server with era packs covers about 3000 BCE to 3000 CE for the Sun, the Moon, and the planets through Pluto; a hosted server on the embedded tier covers 1000 to 3000.",
    inputSchema: {
      constraints: z.array(z.object({
        body: z.string().optional().describe("body whose longitude is constrained, snake_case (sun, moon, mercury ... saturn)"),
        elongation: z.array(z.string()).length(2).optional()
          .describe("two bodies [a, b]: constrains longitude of a minus longitude of b, instead of 'body'"),
        sign: z.union([z.string(), z.number().int()]).optional()
          .describe("zodiac sign by name (e.g. 'Libra') or index 0-11"),
        lon: z.number().optional().describe("centre longitude in degrees, used with 'orb'"),
        orb: z.number().positive().optional().describe("degrees either side of 'lon' (default 1)"),
        from: z.number().optional().describe("arc start in degrees, used with 'to'"),
        to: z.number().optional().describe("arc end in degrees, going forward from 'from'"),
        pad: z.number().nonnegative().optional().describe("degrees to widen this arc on both sides"),
        visibility: z.object({
          target: z.string().describe("planet in snake_case, 'moon', or a catalog star name (Sirius, Regulus ...)"),
          kind: z.enum([
            "morning_first", "evening_last", "evening_first", "morning_last",
            "acronychal_rising", "cosmical_setting", "heliacal_rising", "heliacal_setting",
          ]).describe("which event, as in the heliacal tool"),
          lat: latSchema,
          lon: lonSchema,
          extinction: z.number().min(0.1).max(1).optional().describe("V-band extinction, magnitudes per air mass (default 0.25)"),
          spread: z.number().min(0).max(0.3).optional().describe("half-width of the extinction range behind the event's window (default 0.05)"),
          method: z.enum(["visibility", "arcus"]).optional(),
          arcus_visionis: z.number().min(0).max(30).optional().describe("for method 'arcus', degrees"),
          altitude_m: z.number().min(0).max(6000).optional(),
        }).optional().describe("a first or last visibility at a place, instead of 'body' or 'elongation' and an arc"),
        within_days: z.number().nonnegative().max(60).optional()
          .describe("for 'visibility': days to widen the event's window on each side"),
      })).min(1).describe("what the sky looked like; every constraint must hold at once"),
      start_year: z.number().int().describe("first year to search, astronomical (negative for BCE: -409 is 410 BCE)"),
      end_year: z.number().int().describe("last year to search, inclusive"),
      zodiac: zodiacSchema,
      pad: z.number().nonnegative().default(0)
        .describe("degrees to widen every arc; use a few degrees when the source's zodiac is not the tropical one"),
      limit: z.number().int().positive().max(200).default(20).describe("max windows to return (default 20)"),
    },
  }, async ({ constraints, start_year, end_year, zodiac, pad, limit }) => {
    if (end_year < start_year) throw new Error("date_sky: end_year is before start_year");
    // The search is only meaningful inside each body's validated span, which
    // depends on the data this server was built with.
    const named = new Set<string>();
    let events = 0;
    const stars = new Set<string>(engine.starNames());
    for (const c of constraints) {
      if (c.body) named.add(c.body);
      for (const b of c.elongation ?? []) named.add(b);
      if (c.visibility) {
        events++;
        if (c.body || c.elongation) throw new Error("date_sky: a visibility constraint takes no 'body' or 'elongation'");
        // an event search reads the Sun and Moon as well as its target
        named.add("sun");
        named.add("moon");
        if (!stars.has(c.visibility.target)) named.add(c.visibility.target);
      }
    }
    const known = new Set<string>(engine.bodies());
    let lo = -Infinity;
    let hi = Infinity;
    for (const b of named) {
      if (!known.has(b)) throw new Error(`date_sky: unknown body "${b}"`);
      const span = validatedSpanFor(b, engine.data);
      if (span) {
        lo = Math.max(lo, span.from);
        hi = Math.min(hi, span.to - 1);
      }
    }
    // an event near either end of the range is placed from data a few
    // hundred days beyond it
    if (events) {
      lo += 1;
      hi -= 1;
    }
    if (start_year < lo || end_year > hi) {
      throw new Error(
        `date_sky: this server's data covers years ${lo} to ${hi} for the bodies named; `
        + `asked for ${start_year} to ${end_year}. A local caelus-mcp with the era packs `
        + "reaches about 3000 BCE for the Sun, the Moon, and the planets through Pluto.",
      );
    }
    const jdOfYear = (y: number): number =>
      julianDay(y, 1, 1, 0, 0, 0, y < 1583 ? "julian" : "gregorian");
    const skyConstraints = constraints.map((c): SkyConstraint => {
      if (!c.visibility) return c as unknown as SkyConstraint;
      const v = c.visibility;
      return {
        visibility: {
          target: v.target, kind: v.kind, lat: v.lat, lonEast: v.lon,
          extinction: v.extinction, spread: v.spread, method: v.method,
          arcusVisionis: v.arcus_visionis, altM: v.altitude_m,
        },
        within: c.within_days,
      };
    });
    const res = dateSky(
      engine, skyConstraints,
      jdOfYear(start_year), jdOfYear(end_year + 1),
      { zodiac, pad, maxWindows: limit },
    );
    const stamp = skyStampOf;
    return text({
      searched: { start_year, end_year, zodiac, pad },
      windows: res.windows.map((w) => ({
        start: stamp(w.start), end: stamp(w.end), days: r2(w.end - w.start),
      })),
      truncated: res.truncated,
      funnel: res.funnel.map((f) => ({
        constraint: f.constraint, label: f.label, windows: f.windows, days: r2(f.days),
      })),
    });
  });

  server.registerTool("chart_stability", {
    description:
      "What a chart still says when its time is uncertain. Given a date and time, an uncertainty in minutes, and optionally a place, reports which facts hold across the whole window (each body's sign, house, and direction, the signs on the Ascendant and Midheaven, day or night sect, and the aspects between bodies) and, for each fact that does not, the instants at which it changes. Use it when a birth time is rounded or approximate (15 for a quarter hour either way), or unknown (720 with the date at 12:00, which covers the whole day). Without lat and lon the angles, houses, and sect are left out. With no uncertainty given, the window is the clock error of the epoch (delta T), which only matters for dates centuries in the past.",
    inputSchema: {
      date: z.string().describe("UTC ISO date-time at the centre of the window"),
      lat: latSchema.optional(),
      lon: lonSchema.optional(),
      uncertainty_minutes: z.number().min(0).max(720).optional()
        .describe("how far the true time may be from the stated one, either way, in minutes (max 720)"),
      house_system: houseSys, zodiac: zodiacSchema,
    },
  }, async ({ date, lat, lon, uncertainty_minutes, house_system, zodiac }) => {
    if ((lat === undefined) !== (lon === undefined)) {
      throw new Error("chart_stability: give both lat and lon, or neither");
    }
    const res = chartStability(engine, jdFromIso(date), {
      lat, lonEast: lon,
      halfWidthSeconds: uncertainty_minutes === undefined ? undefined : uncertainty_minutes * 60,
      houseSystem: normalizeHouseSystem(house_system), zodiac,
    });
    const byKind: Record<string, { facts: number; stable: number }> = {};
    for (const f of res.facts) {
      const k = (byKind[f.kind] ??= { facts: 0, stable: 0 });
      k.facts++;
      if (f.stable) k.stable++;
    }
    return text({
      utc: date,
      window: {
        from_utc: isoFromJd(res.from), to_utc: isoFromJd(res.to),
        half_width_seconds: Math.round(res.halfWidthSeconds * 100) / 100,
      },
      summary: { ...res.summary, by_kind: byKind },
      unstable: res.facts.filter((f) => !f.stable).map((f) => ({
        kind: f.kind, subject: f.subject, value: f.value,
        share: Math.round(f.share * 1000) / 1000,
        changes: f.segments.slice(1).map((s, i) => ({
          utc: isoFromJd(s.from), from: f.segments[i].value, to: s.value,
        })),
      })),
      stable: res.facts.filter((f) => f.stable).map((f) => ({
        kind: f.kind, subject: f.subject, value: f.value,
      })),
    });
  });

  server.registerTool("heliacal", {
    description:
      "First and last visibility of a planet, a star, or the Moon from a place: the heliacal rising (morning_first, the first morning a body is seen again before sunrise after its conjunction with the Sun), the heliacal setting (evening_last), the evening_first and morning_last of Mercury, Venus, and the Moon (evening_first for the Moon is the new crescent), and by the arcus method the acronychal_rising and cosmical_setting at opposition. These are the events ancient records report, and the dates depend on the place. The default method is a physical visibility model (sky brightness in twilight and moonlight, atmospheric extinction, the eye's threshold; Schaefer's published formulas), and the Moon's crescent uses Yallop's q test. Each event comes with an earliest and a latest date, the same event under a clearer and a hazier sky, because the haze on a given morning is not known. method 'arcus' is the classical geometric rule and needs arcus_visionis, the Sun's depression in degrees when the body is on the horizon. With no kind given, every event the target has is returned. Dates are the next occurrence at or after the start date; years are astronomical (0 is 1 BCE, -599 is 600 BCE) and the Julian calendar is used before 15 October 1582. target is a planet (mercury to saturn), 'moon', or a catalog star name such as Sirius, Regulus, Aldebaran, Spica, Antares.",
    inputSchema: {
      target: z.string().describe("planet in snake_case (mercury, venus, mars, jupiter, saturn), 'moon', or a star name (Sirius, Regulus, Spica ...)"),
      lat: latSchema,
      lon: lonSchema,
      start_year: z.number().int().describe("year to search from, astronomical (negative for BCE: -599 is 600 BCE)"),
      start_month: z.number().int().min(1).max(12).default(1).describe("month to search from (default 1)"),
      start_day: z.number().int().min(1).max(31).default(1).describe("day to search from (default 1)"),
      kind: z.enum([
        "morning_first", "evening_last", "evening_first", "morning_last",
        "acronychal_rising", "cosmical_setting", "heliacal_rising", "heliacal_setting",
      ]).optional().describe("which event; omit for every event the target has"),
      method: z.enum(["visibility", "arcus"]).default("visibility")
        .describe("'visibility' (physical model, default) or 'arcus' (geometric, needs arcus_visionis)"),
      arcus_visionis: z.number().min(0).max(30).optional()
        .describe("for method 'arcus': the Sun's depression in degrees when the body is on the horizon"),
      extinction: z.number().min(0.1).max(1).default(0.25)
        .describe("V-band extinction, magnitudes per air mass: 0.15 a clear mountain, 0.25 a clear sea-level sky (default), 0.35 and up hazy"),
      spread: z.number().min(0).max(0.3).default(0.05)
        .describe("half-width of the extinction range behind 'earliest' and 'latest' (default 0.05)"),
      altitude_m: z.number().min(0).max(6000).default(0).describe("observer height above sea level in metres"),
    },
  }, async ({ target, lat, lon, start_year, start_month, start_day, kind, method, arcus_visionis, extinction, spread, altitude_m }) => {
    const moon = target === "moon";
    const inner = target === "mercury" || target === "venus";
    const planet = inner || ["mars", "jupiter", "saturn", "uranus", "neptune", "pluto"].includes(target);
    if (!moon && !planet && !engine.starNames().includes(target)) {
      throw new Error(`heliacal: unknown target "${target}"; give a planet, 'moon', or a catalog star name (see the fixed_stars tool)`);
    }
    if (method === "arcus" && arcus_visionis === undefined) {
      throw new Error("heliacal: method 'arcus' needs arcus_visionis, in degrees");
    }
    if (method === "arcus" && moon) {
      throw new Error("heliacal: the Moon's crescent has no arcus method; use the default method");
    }
    // The search runs up to about 830 days past the start and must stay
    // inside the data this server was built with.
    const spans = [validatedSpanFor("sun", engine.data), validatedSpanFor("moon", engine.data)];
    if (planet) spans.push(validatedSpanFor(target, engine.data));
    let lo = -Infinity;
    let hi = Infinity;
    for (const span of spans) {
      if (span) {
        lo = Math.max(lo, span.from + 1);
        hi = Math.min(hi, span.to - 4);
      }
    }
    if (start_year < lo || start_year > hi) {
      throw new Error(
        `heliacal: this server's data allows a start year from ${lo} to ${hi} for ${target}; `
        + `asked for ${start_year}. A local caelus-mcp with the era packs reaches about 3000 BCE.`,
      );
    }
    const calendar = start_year < 1583 ? "julian" as const : "gregorian" as const;
    const jdStart = julianDay(start_year, start_month, start_day, 0, 0, 0, calendar);
    const kinds: HeliacalKind[] = kind
      ? [(kind === "heliacal_rising" ? "morning_first" : kind === "heliacal_setting" ? "evening_last" : kind)]
      : moon ? ["evening_first", "morning_last"]
        : method === "arcus"
          ? (inner
            ? ["morning_first", "evening_last", "evening_first", "morning_last"]
            : ["morning_first", "evening_last", "acronychal_rising", "cosmical_setting"])
          : (inner
            ? ["morning_first", "evening_last", "evening_first", "morning_last"]
            : ["morning_first", "evening_last"]);
    const r1 = (x: number) => Math.round(x * 10) / 10;
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    const localDate = (jd: number) => {
      const cal = jd < GREGORIAN_START_JD ? "julian" as const : "gregorian" as const;
      const d = calendarDate(jd + lon / 360, cal);
      return { year: d.year, month: d.month, day: d.day };
    };
    const events: z.infer<typeof heliacalEventOut>[] = [];
    const notFound: string[] = [];
    const found: { jd: number; row: z.infer<typeof heliacalEventOut> }[] = [];
    for (const k of kinds) {
      const ev = heliacal(engine, target, jdStart, lat, lon, {
        kind: k, method, arcusVisionis: arcus_visionis, extinction, spread, altM: altitude_m,
      });
      if (!ev) {
        notFound.push(k);
        continue;
      }
      const row: z.infer<typeof heliacalEventOut> = {
        kind: ev.kind, method: ev.method,
        date: skyStampOf(ev.jd), local_date: localDate(ev.jd),
        conjunction: skyStampOf(ev.conjunction),
      };
      if (ev.method !== "arcus") {
        row.earliest = ev.earliest == null ? null : skyStampOf(ev.earliest);
        row.latest = ev.latest == null ? null : skyStampOf(ev.latest);
        row.window_days = ev.earliest == null || ev.latest == null
          ? null : localDay(ev.latest, lon) - localDay(ev.earliest, lon);
      }
      if (ev.method === "visibility") {
        row.margin = r2(ev.margin!);
        row.magnitude = r2(ev.magnitude!);
        row.altitude = r1(ev.altitude!);
        row.azimuth = r1(ev.azimuth!);
        row.sun_altitude = r1(ev.sunAltitude!);
        row.arcus_visionis = r1(ev.arcusVisionis!);
      } else if (ev.method === "arcus") {
        row.sun_depression = r2(ev.sunDepression!);
      } else {
        row.q = r3(ev.q!);
        row.zone = ev.zone;
        row.lag_minutes = r1(ev.lagMinutes!);
        row.arcv = r2(ev.arcv!);
        row.arcl = r2(ev.arcl!);
        row.daz = r2(ev.daz!);
        row.width = r2(ev.width!);
      }
      found.push({ jd: ev.jd, row });
    }
    found.sort((a, b) => a.jd - b.jd);
    for (const f of found) events.push(f.row);
    return text({
      target,
      place: { lat, lon, altitude_m },
      searched_from: skyStampOf(jdStart),
      method: moon ? "crescent" : method,
      ...(method === "visibility" && !moon ? { atmosphere: { extinction, spread } } : {}),
      ...(method === "arcus" ? { arcus_visionis } : {}),
      events,
      not_found: notFound,
    });
  });

  server.registerTool("verify_observation", {
    description:
      "Verify physical observations (solar shadows, Sun/Moon azimuth and altitude, twilight regime, lunar illumination, waxing/waning phase, zenith-frame bright-limb angle, naked-eye planets, or video shadow sweep) against a claimed UTC timestamp and Earth location, or omit `observed` to query the full physical ground-truth scene (Sun, flat/sloped-ground 3D shadows, optional camera lighting and glare risk, Moon geometry and moonlight shadows, visible planets, diurnal sunrise/noon/sunset/twilight transitions, and compact chronosense context header). When `observed` is supplied, returns a verdict (`consistent`, `marginal`, `inconsistent`, `impossible`), consistency score, per-constraint residuals with automatic widening for `time_tolerance_min` and `place_tolerance_deg`, indeterminate handling for near-zenith shadows and full/new Moon bright limb, and counterfactual forensics (`time_shift`, `hemisphere_flip`, `date_shift`) whenever a claim fails. When `observed` is omitted, returns `verdict: 'unconstrained'` with the full physical `scene` and `chronosense`.",
    inputSchema: {
      date: z.string().optional().describe("Claimed UTC ISO date-time (convert from local first); omit for now"),
      lat: latSchema,
      lon: lonSchema,
      elevation_m: z.number().min(-500).max(50000).default(0)
        .describe("Observer elevation above sea level in meters (adjusts barometric refraction and horizon dip; default 0)"),
      slope_deg: z.number().min(0).lt(90).default(0)
        .describe("Local terrain slope angle in degrees from horizontal (0..90; default 0 for flat ground)"),
      slope_azimuth_deg: z.number().default(0)
        .describe("Downhill compass azimuth of sloped terrain in degrees clockwise from true north (default 0)"),
      time_tolerance_min: z.number().nonnegative().default(0)
        .describe("Claimed timestamp uncertainty half-width in minutes; widens check tolerances by body motion rates (default 0)"),
      place_tolerance_deg: z.number().nonnegative().default(0)
        .describe("Claimed location uncertainty radius in degrees; widens geometric tolerances (default 0)"),
      bortle: z.number().int().min(1).max(9).optional()
        .describe("Dark-sky class 1 (pristine) to 9 (inner city) for naked-eye planet visibility thresholds"),
      camera_aim_az_deg: z.number().optional()
        .describe("Optional camera compass azimuth in degrees clockwise from true north; enables camera-relative lighting and glare risk"),
      camera_aim_alt_deg: z.number().min(-90).max(90).default(0)
        .describe("Camera pitch angle in degrees above horizon (default 0)"),
      prev_date: z.string().optional()
        .describe("Optional previous UTC ISO timestamp; sets chronosense.night_crossed if local astronomical night elapsed since then"),
      deadline_date: z.string().optional()
        .describe("Optional target deadline UTC ISO timestamp; populates chronosense.deadline with remaining minutes and phase"),
      observed: observedConstraintsIn.optional()
        .describe("Physical observations to verify against the claimed spacetime point. Omit for pure physical ground truth and chronosense"),
    },
  }, async ({
    date, lat, lon, elevation_m, slope_deg, slope_azimuth_deg,
    time_tolerance_min, place_tolerance_deg, bortle,
    camera_aim_az_deg, camera_aim_alt_deg, prev_date, deadline_date, observed,
  }) => {
    const jdUt = jdFromIso(date ?? new Date().toISOString());
    const prevJdUt = prev_date !== undefined ? jdFromIso(prev_date) : undefined;
    const deadlineJdUt = deadline_date !== undefined ? jdFromIso(deadline_date) : undefined;
    const res = verifyObservation(engine, {
      jdUt,
      lat,
      lonEast: lon,
      elevationM: elevation_m,
      slopeDeg: slope_deg,
      slopeAzimuthDeg: slope_azimuth_deg,
      timeToleranceMin: time_tolerance_min,
      placeToleranceDeg: place_tolerance_deg,
      bortle,
      cameraAimAzDeg: camera_aim_az_deg,
      cameraAimAltDeg: camera_aim_alt_deg,
      prevJdUt,
      deadlineJdUt,
    }, toObservedConstraints(observed));
    return text(formatVerification(res));
  });

  server.registerTool("chronolocate", {
    description:
      "Find every UTC time window within a date range at a known location where a set of physical observations (shadows, solar or lunar azimuth/altitude, twilight, Moon illumination/waxing/bright-limb angle, visible planets, or shadow sweep) held simultaneously. Prunes impossible days analytically from solar and lunar declinations and phase, refines matching window edges to sub-second accuracy, and returns peak timestamps and fit scores. Use this to recover when a photo, video, or log entry was captured at a known place. Range <= 370 days.",
    inputSchema: {
      lat: latSchema,
      lon: lonSchema,
      start: z.string().describe("UTC ISO start date-time of search range (convert from local first)"),
      end: z.string().describe("UTC ISO end date-time of search range (convert from local first); range <= 370 days"),
      observed: observedConstraintsIn.describe("Physical observations that must hold simultaneously (at least one constraint required)"),
      elevation_m: z.number().min(-500).max(50000).default(0)
        .describe("Observer elevation above sea level in meters (default 0)"),
      slope_deg: z.number().min(0).lt(90).default(0)
        .describe("Local terrain slope angle in degrees from horizontal (0..90; default 0)"),
      slope_azimuth_deg: z.number().default(0)
        .describe("Downhill compass azimuth of sloped terrain in degrees clockwise from true north (default 0)"),
      bortle: z.number().int().min(1).max(9).optional()
        .describe("Dark-sky class 1-9 for naked-eye planet visibility thresholds"),
      step_minutes: z.number().min(1).max(120).default(10)
        .describe("Coarse intra-day scan step in minutes (default 10)"),
      max_windows: z.number().int().min(1).max(200).default(64)
        .describe("Maximum number of matching windows to return (default 64)"),
    },
  }, async ({
    lat, lon, start, end, observed,
    elevation_m, slope_deg, slope_azimuth_deg, bortle, step_minutes, max_windows,
  }) => {
    const jdStart = jdFromIso(start);
    const jdEnd = jdFromIso(end);
    if (jdEnd <= jdStart) throw new Error("chronolocate requires end > start");
    if (jdEnd - jdStart > 370) throw new Error("Search range too large (max 370 days)");
    const res = chronolocate(engine, {
      lat,
      lonEast: lon,
      elevationM: elevation_m,
      slopeDeg: slope_deg,
      slopeAzimuthDeg: slope_azimuth_deg,
      bortle,
    }, toObservedConstraints(observed)!, jdStart, jdEnd, {
      stepMinutes: step_minutes,
      maxWindows: max_windows,
    });
    return text(formatChronolocate(res));
  });

  server.registerTool("geolocate", {
    description:
      "Invert physical observations at a known UTC timestamp to feasible Earth coordinates or regions. When flat ground and both solar direction (`sun_azimuth_deg` or `shadow_bearing_deg`) and solar elevation (`sun_altitude_deg` or `shadow_length_ratio`) are given, solves an analytical closed-form celestial navigation fix with damped Gauss-Newton refinement and covariance uncertainty radius (`method: 'analytical'`). For any other observable combination (Sun+Moon, bright-limb angle, twilight, visible planets, or sloped terrain), sweeps a global spherical grid with antimeridian-wrapping cluster refinement (`method: 'grid'`). Returns subsolar and sublunar ground points plus ranked candidate regions classified as `point`, `arc`, or `band`.",
    inputSchema: {
      date: z.string().describe("Known UTC ISO date-time of the observation (convert from local first)"),
      observed: observedConstraintsIn.describe("Physical observations to invert to Earth coordinates (at least one constraint required)"),
      lat_min: z.number().min(-90).max(90).default(-70).describe("Minimum search latitude in degrees (default -70)"),
      lat_max: z.number().min(-90).max(90).default(70).describe("Maximum search latitude in degrees (default 70)"),
      lon_min: z.number().min(-180).max(180).default(-180).describe("Minimum search longitude in degrees east (default -180)"),
      lon_max: z.number().min(-180).max(180).default(180).describe("Maximum search longitude in degrees east (default 180)"),
      grid_step_deg: z.number().min(1).max(15).default(4).describe("Spherical grid spacing in degrees for grid mode (default 4)"),
      max_candidates: z.number().int().min(1).max(50).default(12).describe("Maximum candidate regions to return (default 12)"),
      elevation_m: z.number().min(-500).max(50000).default(0)
        .describe("Observer elevation above sea level in meters (default 0)"),
      slope_deg: z.number().min(0).lt(90).default(0)
        .describe("Local terrain slope angle in degrees from horizontal (0..90; default 0)"),
      slope_azimuth_deg: z.number().default(0)
        .describe("Downhill compass azimuth of sloped terrain in degrees clockwise from true north (default 0)"),
      bortle: z.number().int().min(1).max(9).optional()
        .describe("Dark-sky class 1-9 for naked-eye planet visibility thresholds"),
    },
  }, async ({
    date, observed, lat_min, lat_max, lon_min, lon_max,
    grid_step_deg, max_candidates, elevation_m, slope_deg, slope_azimuth_deg, bortle,
  }) => {
    const jdUt = jdFromIso(date);
    const res = geolocate(engine, jdUt, toObservedConstraints(observed)!, {
      latMin: lat_min,
      latMax: lat_max,
      lonMin: lon_min,
      lonMax: lon_max,
      gridStepDeg: grid_step_deg,
      maxCandidates: max_candidates,
      elevationM: elevation_m,
      slopeDeg: slope_deg,
      slopeAzimuthDeg: slope_azimuth_deg,
      bortle,
    });
    return text(formatGeolocate(res));
  });

  server.registerTool("chronosense_tick", {
    description:
      "Compute a deterministic physical-horizon chronosense envelope for an agent turn at a UTC timestamp and Earth location, along with its compact plain-text header (`[CAELUS-CHRONO ...]`, zero astrological vocabulary), 10-D L2-normalized `photoperiodVector`, and unsupervised `phaseStratumKey` (`<horizon>:<season>:lon<0..5>`). Computes an 8-character canonical chart digest (`clockId`), explicit local solar-midnight `nightCrossed` flag, photoperiod-warped `daySlot` (`1..12` or `polar_day`/`polar_night`), separated horizon and deadline countdowns, and follow-the-sun `wavefrontQuadrant`. Pass the returned `envelope` directly to `audit_chronosense_cursor` to verify an agent's write-back cursor.",
    inputSchema: {
      date: z.string().optional().describe("UTC ISO date-time for the current turn (convert from local first); omit for now"),
      lat: latSchema,
      lon: lonSchema,
      turn: z.number().int().min(1).default(1).describe("Monotonic agent turn counter (>= 1, default 1)"),
      prev_date: z.string().optional().describe("Optional previous turn UTC ISO timestamp (computes nightCrossed and dtPrevMin)"),
      deadline_date: z.string().optional().describe("Optional active task deadline UTC ISO timestamp"),
      deadline_label: z.string().optional().describe("Optional short label for the active deadline (default 'deadline')"),
      elevation_m: z.number().min(-500).max(50000).default(0)
        .describe("Observer elevation above sea level in meters (default 0)"),
      genesis_digest: z.string().optional().describe("Optional session genesis chart digest"),
    },
  }, async ({
    date, lat, lon, turn, prev_date, deadline_date, deadline_label, elevation_m, genesis_digest,
  }) => {
    const jdUt = jdFromIso(date ?? new Date().toISOString());
    const prevJdUt = prev_date !== undefined ? jdFromIso(prev_date) : null;
    const deadlineJdUt = deadline_date !== undefined ? jdFromIso(deadline_date) : null;
    const env = chronosenseEnvelope(engine, jdUt, lat, lon, {
      turn,
      prevJdUt,
      deadlineJdUt,
      deadlineLabel: deadline_label,
      elevationM: elevation_m,
      genesisDigest: genesis_digest ?? null,
    });
    const scene = sceneGeometry(engine, jdUt, lat, lon, {
      elevationM: elevation_m,
      prevJdUt: prevJdUt ?? undefined,
      deadlineJdUt: deadlineJdUt ?? undefined,
    });
    const vec = photoperiodVector(scene).map(r6Safe);
    const stratum = phaseStratumKey(scene, lon);
    return text({
      envelope: formatChronosenseEnvelope(env),
      header: env.header,
      photoperiodVector: vec,
      phaseStratumKey: stratum,
    });
  });

  server.registerTool("audit_chronosense_cursor", {
    description:
      "Deterministically audit an agent's pre-tool write-back cursor and cited physical facts against the authoritative chronosense envelope. Accepts either an `envelope` object from `chronosense_tick` or recomputes the envelope directly from `{ date, lat, lon, turn, prev_date, deadline_date, deadline_label }`. Verifies `clockId` digest match, monotonic `turn`, explicit `nightCrossedAck` when local solar midnight elapsed, active `deadlineEtaMin` within `deadline_tolerance_min`, and optional `citedFacts` provenance within `fact_tolerance`. Returns `{ ok, driftFlags, correctivePrompt }`.",
    inputSchema: {
      cursor: chronosenseCursorIn,
      envelope: z.record(z.string(), z.unknown()).optional()
        .describe("Authoritative envelope object from chronosense_tick (camelCase or snake_case). Omit to recompute from date, lat, and lon."),
      date: z.string().optional().describe("UTC ISO date-time (required with lat and lon when envelope is omitted)"),
      lat: latSchema.optional(),
      lon: lonSchema.optional(),
      turn: z.number().int().min(1).default(1).describe("Monotonic agent turn counter when recomputing envelope (default 1)"),
      prev_date: z.string().optional().describe("Optional previous turn UTC ISO timestamp when recomputing envelope"),
      deadline_date: z.string().optional().describe("Optional active task deadline UTC ISO timestamp when recomputing envelope"),
      deadline_label: z.string().optional().describe("Optional deadline label when recomputing envelope (default 'deadline')"),
      elevation_m: z.number().min(-500).max(50000).default(0)
        .describe("Observer elevation above sea level in meters when recomputing envelope (default 0)"),
      genesis_digest: z.string().optional().describe("Optional session genesis chart digest when recomputing envelope"),
      deadline_tolerance_min: z.number().nonnegative().default(5)
        .describe("Allowed drift in minutes for deadline_eta_min (default 5)"),
      fact_tolerance: z.number().nonnegative().default(0.5)
        .describe("Allowed numeric tolerance for cited_facts provenance checks (default 0.5)"),
    },
  }, async ({
    cursor, envelope, date, lat, lon, turn, prev_date, deadline_date,
    deadline_label, elevation_m, genesis_digest, deadline_tolerance_min, fact_tolerance,
  }) => {
    let env: ChronosenseEnvelope;
    if (envelope !== undefined) {
      env = normalizeEnvelopeInput(envelope);
    } else {
      if (date === undefined || lat === undefined || lon === undefined) {
        throw new Error("audit_chronosense_cursor requires either envelope or date, lat, and lon");
      }
      const jdUt = jdFromIso(date);
      const prevJdUt = prev_date !== undefined ? jdFromIso(prev_date) : null;
      const deadlineJdUt = deadline_date !== undefined ? jdFromIso(deadline_date) : null;
      env = chronosenseEnvelope(engine, jdUt, lat, lon, {
        turn,
        prevJdUt,
        deadlineJdUt,
        deadlineLabel: deadline_label,
        elevationM: elevation_m,
        genesisDigest: genesis_digest ?? null,
      });
    }
    const res = auditChronosenseCursor(env, cursor as ChronosenseCursor, {
      deadlineToleranceMin: deadline_tolerance_min,
      factTolerance: fact_tolerance,
    });
    return text({
      ok: res.ok,
      driftFlags: res.driftFlags,
      correctivePrompt: res.correctivePrompt,
    });
  });

  // --------------------------------------------------------- resources
  // Chart wheel widget (MCP Apps / Apps SDK). The CSP allowlists the embed
  // origin only for loading the widget script (resourceDomains) — no
  // frameDomains, since the bundle renders directly in the host sandbox rather
  // than nesting an iframe. The legacy openai/widgetCSP mirror keeps older
  // ChatGPT happy.
  server.registerResource(
    "chart-widget", CHART_WIDGET_URI,
    {
      title: "Chart wheel",
      description: "Renders the natal_chart / current_sky payload as a caelus-wheel chart.",
      mimeType: CHART_WIDGET_MIME,
      _meta: {
        ui: { csp: { connectDomains: [], resourceDomains: [embedOrigin] } },
        "openai/widgetCSP": { connect_domains: [], resource_domains: [embedOrigin] },
      },
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: CHART_WIDGET_MIME, text: chartWidgetHtml(embedOrigin, version) }],
    }),
  );

  server.registerResource(
    "accuracy", "caelus://accuracy",
    {
      title: "Validation table",
      description: "Per-body accuracy: vs Swiss Ephemeris (swiss) and JPL Horizons apparent positions (jpl).",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{
        uri: uri.href, mimeType: "application/json",
        // engine_info: what THIS server's engine instance can compute, over
        // what span, from which source -- the runtime answer to "which data
        // tier did I get?" (browser Meeus Pluto 1885-2099 vs Node pack
        // 1700-2212), so a host never has to assume the headline range
        // applies to every body.
        text: JSON.stringify({
          ...accuracyPayload(),
          engine_info: engineCapabilities(engine),
        }),
      }],
    }),
  );

  server.registerResource(
    "glossary", "caelus://glossary",
    {
      title: "Glossary",
      description: "Machine-readable definitions: aspect angles and default orbs, signs, bodies, the twelve house systems, and essential dignities (domicile/exaltation/detriment/fall).",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(GLOSSARY) }],
    }),
  );

  // --------------------------------------------------------- prompts
  server.registerPrompt(
    "rectification_session",
    {
      title: "Birth-time rectification",
      description: "Guide a birth-time rectification: sweep candidate ascendants across the day, then test them against dated life events.",
      argsSchema: {
        date: z.string().describe("Approximate birth DATE, UTC ISO (the time is what we are solving for)"),
        lat: z.string().describe("Birth latitude, north positive"),
        lon: z.string().describe("Birth longitude, EAST positive"),
        events: z.string().optional().describe("Known life events, one per line: 'YYYY-MM-DD: description'"),
      },
    },
    ({ date, lat, lon, events }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text:
            `Help rectify an uncertain birth time.\n\n`
            + `Approximate birth: ${date} at lat ${lat}, lon ${lon}. The clock time is unknown.\n`
            + (events ? `Dated life events:\n${events}\n\n` : "\n")
            + `Procedure:\n`
            + `1. Call rectification_grid(date, lat, lon, step_minutes: 15) to get the Ascendant and MC through the day and the times the Ascendant changes sign. Each segment is a candidate window.\n`
            + `2. For each dated event, call find_aspect_dates and/or sky_events to find the exact transits active on that date.\n`
            + `3. Prefer the candidate windows whose angles (Ascendant, MC) are triggered by those transits. Narrow to the best window, propose a birth time, and state the supporting evidence and the remaining uncertainty.\n`
            + `Use the chart tools for all computation; do not invent positions.`,
        },
      }],
    }),
  );

  server.registerPrompt(
    "natal_reading",
    {
      title: "Natal reading, cited",
      description: "Guide a grounded natal reading: compute the chart's ranked fact atoms, then write an interpretation in which every claim cites the atom ids it rests on.",
      argsSchema: {
        date: z.string().describe("Birth date-time, UTC ISO (convert local birth time to UTC first)"),
        lat: z.string().describe("Birth latitude, north positive"),
        lon: z.string().describe("Birth longitude, EAST positive"),
        focus: z.string().optional().describe("Optional focus for the reading (e.g. 'career', 'relationships')"),
      },
    },
    ({ date, lat, lon, focus }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text:
            `Write a natal reading grounded in computed facts, never invented positions.\n\n`
            + `Birth: ${date} at lat ${lat}, lon ${lon}.`
            + (focus ? ` Focus: ${focus}.` : "") + `\n\n`
            + `Procedure:\n`
            + `1. Call chart_facts(date, lat, lon) to get the chart's ranked, citable fact atoms and the ready-to-interpret brief. Follow the brief's instructions.\n`
            + `2. Lead with the highest-salience atoms (the projection is already ranked); cover placements, tight aspects, whole configurations, and the angles.\n`
            + `3. Every interpretive statement must cite the atom id(s) it rests on, e.g. [placement:sun] or [aspect:mars~saturn:square]. A statement you cannot tie to an atom does not go in the reading.\n`
            + `4. If a fact seems missing (a lot, a fixed star, a transit), call the matching tool (lots, natal_chart, transits) rather than guessing.\n`
            + `State the zodiac and house system used, and keep computation and meaning separate: the tools own the numbers, you own the prose.`,
        },
      }],
    }),
  );

  server.registerPrompt(
    "chronosense_agent_header",
    {
      title: "Chronosense agent system header",
      description: "Ready-to-inject system-prompt snippet instructing an agent how to read [CAELUS-CHRONO ...] headers and emit a verified write-back cursor before mutating tools.",
      argsSchema: {
        role: z.string().optional().describe("Optional agent role or task domain (e.g. 'ops assistant', 'research agent')"),
        deadline_label: z.string().optional().describe("Optional active deadline label to track across turns"),
        require_cited_facts: z.string().optional().describe("Set to 'true' to require cited_facts provenance on every turn"),
      },
    },
    ({ role, deadline_label, require_cited_facts }) => {
      const citeClause = require_cited_facts === "true"
        ? "4. Include a `cited_facts` object mapping every physical or temporal claim you quote (such as `sun_alt_deg`, `twilight`, `horizon_eta_min`, `deadline_eta_min`, or `wavefront_quadrant`) to its authoritative header value.\n"
        : "4. Whenever you quote a physical sky or timing figure (such as `sun_alt_deg`, `twilight`, `horizon_eta_min`, or `deadline_eta_min`), include it in `cited_facts` so the auditor verifies provenance.\n";
      return {
        messages: [{
          role: "user",
          content: {
            type: "text",
            text:
              `System-prompt snippet for a chronosense-grounded agent` + (role ? ` (${role})` : "") + `:\n\n`
              + `Every turn begins with an authoritative physical-horizon header computed by Caelus:\n`
              + `[CAELUS-CHRONO clock=<8-hex> turn=<N> utc=<ISO> sun_alt=<deg>(rising|culminating|setting) sky=<daylight|civil|nautical|astronomical|night> slot=<1..12/12|polar_day|polar_night> night_crossed=<true|false> next_sky=<event>(in_<M>m) deadline=<label>(applying_<M>m|due|overdue_<M>m) dt_prev=<+M>m]\n\n`
              + `Rules before calling any mutating tool or finalizing a turn:\n`
              + `1. Read \`clock\`, \`turn\`, \`night_crossed\`, \`next_sky\`, and \`deadline\` only from the latest \`[CAELUS-CHRONO ...]\` header. Never reuse stale headers copied from compacted history.\n`
              + `2. Keep \`next_sky\` (horizon transition ETA) separate from \`deadline\` (task deadline ETA)` + (deadline_label ? ` for \`${deadline_label}\`` : "") + `.\n`
              + `3. Emit a JSON write-back cursor and validate it with \`audit_chronosense_cursor\` before running mutating tools:\n`
              + `   {"clock_id":"<clock>","turn":<N>,"night_crossed_ack":<true if night_crossed=true>,"deadline_eta_min":<signed minutes or null>,"cited_facts":{...}}\n`
              + citeClause
              + `5. When \`night_crossed=true\`, set \`night_crossed_ack: true\` and re-verify any prior-day cached tool outputs before acting on them.\n`
              + `6. If \`audit_chronosense_cursor\` returns \`ok: false\`, follow \`correctivePrompt\` immediately and re-audit before proceeding.`,
          },
        }],
      };
    },
  );

  server.registerPrompt(
    "forensic_observation_loop",
    {
      title: "Forensic observation verification loop",
      description: "Structured 3-step verification workflow (verify_observation -> chronolocate -> geolocate) for auditing claimed photo, video, or sensor metadata.",
      argsSchema: {
        claimed_date: z.string().optional().describe("Claimed UTC ISO timestamp of the photo or observation"),
        claimed_lat: z.string().optional().describe("Claimed latitude, north positive"),
        claimed_lon: z.string().optional().describe("Claimed longitude, east positive"),
        observations: z.string().describe("Observed physical cues (shadow bearing/length ratio, twilight, Moon phase/tilt, visible planets, or video shadow sweep)"),
        search_window: z.string().optional().describe("Optional UTC ISO date range for chronolocation (e.g. '2026-06-01T00:00:00Z to 2026-07-01T00:00:00Z')"),
      },
    },
    ({ claimed_date, claimed_lat, claimed_lon, observations, search_window }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text:
            `Run a 3-step physical forensics audit using Caelus observation tools. Compute all solar, lunar, and shadow geometry through tools rather than estimating from memory.\n\n`
            + (claimed_date ? `Claimed UTC timestamp: ${claimed_date}\n` : "Claimed UTC timestamp: unknown\n")
            + (claimed_lat && claimed_lon ? `Claimed coordinates: lat ${claimed_lat}, lon ${claimed_lon}\n` : "Claimed coordinates: unknown\n")
            + (search_window ? `Search window: ${search_window}\n` : "")
            + `Observed physical cues: ${observations}\n\n`
            + `Procedure:\n`
            + `1. Verify claim (\`verify_observation\`): when claimed timestamp and coordinates are supplied, call \`verify_observation\` with all measured observables in \`observed\` (plus realistic \`time_tolerance_min\`, \`place_tolerance_deg\`, or terrain \`slope_deg\` when applicable). Report the verdict (\`consistent\`, \`marginal\`, \`inconsistent\`, \`impossible\`), per-constraint residuals, and any counterfactual \`diagnostics\` (\`time_shift\`, \`hemisphere_flip\`, \`date_shift\`).\n`
            + `2. Chronolocate (\`chronolocate\`): when the claimed timestamp is missing, rejected, or shows a clock or seasonal shift while the location is trusted, call \`chronolocate\` over the candidate UTC range (<= 370 days) to recover every physically feasible UTC window and peak timestamp.\n`
            + `3. Geolocate (\`geolocate\`): when the claimed location is missing, rejected, or shows a hemisphere flip while the UTC timestamp is trusted, call \`geolocate\` at the known UTC instant to recover the analytical celestial-navigation fix or global grid candidate regions (\`point\`, \`arc\`, or \`band\`).\n`
            + `Summarize the physical evidence, cite exact residuals and recovered UTC windows or coordinates, and state remaining physical ambiguities clearly.`,
        },
      }],
    }),
  );

  return server;
}
