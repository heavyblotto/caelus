#!/usr/bin/env python3
"""Cross-language golden for astroengine.aspect_sets.

packages/caelus/test/aspect-sets-golden.test.ts replays these through the TS
port and must reproduce them. Option names are written in the TS spelling, and
results are converted to it. Embedded tier.

Usage: python3 export_aspect_sets_golden.py
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from astroengine.chart import Engine
from astroengine.core import julian_day
from astroengine import aspect_sets as S
from astroengine.query import when

CHARTS = {
    "ada": [[1990, 6, 10, 14, 30], 27.95, -82.46],
    "ben": [[1988, 2, 3, 6, 15], 51.5, -0.12],
    "cy": [[1991, 11, 22, 21, 5], 40.71, -74.0],
    "dee": [[1965, 4, 30, 3, 40], -33.87, 151.2],
}
TARGET_JD = [2026, 6, 1]
WIDE = {"aspects": {"conjunction": 0, "quincunx": 150, "opposition": 180},
        "orbs": {"conjunction": 6, "quincunx": 3, "opposition": 6}}
TSQ = [{"a": "?a", "b": "?b", "aspect": "opposition"},
       {"a": "?apex", "b": "?a", "aspect": "square"},
       {"a": "?apex", "b": "?b", "aspect": "square"}]
SLOW = ["sun", "mars", "jupiter", "saturn", "uranus"]

NATAL = {"kind": "natal", "charts": ["ada"]}
TRANSIT = {"kind": "transit", "charts": ["ada"], "jd": TARGET_JD}
SYN = {"kind": "synastry", "charts": ["ada", "ben"]}
SYN_REV = {"kind": "synastry", "charts": ["ben", "ada"]}
ALL = [{"kind": "natal", "charts": [c]} for c in CHARTS]

CASES = [
    {"id": "set-natal", "type": "set", "set": NATAL},
    {"id": "set-natal-angles", "type": "set",
     "set": {**NATAL, "opts": {"bodies": ["sun", "moon", "true_node", "asc", "mc"]}}},
    {"id": "set-natal-custom", "type": "set", "set": {**NATAL, "opts": WIDE}},
    {"id": "set-transit", "type": "set", "set": TRANSIT},
    {"id": "set-synastry", "type": "set", "set": SYN},
    {"id": "set-synastry-all", "type": "set",
     "set": {**SYN, "opts": {"pairs": [["a", "a"], ["a", "b"], ["b", "b"]], "crossOrb": 2}}},
    {"id": "filter-chart", "type": "filter", "set": TRANSIT,
     "clause": {"a": "transit.*", "b": "natal.*", "maxOrb": 1.5, "phase": "applying"}},
    {"id": "filter-list", "type": "filter", "set": SYN,
     "clause": {"a": ["a.sun", "a.moon", "venus"], "aspect": ["trine", "square"]}},
    {"id": "match-tsquare", "type": "match", "set": {"kind": "natal", "charts": ["ben"]}, "clauses": TSQ},
    {"id": "match-transit", "type": "match", "set": TRANSIT,
     "clauses": [{"a": "transit.?t", "b": "natal.?p"}, {"a": "natal.?p", "b": "natal.?q", "aspect": "trine"}]},
    {"id": "match-synastry", "type": "match", "set": SYN,
     "clauses": [{"a": "a.?x", "b": "b.?y"}, {"a": "a.?x", "b": "b.?z", "aspect": "conjunction"}], "limit": 4},
    {"id": "match-absent", "type": "match", "set": NATAL,
     "clauses": [{"a": "?x", "b": "?y", "aspect": "opposition"},
                 {"a": "?x", "b": "sun", "absent": True}]},
    {"id": "search", "type": "search", "sets": ALL, "clauses": TSQ},
    {"id": "similar", "type": "similar", "a": NATAL, "b": ALL[2]},
    {"id": "similar-weighted", "type": "similar", "a": NATAL, "b": ALL[1],
     "opts": {"weights": {"sun": 2, "moon": 2, "pluto": 0.25}}},
    {"id": "similar-either-way", "type": "similar", "a": SYN, "b": SYN_REV, "opts": {"eitherWay": True}},
    {"id": "rank", "type": "rank", "target": NATAL, "sets": ALL, "limit": 3},
    {"id": "rank-rarity", "type": "rank", "target": NATAL, "sets": ALL, "background": True},
    *[{"id": f"stats-{g}", "type": "stats", "sets": ALL, "groupBy": g}
      for g in ("aspect", "pair", "kind", "point")],
    {"id": "cooccurrence", "type": "cooccurrence", "sets": ALL},
    {"id": "when-transit", "type": "when", "fixed": {"natal": "ada"}, "start": [2026, 1, 1], "end": [2027, 1, 1],
     "clauses": [{"a": "transit.?x", "b": "natal.?p", "aspect": "conjunction"},
                 {"a": "transit.?y", "b": "natal.?p", "aspect": ["square", "opposition"]}],
     "opts": {"bodies": SLOW}},
    {"id": "when-sky", "type": "when", "fixed": {}, "start": [2026, 1, 1], "end": [2028, 1, 1],
     "clauses": TSQ, "opts": {"bodies": SLOW, "moving": "sky"}},
    {"id": "when-absent", "type": "when", "fixed": {"natal": "ada"}, "start": [2026, 1, 1], "end": [2028, 1, 1],
     "clauses": [{"a": "transit.jupiter", "b": "natal.*", "aspect": "trine", "maxOrb": 2},
                 {"a": "transit.saturn", "b": "natal.*", "aspect": "square", "absent": True}]},
    {"id": "when-moving-bodies", "type": "when", "fixed": {"natal": "ada"}, "start": [2026, 1, 1], "end": [2030, 1, 1],
     "clauses": [{"a": "transit.?x", "b": "natal.moon"}],
     "opts": {"movingBodies": ["jupiter", "saturn", "uranus"]}},
    {"id": "similar-dates-moving-bodies", "type": "similarDates", "fixed": {"natal": "ada"}, "target": TRANSIT,
     "start": [2026, 4, 1], "end": [2026, 8, 1], "step": 2, "limit": 3, "minGap": 14,
     "opts": {"bodies": ["sun", "moon", "asc"], "movingBodies": ["mars", "venus"]}},
    {"id": "similar-dates", "type": "similarDates", "fixed": {"natal": "ada"}, "target": TRANSIT,
     "start": [2026, 4, 1], "end": [2026, 8, 1], "step": 1, "limit": 4, "minGap": 14},
]


def snake(k):
    return re.sub("([A-Z])", lambda m: "_" + m.group(1).lower(), k)


def camel(k):
    return re.sub("_([a-z])", lambda m: m.group(1).upper(), k)


def opts_of(d):
    return {snake(k): v for k, v in (d or {}).items()}


def out_of(v):
    if isinstance(v, list):
        return [out_of(x) for x in v]
    if isinstance(v, dict):
        return {camel(k) if k != "bindings" else k: (x if k == "bindings" else out_of(x))
                for k, x in v.items()}
    return v


def compute(c, eng, charts):
    def build(s):
        opts = opts_of(s.get("opts"))
        cs = [charts[n] for n in s["charts"]]
        opts["id"] = "+".join(s["charts"])
        if s["kind"] == "natal":
            return S.natal_aspect_set(cs[0], **opts)
        if s["kind"] == "transit":
            return S.transit_aspect_set(cs[0], S.sky_layer(eng, julian_day(*s["jd"])), **opts)
        return S.synastry_aspect_set(cs[0], cs[1], **opts)

    t = c["type"]
    if t == "set":
        return build(c["set"])
    if t == "filter":
        return S.filter_aspects(build(c["set"]), opts_of(c["clause"]))
    if t == "match":
        return S.match_aspects(build(c["set"]), c["clauses"], c.get("limit"))
    if t == "search":
        return S.search_aspect_sets([build(s) for s in c["sets"]], c["clauses"])
    if t == "similar":
        return S.aspect_similarity(build(c["a"]), build(c["b"]), **opts_of(c.get("opts")))
    if t == "rank":
        sets = [build(s) for s in c["sets"]]
        bg = S.aspect_stats(sets) if c.get("background") else None
        return S.rank_aspect_sets(build(c["target"]), sets, limit=c.get("limit"), background=bg)
    if t == "stats":
        return S.aspect_stats([build(s) for s in c["sets"]], c["groupBy"])
    if t == "cooccurrence":
        return S.aspect_cooccurrence([build(s) for s in c["sets"]])
    fixed = {k: charts[n] for k, n in c["fixed"].items()}
    start, end = julian_day(*c["start"]), julian_day(*c["end"])
    if t == "when":
        clauses = [opts_of(q) for q in c["clauses"]]
        return [list(iv) for iv in when(
            eng, S.aspect_pattern(clauses, fixed, **opts_of(c.get("opts"))), start, end)]
    if t == "similarDates":
        return S.search_similar_aspects(eng, build(c["target"]), start, end, c["step"], fixed,
                                        limit=c["limit"], min_gap=c["minGap"],
                                        **opts_of(c.get("opts")))
    raise ValueError(t)


def main():
    eng = Engine("embedded")
    charts = {n: eng.chart(*d, 0, lat, lon) for n, (d, lat, lon) in CHARTS.items()}
    out = {"basis": "Python reference astroengine.aspect_sets (embedded VSOP, full moon)",
           "charts": CHARTS, "cases": []}
    for c in CASES:
        r = out_of(compute(c, eng, charts))
        size = len(r.get("aspects") or r.get("rows") or r) if isinstance(r, dict) else len(r)
        out["cases"].append({"id": c["id"], "spec": c, "result": r})
        print(f'{c["id"]:20s} {size}')
    path = os.path.join(os.path.dirname(__file__), "..", "packages", "caelus",
                        "test", "aspect-sets-golden.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=1)
    print("->", path)


if __name__ == "__main__":
    main()
