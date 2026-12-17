#!/usr/bin/env python3
"""Cross-language golden exporter for v0.27 Chunk 2:
hierarchical SyntheticSystem DAG, WorldDiagnosis, and Engine.inertialState6.

Generates packages/caelus/test/synthetic-v27-golden.json.
Usage: python3 python/export_synthetic_v27_golden.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from astroengine import core, synthetic as S
from astroengine.chart import Engine

KHEPRI_SYSTEM = {
    "id": "khepri-binary",
    "observer": "khepri",
    "bodies": [
        {
            "id": "sol_pair",
            "mode": "binary_pair",
            "a": 0.14,
            "e": 0.08,
            "i": 1.5,
            "node": 20.0,
            "peri": 40.0,
            "M0": 15.0,
            "periodDays": 14.6,
            "epoch": 2451545.0,
            "secondaryMassFraction": 0.38,
            "primary": {
                "id": "sol_a",
                "physical": {"radiusKm": 696000.0, "gmKm3S2": 1.2e11, "luminositySolar": 1.0},
            },
            "secondary": {
                "id": "sol_b",
                "physical": {"radiusKm": 520000.0, "gmKm3S2": 7.35e10, "luminositySolar": 0.4},
            },
        },
        {
            "id": "khepri",
            "mode": "kepler",
            "parentId": "sol_pair",
            "a": 1.18,
            "e": 0.03,
            "i": 0.8,
            "node": 10.0,
            "peri": 55.0,
            "M0": 120.0,
            "periodDays": 412.5,
            "epoch": 2451545.0,
            "physical": {"radiusKm": 5920.0, "gmKm3S2": 320000.0},
            "spinOrientation": {
                "obliquityDeg": 30.0,
                "equinoxLonDeg": 45.0,
                "precessionArcsecPerYr": 120.0,
                "epochJd": 2451545.0,
            },
        },
        {
            "id": "khonsu",
            "mode": "kepler",
            "parentId": "khepri",
            "referencePlane": "parent_equator",
            "aKm": 18500.0,
            "e": 0.01,
            "i": 0.0,
            "node": 0.0,
            "peri": 0.0,
            "M0": 35.0,
            "epoch": 2451545.0,
            "physical": {"radiusKm": 820.0, "gmKm3S2": 400.0},
        },
        {
            "id": "outer_bary",
            "mode": "barycenter",
            "parentId": "sol_pair",
            "orbit": {
                "a": 4.2, "e": 0.05, "i": 2.0, "node": 80.0,
                "peri": 10.0, "M0": 200.0, "periodDays": 2800.0, "epoch": 2451545.0,
            },
        },
    ],
}

DIAG_BROKEN = {
    "id": "diag-broken",
    "observer": "missing_obs",
    "bodies": [
        {"id": "x", "mode": "kepler", "parentId": "y", "a": 1.0, "e": 0.1,
         "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": 100, "epoch": 0},
        {"id": "y", "mode": "kepler", "parentId": "x", "a": 2.0, "e": 0.1,
         "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": 200, "epoch": 0},
        {"id": "dup", "mode": "kepler", "parentId": "ghost", "a": 1.0, "aKm": 1000.0,
         "e": 1.2, "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": -5, "epoch": 0},
        {"id": "dup", "mode": "periodic", "periodDays": 10, "phaseDeg": 0},
    ],
}

DIAG_PHYSICAL = {
    "id": "diag-physical",
    "bodies": [
        {"id": "crasher", "mode": "kepler", "parentId": "earth", "aKm": 5000.0,
         "e": 0.0, "i": 0, "node": 0, "peri": 0, "M0": 0, "epoch": 2451545.0,
         "physical": {"radiusKm": 500.0}},
        {"id": "roche_moon", "mode": "kepler", "parentId": "earth", "aKm": 12000.0,
         "e": 0.0, "i": 0, "node": 0, "peri": 0, "M0": 0, "epoch": 2451545.0,
         "physical": {"radiusKm": 1737.4, "gmKm3S2": 4902.8}},
        {"id": "escaper", "mode": "kepler", "parentId": "earth", "aKm": 2_000_000.0,
         "e": 0.1, "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": 10.0,
         "epoch": 2451545.0, "physical": {"radiusKm": 100.0}},
    ],
}

EARTH_MOON_HYBRID = {
    "id": "earth-moon-hybrid",
    "bodies": [
        {
            "id": "syn_luna",
            "mode": "kepler",
            "parentId": "earth",
            "aKm": 384400.0,
            "e": 0.0549,
            "i": 5.145,
            "node": 125.08,
            "peri": 318.15,
            "M0": 135.27,
            "epoch": 2451545.0,
            "physical": {"radiusKm": 1737.4, "gmKm3S2": S.STANDARD_GM_KM3_S2["moon"]},
        },
        {
            "id": "syn_phobos",
            "mode": "kepler",
            "parentId": "mars",
            "referencePlane": "parent_equator",
            "aKm": 9376.0,
            "e": 0.0151,
            "i": 1.093,
            "node": 46.0,
            "peri": 150.0,
            "M0": 20.0,
            "epoch": 2451545.0,
            "physical": {"radiusKm": 11.27, "gmKm3S2": 0.0007112},
        },
    ],
}


def main():
    eng = Engine()
    S.register_synthetic_system(eng, EARTH_MOON_HYBRID)

    cases = []

    # 1. Cubic Halley solver cases
    halley_cases = [
        {"m": -2.5, "e": 0.0},
        {"m": 0.42, "e": 0.0167},
        {"m": -1.1, "e": 0.25},
        {"m": 2.9, "e": 0.72},
        {"m": 0.015, "e": 0.95},
        {"m": -0.002, "e": 0.99},
    ]
    cases.append({
        "id": "halley-grid",
        "type": "halley",
        "inputs": halley_cases,
        "result": [S.solve_kepler_halley(c["m"], c["e"]) for c in halley_cases],
    })

    # 2. Hierarchical 6D state evaluation across 3 epochs
    for idx, t in enumerate((2451545.0, 2461000.25, 2461000.75)):
        st = S.evaluate_synthetic_system6(KHEPRI_SYSTEM, t)
        cases.append({
            "id": f"khepri-state6-t{idx}",
            "type": "evaluate6",
            "sys": KHEPRI_SYSTEM,
            "t": t,
            "result": {k: list(v) for k, v in st.items()},
        })

    # 3. Hierarchical synthetic_positions & synthetic_ephemeris
    cases.append({
        "id": "khepri-positions",
        "type": "positions",
        "sys": KHEPRI_SYSTEM,
        "t": 2461000.25,
        "result": S.synthetic_positions(KHEPRI_SYSTEM, 2461000.25),
    })
    eph = S.synthetic_ephemeris(KHEPRI_SYSTEM)
    ts = [2461000.0, 2461000.1, 2461000.25]
    cases.append({
        "id": "khepri-ephemeris-khonsu",
        "type": "ephemeris",
        "sys": KHEPRI_SYSTEM,
        "body": "khonsu",
        "ts": ts,
        "result": [eph["position"]("khonsu", t) for t in ts],
    })

    # 4. WorldDiagnosis cases (exact issue codes, severities, targets, residuals)
    for cid, s_def, emitters in (
        ("diagnose-khepri-valid", KHEPRI_SYSTEM, ["sol_a", "sol_b", "khonsu"]),
        ("diagnose-broken-topo", DIAG_BROKEN, ["missing_sun"]),
        ("diagnose-physical-bounds", DIAG_PHYSICAL, None),
        ("diagnose-hybrid-valid", EARTH_MOON_HYBRID, ["sun", "syn_luna"]),
    ):
        res = S.diagnose_synthetic_system(s_def, emitter_ids=emitters)
        cases.append({
            "id": cid,
            "type": "diagnose",
            "sys": s_def,
            "emitterIds": emitters,
            "result": res,
        })

    # 5. Real Solar System 6D inertial state bridge across modern + J2000 + historical epochs
    jdes = [
        core.jd_tt(core.julian_day(1900, 3, 21, 0, 0, 0)),
        2451545.0,
        core.jd_tt(core.julian_day(2026, 6, 15, 12, 0, 0)),
    ]
    bodies = ["sun", "earth", "moon", "mars", "jupiter", "pluto", "chiron", "ceres", "cupido"]
    for idx, jde in enumerate(jdes):
        cases.append({
            "id": f"inertial6-real-e{idx}",
            "type": "inertial6",
            "jde": jde,
            "bodies": bodies,
            "result": {b: list(eng.inertial_state6(b, jde)) for b in bodies},
        })

    # 6. Hybrid registered synthetic moons attached to real Earth & Mars
    jd_hyb = core.julian_day(2026, 6, 15, 12, 0, 0)
    jde_hyb = core.jd_tt(jd_hyb)
    cases.append({
        "id": "hybrid-registered-state6",
        "type": "hybrid_engine",
        "sys": EARTH_MOON_HYBRID,
        "jdUt": jd_hyb,
        "jde": jde_hyb,
        "bodies": ["syn_luna", "syn_phobos"],
        "result": {
            "state6": {b: list(eng.inertial_state6(b, jde_hyb)) for b in ("syn_luna", "syn_phobos")},
            "position": {b: eng.position(b, jd_hyb) for b in ("syn_luna", "syn_phobos")},
        },
    })

    out = {
        "basis": "Python reference astroengine.synthetic + Engine.inertial_state6 (v0.27 Chunk 2)",
        "cases": cases,
    }
    path = os.path.join(
        os.path.dirname(__file__), "..", "packages", "caelus", "test", "synthetic-v27-golden.json"
    )
    with open(path, "w") as f:
        json.dump(out, f, indent=1)
    print(f"exported {len(cases)} cases -> {path}")


if __name__ == "__main__":
    main()
