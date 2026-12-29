#!/usr/bin/env python3
"""Cross-language Wave 4-10 golden exporter for Python <-> TS parity.

Generates `packages/caelus/test/fixtures/wave10-parity-golden.json` from the
Python reference (`Engine("embedded")` + full Moon pack) covering:
1. Solar & Lunar Return charts (`asc`, `sun`, `moon` signs/houses)
2. Relocated chart angles & ACG planet-on-angle contacts (default + tight orb)
3. Secondary progressions (Sun/Moon sign & natal house, 8-phase lunation cycle,
   inner-planet progressed-to-natal aspects + orb cap)
4. Solar arc directions (angle contacts + hard aspects, self-conjunction skip)
5. Custom `aspects` (`QUERY_ASPECTS` + Tier B minors) & opt-in `include_node`
   across transit/synastry/composite + `aspect_sets`
6. Derived South Node placement (Placidus, Whole Sign, mean_node fallback),
   natal node aspects, Black Moon Lilith natal aspects, and asteroid aspects
7. Raja/Dhana yoga lordship enrichment across 4 chart archetypes

Usage: python3 python/export_wave10_parity_golden.py
"""
import copy
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from astroengine.chart import BODIES, DEFAULT_ORBS, Engine
from astroengine.core import julian_day
from astroengine import aspect_sets as S
from astroengine import astrocartography as ACG
from astroengine import derived as D
from astroengine import rajayoga as RY

NATAL_DATE = [1990, 6, 10, 14, 30, 0]
PARTNER_DATE = [1992, 3, 15, 8, 0, 0]
TAMPA = {"lat": 27.95, "lonEast": -82.46}
NYC = {"lat": 40.71, "lonEast": -74.01}


def _jd(d):
    return julian_day(*d)


def main():
    eng = Engine("embedded")
    natal_jd = _jd(NATAL_DATE)
    partner_jd = _jd(PARTNER_DATE)
    natal_ws = eng.chart_at(natal_jd, TAMPA["lat"], TAMPA["lonEast"], house_system="whole_sign")
    natal_pl = eng.chart_at(natal_jd, TAMPA["lat"], TAMPA["lonEast"], house_system="placidus")
    partner_pl = eng.chart_at(partner_jd, NYC["lat"], NYC["lonEast"], house_system="placidus")

    # 1. Solar & Lunar Return charts
    sr_jd = D.solar_return(eng, natal_jd, julian_day(2026, 1, 1), julian_day(2027, 1, 1))[0]
    lr_jd = D.lunar_return(eng, natal_jd, julian_day(2026, 12, 1), julian_day(2027, 1, 15))[0]
    sr_chart = eng.chart_at(sr_jd, TAMPA["lat"], TAMPA["lonEast"], house_system="whole_sign")
    lr_chart = eng.chart_at(lr_jd, TAMPA["lat"], TAMPA["lonEast"], house_system="whole_sign")
    returns_section = {
        "solar": {
            "jd": sr_jd,
            "points": D.return_chart_points(sr_chart, "solar"),
        },
        "lunar": {
            "jd": lr_jd,
            "points": D.return_chart_points(lr_chart, "lunar"),
        },
    }

    # 2. Relocated chart angles & ACG contacts (tight Sun-MC + shifted 1.5° + far 90°)
    best_lon, best_orb = 0.0, 999.0
    for step in range(-360, 360):
        lon = step * 0.5
        c = eng.chart_at(natal_jd, 40.71, lon, house_system="whole_sign")
        orb = abs(((c["bodies"]["sun"]["lon"] - c["angles"]["mc"] + 180.0) % 360.0) - 180.0)
        if orb < best_orb:
            best_orb, best_lon = orb, lon
    rel_sun_mc = ACG.relocated_chart_at(eng, natal_jd, 40.71, best_lon, max_orb=2.5)
    rel_shifted = ACG.relocated_chart_at(eng, natal_jd, 40.71, best_lon + 1.5, max_orb=2.5)
    far_lon = ((best_lon + 90.0 + 180.0) % 360.0) - 180.0
    rel_far = ACG.relocated_chart_at(eng, natal_jd, 40.71, far_lon, max_orb=2.5)
    relocated_section = {
        "lat": 40.71,
        "sunMcLon": best_lon,
        "sunMc": {
            "angles": rel_sun_mc["angles"],
            "contacts": rel_sun_mc["contacts"],
        },
        "shiftedLon": best_lon + 1.5,
        "shifted": {
            "contactsDefault": rel_shifted["contacts"],
            "contactsTight": ACG.relocated_angle_contacts(rel_shifted["chart"], max_orb=0.5),
        },
        "farLon": far_lon,
        "far": {
            "angles": rel_far["angles"],
            "contacts": rel_far["contacts"],
        },
    }

    # 3. Secondary progressions: 8-phase sweep + age 36 snapshot + aspect epoch
    lunation_samples = []
    seen_phases = set()
    for half in range(64):
        age = half * 0.5
        tjd = natal_jd + age * 365.2422
        pjd = D.progressed_jd(natal_jd, tjd)
        p_sun = eng.longitude("sun", pjd)
        p_moon = eng.longitude("moon", pjd)
        ph = D.progressed_lunation_phase(p_sun, p_moon)
        if ph not in seen_phases:
            seen_phases.add(ph)
            lunation_samples.append({
                "age": age, "targetJd": tjd, "progJd": pjd, "phase": ph,
            })

    prog_target_jd = julian_day(2026, 6, 10, 14, 30, 0)
    prog_jd_36 = D.progressed_jd(natal_jd, prog_target_jd)
    prog_chart_36 = eng.chart_at(prog_jd_36, TAMPA["lat"], TAMPA["lonEast"], house_system="whole_sign")

    prog_aspect_age = None
    for q in range(20, 240):
        age = q * 0.25
        tjd = natal_jd + age * 365.2422
        pc = eng.chart_at(D.progressed_jd(natal_jd, tjd), TAMPA["lat"], TAMPA["lonEast"], house_system="whole_sign")
        hits = D.progressed_aspects(natal_ws, pc, max_orb=1.0)
        if any(h["body"] == "sun" and 0.35 < h["orb"] < 0.85 for h in hits):
            prog_aspect_age = age
            prog_aspect_tjd = tjd
            prog_aspect_chart = pc
            break

    progressions_section = {
        "lunationSamples": lunation_samples,
        "age36": {
            "targetJd": prog_target_jd,
            "progJd": prog_jd_36,
            "placements": D.progressed_placements(natal_ws, prog_chart_36),
            "aspects": D.progressed_aspects(natal_ws, prog_chart_36, max_orb=1.0),
        },
        "aspectEpoch": {
            "age": prog_aspect_age,
            "targetJd": prog_aspect_tjd,
            "aspectsDefault": D.progressed_aspects(natal_ws, prog_aspect_chart, max_orb=1.0),
            "aspectsTight": D.progressed_aspects(natal_ws, prog_aspect_chart, max_orb=0.2),
        },
    }

    # 4. Solar arc directions (arc=0 self-conjunction skip + real angle & hard-aspect ages)
    sa_angle_age = sa_aspect_age = None
    for q in range(8, 260):
        age = q * 0.25
        tjd = natal_jd + age * 365.2422
        arc = D.solar_arc(eng, natal_jd, tjd)
        res = D.solar_arc_contacts(natal_ws, arc, max_orb=1.0)
        if sa_angle_age is None and any(0.35 < h["orb"] < 0.85 for h in res["angles"]):
            sa_angle_age = (age, tjd, arc, res)
        if sa_aspect_age is None and any(h["body"] != h["natal"] and 0.35 < h["orb"] < 0.85 for h in res["aspects"]):
            sa_aspect_age = (age, tjd, arc, res)
        if sa_angle_age and sa_aspect_age:
            break

    solar_arc_section = {
        "zeroArc": D.solar_arc_contacts(natal_ws, 0.0, max_orb=1.0),
        "angleEpoch": {
            "age": sa_angle_age[0],
            "targetJd": sa_angle_age[1],
            "arcDeg": sa_angle_age[2],
            "contactsDefault": sa_angle_age[3],
            "contactsTight": D.solar_arc_contacts(natal_ws, sa_angle_age[2], max_orb=0.2),
        },
        "aspectEpoch": {
            "age": sa_aspect_age[0],
            "targetJd": sa_aspect_age[1],
            "arcDeg": sa_aspect_age[2],
            "contactsDefault": sa_aspect_age[3],
            "contactsTight": D.solar_arc_contacts(natal_ws, sa_aspect_age[2], max_orb=0.2),
        },
    }

    # 5. Custom aspects (QUERY_ASPECTS + Tier B minors) & opt-in includeNode
    #    across transit / synastry / composite / aspect_sets
    nodal_return_jd = natal_jd + 6798.38
    tr_base_jd = julian_day(2025, 6, 10, 12, 0, 0)
    tr_minor_jd = tr_base_jd
    for d in range(0, 365, 3):
        cand = tr_base_jd + d
        hits = D.transit_aspects(natal_pl, eng, cand, aspects=S.QUERY_ASPECTS)
        if any(h["aspect"] == "semisextile" for h in hits) and any(h["aspect"] == "quincunx" for h in hits):
            tr_minor_jd = cand
            break

    comp_minor_jd_b = partner_jd
    for d in range(0, 400, 5):
        cand = partner_jd + d
        hits = D.composite_aspects(eng, natal_jd, cand, aspects=S.QUERY_ASPECTS)
        if any(h["aspect"] == "semisextile" for h in hits) and any(h["aspect"] == "quincunx" for h in hits):
            comp_minor_jd_b = cand
            break

    mean_only_ws = copy.deepcopy(natal_ws)
    del mean_only_ws["bodies"]["true_node"]

    # Aspect set with full Tier B minor aspects
    tier_b_set = S.natal_aspect_set(
        natal_pl, aspects=S.EXTENDED_ASPECTS, orbs=S.EXTENDED_ORBS,
    )

    relational_section = {
        "nodalReturnJd": nodal_return_jd,
        "transitDefault": D.transit_aspects(natal_ws, eng, nodal_return_jd, max_orb=5.0),
        "transitIncludeNode": D.transit_aspects(
            natal_ws, eng, nodal_return_jd, max_orb=5.0,
            include_node=True, aspects=S.QUERY_ASPECTS,
        ),
        "transitHousesIncludeNode": D.transit_houses(
            natal_ws, eng, nodal_return_jd, include_node=True,
        ),
        "transitMeanNodeFallback": D.transit_aspects(
            mean_only_ws, eng, nodal_return_jd, max_orb=5.0, include_node=True,
        ),
        "transitMinorJd": tr_minor_jd,
        "transitQueryAspects": D.transit_aspects(
            natal_pl, eng, tr_minor_jd, aspects=S.QUERY_ASPECTS,
        ),
        "transitExtendedAspects": D.transit_aspects(
            natal_pl, eng, tr_minor_jd, aspects=S.EXTENDED_ASPECTS,
            orbs=S.EXTENDED_ORBS,
        ),
        "synastryDefault": D.synastry_aspects(natal_pl, partner_pl),
        "synastryIncludeNodeQuery": D.synastry_aspects(
            natal_pl, partner_pl, max_orb=4.0, orbs=DEFAULT_ORBS,
            aspects=S.QUERY_ASPECTS, include_node=True,
        ),
        "synastryIncludeNodeExtended": D.synastry_aspects(
            natal_pl, partner_pl, max_orb=4.0, orbs=S.EXTENDED_ORBS,
            aspects=S.EXTENDED_ASPECTS, include_node=True,
        ),
        "synastryOverlays": D.synastry_overlays(natal_pl, partner_pl),
        "compositeMinorJdB": comp_minor_jd_b,
        "compositeQueryAspects": D.composite_aspects(
            eng, natal_jd, comp_minor_jd_b, aspects=S.QUERY_ASPECTS,
        ),
        "compositeExtendedAspects": D.composite_aspects(
            eng, natal_jd, comp_minor_jd_b, aspects=S.EXTENDED_ASPECTS,
            orbs=S.EXTENDED_ORBS,
        ),
        "aspectSetExtended": tier_b_set["aspects"],
    }

    # 6. Derived South Node, natal node aspects, Black Moon Lilith & asteroid aspects
    extra_bodies = ["mean_lilith", "true_lilith", "ceres", "pallas", "juno", "vesta"]
    chart_full = eng.chart_at(
        natal_jd, TAMPA["lat"], TAMPA["lonEast"], house_system="placidus",
        extra_bodies=extra_bodies,
    )
    mean_only_pl = copy.deepcopy(natal_pl)
    del mean_only_pl["bodies"]["true_node"]
    true_lilith_only = copy.deepcopy(chart_full)
    del true_lilith_only["bodies"]["mean_lilith"]

    # Real date with node minor aspects (semisextile & quincunx)
    node_minor_jd = natal_jd
    for d in range(0, 400, 2):
        c = eng.chart_at(natal_jd + d, TAMPA["lat"], TAMPA["lonEast"], house_system="placidus")
        nh = D.natal_node_aspects(c, aspects=S.QUERY_ASPECTS)
        if any(h["aspect"] == "semisextile" for h in nh) and any(h["aspect"] == "quincunx" for h in nh):
            node_minor_jd = natal_jd + d
            node_minor_chart = c
            break

    points_section = {
        "southNodePlacidus": D.south_node_placement(natal_pl),
        "southNodeWholeSign": D.south_node_placement(natal_ws),
        "southNodeMeanFallback": D.south_node_placement(mean_only_pl),
        "nodeMinorJd": node_minor_jd,
        "nodeAspectsDefault": D.natal_node_aspects(node_minor_chart),
        "nodeAspectsQuery": D.natal_node_aspects(node_minor_chart, aspects=S.QUERY_ASPECTS),
        "nodeAspectsTight": D.natal_node_aspects(
            node_minor_chart, aspects=S.QUERY_ASPECTS,
            orbs={"semisextile": 0.25, "quincunx": 0.25},
        ),
        "lilithAspectsDefault": D.natal_lilith_aspects(chart_full),
        "lilithAspectsQuery": D.natal_lilith_aspects(chart_full, aspects=S.QUERY_ASPECTS),
        "lilithAspectsExtended": D.natal_lilith_aspects(
            chart_full, aspects=S.EXTENDED_ASPECTS, orbs=S.EXTENDED_ORBS,
        ),
        "lilithTrueOnlyAspects": D.natal_lilith_aspects(true_lilith_only),
        "asteroidNatalAspects": [
            h for h in chart_full["aspects"]
            if h["a"] in ("ceres", "pallas", "juno", "vesta")
            or h["b"] in ("ceres", "pallas", "juno", "vesta")
        ],
    }

    # 7. Raja/Dhana yoga lordship enrichment across all 4 chart archetypes
    yoga_specs = [
        {"id": "tampa-raja-only", "date": NATAL_DATE, **TAMPA},
        {"id": "nyc-dhana-only", "date": [1990, 3, 7, 12, 0, 0], **NYC},
        {"id": "nyc-multi-pair", "date": [1990, 1, 2, 18, 0, 0], **NYC},
        {"id": "nyc-neither", "date": [1990, 3, 3, 12, 0, 0], **NYC},
    ]
    yogas_section = []
    for sp in yoga_specs:
        j = _jd(sp["date"])
        enr = RY.raja_dhana_enrichment_at(eng, j, sp["lat"], sp["lonEast"])
        yogas_section.append({"spec": sp, "jd": j, "result": enr})

    out = {
        "basis": "Python reference astroengine Wave 4-10 parity (embedded VSOP, full moon)",
        "natal": {"date": NATAL_DATE, "jd": natal_jd, **TAMPA},
        "partner": {"date": PARTNER_DATE, "jd": partner_jd, **NYC},
        "aspectTables": {
            "query": S.QUERY_ASPECTS,
            "minor": S.MINOR_ASPECTS,
            "extended": S.EXTENDED_ASPECTS,
            "extendedOrbs": S.EXTENDED_ORBS,
        },
        "returns": returns_section,
        "relocated": relocated_section,
        "progressions": progressions_section,
        "solarArc": solar_arc_section,
        "relational": relational_section,
        "points": points_section,
        "yogas": yogas_section,
    }

    out_path = os.path.join(
        os.path.dirname(__file__), "..", "packages", "caelus",
        "test", "fixtures", "wave10-parity-golden.json",
    )
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w") as f:
        json.dump(out, f, indent=1)
    print(f"wrote {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    main()
