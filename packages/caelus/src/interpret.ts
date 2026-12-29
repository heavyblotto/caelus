/**
 * astroengine interpretation matching + resolver -- the plug for a content layer.
 *
 * The {@link interpretationContext} projection turns a chart into ranked fact
 * atoms; this layer lets a developer plug in *meaning*. A {@link Selector}
 * matches atoms (and reports which ones, so a claim carries its provenance); a
 * {@link Rule} pairs a selector with text; an {@link InterpretationSource}
 * bundles rules (a tradition, a house style, a third-party corpus). The engine
 * ships the contract and the resolver, never the content: {@link interpret}
 * runs sources against a context and returns a ranked {@link Reading}, each
 * entry tagged with the atom ids it rests on.
 *
 * Selectors read the projection directly, so they express the whole fact model
 * -- house, dignity, pattern membership, signature dominance, aspect phase and
 * strength -- which the geometric, time-only `query` predicates cannot.
 */
import type {
  FactAtom, InterpretationContext, ProgressedLunationPhase,
} from "./interpretation.js";

/** The result of a {@link Selector}: did it match, and on which atoms. */
export interface Match {
  matched: boolean;
  /** The atoms that satisfied the selector (the provenance). Empty for a
   *  satisfied absence test ({@link matchNone}). */
  atoms: FactAtom[];
}

/** Tests a whole {@link InterpretationContext} and reports the matching atoms. */
export type Selector = (ctx: InterpretationContext) => Match;

const hit = (atoms: FactAtom[]): Match => ({ matched: atoms.length > 0, atoms });

// ------------------------------------------------------------- atom selectors

/** Matches placement atoms by any subset of body / sign / house / retrograde /
 *  a held dignity. */
export function hasPlacement(filter: {
  body?: string; sign?: string; house?: number;
  retrograde?: boolean; dignity?: string;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "placement"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.sign === undefined || a.sign === filter.sign)
    && (filter.house === undefined || a.house === filter.house)
    && (filter.retrograde === undefined || a.retrograde === filter.retrograde)
    && (filter.dignity === undefined || a.dignities.includes(filter.dignity))));
}

/** Matches a point's zodiacal-degree atom by point (a body id, `"asc"`, or
 *  `"mc"`), sign, ordinal degree within the sign (1-30: a body at 14°30'
 *  Aries is in the 15th degree, the degree-symbol convention), and/or the
 *  ten-degree face index (1-3). */
export function hasDegree(filter: {
  point?: string; sign?: string; degree?: number; face?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "degree"
    && (filter.point === undefined || a.point === filter.point)
    && (filter.sign === undefined || a.sign === filter.sign)
    && (filter.degree === undefined || a.degree === filter.degree)
    && (filter.face === undefined || a.face === filter.face)));
}

/** Matches aspect atoms. `between` is an unordered pair; `minStrength` filters
 *  loose aspects; `phase` filters applying/separating. */
export function hasAspect(filter: {
  a?: string; b?: string; between?: [string, string];
  aspect?: string; phase?: string; minStrength?: number;
} = {}): Selector {
  const pair = filter.between ? [...filter.between].sort() : null;
  return (ctx) => hit(ctx.atoms.filter((at) => {
    if (at.kind !== "aspect") return false;
    if (filter.a !== undefined && at.a !== filter.a) return false;
    if (filter.b !== undefined && at.b !== filter.b) return false;
    if (pair && [at.a, at.b].sort().join() !== pair.join()) return false;
    if (filter.aspect !== undefined && at.aspect !== filter.aspect) return false;
    if (filter.phase !== undefined && at.phase !== filter.phase) return false;
    if (filter.minStrength !== undefined && at.strength < filter.minStrength) return false;
    return true;
  }));
}

/** Matches configuration atoms by kind and/or a participating body. */
export function hasPattern(filter: { kind?: string; body?: string } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "pattern"
    && (filter.kind === undefined || a.pattern === filter.kind)
    && (filter.body === undefined || a.bodies.includes(filter.body))));
}

/** Matches a structural-signature facet, e.g. `("element", "fire")`. */
export function hasSignature(facet: string, value?: string): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "signature" && a.facet === facet
    && (value === undefined || a.value === value)));
}

/** Matches an angle atom by which angle and/or its sign. */
export function hasAngle(angle: string, sign?: string): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "angle" && a.angle === angle
    && (sign === undefined || a.sign === sign)));
}

/** Matches planet-on-angle contact atoms by body, angle, and/or a maximum
 *  orb (degrees from exact conjunction with the angle point). */
export function hasAngleContact(filter: {
  body?: string; angle?: string; maxOrb?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "angleContact"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.angle === undefined || a.angle === filter.angle)
    && (filter.maxOrb === undefined || a.orb <= filter.maxOrb)));
}

/** Matches dispositor atoms by body, its dispositor, and/or the final flag
 *  (a body in its own domicile that terminates a dispositor chain). */
export function hasDispositor(filter: {
  body?: string; dispositor?: string; final?: boolean;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "dispositor"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.dispositor === undefined || a.dispositor === filter.dispositor)
    && (filter.final === undefined || a.final === filter.final)));
}

/** Matches a mutual reception, optionally involving a given body and/or the
 *  dignity it runs through (`by`: `"domicile"`, `"exaltation"`,
 *  `"triplicity"`, or a sorted mixed pair like `"domicile-exaltation"`). */
export function hasReception(filter: { body?: string; by?: string } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "reception"
    && (filter.body === undefined || a.bodies.includes(filter.body))
    && (filter.by === undefined || a.by === filter.by)));
}

/** Matches a fixed-star conjunction by the catalog star and/or the body on it. */
export function hasStar(filter: { body?: string; star?: string } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "star"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.star === undefined || a.star === filter.star)));
}

/** Matches a Hermetic lot by name, and/or its sign or house. */
export function hasLot(filter: { lot?: string; sign?: string; house?: number } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "lot"
    && (filter.lot === undefined || a.lot === filter.lot)
    && (filter.sign === undefined || a.sign === filter.sign)
    && (filter.house === undefined || a.house === filter.house)));
}

/** Matches transit-to-natal aspect atoms. */
export function hasTransit(filter: {
  transit?: string; natal?: string; aspect?: string; phase?: string; minStrength?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) => {
    if (a.kind !== "transit") return false;
    if (filter.transit !== undefined && a.transit !== filter.transit) return false;
    if (filter.natal !== undefined && a.natal !== filter.natal) return false;
    if (filter.aspect !== undefined && a.aspect !== filter.aspect) return false;
    if (filter.phase !== undefined && a.phase !== filter.phase) return false;
    if (filter.minStrength !== undefined && a.strength < filter.minStrength) return false;
    return true;
  }));
}

/** Matches transiting-body-in-natal-house atoms. */
export function hasTransitHouse(filter: {
  body?: string; house?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "transitHouse"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.house === undefined || a.house === filter.house)));
}

/** Matches station atoms near the context instant. */
export function hasStation(filter: {
  body?: string; direction?: "retrograde" | "direct";
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "station"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.direction === undefined || a.direction === filter.direction)));
}

/** Matches synastry aspect or house-overlay atoms. */
export function hasSynastry(filter: {
  mode?: "aspect" | "overlay"; a?: string; b?: string; aspect?: string;
  body?: string; partner?: "a" | "b"; house?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) => {
    if (a.kind !== "synastry") return false;
    if (filter.mode !== undefined && a.mode !== filter.mode) return false;
    if (filter.a !== undefined && a.a !== filter.a) return false;
    if (filter.b !== undefined && a.b !== filter.b) return false;
    if (filter.aspect !== undefined && a.aspect !== filter.aspect) return false;
    if (filter.body !== undefined && a.body !== filter.body) return false;
    if (filter.partner !== undefined && a.partner !== filter.partner) return false;
    if (filter.house !== undefined && a.house !== filter.house) return false;
    return true;
  }));
}

/** Matches a composite midpoint placement, by sign and/or by house in the
 *  composite frame. A house filter never matches when the composite has no
 *  frame, which is the honest outcome: without both birth times there is no
 *  composite house to be in. */
export function hasComposite(filter: {
  body?: string; sign?: string; house?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "composite"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.sign === undefined || a.sign === filter.sign)
    && (filter.house === undefined || a.house === filter.house)));
}

/** Matches an aspect between two bodies of the composite chart. Mirrors
 *  {@link hasAspect}: `a`/`b` are positional (the atom orders its pair by the
 *  engine's body order), `between` matches either way round. */
export function hasCompositeAspect(filter: {
  a?: string; b?: string; between?: [string, string];
  aspect?: string; minStrength?: number;
} = {}): Selector {
  const pair = filter.between ? [...filter.between].sort() : null;
  return (ctx) => hit(ctx.atoms.filter((at) => {
    if (at.kind !== "compositeAspect") return false;
    if (filter.a !== undefined && at.a !== filter.a) return false;
    if (filter.b !== undefined && at.b !== filter.b) return false;
    if (pair && [at.a, at.b].sort().join() !== pair.join()) return false;
    if (filter.aspect !== undefined && at.aspect !== filter.aspect) return false;
    if (filter.minStrength !== undefined && at.strength < filter.minStrength) return false;
    return true;
  }));
}

/** Matches an active time-lord period, optionally by the period's sign
 *  (profection sign, ZR sign), the profected house, or the enclosing
 *  period's lord (`under`), where the system carries them. */
export function hasTimelord(filter: {
  system?: "profection" | "zr" | "firdaria" | "dasha"; level?: string; lord?: string;
  sign?: string; house?: number; under?: string;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "timelord"
    && (filter.system === undefined || a.system === filter.system)
    && (filter.level === undefined || a.level === filter.level)
    && (filter.lord === undefined || a.lord === filter.lord)
    && (filter.sign === undefined || a.sign === filter.sign)
    && (filter.house === undefined || a.house === filter.house)
    && (filter.under === undefined || a.under === filter.under)));
}

/** Matches a planetary return in progress, optionally by which return it is
 *  (`nth` exactly, or `minNth` at least -- "third Saturn return or later"). */
export function hasReturn(filter: {
  body?: string; nth?: number; minNth?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "return"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.nth === undefined || a.nth === filter.nth)
    && (filter.minNth === undefined || a.nth >= filter.minNth)));
}

/** Matches a lunation near the context instant. `eclipse: true` requires any
 *  eclipse, `false` a plain lunation; `eclipseKind` narrows to solar/lunar;
 *  `onNatal` requires a named natal body under the lunation, `anyOnNatal`
 *  any at all. */
export function hasLunation(filter: {
  phase?: "new" | "full"; eclipse?: boolean; eclipseKind?: "solar" | "lunar";
  house?: number; onNatal?: string; anyOnNatal?: boolean;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "lunation"
    && (filter.phase === undefined || a.phase === filter.phase)
    && (filter.eclipse === undefined || (a.eclipse !== null) === filter.eclipse)
    && (filter.eclipseKind === undefined || a.eclipse === filter.eclipseKind)
    && (filter.house === undefined || a.house === filter.house)
    && (filter.onNatal === undefined || a.onNatal.includes(filter.onNatal))
    && (filter.anyOnNatal === undefined || (a.onNatal.length > 0) === filter.anyOnNatal)));
}

/** Matches a solar-condition fact (cazimi / combust / under the beams). */
export function hasSolarPhase(filter: {
  body?: string; phase?: "cazimi" | "combust" | "under_beams";
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "solarPhase"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.phase === undefined || a.phase === filter.phase)));
}

/** Matches finer essential-dignity facts (term, face, triplicity, almuten). */
export function hasDignityFine(filter: {
  facet?: "term" | "face" | "triplicity" | "almuten"; body?: string; ruler?: string;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "dignity"
    && (filter.facet === undefined || a.facet === filter.facet)
    && (filter.body === undefined || a.body === filter.body)
    && (filter.ruler === undefined || a.ruler === filter.ruler)));
}

/** Matches a nakshatra placement, optionally down to the pada (quarter). */
export function hasNakshatra(filter: {
  body?: string; name?: string; lord?: string; pada?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "nakshatra"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.name === undefined || a.name === filter.name)
    && (filter.lord === undefined || a.lord === filter.lord)
    && (filter.pada === undefined || a.pada === filter.pada)));
}

/** Matches a varga (divisional chart) placement. */
export function hasVarga(filter: { division?: number; body?: string; sign?: string } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "varga"
    && (filter.division === undefined || a.division === filter.division)
    && (filter.body === undefined || a.body === filter.body)
    && (filter.sign === undefined || a.sign === filter.sign)));
}

/** Matches a parallel or contraparallel of declination. `between` is an
 *  unordered pair; `body` matches either member; `declination` narrows to
 *  `"parallel"` or `"contraparallel"`. */
export function hasParallel(filter: {
  body?: string; between?: [string, string];
  declination?: "parallel" | "contraparallel"; maxOrb?: number;
} = {}): Selector {
  const pair = filter.between ? [...filter.between].sort() : null;
  return (ctx) => hit(ctx.atoms.filter((a) => {
    if (a.kind !== "parallel") return false;
    if (filter.body !== undefined && !a.bodies.includes(filter.body)) return false;
    if (pair && [a.a, a.b].sort().join() !== pair.join()) return false;
    if (filter.declination !== undefined && a.declination !== filter.declination) return false;
    if (filter.maxOrb !== undefined && a.orb > filter.maxOrb) return false;
    return true;
  }));
}

/** Matches an out-of-bounds body (declination beyond the obliquity). */
export function hasOutOfBounds(filter: { body?: string; minMargin?: number } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "outOfBounds"
    && (filter.body === undefined || a.body === filter.body)
    && (filter.minMargin === undefined || a.margin >= filter.minMargin)));
}

/** Matches a classical yoga. */
export function hasYoga(filter: { yoga?: string; body?: string } = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "yoga"
    && (filter.yoga === undefined || a.yoga === filter.yoga)
    && (filter.body === undefined || a.bodies.includes(filter.body))));
}

/** Matches a Solar or Lunar Return chart atom by returnKind, point, sign, and/or house. */
export function hasReturnChart(filter: {
  returnKind?: "solar" | "lunar";
  point?: "asc" | "sun" | "moon";
  sign?: string;
  house?: number;
} = {}): Selector {
  const wantSign = filter.sign?.toLowerCase();
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "returnChart"
    && (filter.returnKind === undefined || a.returnKind === filter.returnKind)
    && (filter.point === undefined || a.point === filter.point)
    && (wantSign === undefined || a.sign?.toLowerCase() === wantSign)
    && (filter.house === undefined || a.house === filter.house)));
}

/** Matches a relocated angle or astrocartography planet-on-angle line atom. */
export function hasLocational(filter: {
  mode?: "line" | "relocatedAngle";
  body?: string;
  angle?: "asc" | "dsc" | "mc" | "ic";
  sign?: string;
  maxOrb?: number;
} = {}): Selector {
  const wantSign = filter.sign?.toLowerCase();
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "locational"
    && (filter.mode === undefined || a.mode === filter.mode)
    && (filter.body === undefined || a.body === filter.body)
    && (filter.angle === undefined || a.angle === filter.angle)
    && (wantSign === undefined || a.sign?.toLowerCase() === wantSign)
    && (filter.maxOrb === undefined || (a.orb !== undefined && a.orb <= filter.maxOrb))));
}

/** Matches a secondary-progression placement, lunation phase, or aspect atom. */
export function hasProgression(filter: {
  mode?: "placement" | "lunation" | "aspect";
  body?: string;
  sign?: string;
  house?: number;
  phase?: ProgressedLunationPhase;
  natal?: string;
  aspect?: string;
  maxOrb?: number;
} = {}): Selector {
  const wantSign = filter.sign?.toLowerCase();
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "progression"
    && (filter.mode === undefined || a.mode === filter.mode)
    && (filter.body === undefined || a.body === filter.body)
    && (wantSign === undefined || a.sign?.toLowerCase() === wantSign)
    && (filter.house === undefined || a.house === filter.house)
    && (filter.phase === undefined || a.phase === filter.phase)
    && (filter.natal === undefined || a.natal === filter.natal)
    && (filter.aspect === undefined || a.aspect === filter.aspect)
    && (filter.maxOrb === undefined || (a.orb !== undefined && a.orb <= filter.maxOrb))));
}

/** Matches a solar-arc directed planet-to-angle or hard-aspect-to-natal atom. */
export function hasSolarArc(filter: {
  mode?: "angle" | "aspect";
  body?: string;
  angle?: "asc" | "dsc" | "mc" | "ic";
  natal?: string;
  aspect?: "conjunction" | "square" | "opposition";
  maxOrb?: number;
} = {}): Selector {
  return (ctx) => hit(ctx.atoms.filter((a) =>
    a.kind === "solarArc"
    && (filter.mode === undefined || a.mode === filter.mode)
    && (filter.body === undefined || a.body === filter.body)
    && (filter.angle === undefined || a.angle === filter.angle)
    && (filter.natal === undefined || a.natal === filter.natal)
    && (filter.aspect === undefined || a.aspect === filter.aspect)
    && (filter.maxOrb === undefined || a.orb <= filter.maxOrb)));
}

// ----------------------------------------------------------------- combinators

/** Matches only when every selector matches; returns the union of their atoms. */
export function matchAll(...sels: Selector[]): Selector {
  return (ctx) => {
    const parts = sels.map((s) => s(ctx));
    return parts.every((p) => p.matched)
      ? { matched: true, atoms: dedupe(parts.flatMap((p) => p.atoms)) }
      : { matched: false, atoms: [] };
  };
}

/** Matches when any selector matches; returns the atoms from those that did. */
export function matchAny(...sels: Selector[]): Selector {
  return (ctx) => {
    const matched = sels.map((s) => s(ctx)).filter((p) => p.matched);
    return matched.length
      ? { matched: true, atoms: dedupe(matched.flatMap((p) => p.atoms)) }
      : { matched: false, atoms: [] };
  };
}

/** Matches when the selector does NOT match (an absence test); no atoms. */
export function matchNone(sel: Selector): Selector {
  return (ctx) => ({ matched: !sel(ctx).matched, atoms: [] });
}

function dedupe(atoms: FactAtom[]): FactAtom[] {
  const seen = new Set<string>();
  return atoms.filter((a) => (seen.has(a.id) ? false : seen.add(a.id)));
}

// --------------------------------------------------------------- rules + source

/** One interpretation: a condition and the text it licenses. */
export interface Rule {
  /** Stable id, unique within its source. */
  id: string;
  /** The condition over the fact projection. */
  when: Selector;
  /** The interpretation text, or a function of the match for templating. */
  text: string | ((match: Match, ctx: InterpretationContext) => string);
  /** Multiplies the matched atoms' salience when ranking (default 1). */
  weight?: number;
  /** Free-form labels (theme, polarity, ...) carried through to the entry. */
  tags?: string[];
}

/** A pluggable corpus of rules: a tradition, a house style, a third party. */
export interface InterpretationSource {
  id: string;
  version: string;
  rules: Rule[];
}

/** One licensed statement in a {@link Reading}, with its provenance. */
export interface ReadingEntry {
  /** `"<source>/<rule>"`. */
  id: string;
  source: string;
  rule: string;
  text: string;
  /** Ids of the fact atoms this entry rests on -- the audit trail. */
  atomIds: string[];
  /** Sum of the matched atoms' salience times the rule weight. */
  salience: number;
  tags?: string[];
}

/** A resolved interpretation: ranked entries, each citing its facts. */
export interface Reading {
  jdUt: number;
  entries: ReadingEntry[];
}

/**
 * Run interpretation sources against a fact projection and return a ranked
 * {@link Reading}. Each rule whose selector matches emits an entry carrying the
 * matched atom ids (provenance) and a salience = sum of those atoms' salience x
 * the rule weight. The engine never ships the content: the sources are the
 * caller's.
 *
 * @param ctx A projection from {@link interpretationContext}.
 * @param sources One or more {@link InterpretationSource} corpora.
 * @returns The {@link Reading}; entries are sorted by descending salience.
 */
export function interpret(
  ctx: InterpretationContext, sources: InterpretationSource[],
): Reading {
  const entries: ReadingEntry[] = [];
  for (const src of sources) {
    for (const rule of src.rules) {
      const m = rule.when(ctx);
      if (!m.matched) continue;
      const text = typeof rule.text === "function" ? rule.text(m, ctx) : rule.text;
      const salience = m.atoms.reduce((s, a) => s + a.salience, 0) * (rule.weight ?? 1);
      entries.push({
        id: `${src.id}/${rule.id}`, source: src.id, rule: rule.id, text,
        atomIds: m.atoms.map((a) => a.id), salience, tags: rule.tags,
      });
    }
  }
  entries.sort((p, q) => q.salience - p.salience || (p.id < q.id ? -1 : 1));
  return { jdUt: ctx.jdUt, entries };
}

// ----------------------------------------------------------------- reconcile

/** Entries about the same facts, gathered. */
export interface ReadingGroup {
  /** Union of the group's cited atom ids -- the facts it is about. */
  atomIds: string[];
  /** Member entries, highest salience first. */
  entries: ReadingEntry[];
  /** Distinct tags across the members. */
  tags: string[];
  /** True when a declared conflicting tag-pair both appear (the corpus made
   *  opposing claims about the same facts). */
  contested: boolean;
  /** The group's salience (its strongest entry). */
  salience: number;
}

export interface ReconcileOptions {
  /** Tag pairs that contradict, e.g. `[["affirming", "challenging"]]`. */
  conflicts?: [string, string][];
  /** Drop an entry whose `text` duplicates a higher-salience one. */
  dedupe?: boolean;
}

/**
 * Group a {@link Reading}'s entries by the facts they share, so statements about
 * the same atoms surface together rather than scattered through a flat list --
 * the substrate for "everything said about this placement" and for spotting
 * contention. Entries are connected when their cited atoms overlap; an entry
 * citing nothing (an absence rule) stands alone. A group is `contested` when a
 * declared conflicting tag-pair both appear in it.
 *
 * Semantic contradiction is the corpus author's to declare (via `tags` +
 * `conflicts`); the resolver does the bookkeeping, not the judgement.
 *
 * @param reading A reading from {@link interpret}.
 * @param opts Conflicting tag pairs and optional text de-duplication.
 * @returns Groups sorted by descending salience.
 */
export function reconcile(
  reading: Reading, opts: ReconcileOptions = {},
): ReadingGroup[] {
  let entries = reading.entries;
  if (opts.dedupe) {
    const seen = new Set<string>(); // entries arrive salience-sorted: keep first
    entries = entries.filter((e) => (seen.has(e.text) ? false : seen.add(e.text)));
  }
  // Union-find over entries that share an atom id.
  const parent = entries.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const firstByAtom = new Map<string, number>();
  entries.forEach((e, i) => {
    for (const id of e.atomIds) {
      const seen = firstByAtom.get(id);
      if (seen === undefined) firstByAtom.set(id, i);
      else parent[find(i)] = find(seen);
    }
  });
  const buckets = new Map<number, ReadingEntry[]>();
  entries.forEach((e, i) => {
    const r = find(i);
    (buckets.get(r) ?? buckets.set(r, []).get(r)!).push(e);
  });
  const conflicts = opts.conflicts ?? [];
  const groups: ReadingGroup[] = [...buckets.values()].map((es) => {
    es.sort((a, b) => b.salience - a.salience || (a.id < b.id ? -1 : 1));
    const tags = [...new Set(es.flatMap((e) => e.tags ?? []))];
    return {
      atomIds: [...new Set(es.flatMap((e) => e.atomIds))],
      entries: es, tags,
      contested: conflicts.some(([x, y]) => tags.includes(x) && tags.includes(y)),
      salience: Math.max(...es.map((e) => e.salience)),
    };
  });
  groups.sort((a, b) => b.salience - a.salience
    || (a.atomIds.join() < b.atomIds.join() ? -1 : 1));
  return groups;
}
