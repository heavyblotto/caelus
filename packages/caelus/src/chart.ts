/** astroengine chart -- public API: natal charts, aspects, retrogrades. */
import type { MintCertificate } from "./minted.js";
import {
  DEG, mod, jdTT, julianDay, EngineData, ChebSeries, State6,
  planetApparent, sunApparent, moonApparentSeries, moonApparentPrecise,
  moonGeometric, plutoApparent, chironApparent, meanNode, trueNodeSeries,
  trueNodePrecise, equatorial, ayanamsa, AYANAMSA_J2000, meanLilith,
  topocentricEcl, oscApogeePrecise, oscApogeeSeries, KeplerOrbit, XyzSource,
  trueObliquity, nutation, plutoHeliocentric, vsopHeliocentric, precessEcliptic,
  eclDateToEclJ2000, fk5Correction, earthState6J2000, J2000,
} from "./core.js";
import { starApparent } from "./stars.js";
import { angularSeparation3d } from "./spherical.js";
import { validatedSpanFor, deltaTSigma, jdYear } from "./ranges.js";
import {
  registerSyntheticSystem,
  type SyntheticRender,
  type SyntheticSystem,
} from "./synthetic.js";
import {
  EARTH_WORLD_FRAME,
  isEarthBuiltinWorld,
  worldApparentDirection,
  type WorldFrame,
} from "./world.js";
import { hermeticLots, HERMETIC_LOTS } from "./lots.js";
import * as H from "./houses.js";
import type { AspectPhase } from "./electional.js"; // type-only: no runtime cycle

const TWO_PI = 2 * Math.PI;

export const BODIES = [
  "sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
  "uranus", "neptune", "pluto", "chiron", "mean_node", "true_node",
] as const;
export type Body = (typeof BODIES)[number];

/** Computable on request (not in the default chart set). */
export const EXTRA_BODIES = ["mean_lilith", "true_lilith"] as const;

/** Core names keep autocomplete; any string id is accepted (data packs). */
export type BodyId = Body | (typeof EXTRA_BODIES)[number] | (string & {});

/** Points: excluded from aspect search by default. */
export const NOT_ASPECTABLE = new Set([
  "mean_node", "true_node", "mean_lilith", "true_lilith", "intp_apog",
]);

export const SIGNS = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra",
  "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
];

export const ASPECTS: Record<string, number> = {
  conjunction: 0, sextile: 60, square: 90, trine: 120, opposition: 180,
};
export const DEFAULT_ORBS: Record<string, number> = {
  conjunction: 8, sextile: 4, square: 7, trine: 7, opposition: 8,
};

export type HouseSystem =
  | "placidus" | "porphyry" | "equal" | "whole_sign"
  | "koch" | "regiomontanus" | "campanus" | "alcabitius"
  | "morinus" | "meridian" | "polich_page" | "vehlow";

/** The canonical house-system ids, in a stable order (also used for error text). */
export const HOUSE_SYSTEMS: readonly HouseSystem[] = [
  "placidus", "porphyry", "equal", "whole_sign", "koch", "regiomontanus",
  "campanus", "alcabitius", "morinus", "meridian", "polich_page", "vehlow",
];

// Short or alternate names that normalization (lowercase + space/hyphen -> "_")
// can't reach on its own. "whole sign", "Polich Page", etc. already normalize to
// their canonical id, so only genuinely different spellings live here.
const HOUSE_ALIASES: Record<string, HouseSystem> = {
  whole: "whole_sign", signs: "whole_sign", wholesign: "whole_sign",
  equal_house: "equal", porphyrius: "porphyry", placidean: "placidus",
};

/** Resolve a forgiving house-system string (any case, spaces or hyphens, or a
 *  known alias) to a canonical {@link HouseSystem}, or throw listing the valid
 *  ids. Lets MCP, share links, and hand-written calls pass "whole sign",
 *  "Whole_Sign", "whole", etc. without tripping the strict union. */
export function normalizeHouseSystem(raw: string): HouseSystem {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((HOUSE_SYSTEMS as readonly string[]).includes(key)) return key as HouseSystem;
  const alias = HOUSE_ALIASES[key];
  if (alias) return alias;
  throw new Error(`unknown house system '${raw}' (valid: ${HOUSE_SYSTEMS.join(", ")})`);
}

// ----------------------------------------------------------- sign helpers
export type Element = "fire" | "earth" | "air" | "water";
export type Modality = "cardinal" | "fixed" | "mutable";
const ELEMENTS: readonly Element[] = ["fire", "earth", "air", "water"];
const MODALITIES: readonly Modality[] = ["cardinal", "fixed", "mutable"];

/** Sign index `0`–`11` (Aries = 0) from an index or a sign name (`"Aries"`). */
function signIndex(sign: number | string): number {
  return typeof sign === "number" ? mod(Math.floor(sign), 12) : SIGNS.indexOf(sign);
}

/** Triplicity (element) of a sign: `"fire"`, `"earth"`, `"air"`, or `"water"`. */
export function element(sign: number | string): Element {
  return ELEMENTS[mod(signIndex(sign), 4)];
}
/** Quadruplicity (modality) of a sign: `"cardinal"`, `"fixed"`, or `"mutable"`. */
export function modality(sign: number | string): Modality {
  return MODALITIES[mod(signIndex(sign), 3)];
}
/** 1-based quadrant (I–IV) of a 1-based house number: houses 1–3 -> 1, etc. */
export function quadrant(house: number): number {
  return Math.floor(mod(house - 1, 12) / 3) + 1;
}

// ----------------------------------------------------------- essential dignities
export const DOMICILE: Record<string, number[]> = {
  sun: [4], moon: [3], mercury: [2, 5], venus: [1, 6],
  mars: [0, 7], jupiter: [8, 11], saturn: [9, 10],
};
export const EXALTATION: Record<string, number> = {
  sun: 0, moon: 1, mercury: 5, venus: 11, mars: 9, jupiter: 3, saturn: 6,
};

/**
 * Essential dignities a body holds in a sign: any of `"domicile"`,
 * `"exaltation"`, `"detriment"`, `"fall"` (the last two are the signs opposite
 * domicile and exaltation). Empty when the body is peregrine there or has no
 * classical rulership (the outer planets, Chiron, the nodes).
 *
 * @param body Body id, e.g. `"mars"`.
 * @param sign A sign index `0`–`11` (Aries = 0) or its name, e.g. `"Aries"`.
 * @returns The dignities held, in the order above; empty if none.
 * @example
 * ```ts
 * dignities("mars", "Aries"); // ["domicile"]
 * dignities("sun", "Libra");  // ["fall"]
 * ```
 */
export function dignities(body: string, sign: number | string): string[] {
  const idx = signIndex(sign);
  const dom = DOMICILE[body] ?? [];
  const out: string[] = [];
  if (dom.includes(idx)) out.push("domicile");
  if (EXALTATION[body] === idx) out.push("exaltation");
  if (dom.map((d) => mod(d + 6, 12)).includes(idx)) out.push("detriment");
  if (body in EXALTATION && mod(EXALTATION[body] + 6, 12) === idx) out.push("fall");
  return out;
}

export type Ayanamsa = keyof typeof AYANAMSA_J2000 & string;
export type Zodiac = "tropical" | `sidereal:${string}`;

export interface Observer { lat: number; lonEast: number; altM?: number }

/** Options shared by the single-body calls ({@link Engine.position},
 *  {@link Engine.longitude}) and by charts. */
export interface CalcOptions {
  /** Tropical (the default) or a sidereal ayanamsa, e.g. `"sidereal:lahiri"`. */
  zodiac?: Zodiac;
  /** Apply topocentric parallax for `observer`. Defaults to `false`. */
  topocentric?: boolean;
  /** Observer location; required when `topocentric` is set. */
  observer?: Observer;
}

/** Options for {@link Engine.chart} and {@link Engine.chartAt}, extending
 *  {@link CalcOptions}. */
export interface ChartOptions extends CalcOptions {
  /** House system to compute. Defaults to `"placidus"`. */
  houseSystem?: HouseSystem;
  /** Extra bodies to compute beyond the core chart set. */
  bodies?: BodyId[];
  /** Per-aspect orb overrides in degrees, keyed by aspect name. A partial
   *  record merges over {@link DEFAULT_ORBS} (see {@link findAspects}). */
  orbs?: Record<string, number>;
  /** Aspect separation mode: zodiacal longitude (default) or true spatial
   *  great-circle separation. See {@link FindAspectsOptions.separation}. */
  separation?: "longitude" | "spatial";
  /** Custom aspect angle table for the chart's aspect list.
   *  See {@link FindAspectsOptions.aspects}. */
  aspects?: Record<string, number>;
}

/** A body's full apparent position, as returned by {@link Engine.position}. */
export interface Position {
  /** Ecliptic longitude in degrees, `[0, 360)`. */
  lon: number;
  /** Daily motion in longitude, degrees/day; negative when retrograde. */
  speed: number;
  /** Whether the body is in apparent retrograde motion (`speed < 0`). */
  retrograde: boolean;
  /** Zodiac sign containing `lon`, e.g. `"Leo"`. */
  sign: string;
  /** Longitude within the sign, degrees `[0, 30)`. */
  signDeg: number;
  /** Ecliptic latitude, deg (0 for nodes). */
  lat: number;
  /** Daily motion in ecliptic latitude, degrees/day. Engine-produced
   *  positions always carry it (same central difference as `speed`); it is
   *  optional only so injected or legacy Position values stay assignable.
   *  Used by spatial-mode aspect phase; treated as 0 when absent. */
  latSpeed?: number;
  /** Geocentric distance in AU (Moon included); null for nodes and Lilith. */
  dist: number | null;
  /** Equatorial right ascension, true equinox of date, degrees. */
  ra: number;
  /** Equatorial declination, true equinox of date, degrees. */
  dec: number;
}

/** A {@link Position} enriched with chart-relative placement, as returned per
 *  body by {@link Engine.chart} and {@link Engine.chartAt}. */
export interface ChartBody extends Position {
  /** 1-based house the body falls in, by the chart's cusps (1–12). */
  house: number;
  /** Essential dignities held in the body's sign (see {@link dignities});
   *  empty when peregrine or for bodies without classical rulerships. */
  dignities: string[];
}

/** Default chart bodies that can be Chebyshev-packed, so they can fall
 *  outside a pack's fitted range (and be omitted from a chart). Chiron is
 *  always packed; Pluto is packed when the wide-range pack is loaded (the
 *  Meeus fallback otherwise always resolves, but the type must cover the
 *  packed engine, where an out-of-range Pluto lands in
 *  {@link Chart.unavailable}). Opt-in asteroids are packed too, but arrive
 *  as arbitrary ids through the string index. */
export type PackedBody = "chiron" | "pluto";

/** Bodies guaranteed to be in every chart: the analytic Sun–Neptune and the
 *  lunar nodes, which resolve across all supported epochs. (Chiron and pack
 *  Pluto are Chebyshev-packed and can fall outside their fitted range, so
 *  they are *not* guaranteed.) */
export type AlwaysBody = Exclude<Body, PackedBody>;

/**
 * A chart's bodies, keyed by id. The analytic core ({@link AlwaysBody}) is
 * always present and needs no presence check. {@link PackedBody} bodies (Chiron)
 * and any opt-in extras requested via {@link ChartOptions.bodies} may be absent
 * when the instant is outside their fitted range (see {@link Chart.unavailable}),
 * so those accesses are typed `ChartBody | undefined` and must be guarded.
 */
export type ChartBodies =
  & Record<AlwaysBody, ChartBody>
  & Partial<Record<PackedBody, ChartBody>>
  & { [id: string]: ChartBody | undefined };

/** One aspect between two bodies in a {@link Chart}. */
export interface Aspect {
  /** First body id. */
  a: string;
  /** Second body id. */
  b: string;
  /** Aspect name, e.g. `"trine"`. */
  aspect: string;
  /** Orb from exact, in degrees. */
  orb: number;
  /** Applying, separating, or exact -- from the two bodies' longitude speeds. */
  phase: AspectPhase;
  /** Closeness in `[0, 1]`: `1` exact, `0` at the orb limit. */
  strength: number;
}

/** A full natal chart, as returned by {@link Engine.chart} and
 *  {@link Engine.chartAt}. Longitudes are degrees in the chart's `zodiac`. */
export interface Chart {
  /** The instant, as a Julian Day (UT). */
  jdUt: number;
  /** The zodiac the longitudes are expressed in. */
  zodiac: Zodiac;
  /** House system actually used. May differ from the request: Placidus and
   *  Koch are undefined above the polar circles and fall back to whole_sign. */
  houseSystem: HouseSystem;
  /** The house system originally requested, before any polar fallback. */
  houseSystemRequested: HouseSystem;
  /** Apparent position per body, enriched with house and dignities, keyed by
   *  body id. See {@link ChartBody}. */
  bodies: ChartBodies;
  /** Body ids that were requested but omitted because the instant falls outside
   *  their fitted range (e.g. Chiron and other Chebyshev-packed bodies before
   *  ~1850 or after ~2150). Empty for the usual modern dates. The analytic
   *  bodies (Sun through Neptune and the nodes) are always present. */
  unavailable: string[];
  /** Validity statements about this chart: bodies computed outside their
   *  measured validated span, and the delta-T uncertainty at historical
   *  epochs. Empty for the usual modern dates. The chart still computes --
   *  these are data, not errors -- but a consumer must not present a warned
   *  position as validated. */
  warnings: ChartWarning[];
  /** Chart angles in degrees: Ascendant, Midheaven, Vertex, East Point. */
  angles: { asc: number; mc: number; vertex: number; eastPoint: number };
  /** The twelve house cusp longitudes in degrees, house 1 first. */
  cusps: number[];
  /** Aspects found among the bodies, within the active orbs. */
  aspects: Aspect[];
}

/** One validity statement on a {@link Chart} (see {@link Chart.warnings}). */
export type ChartWarning =
  | {
    kind: "outside_validated_range";
    /** The body whose position is computed but unvalidated at this instant. */
    body: string;
    /** The measured span it sits outside (calendar years). */
    validated: { from: number; to: number };
    text: string;
  }
  | {
    kind: "delta_t_uncertain";
    /** One-sigma delta-T uncertainty at this epoch, seconds (Morrison &
     *  Stephenson 2004 for historical years; stated extrapolation beyond
     *  the measured tables). */
    sigmaSeconds: number;
    /** The positional consequence for the fastest movers: the angles rotate
     *  0.25 deg per minute of clock error, degrees. */
    angleSmearDeg: number;
    /** The Moon's smear over the same clock error, arcminutes. */
    moonSmearArcmin: number;
    text: string;
  };

const KM_PER_AU = 149597870.7;

// A generous window for the analytic models. Every real chart, however
// historical, sits well inside it; an instant far outside almost always means a
// Julian Day was passed to chart() where calendar fields belong.
const JD_SANE_MIN = -2_000_000; // ~ 10000 BC
const JD_SANE_MAX = 9_000_000; // ~ 20000 AD

function parseZodiac(zodiac: Zodiac): string | null {
  if (zodiac === "tropical") return null;
  if (zodiac.startsWith("sidereal:")) {
    const mode = zodiac.slice("sidereal:".length);
    if (AYANAMSA_J2000[mode] !== undefined || STAR_AYANAMSAS[mode]) return mode;
  }
  throw new Error(`unknown zodiac ${JSON.stringify(zodiac)}`);
}

/** Star-anchored ayanamsas: the named star sits at the fixed sidereal
 *  longitude by definition (Galactic Center at 0 Sagittarius; Spica at
 *  0 Libra "citra"). Need the fixed-star catalog loaded. */
const STAR_AYANAMSAS: Record<string, [string, number]> = {
  galcent_0sag: ["Galactic Center", 240.0],
  true_citra: ["Spica", 180.0],
};

const VSOP_BODIES = new Set([
  "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune",
]);

export class Engine {
  readonly data: EngineData;
  private moonCheb: ChebSeries | null;
  private chironCheb: ChebSeries | null;
  private intpApog: ChebSeries | null;
  private earthCheb: ChebSeries | null;
  private earthEraCache: ChebSeries[] | null = null;

  private packs = new Map<string, XyzSource>();
  private runtimeSources = new Map<string, XyzSource>();

  /** Certificates of the bodies registered by {@link registerMintedBody},
   *  by body id. */
  readonly minted = new Map<string, MintCertificate>();
  private renderAttrs = new Map<string, SyntheticRender>();
  private registeredSystems: SyntheticSystem[] = [];

  /** Observer world frame bound to this Engine (defaults to {@link EARTH_WORLD_FRAME}). */
  readonly world: WorldFrame = EARTH_WORLD_FRAME;
  /** Bound hierarchical {@link SyntheticSystem} when created via {@link Engine.withWorld}, if any. */
  readonly worldSystem: SyntheticSystem | null = null;

  constructor(data: EngineData) {
    this.data = data;
    this.moonCheb = data.moonCheb ? new ChebSeries(data.moonCheb) : null;
    this.chironCheb = data.chiron ? new ChebSeries(data.chiron) : null;
    this.intpApog = data.intpApog ? new ChebSeries(data.intpApog) : null;
    this.earthCheb = data.earthPack ? new ChebSeries(data.earthPack) : null;
  }

  /**
   * Return a lightweight, non-mutating {@link Engine} view bound to `world`
   * (and an optional hierarchical {@link SyntheticSystem}). Shares the parent's
   * {@link EngineData} and loaded Chebyshev/era packs without mutating the
   * parent engine. Omitting `system` inherits any `worldSystem` bound on the
   * parent view; passing `null` clears it.
   */
  withWorld(world: WorldFrame, system?: SyntheticSystem | null): Engine {
    const view = Object.create(Engine.prototype) as Engine;
    // Share immutable / read-through data & packs with parent
    (view as { data: EngineData }).data = this.data;
    view.moonCheb = this.moonCheb;
    view.chironCheb = this.chironCheb;
    view.intpApog = this.intpApog;
    view.earthCheb = this.earthCheb;
    view.earthEraCache = this.earthEraCache;
    view.moonEraCache = this.moonEraCache;
    view.eraPacksCache = this.eraPacksCache;
    view.slabSets = this.slabSets;
    // Copy mutable per-engine registries so binding `system` never mutates parent
    view.packs = new Map(this.packs);
    view.runtimeSources = new Map(this.runtimeSources);
    (view as { minted: Map<string, MintCertificate> }).minted = new Map(this.minted);
    view.renderAttrs = new Map(this.renderAttrs);
    view.registeredSystems = [...this.registeredSystems];
    (view as { world: WorldFrame }).world = world;
    if (system === undefined) {
      (view as { worldSystem: SyntheticSystem | null }).worldSystem = this.worldSystem;
    } else {
      (view as { worldSystem: SyntheticSystem | null }).worldSystem = system;
      if (system !== null) {
        registerSyntheticSystem(view, system);
      }
    }
    return view;
  }

  /** Record a registered {@link SyntheticSystem} for physical & period metadata lookups. */
  registerSyntheticSystemRecord(sys: SyntheticSystem): void {
    this.registeredSystems.push(sys);
  }

  /** Registered synthetic systems on this engine view (most recent last). */
  syntheticSystems(): readonly SyntheticSystem[] {
    return this.registeredSystems;
  }

  /**
   * Register a runtime {@link XyzSource} under a body id, so it resolves through
   * {@link Engine.position}, {@link Engine.longitude}, {@link Engine.chartAt},
   * and everything built on them (transits, returns, retrograde, SkyView) with
   * no special-casing — exactly like a baked-in Chebyshev or Kepler pack. The
   * source yields heliocentric ecliptic-J2000 xyz in AU at a **TT** Julian Day,
   * the same contract Chiron and the Uranian bodies satisfy; the engine applies
   * light-time, aberration, precession and nutation to it like any real body.
   *
   * This is the seam the `synthetic` module plugs imaginary bodies into (see
   * {@link registerSyntheticSystem}). A registered id shadows a baked-in pack of
   * the same name and persists for the engine's lifetime.
   *
   * @param id The body id to register (any string).
   * @param source A heliocentric xyz source; see {@link XyzSource}.
   * @returns This engine, for chaining.
   */
  registerSource(id: string, source: XyzSource): this {
    this.runtimeSources.set(id, source);
    this.packs.set(id, source);
    return this;
  }

  /** Author how a runtime body should look in SkyView (size, magnitude, colour).
   *  Position still comes from {@link registerSource}; this owns appearance only. */
  registerRender(id: string, render: SyntheticRender): this {
    this.renderAttrs.set(id, render);
    return this;
  }

  /** SkyView appearance for a registered body, if any. */
  renderFor(id: string): SyntheticRender | undefined {
    return this.renderAttrs.get(id);
  }

  /** Whether `body` resolves through the generic packed-source path: a baked-in
   *  Chebyshev/Kepler pack or a runtime source from {@link registerSource}. */
  private hasPack(body: string): boolean {
    return !!(this.data.chebPacks?.[body] || this.data.eraPacks?.[body]?.length
      || this.data.keplerPack?.bodies[body])
      || this.runtimeSources.has(body);
  }

  private pack(body: string): XyzSource {
    let s = this.packs.get(body);
    if (!s) {
      const raw = this.data.chebPacks?.[body];
      const kp = this.data.keplerPack;
      if (raw) s = new ChebSeries(raw);
      else if (kp?.bodies[body]) s = new KeplerOrbit(kp.bodies[body], kp.epoch);
      else throw new Error(`no data loaded for body '${body}'`);
      this.packs.set(body, s);
    }
    return s;
  }

  /** Era-slab ChebSeries for a body, built lazily (deep-time R1). */
  private eraPacksCache = new Map<string, ChebSeries[]>();

  private eraSeries(body: string): ChebSeries[] {
    let list = this.eraPacksCache.get(body);
    if (!list) {
      list = (this.data.eraPacks?.[body] ?? []).map((d) => new ChebSeries(d));
      this.eraPacksCache.set(body, list);
    }
    return list;
  }

  /** The pack serving `jde` for `body`: the default slab when it covers the
   *  instant, else the era slab that does (deep-time R1 — the boundary
   *  instant belongs to the default slab, and the slabs agree there by the
   *  pack build's boundary guarantee). A Kepler or runtime source has no
   *  span and serves every epoch as before. Throws RangeError when no slab
   *  covers the instant, as the single-pack path always did. */
  private packAt(body: string, jde: number): XyzSource {
    const raw = this.data.chebPacks?.[body];
    const eras = this.data.eraPacks?.[body];
    if (raw || (eras && eras.length)) {
      if (raw) {
        const s = this.pack(body) as ChebSeries;
        if (s.jd0 <= jde && jde <= s.jd1) return eras && eras.length ? this.slabSet(body) : s;
        for (const slab of this.eraSeries(body)) {
          if (slab.jd0 <= jde && jde <= slab.jd1) return this.slabSet(body);
        }
        s.xyz(jde); // the canonical RangeError naming the fitted range
      }
      for (const slab of this.eraSeries(body)) {
        if (slab.jd0 <= jde && jde <= slab.jd1) return this.slabSet(body);
      }
      throw new RangeError(`jd ${jde} outside fitted range (no era slab covers it)`);
    }
    return this.pack(body);
  }

  private slabSets = new Map<string, XyzSource>();

  /** A body's default pack and era slabs as one source. The apparent place
   *  of an instant is assembled from the body's position a light-time
   *  earlier, and within a light-time of a slab boundary that earlier
   *  instant lies in the neighbouring slab; a single slab chosen for the
   *  instant itself cannot serve it. */
  private slabSet(body: string): XyzSource {
    let set = this.slabSets.get(body);
    if (!set) {
      const packs: ChebSeries[] = this.data.chebPacks?.[body]
        ? [this.pack(body) as ChebSeries, ...this.eraSeries(body)]
        : this.eraSeries(body);
      set = {
        xyz: (jd: number): [number, number, number] => {
          for (const p of packs) {
            if (p.jd0 <= jd && jd <= p.jd1) return p.xyz(jd);
          }
          return packs[0].xyz(jd); // the canonical RangeError
        },
        xyzVel: (jd: number): [[number, number, number], [number, number, number]] => {
          for (const p of packs) {
            if (p.jd0 <= jd && jd <= p.jd1) return p.xyzVel(jd);
          }
          return packs[0].xyzVel(jd); // the canonical RangeError
        },
      };
      this.slabSets.set(body, set);
    }
    return set;
  }

  private moonEraCache: ChebSeries[] | null = null;

  /** The Moon slab covering `jde`, if any: the modern tier first, then the
   *  era slabs. The precise-Moon path needs light-time headroom, hence the
   *  0.1-day margin both here and in the slab check. */
  private moonPackAt(jde: number): ChebSeries | null {
    if (this.moonCheb
      && this.moonCheb.jd0 <= jde - 0.1 && jde + 0.1 <= this.moonCheb.jd1) {
      return this.moonCheb;
    }
    if (!this.moonEraCache) {
      this.moonEraCache = (this.data.moonEraPacks ?? []).map((d) => new ChebSeries(d));
    }
    for (const slab of this.moonEraCache) {
      if (slab.jd0 <= jde - 0.1 && jde + 0.1 <= slab.jd1) return slab;
    }
    return null;
  }

  private moonInRange(jde: number): boolean {
    return this.moonPackAt(jde) !== null;
  }

  /**
   * The body ids this engine can compute, given the data pack it was
   * constructed with. The core set is always present; extra asteroids and
   * hypotheticals appear only when their Chebyshev or Kepler packs are loaded.
   *
   * @returns Body ids accepted by {@link Engine.position},
   *   {@link Engine.longitude}, and {@link Engine.chart}.
   * @example
   * ```ts
   * engine.bodies().includes("ceres"); // true only if the Ceres pack is loaded
   * ```
   */
  bodies(): BodyId[] {
    // De-duplicated: a body that is both core and pack-backed (pluto today,
    // any planet with a wide pack loaded) appears once.
    return [...new Set<BodyId>([
      ...[...BODIES, ...EXTRA_BODIES].filter((b) => b !== "chiron" || this.chironCheb),
      ...(this.intpApog ? ["intp_apog"] : []),
      ...Object.keys(this.data.chebPacks ?? {}),
      ...Object.keys(this.data.eraPacks ?? {}),
      ...Object.keys(this.data.keplerPack?.bodies ?? {}),
      ...this.runtimeSources.keys(),
    ])];
  }

  /**
   * Low-level apparent geocentric ecliptic coordinates at a **TT** Julian Day,
   * in **radians**. This is the engine's internal building block for the events
   * module; it takes TT (not UT) and does no zodiac shift. Most callers want
   * {@link Engine.position} (full Position in degrees) or
   * {@link Engine.longitude} (longitude in degrees) instead.
   *
   * @param body A body id from {@link Engine.bodies}.
   * @param jde Julian Day in **TT** (Terrestrial Time), e.g. `jdTT(jdUt)`.
   * @returns `[lon, lat, dist]` — longitude and latitude in **radians** (true
   *   equinox of date), distance in AU, or `null` distance for nodes and
   *   Lilith points.
   * @throws Error if no data is loaded for `body`.
   */
  ecliptic(body: BodyId, jde: number): [number, number, number | null] {
    if (!isEarthBuiltinWorld(this.world)) {
      throw new RangeError(
        "ecliptic is Earth-only in v0.27; use position() or longitude() on a non-Earth WorldFrame",
      );
    }
    if (body === "sun") return sunApparent(this.data, jde);
    if (body === "moon") {
      const mp = this.moonPackAt(jde);
      const [lon, lat, km] = mp
        ? moonApparentPrecise(this.data, mp, jde)
        : moonApparentSeries(this.data, jde);
      return [lon, lat, km / KM_PER_AU];
    }
    // Pluto: a wide-range Chebyshev pack when one is loaded (same heliocentric
    // pipeline as Chiron, via the generic packed-body path below), else the
    // Meeus ch.37 series (valid 1885-2099, accuracy degrades outside).
    if (body === "pluto" && !this.data.chebPacks?.pluto) return plutoApparent(this.data, jde);
    if (body === "chiron") {
      if (!this.chironCheb) throw new Error("chiron data not loaded");
      return chironApparent(this.data, this.chironCheb, jde);
    }
    if (body === "mean_node") return [meanNode(this.data, jde), 0.0, null];
    if (body === "true_node") {
      const mp = this.moonPackAt(jde);
      return [
        mp
          ? trueNodePrecise(this.data, mp, jde)
          : trueNodeSeries(this.data, jde),
        0.0, null,
      ];
    }
    if (body === "mean_lilith") {
      const [lon, lat] = meanLilith(this.data, jde);
      return [lon, lat, null];
    }
    if (body === "true_lilith") {
      const mp = this.moonPackAt(jde);
      const [lon, lat, km] = mp
        ? oscApogeePrecise(this.data, mp, jde)
        : oscApogeeSeries(this.data, jde);
      return [lon, lat, km / KM_PER_AU];
    }
    if (body === "intp_apog") {
      // Interpolated ("natural") lunar apogee: a spline through the Moon's
      // real apogee passages, refit as a Chebyshev pack (concept: Swiss
      // Ephemeris General Documentation, Dieter Koch; construction:
      // python/fit_intp_apog.py from the engine's own DE-derived precise
      // Moon). The pack stores true-ecliptic-of-date unit vectors, so no
      // precession/light-time/aberration applies -- like the Lilith points.
      // ChebSeries throws RangeError outside the fitted span, which chartAt
      // turns into an `unavailable` entry like any packed body.
      if (!this.intpApog) throw new Error("intp_apog data not loaded");
      const [x, y, z] = this.intpApog.xyz(jde);
      const r = Math.sqrt(x * x + y * y + z * z);
      return [mod(Math.atan2(y, x), TWO_PI), Math.asin(z / r), null];
    }
    if (this.hasPack(body)) {
      // same heliocentric pipeline as Chiron (Chebyshev, Kepler, or a runtime
      // source registered via registerSource — e.g. a synthetic body); the
      // covering era slab is chosen per instant (deep-time R1)
      return chironApparent(this.data, this.packAt(body, jde), jde);
    }
    if (this.data.vsop[body]) return planetApparent(this.data, body, jde);
    throw new Error(`no data loaded for body '${body}'`);
  }

  /** Degrees to subtract from a true-equinox tropical longitude. */
  private ayanShift(jde: number, mode: string): number {
    const star = STAR_AYANAMSAS[mode];
    if (star) {
      const s = this.data.fixedStars?.stars[star[0]];
      if (!s) throw new Error(`zodiac 'sidereal:${mode}' needs the fixed-star catalog loaded`);
      const [lon] = starApparent(this.data, s, jde);
      return mod(lon / DEG - star[1], 360);
    }
    return mod(nutation(this.data, jde)[0] / DEG + ayanamsa(jde, mode), 360);
  }

  /**
   * Apparent place of a catalog fixed star at a Julian Day (UT). Requires the
   * fixed-star catalog to be present in the data pack; see
   * {@link Engine.starNames} for the available names.
   *
   * @param name Catalog star name, e.g. `"Regulus"` (see
   *   {@link Engine.starNames}).
   * @param jdUt Julian Day in UT.
   * @param opts Calculation options; only `zodiac` is meaningful here (tropical
   *   by default, or a sidereal ayanamsa).
   * @returns Ecliptic `lon`/`lat`, equatorial `ra`/`dec` (all degrees), the
   *   zodiac `sign` and `signDeg`, and the star's visual magnitude `mag`.
   * @throws Error if `name` is not in the loaded catalog.
   * @example
   * ```ts
   * const regulus = engine.fixedStar("Regulus", julianDay(2025, 1, 1));
   * regulus.sign;  // e.g. "Leo"
   * regulus.mag;   // apparent magnitude
   * ```
   */
  fixedStar(name: string, jdUt: number, opts: CalcOptions = {}): {
    lon: number; lat: number; ra: number; dec: number; mag: number;
    sign: string; signDeg: number;
  } {
    if (!isEarthBuiltinWorld(this.world)) {
      throw new RangeError("fixedStar is Earth-only in v0.27");
    }
    const s = this.data.fixedStars?.stars[name];
    if (!s) throw new Error(`no fixed-star catalog entry for '${name}'`);
    const mode = parseZodiac(opts.zodiac ?? "tropical");
    const jde = jdTT(jdUt);
    const [lonR, latR] = starApparent(this.data, s, jde);
    const [ra, dec] = equatorial(lonR, latR, trueObliquity(this.data, jde));
    let lon = lonR / DEG;
    if (mode !== null) lon = mod(lon - this.ayanShift(jde, mode), 360);
    return {
      lon, lat: latR / DEG, ra: ra / DEG, dec: dec / DEG, mag: s.mag,
      sign: SIGNS[Math.floor(lon / 30)], signDeg: mod(lon, 30),
    };
  }

  /**
   * The names in the loaded fixed-star catalog, sorted. Empty if no catalog is
   * present in the data pack. Pass any of these to {@link Engine.fixedStar}.
   *
   * @returns Sorted catalog star names.
   */
  starNames(): string[] {
    return Object.keys(this.data.fixedStars?.stars ?? {}).sort();
  }

  /**
   * Fixed-star conjunctions in a chart: each body within `orb` of a catalog
   * star, in the chart's own zodiac. Feed the result to
   * {@link interpretationContext} as `stars` to project `star` fact atoms (the
   * Chart itself carries no star catalog).
   *
   * @param chart A chart from {@link Engine.chart} / {@link Engine.chartAt}.
   * @param opts `orb` (default 1°); `stars` to restrict to named stars (then no
   *   magnitude filter); else `maxMag` keeps only stars brighter than it
   *   (default 2.5) so obscure catalog entries do not flood the result.
   * @returns Conjunctions sorted by increasing orb.
   */
  starConjunctions(
    chart: Chart,
    opts: { orb?: number; maxMag?: number; stars?: string[] } = {},
  ): { body: string; star: string; orb: number }[] {
    const catalog = this.data.fixedStars?.stars;
    if (!catalog) return [];
    const orbLimit = opts.orb ?? 1.0;
    const names = opts.stars ?? Object.keys(catalog);
    const useMag = opts.stars === undefined;
    const maxMag = opts.maxMag ?? 2.5;
    const out: { body: string; star: string; orb: number }[] = [];
    for (const name of names) {
      const s = catalog[name];
      if (!s || (useMag && s.mag > maxMag)) continue;
      const starLon = this.fixedStar(name, chart.jdUt, { zodiac: chart.zodiac }).lon;
      for (const [body, p] of Object.entries(chart.bodies)) {
        if (!p) continue;
        const sep = Math.abs(mod(p.lon - starLon + 180, 360) - 180);
        if (sep <= orbLimit) out.push({ body, star: name, orb: sep });
      }
    }
    out.sort((a, b) => a.orb - b.orb);
    return out;
  }

  /**
   * The seven Hermetic lots of a chart, each placed by sign and house. Sect is
   * read from the Sun (above the horizon -> a day chart). Feed the result to
   * {@link interpretationContext} as `lots` to project `lot` fact atoms.
   *
   * @param chart A chart from {@link Engine.chart} / {@link Engine.chartAt}; it
   *   must carry the seven classical planets.
   * @returns One entry per lot with its longitude, sign, `signDeg`, and house,
   *   or an empty array if a required planet is absent.
   */
  lots(chart: Chart): {
    lot: string; lon: number; sign: string; signDeg: number; house: number;
  }[] {
    const b = chart.bodies;
    const need = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn"] as const;
    if (need.some((k) => !b[k])) return [];
    const day = (b.sun!.house >= 7); // Sun above the horizon (houses 7-12)
    const h = hermeticLots(
      chart.angles.asc, day, b.sun!.lon, b.moon!.lon, b.mercury!.lon,
      b.venus!.lon, b.mars!.lon, b.jupiter!.lon, b.saturn!.lon,
    );
    return HERMETIC_LOTS.map((lot) => {
      const lon = mod(h[lot], 360);
      return {
        lot, lon, sign: SIGNS[Math.floor(lon / 30)], signDeg: mod(lon, 30),
        house: houseIndex(lon, chart.cusps),
      };
    });
  }

  private lonLatOnly(
    body: BodyId, jdUt: number, mode: string | null, topo: Observer | null,
  ): [number, number] {
    if (!isEarthBuiltinWorld(this.world)) {
      if (mode !== null) {
        throw new RangeError("sidereal ayanamsa is only defined on Earth world frames");
      }
      const res = worldApparentDirection(this, body, jdUt, {
        world: this.world, observer: topo, system: this.worldSystem,
      });
      return [res.lonRad / DEG, res.latRad / DEG];
    }
    const jde = jdTT(jdUt);
    let [lon, lat, dist] = this.ecliptic(body, jde);
    if (topo !== null && dist !== null) {
      const lst = mod(H.gast(this.data, jdUt) + topo.lonEast * DEG, TWO_PI);
      [lon, lat, dist] = topocentricEcl(
        lon, lat, dist, lst, topo.lat * DEG, topo.altM ?? 0.0,
        trueObliquity(this.data, jde),
      );
    }
    let lonDeg = lon / DEG;
    if (mode !== null) lonDeg = mod(lonDeg - this.ayanShift(jde, mode), 360);
    return [lonDeg, lat / DEG];
  }

  private lonOnly(
    body: BodyId, jdUt: number, mode: string | null, topo: Observer | null,
  ): number {
    return this.lonLatOnly(body, jdUt, mode, topo)[0];
  }

  /**
   * Apparent geocentric ecliptic longitude of a body, in degrees `[0, 360)`,
   * at a Julian Day (UT). The fast path when you need only a longitude — a
   * transit position, an aspect angle, a sign — without the full
   * {@link Position}. In the tropical zodiac this is referred to the true
   * equinox of date; sidereal subtracts the ayanamsa.
   *
   * @param body A body id from {@link Engine.bodies}.
   * @param jdUt Julian Day in UT.
   * @param opts Calculation options: `zodiac` (tropical or a sidereal
   *   ayanamsa), and `topocentric` with an `observer` for a parallax-corrected
   *   place.
   * @returns Ecliptic longitude in degrees, `[0, 360)`.
   * @example
   * ```ts
   * engine.longitude("mars", julianDay(2025, 6, 1));               // tropical
   * engine.longitude("mars", julianDay(2025, 6, 1), { zodiac: "sidereal:lahiri" });
   * ```
   * @see {@link Engine.position} for speed, retrograde, latitude, and distance.
   */
  longitude(body: BodyId, jdUt: number, opts: CalcOptions = {}): number {
    const mode = parseZodiac(opts.zodiac ?? "tropical");
    const topo = opts.topocentric ? opts.observer ?? null : null;
    return this.lonOnly(body, jdUt, mode, topo);
  }

  /**
   * Geometric heliocentric ecliptic position (Sun-centred) at a Julian Day
   * (UT), referred to the ecliptic of date. Unlike {@link Engine.position},
   * this is a geometric place — no light-time, aberration, or nutation — and is
   * undefined for the Sun, the Moon, and the lunar nodes.
   *
   * @param body A Sun-orbiting body (planet or asteroid) from
   *   {@link Engine.bodies}.
   * @param jdUt Julian Day in UT.
   * @returns Heliocentric `lon`/`lat` in degrees and `dist` in AU.
   * @throws Error if `body` has no heliocentric solution (e.g. the Moon).
   */
  heliocentric(body: BodyId, jdUt: number): { lon: number; lat: number; dist: number } {
    const jde = jdTT(jdUt);
    let l: number; let b: number; let r: number;
    if (body === "pluto" && !this.data.chebPacks?.pluto) {
      [l, b, r] = plutoHeliocentric(this.data, jde);
      [l, b] = precessEcliptic(l, b, J2000, jde);
    } else if (body === "chiron") {
      if (!this.chironCheb) throw new Error("chiron data not loaded");
      const [x, y, z] = this.chironCheb.xyz(jde);
      r = Math.sqrt(x * x + y * y + z * z);
      l = mod(Math.atan2(y, x), TWO_PI);
      b = Math.atan2(z, Math.hypot(x, y));
      [l, b] = precessEcliptic(l, b, J2000, jde);
    } else if (this.hasPack(body)) {
      // the slab covering the instant, as ecliptic() chooses it
      const [x, y, z] = this.packAt(body, jde).xyz(jde);
      r = Math.sqrt(x * x + y * y + z * z);
      l = mod(Math.atan2(y, x), TWO_PI);
      b = Math.atan2(z, Math.hypot(x, y));
      [l, b] = precessEcliptic(l, b, J2000, jde);
    } else if (VSOP_BODIES.has(body) && this.data.vsop[body]) {
      [l, b, r] = vsopHeliocentric(this.data.vsop[body], jde);
    } else {
      throw new Error(`no heliocentric position for '${body}'`);
    }
    return { lon: l / DEG, lat: b / DEG, dist: r };
  }

  private earthState6(jde: number): State6 {
    if (this.earthCheb && this.earthCheb.jd0 <= jde && jde <= this.earthCheb.jd1) {
      const [pos, vel] = this.earthCheb.xyzVel(jde);
      return [pos[0], pos[1], pos[2], vel[0], vel[1], vel[2]];
    }
    if (this.data.earthEraPacks?.length) {
      if (!this.earthEraCache) {
        this.earthEraCache = this.data.earthEraPacks.map((d) => new ChebSeries(d));
      }
      for (const slab of this.earthEraCache) {
        if (slab.jd0 <= jde && jde <= slab.jd1) {
          const [pos, vel] = slab.xyzVel(jde);
          return [pos[0], pos[1], pos[2], vel[0], vel[1], vel[2]];
        }
      }
    }
    return earthState6J2000(this.data, jde);
  }

  /**
   * Heliocentric ecliptic-J2000 6D inertial state `[x, y, z, vx, vy, vz]` in
   * AU and AU/day at a **TT** Julian Day `jde`. Unifies all built-in Solar
   * System bodies (`sun`, `earth`, `moon`, Chebyshev-packed planets/asteroids,
   * VSOP planets, Pluto, Chiron, Uranians) and runtime/hierarchical synthetic
   * sources under one frame.
   */
  inertialState6(body: BodyId, jde: number): State6 {
    if (this.runtimeSources.has(body)) {
      const src = this.runtimeSources.get(body)!;
      if (src.xyzVel) {
        const [pos, vel] = src.xyzVel(jde);
        return [pos[0], pos[1], pos[2], vel[0], vel[1], vel[2]];
      }
      const h = 1e-3;
      const tm = jde - h;
      const tp = jde + h;
      const p = src.xyz(jde);
      const pm = src.xyz(tm);
      const pp = src.xyz(tp);
      const inv = 1.0 / (tp - tm);
      return [
        p[0], p[1], p[2],
        (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
      ];
    }

    if (body === "sun") return [0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    if (body === "earth") return this.earthState6(jde);
    if (body === "moon") {
      const e = this.earthState6(jde);
      const mp = this.moonPackAt(jde);
      if (mp) {
        const [[mx, my, mz], [mvx, mvy, mvz]] = mp.xyzVel(jde);
        const invAu = 1.0 / KM_PER_AU;
        return [
          e[0] + mx * invAu, e[1] + my * invAu, e[2] + mz * invAu,
          e[3] + mvx * invAu, e[4] + mvy * invAu, e[5] + mvz * invAu,
        ];
      }
      const moonJ2000 = (t: number): [number, number, number] => {
        const [lon, lat, km] = moonGeometric(this.data, t);
        const rAu = km / KM_PER_AU;
        const cb = Math.cos(lat);
        return eclDateToEclJ2000(
          [rAu * cb * Math.cos(lon), rAu * cb * Math.sin(lon), rAu * Math.sin(lat)], t,
        );
      };
      const h = 1e-3;
      const tm = jde - h;
      const tp = jde + h;
      const p = moonJ2000(jde);
      const pm = moonJ2000(tm);
      const pp = moonJ2000(tp);
      const inv = 1.0 / (tp - tm);
      return [
        e[0] + p[0], e[1] + p[1], e[2] + p[2],
        e[3] + (pp[0] - pm[0]) * inv,
        e[4] + (pp[1] - pm[1]) * inv,
        e[5] + (pp[2] - pm[2]) * inv,
      ];
    }

    if (body === "chiron") {
      if (!this.chironCheb) throw new Error("chiron data not loaded");
      const [pos, vel] = this.chironCheb.xyzVel(jde);
      return [pos[0], pos[1], pos[2], vel[0], vel[1], vel[2]];
    }

    if (body === "pluto") {
      if (this.data.chebPacks?.pluto || this.data.eraPacks?.pluto?.length) {
        const src = this.packAt("pluto", jde);
        if (src.xyzVel) {
          const [pos, vel] = src.xyzVel(jde);
          return [pos[0], pos[1], pos[2], vel[0], vel[1], vel[2]];
        }
      }
      const plutoJ2000 = (t: number): [number, number, number] => {
        const [l, b, r] = plutoHeliocentric(this.data, t);
        const cb = Math.cos(b);
        return [r * cb * Math.cos(l), r * cb * Math.sin(l), r * Math.sin(b)];
      };
      const h = 1e-3;
      const tm = jde - h;
      const tp = jde + h;
      const p = plutoJ2000(jde);
      const pm = plutoJ2000(tm);
      const pp = plutoJ2000(tp);
      const inv = 1.0 / (tp - tm);
      return [
        p[0], p[1], p[2],
        (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
      ];
    }

    if (this.hasPack(body)) {
      try {
        const src = this.packAt(body, jde);
        if (src.xyzVel) {
          const [pos, vel] = src.xyzVel(jde);
          return [pos[0], pos[1], pos[2], vel[0], vel[1], vel[2]];
        }
        const h = 1e-3;
        const tm = jde - h;
        const tp = jde + h;
        const p = src.xyz(jde);
        const pm = src.xyz(tm);
        const pp = src.xyz(tp);
        const inv = 1.0 / (tp - tm);
        return [
          p[0], p[1], p[2],
          (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
        ];
      } catch (err) {
        // Fall through to VSOP series when a planet's Chebyshev pack does not cover jde.
        if (!(VSOP_BODIES.has(body) && this.data.vsop[body])) throw err;
      }
    }

    if (VSOP_BODIES.has(body) && this.data.vsop[body]) {
      const series = this.data.vsop[body];
      const vsopJ2000 = (t: number): [number, number, number] => {
        let [L, B, R] = vsopHeliocentric(series, t);
        [L, B] = fk5Correction(L, B, t);
        const cb = Math.cos(B);
        return eclDateToEclJ2000(
          [R * cb * Math.cos(L), R * cb * Math.sin(L), R * Math.sin(B)], t,
        );
      };
      const h = 1e-3;
      const tm = jde - h;
      const tp = jde + h;
      const p = vsopJ2000(jde);
      const pm = vsopJ2000(tm);
      const pp = vsopJ2000(tp);
      const inv = 1.0 / (tp - tm);
      return [
        p[0], p[1], p[2],
        (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
      ];
    }

    throw new Error(`no inertial state for '${body}'`);
  }

  /**
   * Full apparent position of a body at a Julian Day (UT): ecliptic longitude
   * and daily speed (with a retrograde flag), the zodiac sign, ecliptic
   * latitude, geocentric distance, and equatorial right ascension and
   * declination. The general-purpose single-body call; use
   * {@link Engine.longitude} when you need only the longitude.
   *
   * @param body A body id from {@link Engine.bodies}.
   * @param jdUt Julian Day in UT.
   * @param opts Calculation options: `zodiac` (tropical or a sidereal
   *   ayanamsa), and `topocentric` with an `observer` for a parallax-corrected
   *   place.
   * @returns A {@link Position}: `lon`, `speed`, `retrograde`, `sign`,
   *   `signDeg`, `lat`, `dist` (AU; `null` for nodes and Lilith), `ra`, `dec`.
   * @example
   * ```ts
   * const mars = engine.position("mars", julianDay(2025, 6, 1));
   * mars.retrograde; // boolean
   * mars.speed;      // degrees/day (negative when retrograde)
   * ```
   */
  position(body: BodyId, jdUt: number, opts: CalcOptions = {}): Position {
    const mode = parseZodiac(opts.zodiac ?? "tropical");
    const topo = opts.topocentric ? opts.observer ?? null : null;
    if (!isEarthBuiltinWorld(this.world)) {
      if (mode !== null) {
        throw new RangeError("sidereal ayanamsa is only defined on Earth world frames");
      }
      const res = worldApparentDirection(this, body, jdUt, {
        world: this.world, observer: topo, system: this.worldSystem,
      });
      const lon = res.lonRad / DEG;
      const lat = res.latRad / DEG;
      const h = 1e-3; // days; safe for rapid local satellites (e.g. Phobos P=0.319 d)
      const r0 = worldApparentDirection(this, body, jdUt - h, {
        world: this.world, observer: topo, system: this.worldSystem,
      });
      const r1 = worldApparentDirection(this, body, jdUt + h, {
        world: this.world, observer: topo, system: this.worldSystem,
      });
      const l0 = r0.lonRad / DEG; const b0 = r0.latRad / DEG;
      const l1 = r1.lonRad / DEG; const b1 = r1.latRad / DEG;
      const speed = (mod(l1 - l0 + 540, 360) - 180) / (2 * h);
      const latSpeed = (b1 - b0) / (2 * h);
      return {
        lon, speed, retrograde: speed < 0,
        sign: SIGNS[Math.floor(lon / 30)], signDeg: mod(lon, 30),
        lat, latSpeed, dist: res.dist,
        ra: res.raRad / DEG, dec: res.decRad / DEG,
      };
    }
    const jde = jdTT(jdUt);
    let [lonR, latR, dist] = this.ecliptic(body, jde);
    if (topo !== null && dist !== null) {
      const lst = mod(H.gast(this.data, jdUt) + topo.lonEast * DEG, TWO_PI);
      [lonR, latR, dist] = topocentricEcl(
        lonR, latR, dist, lst, topo.lat * DEG, topo.altM ?? 0.0,
        trueObliquity(this.data, jde),
      );
    }
    const [ra, dec] = equatorial(lonR, latR, trueObliquity(this.data, jde));
    let lon = lonR / DEG;
    if (mode !== null) lon = mod(lon - this.ayanShift(jde, mode), 360);
    const h = 0.25; // days; central difference
    const [l0, b0] = this.lonLatOnly(body, jdUt - h, mode, topo);
    const [l1, b1] = this.lonLatOnly(body, jdUt + h, mode, topo);
    const speed = (mod(l1 - l0 + 540, 360) - 180) / (2 * h);
    const latSpeed = (b1 - b0) / (2 * h);
    return {
      lon, speed, retrograde: speed < 0,
      sign: SIGNS[Math.floor(lon / 30)], signDeg: mod(lon, 30),
      lat: latR / DEG, latSpeed, dist,
      ra: ra / DEG, dec: dec / DEG,
    };
  }

  /**
   * Full natal chart: body positions, house cusps, angles, and aspects for one
   * instant and place.
   *
   * The first six arguments are calendar fields in **UT** — not local civil
   * time, and not a Julian Day. Passing a JD in `y` builds an absurd instant and
   * throws `RangeError`; use {@link Engine.chartAt} for a chart from a JD. For a
   * birth time given in a local time zone, resolve it to UT first (see the
   * `caelus-birth` package).
   *
   * @param y Year in UT, e.g. `1990` — a calendar year, not a Julian Day.
   * @param mo Month, `1`–`12`.
   * @param d Day of month, `1`–`31`.
   * @param h Hour in UT, `0`–`23`.
   * @param mi Minute, `0`–`59`.
   * @param s Second, `0`–`59`.
   * @param lat Geographic latitude in degrees, north positive.
   * @param lonEast Geographic longitude in degrees, **east positive** (so
   *   82.46° W is `-82.46`).
   * @param opts A house-system name (e.g. `"placidus"`) or a
   *   {@link ChartOptions} bag for zodiac, topocentric mode, extra bodies, and
   *   custom orbs. Defaults to Placidus houses in the tropical zodiac.
   * @returns A {@link Chart}: `bodies`, `cusps`, `angles`, and `aspects`, plus
   *   `jdUt` and the house system actually used (Placidus and Koch fall back to
   *   whole-sign above the polar circles). A body outside its fitted range
   *   (e.g. Chiron before ~1850) is omitted from `bodies` and listed in
   *   `unavailable` rather than failing the whole chart.
   * @throws RangeError only if the instant itself is absurd — far outside any
   *   supported epoch — which almost always means a Julian Day was passed where
   *   calendar fields belong.
   * @example
   * ```ts
   * // 1990-06-10 14:30 UT at Tampa, FL (27.95° N, 82.46° W), Placidus houses
   * const chart = engine.chart(1990, 6, 10, 14, 30, 0, 27.95, -82.46, "placidus");
   * chart.bodies.sun.lon; // Sun's ecliptic longitude, degrees
   * chart.angles.asc;     // Ascendant, degrees
   * ```
   * @see {@link Engine.chartAt} to build the same chart from a Julian Day.
   */
  chart(
    y: number, mo: number, d: number, h: number, mi: number, s: number,
    lat: number, lonEast: number, opts: HouseSystem | ChartOptions = "placidus",
  ): Chart {
    return this.chartAt(julianDay(y, mo, d, h, mi, s), lat, lonEast, opts);
  }

  /**
   * Full natal chart from a Julian Day (UT) — identical output to
   * {@link Engine.chart}, without the calendar round-trip. Reach for this when
   * you already hold a JD: transit and event scans, `rankMoments` winners, or
   * `position`/`longitude` workflows.
   *
   * @param jdUt Julian Day in UT, e.g. from {@link julianDay} or a scan.
   * @param lat Geographic latitude in degrees, north positive.
   * @param lonEast Geographic longitude in degrees, east positive.
   * @param opts A house-system name or a {@link ChartOptions} bag. Defaults to
   *   Placidus houses in the tropical zodiac.
   * @returns The same {@link Chart} shape returned by {@link Engine.chart}.
   * @example
   * ```ts
   * const jd = julianDay(1990, 6, 10, 14, 30, 0);
   * const chart = engine.chartAt(jd, 27.95, -82.46, "placidus");
   * ```
   * @see {@link Engine.chart} for the calendar-field entry point.
   */
  chartAt(
    jdUt: number, lat: number, lonEast: number,
    opts: HouseSystem | ChartOptions = "placidus",
  ): Chart {
    if (!isEarthBuiltinWorld(this.world)) {
      throw new RangeError(
        "chart/houses are Earth-only in v0.27 (deferred for non-Earth WorldFrame)",
      );
    }
    if (!Number.isFinite(jdUt) || jdUt < JD_SANE_MIN || jdUt > JD_SANE_MAX) {
      throw new RangeError(
        `chart instant (jd ${jdUt}) is far outside the supported range; if you ` +
        `meant a calendar date, pass year/month/day to chart() rather than a Julian Day.`,
      );
    }
    const o: ChartOptions = typeof opts === "string" ? { houseSystem: opts } : opts;
    const houseSystem = normalizeHouseSystem(o.houseSystem ?? "placidus");
    const zodiac = o.zodiac ?? "tropical";
    const mode = parseZodiac(zodiac);
    const calc: CalcOptions = {
      zodiac,
      topocentric: o.topocentric,
      observer: o.topocentric ? o.observer ?? { lat, lonEast, altM: 0.0 } : undefined,
    };
    const names: BodyId[] = [
      ...BODIES, ...(o.bodies ?? []).filter((b) => !(BODIES as readonly string[]).includes(b)),
    ];
    const bodies: Record<string, Position> = {};
    const unavailable: string[] = [];
    for (const b of names) {
      try {
        bodies[b] = this.position(b, jdUt, calc);
      } catch (e) {
        // A Chebyshev-packed body (Chiron, fitted asteroids) outside its fitted
        // range throws RangeError. Omit it and report it rather than discarding
        // the whole chart; the analytic bodies still resolve. Any other error
        // (e.g. a missing data pack) is a real fault and propagates.
        if (e instanceof RangeError) unavailable.push(b);
        else throw e;
      }
    }
    const [asc, mc, armc, eps] = H.angles(this.data, jdUt, lat, lonEast);
    const [vtx, east] = H.vertexEastPoint(armc, lat * DEG, eps);
    const phi = lat * DEG;
    let used: HouseSystem = houseSystem;
    let cusps: number[];
    try {
      if (houseSystem === "placidus") {
        if (Math.abs(lat) >= 66.0) {
          throw new RangeError("placidus undefined above polar circles");
        }
        cusps = H.housesPlacidus(armc, phi, eps);
      } else if (houseSystem === "porphyry") {
        cusps = H.housesPorphyry(asc, mc);
      } else if (houseSystem === "equal") {
        cusps = H.housesEqual(asc);
      } else if (houseSystem === "whole_sign") {
        cusps = H.housesWholeSign(asc);
      } else if (houseSystem === "koch") {
        cusps = H.housesKoch(armc, phi, eps);
      } else if (houseSystem === "regiomontanus") {
        cusps = H.housesRegiomontanus(armc, phi, eps);
      } else if (houseSystem === "campanus") {
        cusps = H.housesCampanus(armc, phi, eps);
      } else if (houseSystem === "alcabitius") {
        cusps = H.housesAlcabitius(armc, phi, eps);
      } else if (houseSystem === "morinus") {
        cusps = H.housesMorinus(armc, phi, eps);
      } else if (houseSystem === "meridian") {
        cusps = H.housesMeridian(armc, phi, eps);
      } else if (houseSystem === "polich_page") {
        cusps = H.housesPolichPage(armc, phi, eps);
      } else if (houseSystem === "vehlow") {
        cusps = H.housesVehlow(armc, phi, eps);
      } else {
        throw new Error(`unknown house system '${houseSystem as string}' (valid: ${HOUSE_SYSTEMS.join(", ")})`);
      }
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      used = "whole_sign"; // Placidus/Koch undefined above polar circles
      cusps = H.housesWholeSign(asc);
    }
    const jde = jdTT(jdUt);
    let shift = 0.0;
    if (mode !== null) shift = this.ayanShift(jde, mode);
    const outDeg = (rad: number): number => mod(rad / DEG - shift, 360);
    let cuspsDeg: number[];
    if (mode !== null && used === "whole_sign") {
      // whole-sign cusps must stay sign-aligned in the sidereal zodiac
      const first = Math.floor(outDeg(asc) / 30) * 30.0;
      cuspsDeg = Array.from({ length: 12 }, (_, i) => mod(first + i * 30.0, 360));
    } else {
      cuspsDeg = cusps.map(outDeg);
    }
    // Enrich each position with chart-relative placement (house) and the
    // essential dignities of its sign, so callers don't recompute from cusps.
    const chartBodies: Record<string, ChartBody> = {};
    for (const b of names) {
      const p = bodies[b];
      if (!p) continue; // omitted: outside its fitted range (see `unavailable`)
      chartBodies[b] = {
        ...p,
        house: houseIndex(p.lon, cuspsDeg),
        dignities: dignities(b, Math.floor(mod(p.lon, 360) / 30)),
      };
    }
    return {
      jdUt,
      zodiac,
      houseSystem: used,
      houseSystemRequested: houseSystem,
      bodies: chartBodies as ChartBodies,
      unavailable,
      warnings: chartWarnings(jdUt, Object.keys(chartBodies), this.data),
      angles: {
        asc: outDeg(asc), mc: outDeg(mc),
        vertex: outDeg(vtx), eastPoint: outDeg(east),
      },
      cusps: cuspsDeg,
      aspects: findAspects(chartBodies, o.orbs ?? DEFAULT_ORBS, {
        separation: o.separation, aspects: o.aspects,
      }),
    };
  }
}

/**
 * Validity statements for a chart: which present bodies sit outside their
 * measured validated span at this instant, and whether delta-T uncertainty
 * is large enough to smear the fast movers. The analytic series keep
 * returning numbers out of range -- that silence was the problem; a 150 CE
 * chart used to succeed with unvalidated positions and a ~2.5 h delta-T
 * extrapolation and no signal anywhere. Compute, don't clamp: the chart
 * still succeeds, the warning is data.
 */
function chartWarnings(
  jdUt: number, present: string[], data: EngineData,
): ChartWarning[] {
  const year = jdYear(jdUt);
  const warnings: ChartWarning[] = [];
  for (const body of present) {
    const span = validatedSpanFor(body, data);
    if (span && (year < span.from || year > span.to)) {
      warnings.push({
        kind: "outside_validated_range", body, validated: span,
        text: `${body} is outside its validated range (${span.from}-${span.to}) `
          + "at this instant: the position is computed but not validated here",
      });
    }
  }
  // The angles rotate 0.25 deg per minute of clock error; the Moon moves
  // ~0.55 arcsec per second. Report sigma once it matters at chart scale
  // (>= 10 s, i.e. roughly pre-1700 epochs).
  const sigma = deltaTSigma(year);
  if (sigma >= 10) {
    const angleSmearDeg = Math.round((sigma / 60) * 0.25 * 100) / 100;
    const moonSmearArcmin = Math.round((sigma * 0.55 / 60) * 100) / 100;
    warnings.push({
      kind: "delta_t_uncertain",
      sigmaSeconds: Math.round(sigma),
      angleSmearDeg,
      moonSmearArcmin,
      text: `delta-T is uncertain by ~${Math.round(sigma)} s at this epoch `
        + `(Stephenson, Morrison & Hohenkerk 2016): the Ascendant/MC smear ~${angleSmearDeg} deg `
        + `and the Moon ~${moonSmearArcmin} arcmin, while the slow bodies are unaffected`,
    });
  }
  return warnings;
}

/** 1-based house for an ecliptic longitude (degrees) given the twelve cusp
 *  longitudes (degrees), wrapping across 0. */
function houseIndex(lon: number, cusps: number[]): number {
  for (let i = 0; i < 12; i++) {
    if (mod(lon - cusps[i], 360) < mod(cusps[(i + 1) % 12] - cusps[i], 360)) return i + 1;
  }
  return 12;
}

/** Options for {@link findAspects}. */
export interface FindAspectsOptions {
  /**
   * How to measure the separation between two bodies.
   *
   * `"longitude"` (the default) is the zodiacal aspect: difference in
   * ecliptic longitude, the tradition's primary object. `"spatial"` is the
   * true great-circle separation on the celestial sphere
   * ({@link angularSeparation3d}), accounting for ecliptic latitude — the
   * correction Robson describes for bodies with latitude, where "the aspects
   * to the body of a star with latitude do not fall in the zodiacal degrees
   * one would expect". The two answers coincide on the ecliptic and diverge
   * for the Moon, Pluto, the asteroids, and every fixed star; the default
   * stays `"longitude"` because the zodiacal aspect is the primary object
   * and the spatial separation is an opt-in refinement.
   */
  separation?: "longitude" | "spatial";
  /** Aspect angle table (name → degrees), defaulting to the five Ptolemaic
   *  {@link ASPECTS}. A caller may inject minors (`{ quincunx: 150, ... }`);
   *  each named aspect needs an orb in the orbs table or it is skipped. */
  aspects?: Record<string, number>;
}

export function findAspects(
  bodies: Record<string, Position>,
  orbs: Record<string, number> = DEFAULT_ORBS,
  opts: FindAspectsOptions = {},
): Aspect[] {
  // A *partial* orbs override merges over the defaults: `{ square: 5 }`
  // tightens squares without silently disabling the other four aspects
  // (`orb <= undefined` is false). A custom aspect table replaces ASPECTS
  // and reads orbs for its own names only.
  const table = opts.aspects ?? ASPECTS;
  const orbTable = opts.aspects ? orbs : { ...DEFAULT_ORBS, ...orbs };
  const spatial = opts.separation === "spatial";
  const out: Aspect[] = [];
  const names = Object.keys(bodies).filter((b) => !NOT_ASPECTABLE.has(b));
  const h = 0.25; // days; central difference for the spatial-phase rate
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i];
      const b = names[j];
      const e = mod(bodies[a].lon - bodies[b].lon + 180, 360) - 180; // signed gap
      const sep = spatial
        ? angularSeparation3d(bodies[a].lon, bodies[a].lat, bodies[b].lon, bodies[b].lat)
        : Math.abs(e);
      for (const [asp, angle] of Object.entries(table)) {
        const limit = orbTable[asp];
        if (limit === undefined) continue;
        const orb = Math.abs(sep - angle);
        if (orb <= limit) {
          const orbRounded = Math.round(orb * 100) / 100;
          const signedOrb = sep - angle;
          let phase: AspectPhase;
          if (Math.abs(signedOrb) < 1e-9) {
            phase = "exact";
          } else if (spatial) {
            // The spatial separation has no closed-form rate from longitude
            // speeds alone: differentiate it by advancing both bodies along
            // their lon/lat rates (latSpeed is engine-supplied; 0 when the
            // Position was injected without it).
            const sepAt = (dt: number) => angularSeparation3d(
              bodies[a].lon + bodies[a].speed * dt,
              bodies[a].lat + (bodies[a].latSpeed ?? 0) * dt,
              bodies[b].lon + bodies[b].speed * dt,
              bodies[b].lat + (bodies[b].latSpeed ?? 0) * dt,
            );
            const dSepDt = (sepAt(h) - sepAt(-h)) / (2 * h);
            const dAbsOrbDt = (signedOrb >= 0 ? 1 : -1) * dSepDt;
            phase = dAbsOrbDt < 0 ? "applying" : "separating";
          } else {
            // Applying/separating from the closing of the signed orb (matches
            // electional.aspectPhase); strength from the same rounded orb so a
            // consumer can reproduce it from .orb and the orb policy.
            const dAbsOrbDt = (signedOrb >= 0 ? 1 : -1) * (e >= 0 ? 1 : -1)
              * (bodies[a].speed - bodies[b].speed);
            phase = dAbsOrbDt < 0 ? "applying" : "separating";
          }
          out.push({
            a, b, aspect: asp, orb: orbRounded,
            phase, strength: Math.max(0, 1 - orbRounded / limit),
          });
        }
      }
    }
  }
  return out;
}

export function fmtLon(deg: number): string {
  // Normalize first: a raw or rounded longitude (e.g. exactly 360, or a small
  // negative) would otherwise index SIGNS out of range and render "undefined".
  const norm = mod(deg, 360);
  const sign = SIGNS[Math.floor(norm / 30)];
  const d = mod(norm, 30);
  const m = mod(d, 1) * 60;
  return `${String(Math.floor(d)).padStart(2)}°${String(Math.floor(m)).padStart(2, "0")}' ${sign}`;
}
