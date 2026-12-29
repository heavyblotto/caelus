"""astroengine.aspect_sets -- one model for the aspects within and between
charts, with filtering, pattern matching, similarity, and aggregates over it.

An aspect set is the list of aspects among one or more named charts: a natal
chart alone, a natal chart with a transiting sky, or two charts in synastry.
Every aspect records which chart each end belongs to, so the same functions
work on all three:

- filter_aspects       aspects that meet a condition
- match_aspects        several aspects at once, joined by variables
- search_aspect_sets   the same match over a collection
- aspect_similarity    how alike two sets are, and which aspects they share
- rank_aspect_sets     a collection ordered by likeness to a target
- aspect_stats         how often each aspect occurs in a collection
- aspect_cooccurrence  which aspects occur together
- aspect_pattern       a pattern as a query.when() predicate
- search_similar_aspects  the dates whose aspects are most like a target's

Unlike features.chart_features, which compares positions, aspect similarity
does not change when a whole chart is rotated around the zodiac.

Pure geometry; no interpretation. Orbs are not rounded here. The TS port
(aspect-sets.ts) reproduces every value, pinned by aspect-sets-golden.json.
"""
import math

from .chart import ASPECTS, BODIES, DEFAULT_ORBS, NOT_ASPECTABLE
from .electional import aspect_phase, separation

# Orb caps for aspects between charts, matching the relational layer.
TRANSIT_ORB = 3.0
SYNASTRY_ORB = 4.0

# Named aspect tables and default minor orbs for custom `aspects` / `orbs`
# callers (mirrors TS `QUERY_ASPECTS` and Wave 6-10 minor aspect support).
QUERY_ASPECTS = {
    "conjunction": 0.0,
    "semisextile": 30.0,
    "sextile": 60.0,
    "square": 90.0,
    "trine": 120.0,
    "quincunx": 150.0,
    "opposition": 180.0,
}
MINOR_ASPECTS = {
    "semisextile": 30.0,
    "semisquare": 45.0,
    "quintile": 72.0,
    "sesquiquadrate": 135.0,
    "biquintile": 144.0,
    "quincunx": 150.0,
}
EXTENDED_ASPECTS = {
    **{k: float(v) for k, v in ASPECTS.items()},
    **MINOR_ASPECTS,
}
DEFAULT_MINOR_ORBS = {
    "semisextile": 2.0,
    "semisquare": 2.0,
    "quintile": 2.0,
    "sesquiquadrate": 2.0,
    "biquintile": 2.0,
    "quincunx": 2.0,
}
EXTENDED_ORBS = {
    **{k: float(v) for k, v in DEFAULT_ORBS.items()},
    **DEFAULT_MINOR_ORBS,
}

_ANGLES = ("asc", "mc")
_ASPECTABLE = [b for b in BODIES if b not in NOT_ASPECTABLE]
_GROUPINGS = ("aspect", "pair", "kind", "point")
_FLOOR = -360.0
# Ceilings on work, in comparisons: for one match, and for one evaluation of a
# time pattern.
_MATCH_STEPS = 5_000_000
_PATTERN_STEPS = 500_000
_TOO_OPEN = ("pattern has too many combinations; name charts or bodies, "
             "or join the clauses with variables")


# ---------------------------------------------------------------- building
def _orb_table(aspects, orbs):
    """(name, angle, orb) rows. A partial orbs dict merges over DEFAULT_ORBS; a
    custom aspect table reads orbs for its own names only (as find_aspects)."""
    table = ASPECTS if aspects is None else aspects
    limits = {**DEFAULT_ORBS, **(orbs or {})} if aspects is None else (orbs or {})
    return [(n, float(a), float(limits[n])) for n, a in table.items() if n in limits]


def _layer_points(layer, bodies):
    """(body, lon, speed) for each selected body the layer has. "asc" and "mc"
    are read from the chart's angles, and only when asked for by name."""
    have = layer["bodies"]
    names = [b for b in have if b not in NOT_ASPECTABLE] if bodies is None else bodies
    out = []
    for b in names:
        if b in have:
            out.append((b, have[b]["lon"] % 360.0, have[b].get("speed")))
        elif b in _ANGLES and layer.get("angles"):
            out.append((b, layer["angles"][b] % 360.0, None))
    return out


def _check_names(names):
    for n in names:
        if not n or "." in n or n.startswith("?") or n == "*":
            raise ValueError(f"invalid chart name {n!r}")


def _check_zodiacs(layers):
    zodiacs = {layer["zodiac"] for layer in layers.values() if layer.get("zodiac")}
    if len(zodiacs) > 1:
        raise ValueError(f"charts use different zodiacs: {', '.join(sorted(zodiacs))}")
    return zodiacs.pop() if zodiacs else None


def _pair_set(pairs, names):
    if pairs is None:
        return None
    for p in pairs:
        for n in p:
            if n not in names:
                raise ValueError(f"unknown chart {n!r}")
    return {tuple(sorted(p)) for p in pairs}


def _allowed(pair_set, a, b):
    return pair_set is None or tuple(sorted((a, b))) in pair_set


def aspect_set(layers, bodies=None, aspects=None, orbs=None, cross_orb=None,
               pairs=None, moving=(), id=None):
    """The aspects within and between named charts.

    ``layers`` maps a chart name to a chart, or to any dict with ``bodies``.
    ``cross_orb`` caps the orb of aspects between charts. ``pairs`` limits which
    charts are compared, e.g. ``[("natal", "transit")]``; a chart paired with
    itself means its own aspects. ``moving`` names the charts whose motion
    counts between charts: with none, those aspects have no phase.
    """
    names = list(layers)
    _check_names(names)
    _check_zodiacs(layers)
    pair_set = _pair_set(pairs, names)
    table = _orb_table(aspects, orbs)
    points = [(n, *p) for n in names for p in _layer_points(layers[n], bodies)]
    out = []
    for i, (ca, a, lon_a, sp_a) in enumerate(points):
        for cb, b, lon_b, sp_b in points[i + 1:]:
            if not _allowed(pair_set, ca, cb):
                continue
            va, vb = sp_a, sp_b
            if ca != cb:
                if ca in moving or cb in moving:
                    va = sp_a if ca in moving else 0.0
                    vb = sp_b if cb in moving else 0.0
                else:
                    va = vb = None
            sep = separation(lon_a, lon_b)
            for name, angle, orb_limit in table:
                limit = orb_limit
                if ca != cb and cross_orb is not None:
                    limit = min(limit, cross_orb)
                orb = abs(sep - angle)
                if orb > limit:
                    continue
                phase = None
                if va is not None and vb is not None:
                    phase = aspect_phase(lon_a, va, lon_b, vb, angle)
                out.append({
                    "chart_a": ca, "a": a, "chart_b": cb, "b": b,
                    "aspect": name, "orb": orb, "phase": phase,
                    "strength": 1.0 - orb / limit if limit > 0 else 1.0,
                })
    return {"id": id, "charts": names, "aspects": out}


def natal_aspect_set(chart, **opts):
    """The aspects within one chart, named "natal"."""
    return aspect_set({"natal": chart}, **opts)


def transit_aspect_set(natal, transit, **opts):
    """Charts "natal" and "transit": the aspects within each and between them.
    Aspects between them are capped at a 3 degree orb."""
    opts = {"cross_orb": TRANSIT_ORB, "moving": ("transit",), **opts}
    return aspect_set({"natal": natal, "transit": transit}, **opts)


def synastry_aspect_set(a, b, **opts):
    """Charts "a" and "b". By default only the aspects between them, capped at
    a 4 degree orb; pass ``pairs`` to include each chart's own aspects."""
    opts = {"cross_orb": SYNASTRY_ORB, "pairs": [("a", "b")], **opts}
    return aspect_set({"a": a, "b": b}, **opts)


def sky_layer(engine, jd_ut, bodies=None, zodiac="tropical"):
    """The sky at an instant as a chart layer, without houses or a location."""
    out = {}
    for b in (_ASPECTABLE if bodies is None else bodies):
        p = engine.position(b, jd_ut, zodiac=zodiac)
        out[b] = {"lon": p["lon"], "speed": p["speed"]}
    return {"bodies": out, "zodiac": zodiac}


# ---------------------------------------------------------------- selecting
def _parse_one(sel, charts):
    """(chart|None, body|None, variable|None) from "sun", "natal.sun",
    "natal.*", "?x", "natal.?x", or "*"."""
    chart, dot, rest = sel.partition(".")
    if not dot:
        chart, rest = None, sel
    elif chart == "*":
        chart = None
    if not rest or (chart is not None and chart not in charts):
        raise ValueError(f"unknown chart in selector {sel!r}")
    if rest.startswith("?"):
        if len(rest) == 1:
            raise ValueError(f"unnamed variable in selector {sel!r}")
        return (chart, None, rest[1:])
    return (chart, None if rest == "*" else rest, None)


def _parse(sel, charts):
    if sel is None:
        return [(None, None, None)]
    if isinstance(sel, str):
        return [_parse_one(sel, charts)]
    out = [_parse_one(s, charts) for s in sel]
    if any(v is not None for _, _, v in out):
        raise ValueError("a list of selectors cannot contain a variable")
    return out


def _bind(sels, chart, body, binding):
    """The binding extended so that a selector accepts this point, or None.
    Different variables always stand for different points."""
    for c, b, var in sels:
        if (c is not None and c != chart) or (b is not None and b != body):
            continue
        if var is None:
            return binding
        ref = f"{chart}.{body}"
        if var in binding:
            if binding[var] == ref:
                return binding
        elif ref not in binding.values():
            return {**binding, var: ref}
    return None


def _names(v):
    return None if v is None else ([v] if isinstance(v, str) else list(v))


def _compile(clause, charts):
    return {
        "a": _parse(clause.get("a"), charts),
        "b": _parse(clause.get("b"), charts),
        "aspect": _names(clause.get("aspect")),
        "phase": _names(clause.get("phase")),
        "max_orb": clause.get("max_orb"),
        "absent": bool(clause.get("absent")),
    }


def _variables(q):
    return [v for _, _, v in q["a"] + q["b"] if v is not None]


def _connected_first(clauses):
    """Clauses ordered so that each shares as many variables as it can with
    those before it. The result is the same; the search is much smaller."""
    left, out, known = list(clauses), [], set()
    while left:
        shared = [sum(v in known for v in _variables(c[0])) for c in left]
        c = left.pop(shared.index(max(shared)))
        known.update(_variables(c[0]))
        out.append(c)
    return out


def _edge_bindings(q, e, binding):
    """Each way a compiled clause fits an aspect. Aspects have no direction, so
    both orientations are tried."""
    if q["aspect"] is not None and e["aspect"] not in q["aspect"]:
        return []
    if q["phase"] is not None and e["phase"] not in q["phase"]:
        return []
    if q["max_orb"] is not None and e["orb"] > q["max_orb"]:
        return []
    out = []
    p, r = (e["chart_a"], e["a"]), (e["chart_b"], e["b"])
    for first, second in ((p, r), (r, p)):
        got = _bind(q["a"], *first, binding)
        if got is not None:
            got = _bind(q["b"], *second, got)
        if got is not None and got not in out:
            out.append(got)
    return out


def filter_aspects(aset, clause):
    """The aspects in a set that meet one clause.

    A clause may give ``a`` and ``b`` (selectors for the two ends, in either
    order), ``aspect``, ``max_orb``, and ``phase``. A selector is "sun",
    "natal.sun", "natal.*", "*", or a list of these.
    """
    q = _compile(clause, aset["charts"])
    return [e for e in aset["aspects"] if _edge_bindings(q, e, {})]


def match_aspects(aset, clauses, limit=None, max_steps=_MATCH_STEPS):
    """Every way a list of clauses can hold together in one set.

    A selector written "?x" is a variable: it stands for the same point in every
    clause, and different variables stand for different points. A clause with
    ``absent`` holds when no aspect fits it. Matches that use the same aspects
    are reported once. Returns ``[{"bindings", "aspects"}]``, with one aspect
    per clause that is not ``absent``. Raises after ``max_steps`` comparisons, so
    that a pattern matching almost anything cannot run for a very long time.
    """
    if not clauses:
        raise ValueError("match needs at least one clause")
    compiled = [_compile(c, aset["charts"]) for c in clauses]
    wanted = [q for q in compiled if not q["absent"]]
    unwanted = [q for q in compiled if q["absent"]]
    edges = aset["aspects"]
    out, seen, steps = [], set(), 0

    def walk(i, binding, used):
        nonlocal steps
        if limit is not None and len(out) >= limit:
            return
        if i == len(wanted):
            key = tuple(sorted(set(used)))
            if key in seen or any(
                    _edge_bindings(q, e, binding) for q in unwanted for e in edges):
                return
            seen.add(key)
            out.append({"bindings": binding, "aspects": [edges[k] for k in used]})
            return
        steps += len(edges)
        if steps > max_steps:
            raise ValueError(_TOO_OPEN)
        for k, e in enumerate(edges):
            for got in _edge_bindings(wanted[i], e, binding):
                walk(i + 1, got, used + [k])

    walk(0, {}, [])
    return out


def search_aspect_sets(sets, clauses):
    """The sets in a collection that match, as ``[{"index", "id", "matches"}]``."""
    out = []
    for i, s in enumerate(sets):
        m = match_aspects(s, clauses)
        if m:
            out.append({"index": i, "id": s["id"], "matches": m})
    return out


# ---------------------------------------------------------------- similarity
def _pair_key(ca, a, cb, b):
    return "|".join(sorted((f"{ca}.{a}", f"{cb}.{b}")))


def aspect_key(e):
    """An aspect's identity without its orb, e.g. "natal.moon|natal.sun|trine".
    The two points are sorted, so the order of the ends does not matter."""
    return f'{_pair_key(e["chart_a"], e["a"], e["chart_b"], e["b"])}|{e["aspect"]}'


def _vector(aset, weights, rarity, rename):
    out = {}
    for e in aset["aspects"]:
        ca, cb = rename.get(e["chart_a"], e["chart_a"]), rename.get(e["chart_b"], e["chart_b"])
        key = f'{_pair_key(ca, e["a"], cb, e["b"])}|{e["aspect"]}'
        w = weights.get(e["a"], 1.0) * weights.get(e["b"], 1.0)
        out[key] = (e["strength"], w if rarity is None else w * rarity(key))
    return out


def _rarity(background):
    if background is None:
        return None
    if background["group_by"] != "aspect":
        raise ValueError('background must be aspect_stats grouped by "aspect"')
    n = background["count"]
    sets = {r["key"]: r["sets"] for r in background["rows"]}
    return lambda key: math.log((n + 1.0) / (sets.get(key, 0) + 1.0))


def _score(va, vb):
    dot = na = nb = 0.0
    for key, (s, w) in va.items():
        na += w * s * s
        if key in vb:
            dot += w * s * vb[key][0]
    for s, w in vb.values():
        nb += w * s * s
    if na <= 0.0 or nb <= 0.0:
        return 0.0
    return min(1.0, dot / (math.sqrt(na) * math.sqrt(nb)))


def aspect_similarity(a, b, weights=None, background=None, either_way=False):
    """How alike two aspect sets are, from 0 (nothing shared) to 1 (the same).

    The score is the cosine similarity of the two lists of aspect strengths, so
    a tight aspect counts for more than a wide one. ``weights`` scales each
    body. ``background``, from ``aspect_stats``, scales each aspect by how rare
    it is there: ``ln((count + 1) / (sets + 1))``. ``either_way`` also compares
    with b's two chart names exchanged and keeps the better score, for synastry
    where which person is "a" is arbitrary.
    """
    rarity = _rarity(background)
    va = _vector(a, weights or {}, rarity, {})
    vb = _vector(b, weights or {}, rarity, {})
    score, swapped = _score(va, vb), False
    if either_way:
        if len(b["charts"]) != 2:
            raise ValueError("either_way needs a set of exactly two charts")
        x, y = b["charts"]
        other = _vector(b, weights or {}, rarity, {x: y, y: x})
        s = _score(va, other)
        if s > score:
            vb, score, swapped = other, s, True
    return {
        "score": score, "swapped": swapped,
        "shared": sorted(k for k in va if k in vb),
        "only_a": sorted(k for k in va if k not in vb),
        "only_b": sorted(k for k in vb if k not in va),
    }


def rank_aspect_sets(target, sets, limit=None, min_score=None, **opts):
    """A collection ordered by similarity to ``target``, best first. Ties keep
    collection order. Options are those of ``aspect_similarity``."""
    out = []
    for i, s in enumerate(sets):
        r = aspect_similarity(target, s, **opts)
        if min_score is None or r["score"] >= min_score:
            out.append({"index": i, "id": s["id"], **r})
    out.sort(key=lambda r: (-r["score"], r["index"]))
    return out if limit is None else out[:limit]


# ---------------------------------------------------------------- aggregates
def _group_keys(e, group_by):
    if group_by == "aspect":
        return [aspect_key(e)]
    if group_by == "pair":
        return [_pair_key(e["chart_a"], e["a"], e["chart_b"], e["b"])]
    if group_by == "kind":
        return [e["aspect"]]
    return [f'{e["chart_a"]}.{e["a"]}', f'{e["chart_b"]}.{e["b"]}']


def aspect_stats(sets, group_by="aspect"):
    """How often aspects occur in a collection.

    ``group_by`` is "aspect" (two points and the aspect), "pair" (two points),
    "kind" (the aspect alone), or "point" (one end). Each row has ``sets`` (how
    many sets contain it), ``frequency`` (that as a share of the collection),
    ``total`` (occurrences), ``mean_orb``, and ``mean_strength``. Rows are
    sorted by ``sets``, then ``total``, then key.
    """
    if group_by not in _GROUPINGS:
        raise ValueError(f"unknown grouping {group_by!r}")
    acc = {}
    for i, s in enumerate(sets):
        for e in s["aspects"]:
            for key in _group_keys(e, group_by):
                r = acc.setdefault(key, [0, 0, 0.0, 0.0, -1])
                if r[4] != i:
                    r[0] += 1
                    r[4] = i
                r[1] += 1
                r[2] += e["orb"]
                r[3] += e["strength"]
    rows = [{"key": k, "sets": n, "frequency": n / len(sets), "total": t,
             "mean_orb": o / t, "mean_strength": st / t}
            for k, (n, t, o, st, _) in acc.items()]
    rows.sort(key=lambda r: (-r["sets"], -r["total"], r["key"]))
    return {"count": len(sets), "group_by": group_by, "rows": rows}


def aspect_cooccurrence(sets, min_sets=2):
    """Which aspects occur together in a collection.

    Each row has the two aspect keys, ``sets`` (how many sets contain both),
    ``expected`` (how many would if the two were independent), and ``lift``
    (``sets / expected``). Aspects that share a point are not independent, and
    neither are those of slow bodies in charts from the same years.
    """
    single, both = {}, {}
    for s in sets:
        keys = sorted({aspect_key(e) for e in s["aspects"]})
        for i, k in enumerate(keys):
            single[k] = single.get(k, 0) + 1
            for m in keys[i + 1:]:
                both[(k, m)] = both.get((k, m), 0) + 1
    rows = []
    for (k, m), n in both.items():
        if n < min_sets:
            continue
        expected = single[k] * single[m] / len(sets)
        rows.append({"a": k, "b": m, "sets": n, "expected": expected, "lift": n / expected})
    rows.sort(key=lambda r: (-r["sets"], -r["lift"], r["a"], r["b"]))
    return rows


# ---------------------------------------------------------------- over time
def _time_layers(fixed, moving, bodies, moving_bodies):
    """The fixed charts reduced to their selected points, the chart names, the
    fixed charts' zodiac, and the bodies of the moving sky."""
    fixed = fixed or {}
    if moving in fixed:
        raise ValueError(f"chart {moving!r} is both fixed and moving")
    names = list(fixed) + [moving]
    _check_names(names)
    zodiac = _check_zodiacs(fixed)
    points = {n: {"bodies": {b: {"lon": lon} for b, lon, _ in _layer_points(fixed[n], bodies)}}
              for n in fixed}
    sky = moving_bodies if moving_bodies is not None else bodies
    sky = [b for b in (_ASPECTABLE if sky is None else sky) if b not in _ANGLES]
    return points, names, zodiac, sky


def aspect_pattern(clauses, fixed=None, moving="transit", bodies=None,
                   aspects=None, orbs=None, cross_orb=TRANSIT_ORB, pairs=None,
                   zodiac=None, moving_bodies=None):
    """The clauses of ``match_aspects`` as a predicate for ``query.when``.

    ``moving`` names the sky at the time being tested, and ``fixed`` maps names
    to charts that do not change, such as a natal chart. ``moving_bodies`` gives
    the moving sky its own bodies in place of ``bodies``. The predicate is true
    exactly when ``match_aspects`` would find a match at that instant under the
    same options. ``phase`` is not supported, because it has no margin.
    """
    if not clauses:
        raise ValueError("pattern needs at least one clause")
    fixed, names, found, sky = _time_layers(fixed, moving, bodies, moving_bodies)
    if zodiac is not None and found is not None and zodiac != found:
        raise ValueError(f"charts use different zodiacs: {', '.join(sorted((zodiac, found)))}")
    zodiac = zodiac or found or "tropical"
    pair_set = _pair_set(pairs, names)
    table = _orb_table(aspects, orbs)
    points = [(n, b, p["lon"]) for n in fixed for b, p in fixed[n]["bodies"].items()]
    points += [(moving, b, None) for b in sky]

    def bind_pair(q, i, j, binding):
        got = _bind(q["a"], points[i][0], points[i][1], binding)
        return None if got is None else _bind(q["b"], points[j][0], points[j][1], got)

    compiled = []
    for c in clauses:
        q = _compile(c, names)
        if q["phase"] is not None:
            raise ValueError("phase cannot be used in a time pattern")
        cands = []
        for i, p in enumerate(points):
            for j, r in enumerate(points):
                if (i != j and _allowed(pair_set, p[0], r[0])
                        and bind_pair(q, i, j, {}) is not None):
                    cands.append((i, j))
        rows = []
        for cross in (False, True):
            lim = [(angle, orb) for name, angle, orb in table
                   if q["aspect"] is None or name in q["aspect"]]
            if cross and cross_orb is not None:
                lim = [(angle, min(orb, cross_orb)) for angle, orb in lim]
            if q["max_orb"] is not None:
                lim = [(angle, min(orb, q["max_orb"])) for angle, orb in lim]
            rows.append(lim)
        compiled.append((q, cands, rows))
    wanted = _connected_first([c for c in compiled if not c[0]["absent"]])
    unwanted = [c for c in compiled if c[0]["absent"]]
    possible = all(cands for _, cands, _ in wanted)
    needed = {k for _, cands, _ in compiled for pair in cands for k in pair}
    live = [k for k in sorted(needed) if points[k][2] is None]

    def margins(clause, lons):
        _, cands, rows = clause
        out = []
        for i, j in cands:
            sep = separation(lons[i], lons[j])
            best = _FLOOR
            for angle, orb in rows[points[i][0] != points[j][0]]:
                best = max(best, orb - abs(sep - angle))
            out.append((best, i, j))
        out.sort(key=lambda m: -m[0])
        return out

    def predicate(engine, t):
        if not possible:
            return _FLOOR
        lons = {k: points[k][2] for k in needed}
        for k in live:
            lons[k] = engine.longitude(points[k][1], t, zodiac=zodiac)
        yes = [margins(c, lons) for c in wanted]
        no = [margins(c, lons) for c in unwanted]
        best, steps = _FLOOR, 0

        # Branch and bound over the bindings: candidates are in descending
        # order, so a clause can stop at the first that cannot improve.
        def walk(n, binding, cur):
            nonlocal best, steps
            if n == len(wanted):
                for (q, _, _), ms in zip(unwanted, no):
                    for m, i, j in ms:
                        if bind_pair(q, i, j, binding) is not None:
                            cur = min(cur, -m)
                            break
                best = max(best, cur)
                return
            for m, i, j in yes[n]:
                if min(cur, m) <= best:
                    break
                steps += 1
                if steps > _PATTERN_STEPS:
                    raise ValueError(_TOO_OPEN)
                got = bind_pair(wanted[n][0], i, j, binding)
                if got is not None:
                    walk(n + 1, got, min(cur, m))

        walk(0, {}, -_FLOOR)
        return best

    predicate._bodies = {points[k][1] for k in live}
    predicate._uses_world_spin = False
    predicate._uses_world_suns = False
    return predicate


def search_similar_aspects(engine, target, start, end, step, fixed=None,
                           moving="transit", limit=None, min_gap=0.0,
                           bodies=None, aspects=None, orbs=None,
                           cross_orb=TRANSIT_ORB, pairs=None, moving_bodies=None,
                           **similarity):
    """The instants whose aspects are most like ``target``, best first.

    Build ``target`` with the same chart names, bodies, and orbs. By default
    only aspects that involve the ``moving`` sky are compared, because those
    within the fixed charts never change. ``min_gap`` (days) keeps the results
    apart, so that one long match does not fill the list.
    """
    if not step > 0:
        raise ValueError("step must be positive")
    fixed, names, found, sky = _time_layers(fixed, moving, bodies, moving_bodies)
    every = list(dict.fromkeys([b for n in fixed for b in fixed[n]["bodies"]] + sky))
    zodiac = found or "tropical"
    pairs = [(n, moving) for n in names] if pairs is None else pairs
    pair_set = _pair_set(pairs, names)
    target = {**target, "aspects": [
        e for e in target["aspects"] if _allowed(pair_set, e["chart_a"], e["chart_b"])]}
    moments = []
    total = 0 if end < start else int(math.floor((end - start) / step + 1e-9)) + 1
    for i in range(total):
        jd = start + i * step
        layer = {"bodies": {b: {"lon": engine.longitude(b, jd, zodiac=zodiac)} for b in sky}}
        here = aspect_set({**fixed, moving: layer}, bodies=every, aspects=aspects,
                          orbs=orbs, cross_orb=cross_orb, pairs=pairs)
        moments.append((jd, aspect_similarity(target, here, **similarity)["score"]))
    moments.sort(key=lambda m: (-m[1], m[0]))
    out = []
    for jd, score in moments:
        if limit is not None and len(out) >= limit:
            break
        if all(abs(jd - o["jd"]) >= min_gap for o in out):
            out.append({"jd": jd, "score": score})
    return out
