#!/usr/bin/env python3
"""Self-check for astroengine.aspect_sets against independent code: find_aspects,
detect_patterns, query.aspect, and match_aspects itself sampled over time.
Run: python3 test_aspect_sets.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from astroengine.chart import Engine
from astroengine.core import julian_day
from astroengine import aspect_sets as S
from astroengine.patterns import detect_patterns
from astroengine.query import aspect, when

eng = Engine("embedded")
checks = fails = 0


def ok(cond, msg):
    global checks, fails
    checks += 1
    if not cond:
        fails += 1
        print(f"  FAIL: {msg}")


def raises(fn, msg):
    try:
        fn()
    except ValueError:
        return ok(True, msg)
    ok(False, msg)


NATAL = eng.chart(1990, 6, 10, 14, 30, 0, 27.95, -82.46)
OTHER = eng.chart(1988, 2, 3, 6, 15, 0, 51.5, -0.12)
natal = S.natal_aspect_set(NATAL)

# 1) A natal set is the chart's own aspect list, phase included.
ok([(e["a"], e["b"], e["aspect"], round(e["orb"], 2), e["phase"]) for e in natal["aspects"]]
   == [(e["a"], e["b"], e["aspect"], e["orb"], e["phase"]) for e in NATAL["aspects"]],
   "natal set equals find_aspects")

# 2) Clauses with variables recover the named patterns over many skies.
TSQ = [{"a": "?a", "b": "?b", "aspect": "opposition"},
       {"a": "?apex", "b": "?a", "aspect": "square"},
       {"a": "?apex", "b": "?b", "aspect": "square"}]
GT = [{"a": "?a", "b": "?b", "aspect": "trine"},
      {"a": "?b", "b": "?c", "aspect": "trine"},
      {"a": "?a", "b": "?c", "aspect": "trine"}]
found = 0
for k in range(150):
    sky = S.sky_layer(eng, julian_day(1980, 1, 1) + 97.3 * k)
    aset = S.natal_aspect_set(sky)
    named = detect_patterns(sky["bodies"])
    # The detector hides a T-square inside a grand cross and a grand trine
    # inside a kite, so compare only the skies without the larger pattern.
    for kind, clauses, larger in (("t_square", TSQ, "grand_cross"), ("grand_trine", GT, "kite")):
        if any(p["kind"] == larger for p in named):
            continue
        want = sorted(p["bodies"] for p in named if p["kind"] == kind)
        got = sorted(sorted(v.split(".")[1] for v in m["bindings"].values())
                     for m in S.match_aspects(aset, clauses))
        ok(got == want, f"{kind} at sample {k}: {got} vs {want}")
        found += len(want)
ok(found > 20, f"enough patterns to be a test ({found})")

# 3) absent: a chart matches a clause or its negation, never both.
for clause in ({"a": "sun", "b": "moon"}, {"a": "saturn", "aspect": "square"}):
    ok(bool(S.match_aspects(natal, [clause]))
       != bool(S.match_aspects(natal, [{**clause, "absent": True}])), "absent is a negation")

# 4) Similarity: identity, symmetry, rotation, and exchanged synastry charts.
syn, rev = S.synastry_aspect_set(NATAL, OTHER), S.synastry_aspect_set(OTHER, NATAL)
ok(abs(S.aspect_similarity(natal, natal)["score"] - 1.0) < 1e-12, "a set is identical to itself")
ok(abs(S.aspect_similarity(syn, rev)["score"] - S.aspect_similarity(rev, syn)["score"]) < 1e-12,
   "similarity is symmetric")
turned = {"bodies": {b: {"lon": p["lon"] + 77.0, "speed": p["speed"]}
                     for b, p in NATAL["bodies"].items()}}
ok(abs(S.aspect_similarity(natal, S.natal_aspect_set(turned))["score"] - 1.0) < 1e-9,
   "rotating a chart does not change its aspects")
r = S.aspect_similarity(syn, rev, either_way=True)
ok(r["swapped"] and abs(r["score"] - 1.0) < 1e-12, "either_way finds the exchanged pair")
ok(S.aspect_similarity(syn, rev)["score"] < 0.9, "without it the exchanged pair looks different")

# 5) Rarity: an aspect every chart has carries no weight.
group = [S.natal_aspect_set(S.sky_layer(eng, julian_day(1990, 1, 1) + 40.0 * k)) for k in range(24)]
stats = S.aspect_stats(group)
ok(all(0 < x["sets"] <= 24 and x["total"] == x["sets"] for x in stats["rows"]), "stats count each set once")
everywhere = [x["key"] for x in stats["rows"] if x["sets"] == 24]
ok(len(everywhere) > 0, "a two-year sample shares a slow aspect")
plain = S.aspect_similarity(group[0], group[12])["score"]
rare = S.aspect_similarity(group[0], group[12], background=stats)["score"]
ok(rare < plain, f"rarity discounts shared slow aspects ({rare:.3f} < {plain:.3f})")
co = S.aspect_cooccurrence(group)
ok(all(x["lift"] == 1.0 for x in co if x["a"] in everywhere and x["b"] in everywhere),
   "aspects present everywhere have lift 1")

# 6) A single clause over time is query.aspect.
j0, j1 = julian_day(2026, 1, 1), julian_day(2028, 1, 1)
fixed = {"natal": NATAL}
p = S.aspect_pattern([{"a": "transit.saturn", "b": "natal.sun", "aspect": "square", "max_orb": 1.0}], fixed)
q = aspect("saturn", "square", NATAL["bodies"]["sun"]["lon"], 1.0)
wp, wq = when(eng, p, j0, j1), when(eng, q, j0, j1)
ok(p._bodies == {"saturn"}, "only the bodies a pattern names are evaluated")
ok(len(wp) == len(wq) and all(abs(x - y) < 1e-6 for a, b in zip(wp, wq) for x, y in zip(a, b)),
   "single clause equals query.aspect")

# 7) The predicate is true exactly when match_aspects finds a match.
SLOW = ["sun", "mars", "jupiter", "saturn", "uranus"]
PATTERNS = [
    ([{"a": "transit.?x", "b": "natal.?p", "aspect": "conjunction"},
      {"a": "transit.?y", "b": "natal.?p", "aspect": ["square", "opposition"]}], fixed, None),
    ([{"a": "transit.jupiter", "b": "natal.*", "aspect": "trine"},
      {"a": "transit.saturn", "b": "natal.*", "aspect": "square", "absent": True}], fixed, None),
    (TSQ, None, None),
    ([{"a": "natal.?a", "b": "natal.?b", "aspect": "opposition"}, {"a": "transit.?c", "b": "transit.?d", "aspect": "sextile"},
      {"a": "?a", "b": "?c", "aspect": ["square", "trine"]}], fixed, None),
    ([{"a": "transit.sun", "b": "natal.?p"}, {"a": "natal.?p", "b": "natal.?q", "aspect": "square"}],
     fixed, [("natal", "natal"), ("natal", "transit")]),
]
for n, (clauses, fx, pairs) in enumerate(PATTERNS):
    pred = S.aspect_pattern(clauses, fx, bodies=SLOW, pairs=pairs)
    true = 0
    for k in range(200):
        jd = j0 + 3.65 * k
        layers = {**(fx or {}), "transit": S.sky_layer(eng, jd, SLOW)}
        aset = S.aspect_set(layers, bodies=SLOW, cross_orb=S.TRANSIT_ORB, pairs=pairs)
        want = bool(S.match_aspects(aset, clauses))
        true += want
        ok((pred(eng, jd) >= 0) == want, f"pattern {n} at sample {k}")
    ok(0 < true < 200, f"pattern {n} is sometimes true ({true}/200)")

# 7b) The moving sky can use other bodies than the natal chart.
moon = [{"a": "transit.?x", "b": "natal.moon", "aspect": "square"}]
p = S.aspect_pattern(moon, fixed, moving_bodies=["saturn", "uranus"])
ok(p._bodies == {"saturn", "uranus"}, "moving_bodies limits only the moving sky")
ok(when(eng, p, j0, j0 + 3000) == when(eng, S.aspect_pattern(
    [{"a": ["transit.saturn", "transit.uranus"], "b": "natal.moon", "aspect": "square"}], fixed),
    j0, j0 + 3000) != [], "natal Moon stays a target when the transiting Moon is left out")

# 8) Similarity search recovers the instant the target came from.
T = julian_day(2026, 6, 1)
target = S.transit_aspect_set(NATAL, S.sky_layer(eng, T))
hits = S.search_similar_aspects(eng, target, T - 60, T + 60, 1.0, fixed, limit=3, min_gap=10.0)
ok(hits[0]["jd"] == T and abs(hits[0]["score"] - 1.0) < 1e-12, "search recovers the target instant")
ok(len(hits) == 3 and all(abs(a["jd"] - b["jd"]) >= 10 for a in hits for b in hits if a is not b),
   "min_gap keeps results apart")

# 9) Mistakes raise instead of matching nothing.
raises(lambda: S.filter_aspects(natal, {"a": "transit.sun"}), "unknown chart in a selector")
raises(lambda: S.match_aspects(natal, []), "no clauses")
raises(lambda: S.match_aspects(natal, [{}] * 5 + [{"a": "sun", "b": "sun"}], max_steps=50_000), "too open")
raises(lambda: S.aspect_set({"a": {**NATAL, "zodiac": "sidereal:lahiri"}, "b": OTHER}), "mixed zodiacs")
raises(lambda: S.aspect_pattern([{"a": "transit.sun", "phase": "applying"}]), "phase over time")
raises(lambda: S.aspect_similarity(natal, natal, either_way=True), "either_way on one chart")

print(f"{checks} checks, {fails} failures")
sys.exit(1 if fails else 0)
