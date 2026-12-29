#!/usr/bin/env python3
"""Unit tests for Wave 4-10 Caelus Python parity (commit 6a652d6):
- Custom aspects tables (QUERY_ASPECTS + Tier B minors) & orbs overrides
- Solar/Lunar Return charts & return_chart_points
- Relocated chart angles & ACG planet-on-angle contacts (acg_max_orb)
- Secondary progressions (Sun/Moon sign+house, 8-phase lunation, inner-planet aspects)
- Solar arc directions (angle contacts, hard aspects, self-conjunction suppression)
- Transit/synastry/composite aspects with custom aspects & opt-in include_node
- Derived South Node placement, natal node aspects, Black Moon Lilith & asteroid aspects
- Raja/Dhana yoga lordship enrichment

Run: python3 python/test_wave10_parity.py
"""
import copy
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import astroengine as AE
from astroengine.chart import ASPECTS, BODIES, DEFAULT_ORBS, Engine, SIGNS
from astroengine.core import julian_day
from astroengine import aspect_sets as S
from astroengine import astrocartography as ACG
from astroengine import derived as D
from astroengine import rajayoga as RY
from astroengine.electional import house_of

eng = Engine("embedded")
NATAL_JD = julian_day(1990, 6, 10, 14, 30, 0)
PARTNER_JD = julian_day(1992, 3, 15, 8, 0, 0)
TAMPA = (27.95, -82.46)
NYC = (40.71, -74.01)


def _clone(chart):
    return copy.deepcopy(chart)


def test_public_exports():
    for name in (
        "QUERY_ASPECTS", "MINOR_ASPECTS", "EXTENDED_ASPECTS",
        "DEFAULT_MINOR_ORBS", "EXTENDED_ORBS",
        "ACG_BODIES", "relocated_angles", "relocated_angle_contacts", "relocated_chart_at",
        "PROGRESSED_LUNATION_PHASES", "return_chart_points",
        "progressed_lunation_phase", "progressed_placements", "progressed_aspects",
        "solar_arc_contacts", "south_node_longitude", "south_node_placement",
        "natal_node_aspects", "natal_lilith_aspects",
        "transit_aspects", "transit_houses", "synastry_aspects",
        "synastry_overlays", "composite_aspects",
        "raja_yogas_at", "dhana_yogas_at", "raja_dhana_enrichment_at",
    ):
        assert hasattr(AE, name), f"missing export {name}"
        assert name in AE.__all__, f"{name} missing from __all__"


def test_aspect_tables_and_aspect_sets():
    assert S.QUERY_ASPECTS == {
        "conjunction": 0.0, "semisextile": 30.0, "sextile": 60.0,
        "square": 90.0, "trine": 120.0, "quincunx": 150.0, "opposition": 180.0,
    }
    for name, deg in (
        ("semisextile", 30.0), ("semisquare", 45.0), ("quintile", 72.0),
        ("sesquiquadrate", 135.0), ("biquintile", 144.0), ("quincunx", 150.0),
    ):
        assert S.MINOR_ASPECTS[name] == deg
        assert S.EXTENDED_ASPECTS[name] == deg
        assert S.DEFAULT_MINOR_ORBS[name] == 2.0
        assert S.EXTENDED_ORBS[name] == 2.0

    # Custom Tier B aspects in aspect_set with orb overrides
    layer = {
        "bodies": {
            "sun": {"lon": 10.0, "speed": 1.0},
            "moon": {"lon": 55.5, "speed": 13.0},      # semisquare (45°, orb 0.5°)
            "mercury": {"lon": 82.8, "speed": 1.5},    # quintile (72°, orb 0.8°)
            "venus": {"lon": 146.2, "speed": 1.2},     # sesquiquadrate (135°, orb 1.2°)
            "mars": {"lon": 154.4, "speed": 0.5},      # biquintile (144°, orb 0.4°)
        },
        "zodiac": "tropical",
    }
    aset = S.natal_aspect_set(layer, aspects=S.EXTENDED_ASPECTS, orbs=S.EXTENDED_ORBS)
    by_pair = {(e["a"], e["b"], e["aspect"]): e for e in aset["aspects"]}
    assert ("sun", "moon", "semisquare") in by_pair
    assert abs(by_pair[("sun", "moon", "semisquare")]["orb"] - 0.5) < 1e-9
    assert ("sun", "mercury", "quintile") in by_pair
    assert ("sun", "venus", "sesquiquadrate") in by_pair
    assert ("sun", "mars", "biquintile") in by_pair

    # Tighter orb override filters sesquiquadrate (1.2° > 1.0°)
    tight = S.natal_aspect_set(
        layer, aspects=S.EXTENDED_ASPECTS,
        orbs={**S.EXTENDED_ORBS, "sesquiquadrate": 1.0},
    )
    assert not any(e["a"] == "sun" and e["b"] == "venus" and e["aspect"] == "sesquiquadrate"
                   for e in tight["aspects"])


def test_return_charts():
    sr_jds = D.solar_return(eng, NATAL_JD, julian_day(2026, 1, 1), julian_day(2027, 1, 1))
    lr_jds = D.lunar_return(eng, NATAL_JD, julian_day(2026, 12, 1), julian_day(2027, 1, 15))
    assert len(sr_jds) == 1 and len(lr_jds) >= 1

    sr_chart = eng.chart_at(sr_jds[0], *TAMPA, house_system="whole_sign")
    lr_chart = eng.chart_at(lr_jds[0], *TAMPA, house_system="whole_sign")

    sr_pts = D.return_chart_points(sr_chart, "solar")
    assert set(sr_pts.keys()) == {"return_kind", "asc", "sun", "moon"}
    assert sr_pts["asc"]["sign"] == SIGNS[int(sr_chart["angles"]["asc"] // 30) % 12]
    assert sr_pts["sun"]["sign"] == sr_chart["bodies"]["sun"]["sign"]
    assert sr_pts["sun"]["house"] == house_of(sr_chart["bodies"]["sun"]["lon"], sr_chart["cusps"])
    assert sr_pts["moon"]["house"] == house_of(sr_chart["bodies"]["moon"]["lon"], sr_chart["cusps"])

    lr_pts = D.return_chart_points(lr_chart, "lunar")
    assert set(lr_pts.keys()) == {"return_kind", "asc", "moon"}
    assert "sun" not in lr_pts
    assert lr_pts["moon"]["house"] == house_of(lr_chart["bodies"]["moon"]["lon"], lr_chart["cusps"])


def test_relocated_and_acg():
    best_lon, best_orb = 0.0, 999.0
    for step in range(-360, 360):
        lon = step * 0.5
        c = eng.chart_at(NATAL_JD, 40.71, lon, house_system="whole_sign")
        orb = abs(((c["bodies"]["sun"]["lon"] - c["angles"]["mc"] + 180.0) % 360.0) - 180.0)
        if orb < best_orb:
            best_orb, best_lon = orb, lon
    assert best_orb < 1.0

    rel = ACG.relocated_chart_at(eng, NATAL_JD, 40.71, best_lon)
    assert set(rel["angles"].keys()) == {"asc", "dsc", "mc", "ic"}
    sun_mc = [h for h in rel["contacts"] if h["body"] == "sun" and h["angle"] == "mc"]
    assert len(sun_mc) == 1 and sun_mc[0]["orb"] == round(best_orb, 2)

    # Shifted longitude ~1.5° away: passes default 2.5°, suppressed by max_orb=0.5
    rel_near = ACG.relocated_chart_at(eng, NATAL_JD, 40.71, best_lon + 1.5, max_orb=2.5)
    assert any(h["body"] == "sun" and h["angle"] == "mc" for h in rel_near["contacts"])
    rel_tight = ACG.relocated_angle_contacts(rel_near["chart"], max_orb=0.5)
    assert not any(h["body"] == "sun" and h["angle"] == "mc" for h in rel_tight)


def test_secondary_progressions_and_solar_arc():
    natal = eng.chart_at(NATAL_JD, *TAMPA, house_system="whole_sign")

    # All 8 progressed lunation phases across 32 years
    seen = set()
    for half in range(64):
        tjd = NATAL_JD + (half * 0.5) * 365.2422
        p_chart = eng.chart_at(D.progressed_jd(NATAL_JD, tjd), *TAMPA, house_system="whole_sign")
        pl = D.progressed_placements(natal, p_chart)
        seen.add(pl["lunation_phase"])
    assert seen == set(D.PROGRESSED_LUNATION_PHASES), f"missing phases: {set(D.PROGRESSED_LUNATION_PHASES) - seen}"

    # Real progressed Sun aspect with orb cap
    found_asp = None
    for q in range(20, 240):
        tjd = NATAL_JD + (q * 0.25) * 365.2422
        p_chart = eng.chart_at(D.progressed_jd(NATAL_JD, tjd), *TAMPA, house_system="whole_sign")
        hits = D.progressed_aspects(natal, p_chart, max_orb=1.0)
        cand = [h for h in hits if h["body"] == "sun" and 0.35 < h["orb"] < 0.85]
        if cand:
            found_asp = (p_chart, cand[0])
            break
    assert found_asp is not None
    p_chart, hit = found_asp
    tight = D.progressed_aspects(natal, p_chart, max_orb=0.2)
    assert not any(h["body"] == hit["body"] and h["natal"] == hit["natal"] and h["aspect"] == hit["aspect"]
                   for h in tight)

    # Solar arc: self-conjunction suppressed at arc = 0
    zero = D.solar_arc_contacts(natal, 0.0)
    assert not any(h["body"] == h["natal"] and h["aspect"] == "conjunction" for h in zero["aspects"])

    # Real solar arc angle & hard-aspect hits
    angle_hit = aspect_hit = None
    for q in range(8, 260):
        arc = D.solar_arc(eng, NATAL_JD, NATAL_JD + (q * 0.25) * 365.2422)
        res = D.solar_arc_contacts(natal, arc, max_orb=1.0)
        if angle_hit is None:
            for h in res["angles"]:
                if 0.35 < h["orb"] < 0.85:
                    angle_hit = (arc, h)
                    break
        if aspect_hit is None:
            for h in res["aspects"]:
                if h["body"] != h["natal"] and 0.35 < h["orb"] < 0.85:
                    aspect_hit = (arc, h)
                    break
        if angle_hit and aspect_hit:
            break
    assert angle_hit is not None and aspect_hit is not None
    assert not any(
        h["body"] == angle_hit[1]["body"] and h["angle"] == angle_hit[1]["angle"]
        for h in D.solar_arc_contacts(natal, angle_hit[0], max_orb=0.2)["angles"]
    )


def test_relational_custom_aspects_and_nodes():
    chart_a = eng.chart_at(NATAL_JD, *TAMPA, house_system="placidus")
    chart_b = eng.chart_at(PARTNER_JD, *NYC, house_system="placidus")

    # Transit: default excludes transiting node; include_node emits true_node (no mean_node dup)
    return_jd = NATAL_JD + 6798.38
    def_tr = D.transit_aspects(chart_a, eng, return_jd, max_orb=5.0)
    def_th = D.transit_houses(chart_a, eng, return_jd)
    assert not any(h["transit"] in ("true_node", "mean_node") for h in def_tr)
    assert not any(h["body"] in ("true_node", "mean_node") for h in def_th)

    node_tr = D.transit_aspects(
        chart_a, eng, return_jd, max_orb=5.0, include_node=True, aspects=S.QUERY_ASPECTS,
    )
    node_th = D.transit_houses(chart_a, eng, return_jd, include_node=True)
    assert any(h["transit"] == "true_node" and h["natal"] == "true_node" and h["aspect"] == "conjunction"
               for h in node_tr)
    assert not any(h["transit"] == "mean_node" for h in node_tr)
    assert sum(1 for h in node_th if h["body"] == "true_node") == 1
    assert not any(h["body"] == "mean_node" for h in node_th)

    # mean_node-only fallback
    mean_only = _clone(chart_a)
    del mean_only["bodies"]["true_node"]
    mean_tr = D.transit_aspects(mean_only, eng, return_jd, max_orb=5.0, include_node=True)
    mean_th = D.transit_houses(mean_only, eng, return_jd, include_node=True)
    assert any(h["transit"] == "mean_node" and h["natal"] == "mean_node" and h["aspect"] == "conjunction"
               for h in mean_tr)
    assert not any(h["transit"] == "true_node" for h in mean_tr)
    assert sum(1 for h in mean_th if h["body"] == "mean_node") == 1

    # Synastry: default excludes nodes & minors; include_node + EXTENDED_ASPECTS admits both
    def_syn = D.synastry_aspects(chart_a, chart_b)
    assert not any(h["a"] in ("true_node", "mean_node") or h["b"] in ("true_node", "mean_node")
                   for h in def_syn)
    assert all(h["aspect"] in ASPECTS for h in def_syn)

    syn_a = _clone(chart_a)
    syn_b = _clone(chart_b)
    syn_a["bodies"]["sun"]["lon"] = 10.0
    syn_a["bodies"]["true_node"]["lon"] = 20.0
    syn_b["bodies"]["moon"]["lon"] = 41.0      # semisextile 1°
    syn_b["bodies"]["mercury"]["lon"] = 55.5   # semisquare 0.5°
    syn_b["bodies"]["mars"]["lon"] = 161.5     # quincunx 1.5°
    syn_b["bodies"]["venus"]["lon"] = 171.0    # true_node quincunx 1°
    syn_b["bodies"]["true_node"]["lon"] = 140.0  # true_node trine 0°

    syn_ext = D.synastry_aspects(
        syn_a, syn_b, max_orb=4.0, orbs=DEFAULT_ORBS,
        aspects=S.EXTENDED_ASPECTS, include_node=True,
    )
    assert any(h["a"] == "sun" and h["b"] == "moon" and h["aspect"] == "semisextile" and h["orb"] == 1.0
               for h in syn_ext)
    assert any(h["a"] == "sun" and h["b"] == "mercury" and h["aspect"] == "semisquare" and h["orb"] == 0.5
               for h in syn_ext)
    assert any(h["a"] == "true_node" and h["b"] == "venus" and h["aspect"] == "quincunx" and h["orb"] == 1.0
               for h in syn_ext)
    assert any(h["a"] == "true_node" and h["b"] == "true_node" and h["aspect"] == "trine" and h["orb"] == 0.0
               for h in syn_ext)
    assert not any(h["a"] == "mean_node" or h["b"] == "mean_node" for h in syn_ext)

    # Synastry overlays include chiron and true_node
    ov = D.synastry_overlays(chart_a, chart_b)
    assert "chiron" in ov["a_in_b"] and "true_node" in ov["a_in_b"]
    assert "chiron" in ov["b_in_a"] and "true_node" in ov["b_in_a"]

    # Composite aspects with QUERY_ASPECTS defaults unmapped minors to 2°
    comp_def = D.composite_aspects(eng, NATAL_JD, PARTNER_JD)
    comp_q = D.composite_aspects(eng, NATAL_JD, PARTNER_JD, aspects=S.QUERY_ASPECTS)
    assert [h for h in comp_q if h["aspect"] in ASPECTS] == comp_def
    for h in comp_q:
        if h["aspect"] not in ASPECTS:
            assert h["orb"] <= 2.0


def test_south_node_lilith_and_asteroids():
    placidus = eng.chart_at(
        NATAL_JD, *TAMPA, house_system="placidus",
        extra_bodies=["mean_lilith", "true_lilith", "ceres", "pallas", "juno", "vesta"],
    )
    whole_sign = eng.chart_at(NATAL_JD, *TAMPA, house_system="whole_sign")

    # Derived South Node (Placidus, Whole Sign, mean_node fallback)
    sn = D.south_node_placement(placidus)
    nn = placidus["bodies"]["true_node"]
    assert abs(sn["lon"] - (nn["lon"] + 180.0) % 360.0) < 1e-12
    assert sn["house"] == house_of(sn["lon"], placidus["cusps"])
    assert sn["retrograde"] == nn["retrograde"]

    sn_ws = D.south_node_placement(whole_sign)
    nn_ws_house = house_of(whole_sign["bodies"]["true_node"]["lon"], whole_sign["cusps"])
    assert sn_ws["house"] == ((nn_ws_house + 5) % 12) + 1

    mean_only = _clone(placidus)
    del mean_only["bodies"]["true_node"]
    sn_mean = D.south_node_placement(mean_only)
    assert abs(sn_mean["lon"] - (mean_only["bodies"]["mean_node"]["lon"] + 180.0) % 360.0) < 1e-12

    # Asteroid natal aspects present automatically via find_aspects
    ast = {"ceres", "pallas", "juno", "vesta"}
    assert any(h["a"] in ast or h["b"] in ast for h in placidus["aspects"])

    # Black Moon Lilith natal aspects (mean_lilith precedence + true_lilith fallback + minors)
    syn = _clone(placidus)
    lil_lon = syn["bodies"]["mean_lilith"]["lon"]
    syn["bodies"]["sun"]["lon"] = (lil_lon + 0.5) % 360.0
    syn["bodies"]["moon"]["lon"] = (lil_lon + 90.4) % 360.0
    syn["bodies"]["mars"]["lon"] = (lil_lon + 150.3) % 360.0

    lil_def = D.natal_lilith_aspects(syn)
    assert any(h["a"] == "mean_lilith" and h["b"] == "sun" and h["aspect"] == "conjunction" for h in lil_def)
    assert any(h["a"] == "mean_lilith" and h["b"] == "moon" and h["aspect"] == "square" for h in lil_def)
    assert not any(h["a"] == "true_lilith" for h in lil_def)
    assert not any(h["b"] == "mars" and h["aspect"] == "quincunx" for h in lil_def)

    lil_q = D.natal_lilith_aspects(syn, aspects=S.QUERY_ASPECTS)
    assert any(h["a"] == "mean_lilith" and h["b"] == "mars" and h["aspect"] == "quincunx" for h in lil_q)

    true_only = _clone(syn)
    del true_only["bodies"]["mean_lilith"]
    tl_lon = true_only["bodies"]["true_lilith"]["lon"]
    true_only["bodies"]["venus"]["lon"] = (tl_lon + 120.2) % 360.0
    lil_true = D.natal_lilith_aspects(true_only)
    assert any(h["a"] == "true_lilith" and h["b"] == "venus" and h["aspect"] == "trine" for h in lil_true)


def test_rajayoga_enrichment():
    # 1. Tampa 1990-06-10 14:30 UT: Raja only (jupiter, moon)
    r1 = RY.raja_dhana_enrichment_at(eng, NATAL_JD, *TAMPA)
    assert r1["yogas"] == [{"yoga": "raja", "planets": ["jupiter", "moon"]}]

    # 2. NYC 1990-03-07 12:00 UT: Dhana only
    r2 = RY.raja_dhana_enrichment_at(eng, julian_day(1990, 3, 7, 12, 0, 0), *NYC)
    assert len(r2["raja"]) == 0 and len(r2["dhana"]) > 0
    assert [y["yoga"] for y in r2["yogas"]] == ["dhana"]

    # 3. NYC 1990-01-02 18:00 UT: Multi-pair Raja & Dhana deduplicated
    r3 = RY.raja_dhana_enrichment_at(eng, julian_day(1990, 1, 2, 18, 0, 0), *NYC)
    assert len(r3["raja"]) >= 2 and len(r3["dhana"]) >= 2
    assert [y["yoga"] for y in r3["yogas"]] == ["raja", "dhana"]

    # 4. NYC 1990-03-03 12:00 UT: Neither
    r4 = RY.raja_dhana_enrichment_at(eng, julian_day(1990, 3, 3, 12, 0, 0), *NYC)
    assert r4["yogas"] == []


TESTS = [
    test_public_exports,
    test_aspect_tables_and_aspect_sets,
    test_return_charts,
    test_relocated_and_acg,
    test_secondary_progressions_and_solar_arc,
    test_relational_custom_aspects_and_nodes,
    test_south_node_lilith_and_asteroids,
    test_rajayoga_enrichment,
]


if __name__ == "__main__":
    passed = 0
    for fn in TESTS:
        fn()
        passed += 1
        print(f"  PASS {fn.__name__}")
    print(f"test_wave10_parity: {passed}/{len(TESTS)} tests passed")
