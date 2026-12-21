#!/usr/bin/env python3
"""Unit and physics verification tests for astroengine.tide and astroengine.almanac:
- Instantaneous equilibriumTide: exact sublunar (+1.0) and quadrature (-0.5)
  limits, Earth Moon-only equilibrium height (~0.357 m) and peak-to-trough
  (~0.535 m), unknown observer GM -> heightM is None, gravity does not refract.
- tideSeries: Earth Moon+Sun spring/neap amplitude ratio (~2.6-2.8x), refined
  extrema accuracy (finite-difference derivative near zero), and the published
  two-moon three-high-tide phenomenon (arXiv:physics/0701301) on a physically
  valid (Roche-safe, Hill-safe) synthetic world.
- worldAlmanac: Earth 2024-04-08 total solar eclipse, polar circumpolar
  regimes, multi-sun circumbinary world, red-dwarf eclipse world, tidally
  locked terminator, Mars + Phobos/Deimos fast-moon multiple rises/sets,
  airless Luna vacuum, include_tides toggle, and option validation.

Run: python3 python/test_tide_almanac.py
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.almanac import world_almanac
from astroengine.chart import Engine
from astroengine.core import J2000, julian_day
from astroengine.events import lunar_phases
from astroengine.tide import equilibrium_tide, tide_series
from astroengine.world import (
    LUNA_VACUUM_FRAME,
    MARS_SYNTHETIC_MOONS,
    MARS_WORLD_FRAME,
    validate_world_frame,
)

WORLDS_PATH = os.path.join(HERE, "..", "packages", "caelus", "test", "fixtures", "sky-climate-worlds.json")

checks = 0
failures = 0


def ok(label, cond, detail=""):
    global checks, failures
    checks += 1
    if not cond:
        failures += 1
        print(f"FAIL {label} {detail}")


def near(label, got, want, tol):
    ok(label, abs(got - want) <= tol, f"got {got}, want {want} +/- {tol}")


def build_two_moon_world():
    """Deterministic, Roche-safe, Hill-safe two-moon synthetic world exhibiting
    three distinct high tides in a single local rotation (arXiv:physics/0701301)."""
    system = {
        "id": "two-moon-three-highs",
        "observer": "pelagia",
        "bodies": [
            {
                "id": "sol_p",
                "mode": "barycenter",
                "physical": {
                    "radiusKm": 696000.0,
                    "gmKm3S2": 132712440041.27942,
                    "luminositySolar": 1.0,
                    "effectiveTempK": 5772.0,
                },
            },
            {
                "id": "pelagia",
                "mode": "kepler",
                "parentId": "sol_p",
                "a": 1.0, "e": 0.0, "i": 0.0, "node": 0.0, "peri": 0.0, "M0": 0.0,
                "epoch": J2000,
                "physical": {"radiusKm": 6378.137, "gmKm3S2": 398600.435507},
            },
            {
                "id": "luna_inner",
                "mode": "kepler",
                "parentId": "pelagia",
                "aKm": 23000.0, "e": 0.0, "i": 0.0, "node": 0.0, "peri": 0.0, "M0": 0.0,
                "epoch": J2000,
                "physical": {"radiusKm": 110.0, "gmKm3S2": 1.2, "albedo": 0.15},
            },
            {
                "id": "luna_outer",
                "mode": "kepler",
                "parentId": "pelagia",
                "aKm": 190000.0, "e": 0.0, "i": 0.0, "node": 0.0, "peri": 0.0, "M0": 35.0,
                "epoch": J2000,
                "physical": {"radiusKm": 850.0, "gmKm3S2": 750.0, "albedo": 0.18},
            },
        ],
    }
    world = {
        "id": "pelagia_two_moons",
        "observerBodyId": "pelagia",
        "ellipsoid": {"equatorialRadiusKm": 6378.137, "flattening": 0.00335},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["sol_p"], "moons": ["luna_inner", "luna_outer"]},
    }
    return world, system


def build_circular_earth_moon_world():
    """Exact mean-distance circular Earth-Moon test world (d = 384,400 km) for
    analytic quadrupole calibration (+1.0 sublunar, -0.5 quadrature, ~0.358 m)."""
    system = {
        "id": "mean-earth-moon",
        "observer": "terra_ref",
        "bodies": [
            {
                "id": "terra_ref",
                "mode": "barycenter",
                "physical": {"radiusKm": 6378.137, "gmKm3S2": 398600.435507},
            },
            {
                "id": "luna_ref",
                "mode": "kepler",
                "parentId": "terra_ref",
                "aKm": 384400.0, "e": 0.0, "i": 0.0, "node": 0.0, "peri": 0.0, "M0": 0.0,
                "epoch": J2000,
                "physical": {"radiusKm": 1737.4, "gmKm3S2": 4902.800118},
            },
        ],
    }
    world = {
        "id": "terra_ref",
        "observerBodyId": "terra_ref",
        "ellipsoid": {"equatorialRadiusKm": 6378.137, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": [], "moons": ["luna_ref"]},
    }
    return world, system


def build_unknown_gm_world():
    """Synthetic world whose observer body has no GM -> heightM / rangeM must be None."""
    system = {
        "id": "unknown-gm-sys",
        "observer": "mist_world",
        "bodies": [
            {
                "id": "mist_star",
                "mode": "barycenter",
                "physical": {"radiusKm": 696000.0, "gmKm3S2": 132712440041.27942},
            },
            {
                "id": "mist_world",
                "mode": "kepler",
                "parentId": "mist_star",
                "a": 1.0, "e": 0.0, "i": 0.0, "node": 0.0, "peri": 0.0, "M0": 0.0,
                "epoch": J2000,
                "physical": {"radiusKm": 6000.0},
            },
        ],
    }
    world = {
        "id": "mist_world",
        "observerBodyId": "mist_world",
        "ellipsoid": {"equatorialRadiusKm": 6000.0, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["mist_star"], "moons": []},
    }
    return world, system


def check_almanac_invariants(label, alm):
    ok(f"{label}: has days", len(alm["days"]) >= 1)
    ok(f"{label}: solarDayDays > 0", alm["solarDayDays"] > 0.0)
    near(f"{label}: first day starts at startT", alm["days"][0]["tStart"], alm["startT"], 1e-12)
    near(f"{label}: last day ends at endT", alm["days"][-1]["tEnd"], alm["endT"], 1e-12)
    for idx, d in enumerate(alm["days"]):
        ok(f"{label} day {idx}: index matches", d["dayIndex"] == idx)
        ok(f"{label} day {idx}: tStart < tEnd", d["tStart"] < d["tEnd"])
        ok(f"{label} day {idx}: daylightFraction in 0..1", 0.0 <= d["daylightFraction"] <= 1.0)
        if idx > 0:
            near(f"{label} day {idx}: contiguous", d["tStart"], alm["days"][idx - 1]["tEnd"], 1e-12)
        for s in d["suns"]:
            ok(f"{label} day {idx} sun {s['id']}: daylight in 0..1", 0.0 <= s["daylightFraction"] <= 1.0)
            ok(
                f"{label} day {idx} sun {s['id']}: rise matches rises[0]",
                s["rise"] == (s["rises"][0] if s["rises"] else None),
            )
            ok(
                f"{label} day {idx} sun {s['id']}: set matches sets[0]",
                s["set"] == (s["sets"][0] if s["sets"] else None),
            )
        for m in d["moons"]:
            ok(f"{label} day {idx} moon {m['id']}: illum in 0..1", 0.0 <= m["illumination"] <= 1.0)
            ok(f"{label} day {idx} moon {m['id']}: phaseAngle in 0..180", 0.0 <= m["phaseAngleDeg"] <= 180.0)
            ok(f"{label} day {idx} moon {m['id']}: aboveFrac in 0..1", 0.0 <= m["aboveHorizonFraction"] <= 1.0)
    for i, e in enumerate(alm["eclipses"]):
        ok(f"{label} ecl {i}: ordered", e["startT"] <= e["peakT"] <= e["endT"])
        ok(f"{label} ecl {i}: duration > 0", e["durationMinutes"] > 0.0)
        ok(f"{label} ecl {i}: maxFraction in (0, 1]", 0.0 < e["maxFraction"] <= 1.0)
        if i > 0:
            ok(f"{label} ecl {i}: sorted", alm["eclipses"][i - 1]["startT"] <= e["startT"])


def main():
    eng = Engine("full")

    # ---- 1. Exact analytic quadrupole calibration (mean Earth-Moon distance 384,400 km)
    w_ref, s_ref = build_circular_earth_moon_world()
    e_ref = eng.with_world(w_ref, s_ref)
    sublunar = equilibrium_tide(e_ref, J2000, 0.0, 0.0)
    near("analytic sublunar: relative === +1.0", sublunar["relative"], 1.0, 1e-12)
    near("analytic sublunar: zenithDeg === 0", sublunar["bodies"][0]["zenithDeg"], 0.0, 1e-12)
    near("analytic sublunar: distanceKm === 384400", sublunar["bodies"][0]["distanceKm"], 384400.0, 1e-9)
    near("analytic sublunar: heightM ~ 0.358 m", sublunar["heightM"], 0.358377, 1e-3)

    antipodal = equilibrium_tide(e_ref, J2000, 0.0, 180.0)
    near("analytic antipodal: relative === +1.0", antipodal["relative"], 1.0, 1e-12)
    near("analytic antipodal: zenithDeg === 180", antipodal["bodies"][0]["zenithDeg"], 180.0, 1e-12)

    quad = equilibrium_tide(e_ref, J2000, 0.0, 90.0)
    near("analytic 90 deg zenith: relative === -0.5", quad["relative"], -0.5, 1e-12)
    near("analytic 90 deg zenith: zenithDeg === 90", quad["bodies"][0]["zenithDeg"], 90.0, 1e-12)
    near("analytic peak-to-trough ~ 0.538 m", sublunar["heightM"] - quad["heightM"], 0.537566, 1e-3)

    # ---- 2. Real Earth Moon-only sublunar peak-to-trough ~ 0.535 m
    t_mean_moon = J2000 + 353.0  # Moon near mean distance (~383,043 km) and near equator (dec -1.5 deg)
    ts_earth_moon = tide_series(eng, 0.0, 0.0, t_mean_moon, t_mean_moon + 1.05, bodies=["moon"])
    moon_highs = [e for e in ts_earth_moon["extrema"] if e["kind"] == "high"]
    moon_lows = [e for e in ts_earth_moon["extrema"] if e["kind"] == "low"]
    ok("earth moon-only: 2 highs and 2 lows per lunar day", len(moon_highs) == 2 and len(moon_lows) == 2)
    near("earth moon-only: sublunar height ~ 0.357 m", max(e["heightM"] for e in moon_highs), 0.357, 0.015)
    near("earth moon-only: peak-to-trough ~ 0.535 m", ts_earth_moon["rangeM"], 0.535, 0.015)

    # Verify refined extremum derivative is essentially zero (accuracy to sub-second)
    for ex in ts_earth_moon["extrema"]:
        dt = 1e-5  # 0.864 s
        f_minus = equilibrium_tide(eng, ex["t"] - dt, 0.0, 0.0, bodies=["moon"])["relative"]
        f_center = equilibrium_tide(eng, ex["t"], 0.0, 0.0, bodies=["moon"])["relative"]
        f_plus = equilibrium_tide(eng, ex["t"] + dt, 0.0, 0.0, bodies=["moon"])["relative"]
        near("extremum value matches equilibrium_tide", ex["relative"], f_center, 1e-12)
        if ex["kind"] == "high":
            ok("refined high is strictly above +/- 0.86s neighbors", f_center >= f_minus and f_center >= f_plus)
        else:
            ok("refined low is strictly below +/- 0.86s neighbors", f_center <= f_minus and f_center <= f_plus)

    # ---- 3. Real Earth Moon+Sun spring/neap amplitude ratio (~2.6-2.8x)
    # Matched-distance syzygy (new moon) vs quadrature (last quarter) in Jan-Feb 2000
    ts_spring = tide_series(eng, 0.0, 0.0, 2451580.04 - 0.52, 2451580.04 + 0.52)
    ts_neap = tide_series(eng, 0.0, 0.0, 2451571.83 - 0.52, 2451571.83 + 0.52)
    ratio_pair = ts_spring["rangeM"] / ts_neap["rangeM"]
    ok(f"earth spring/neap matched pair in 2.55..2.85 ({ratio_pair:.3f})", 2.55 <= ratio_pair <= 2.85, str(ratio_pair))

    # Mean spring / mean neap over 14 lunations (full anomalistic beat cycle)
    phases = lunar_phases(eng, julian_day(2000, 1, 1), julian_day(2001, 2, 15))
    sp_r = []
    np_r = []
    for tp, pname in phases:
        r_m = tide_series(eng, 0.0, 0.0, tp - 0.52, tp + 0.52)["rangeM"]
        if pname in ("new", "full"):
            sp_r.append(r_m)
        else:
            np_r.append(r_m)
    ratio_mean = (sum(sp_r) / len(sp_r)) / (sum(np_r) / len(np_r))
    ok(f"earth annual-mean spring/neap in 2.55..2.80 ({ratio_mean:.3f})", 2.55 <= ratio_mean <= 2.80, str(ratio_mean))

    # ---- 4. Published two-moon three-high-tide phenomenon (arXiv:physics/0701301)
    w_2m, s_2m = build_two_moon_world()
    diag_2m = validate_world_frame(w_2m, system=s_2m)
    ok("two-moon world valid with zero warnings", diag_2m["valid"] and len(diag_2m["issues"]) == 0, str(diag_2m["issues"]))
    e_2m = eng.with_world(w_2m, s_2m)
    ts_2m = tide_series(e_2m, 0.0, 0.0, J2000, J2000 + 1.0, bodies=["luna_inner", "luna_outer"])
    highs_2m = [e for e in ts_2m["extrema"] if e["kind"] == "high"]
    lows_2m = [e for e in ts_2m["extrema"] if e["kind"] == "low"]
    ok("two-moon world: exactly 3 distinct high tides in 1 rotation", len(highs_2m) == 3, str(len(highs_2m)))
    ok("two-moon world: 3 distinct low tides in 1 rotation", len(lows_2m) == 3, str(len(lows_2m)))
    # Verify all 3 high tides are well separated in time (> 0.2 rotations apart)
    ok("two-moon highs well separated", all(highs_2m[i + 1]["t"] - highs_2m[i]["t"] > 0.2 for i in range(2)))

    # ---- 5. Unknown observer GM -> heightM is None, rangeM is None
    w_ugm, s_ugm = build_unknown_gm_world()
    e_ugm = eng.with_world(w_ugm, s_ugm)
    eq_ugm = equilibrium_tide(e_ugm, J2000, 0.0, 0.0)
    ok("unknown observer GM: relative finite", math.isfinite(eq_ugm["relative"]) and abs(eq_ugm["relative"]) > 0.0)
    ok("unknown observer GM: heightM is None", eq_ugm["heightM"] is None and eq_ugm["bodies"][0]["heightM"] is None)
    ts_ugm = tide_series(e_ugm, 0.0, 0.0, J2000, J2000 + 1.0)
    ok("unknown observer GM: rangeM is None", ts_ugm["rangeM"] is None)
    ok("unknown observer GM: extrema heightM is None", all(e["heightM"] is None for e in ts_ugm["extrema"]))

    # ---- 6. Degenerate span (startT == endT)
    ts_zero = tide_series(eng, 0.0, 0.0, J2000, J2000)
    ok("zero span: 1 sample, 0 extrema, 0 range", len(ts_zero["samples"]) == 1 and len(ts_zero["extrema"]) == 0 and ts_zero["rangeRelative"] == 0.0)

    # ---- 7. world_almanac on Earth (2024-04-08 total solar eclipse at Mazatlan)
    t_ecl = julian_day(2024, 4, 8, 0, 0, 0)
    alm_ecl = world_almanac(eng, 23.2494, -106.4111, t_ecl, t_ecl + 2.0)
    check_almanac_invariants("earth 2024-04-08", alm_ecl)
    ok("earth 2024-04-08: 2 days (no sliver)", len(alm_ecl["days"]) == 2, str(len(alm_ecl["days"])))
    ok("earth 2024-04-08: detects total solar eclipse", len(alm_ecl["eclipses"]) == 1)
    ecl0 = alm_ecl["eclipses"][0]
    ok("earth 2024-04-08: sun+moon total", ecl0["sunId"] == "sun" and ecl0["moonId"] == "moon")
    near("earth 2024-04-08: totality maxFraction === 1.0", ecl0["maxFraction"], 1.0, 1e-6)
    ok("earth 2024-04-08: duration ~ 160 min", 140.0 < ecl0["durationMinutes"] < 180.0, str(ecl0["durationMinutes"]))
    ok("earth 2024-04-08: tides included", alm_ecl["tides"] is not None and len(alm_ecl["tides"]["extrema"]) >= 6)

    # include_tides=False omits tides
    alm_notide = world_almanac(eng, 23.2494, -106.4111, t_ecl, t_ecl + 1.0, include_tides=False)
    ok("include_tides=False: tides is None", alm_notide["tides"] is None)

    # Polar regimes on Earth
    alm_summer = world_almanac(eng, 89.0, 0.0, julian_day(2000, 6, 20), julian_day(2000, 6, 22))
    check_almanac_invariants("earth pole summer", alm_summer)
    ok("earth pole summer: circumpolar_day", alm_summer["days"][0]["suns"][0]["horizonRegime"] == "circumpolar_day")
    near("earth pole summer: daylightFraction === 1", alm_summer["days"][0]["daylightFraction"], 1.0, 1e-12)

    alm_winter = world_almanac(eng, 89.0, 0.0, julian_day(2000, 12, 20), julian_day(2000, 12, 22))
    check_almanac_invariants("earth pole winter", alm_winter)
    ok("earth pole winter: circumpolar_night", alm_winter["days"][0]["suns"][0]["horizonRegime"] == "circumpolar_night")
    near("earth pole winter: daylightFraction === 0", alm_winter["days"][0]["daylightFraction"], 0.0, 1e-12)

    # ---- 8. world_almanac on multi-moon, multi-sun, Mars, Luna, and demo worlds
    alm_2m = world_almanac(e_2m, 0.0, 0.0, J2000, J2000 + 2.0)
    check_almanac_invariants("pelagia two-moon", alm_2m)
    ok("pelagia two-moon: 2 moons per day", len(alm_2m["days"][0]["moons"]) == 2)
    ok("pelagia two-moon: >= 6 high tides over 2 rotations", sum(1 for e in alm_2m["tides"]["extrema"] if e["kind"] == "high") >= 6)

    with open(WORLDS_PATH) as f:
        demo_worlds = {w["id"]: w for w in json.load(f)}

    e_rd = eng.with_world(demo_worlds["red-dwarf-eclipse"]["world"], demo_worlds["red-dwarf-eclipse"]["system"])
    alm_rd = world_almanac(e_rd, 1.5, 0.0, J2000, J2000 + 3.5)
    check_almanac_invariants("red-dwarf-eclipse", alm_rd)
    ok("red-dwarf-eclipse: eclipses found", len(alm_rd["eclipses"]) >= 1 and alm_rd["eclipses"][0]["maxFraction"] > 0.9)

    e_ice = eng.with_world(demo_worlds["ice-moon-binary"]["world"], demo_worlds["ice-moon-binary"]["system"])
    alm_ice = world_almanac(e_ice, 24.0, 0.0, J2000, J2000 + 5.0)
    check_almanac_invariants("ice-moon-binary", alm_ice)
    ok("ice-moon-binary: 2 suns per day", len(alm_ice["days"][0]["suns"]) == 2)
    ok("ice-moon-binary: eclipses found across binary suns", len(alm_ice["eclipses"]) >= 1)

    e_cop = eng.with_world(demo_worlds["copper-terminator"]["world"], demo_worlds["copper-terminator"]["system"])
    alm_cop = world_almanac(e_cop, 4.0, 74.0, J2000, J2000 + 5.0)
    check_almanac_invariants("copper-terminator", alm_cop)
    ok("copper-terminator: tidally_locked_day", alm_cop["days"][0]["suns"][0]["horizonRegime"] == "tidally_locked_day")

    mars_w = dict(MARS_WORLD_FRAME)
    mars_w["emitters"] = {"suns": ["sun"], "moons": ["phobos", "deimos"], "planets": MARS_WORLD_FRAME["emitters"]["planets"]}
    e_mars = eng.with_world(mars_w, MARS_SYNTHETIC_MOONS)
    alm_mars = world_almanac(e_mars, 18.38, 77.58, J2000, J2000 + 2.055, elevation_m=-2500.0)
    check_almanac_invariants("mars+moons", alm_mars)
    ok("mars+moons: phobos rises multiple times per sol", len(alm_mars["days"][0]["moons"][0]["rises"]) >= 2)

    e_luna = eng.with_world(LUNA_VACUUM_FRAME)
    alm_luna = world_almanac(e_luna, 0.674, 23.473, J2000, J2000 + 30.0)
    check_almanac_invariants("luna vacuum", alm_luna)
    ok("luna vacuum: earth appears as moon", alm_luna["days"][0]["moons"][0]["id"] == "earth")

    # ---- 9. Option validation
    for label, fn in (
        ("eq invalid lat", lambda: equilibrium_tide(eng, J2000, 95.0, 0.0)),
        ("eq NaN t", lambda: equilibrium_tide(eng, float("nan"), 0.0, 0.0)),
        ("series end < start", lambda: tide_series(eng, 0.0, 0.0, J2000 + 1.0, J2000)),
        ("series bad step", lambda: tide_series(eng, 0.0, 0.0, J2000, J2000 + 1.0, step_days=0.0)),
        ("series bad samplesPerDay", lambda: tide_series(eng, 0.0, 0.0, J2000, J2000 + 1.0, samples_per_day=-4)),
        ("almanac end <= start", lambda: world_almanac(eng, 0.0, 0.0, J2000, J2000)),
        ("almanac bad lat", lambda: world_almanac(eng, -91.0, 0.0, J2000, J2000 + 1.0)),
    ):
        try:
            fn()
            ok(f"rejects {label}", False)
        except ValueError:
            ok(f"rejects {label}", True)

    print(f"tide & almanac: {checks} checks, {failures} failures")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
