#!/usr/bin/env python3
"""Unit and Gate G1/G3 verification tests for astroengine.world and Engine.with_world."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.core import ARCSEC, DEG, J2000, delta_t, jd_tt, julian_day
from astroengine.pheno import az_alt, refract_true_to_apparent
from astroengine.world import (
    EARTH_WORLD_FRAME,
    LUNA_VACUUM_FRAME,
    MARS_SYNTHETIC_MOONS,
    MARS_WORLD_FRAME,
    erfcx,
    horizon_dip_deg,
    refract_world_apparent_to_true,
    refract_world_true_to_apparent,
    topocentric_world_az_alt,
    validate_world_frame,
    world_horizon_altitude_deg,
    world_surface_frame_ecl,
)

ENG = Engine("full")


def test_erfcx_accuracy():
    worst = 0.0
    for x in (0.0, 1e-6, 0.1, 0.46874, 0.46875, 0.46876, 1.0, 2.5, 3.999, 4.0, 4.001, 10.0, 20.0):
        ref = math.erfc(x) * math.exp(x * x)
        got = erfcx(x)
        rel = abs(got - ref) / ref
        worst = max(worst, rel)
    assert worst < 1e-14, f"erfcx relative error too high: {worst}"
    # Large x must never overflow and must match asymptotic 1/(sqrt(pi)*x)
    inv_sqrt_pi = 1.0 / math.sqrt(math.pi)
    for x in (1e4, 1e8, 1e100):
        got = erfcx(x)
        asym = inv_sqrt_pi / x
        assert math.isfinite(got) and abs(got - asym) / asym < 1e-8
    print(f"  ok: erfcx_accuracy (worst rel={worst:.2e})")


def test_refraction_models_and_reciprocity():
    # 1. Vacuum world: exact 0.0 at all altitudes
    for h in (-89.0, -10.0, -1.0, 0.0, 0.5, 10.0, 89.0):
        assert refract_world_true_to_apparent(h, LUNA_VACUUM_FRAME) == h
        assert refract_world_apparent_to_true(h, LUNA_VACUUM_FRAME) == h

    # 2. Earth identity: exact 0.0 delta vs v0.26 pheno.refract_true_to_apparent
    for h in (-5.0, -1.0, -0.5, 0.0, 1.0, 5.0, 30.0, 85.0):
        got = refract_world_true_to_apparent(h, EARTH_WORLD_FRAME)
        want = refract_true_to_apparent(h, 1013.25, 15.0)
        assert got == want, f"Earth refraction mismatch at {h}: {got} vs {want}"

    # 3. Exponential erfcx reciprocity on Mars (0m & -2500m), Titan, and dense beta=0.79 world
    titan = {
        "id": "titan",
        "observerBodyId": "saturn",
        "ellipsoid": {"equatorialRadiusKm": 2574.7, "flattening": 0.0},
        "orientation": {"mode": "authored_obliquity", "obliquityDeg": 26.7, "rotationPeriodDays": 15.945},
        "timescale": "linear_t",
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 1467.0,
            "datumTempK": 94.0,
            "refractivityStp": 2.98e-4,
            "scaleHeightKm": 40.0,
        },
        "emitters": {"suns": ["sun"], "moons": []},
    }
    dense_warn = {
        **titan,
        "id": "dense-warn",
        "ellipsoid": {"equatorialRadiusKm": 6378.137, "flattening": 0.0},
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 1013.25 * 3.8,
            "datumTempK": 288.15,
            "refractivityStp": 2.93e-4,
            "scaleHeightKm": 8.4345,
        },
    }
    for w, elev in ((MARS_WORLD_FRAME, 0.0), (MARS_WORLD_FRAME, -2500.0), (titan, 0.0), (dense_warn, 0.0)):
        prev_app = -999.0
        for h_geom in (-10.0, -5.0, -2.5, -1.5, -0.8, -0.4, -0.1, 0.0, 0.5, 2.0, 10.0, 45.0, 89.0):
            h_app = refract_world_true_to_apparent(h_geom, w, elevation_m=elev)
            assert h_app > prev_app, f"non-monotone refraction on {w['id']} at {h_geom}"
            prev_app = h_app
            h_back = refract_world_apparent_to_true(h_app, w, elevation_m=elev)
            assert abs(h_back - h_geom) < 1e-11, f"reciprocity error on {w['id']} at {h_geom}: {abs(h_back - h_geom)}"
    # Mars below-datum elevation (-2500 m) has higher pressure -> larger refraction than datum (0 m)
    r_jezero = refract_world_true_to_apparent(0.0, MARS_WORLD_FRAME, elevation_m=-2500.0)
    r_datum = refract_world_true_to_apparent(0.0, MARS_WORLD_FRAME, elevation_m=0.0)
    assert r_jezero > r_datum > 0.0

    # 4. Super-refractive Venus-like world (beta >= 1.0) raises and fails validate_world_frame
    venus_trap = {
        **titan,
        "id": "venus-trap",
        "ellipsoid": {"equatorialRadiusKm": 6051.8, "flattening": 0.0},
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 92000.0,
            "datumTempK": 737.0,
            "refractivityStp": 4.49e-4,
            "scaleHeightKm": 15.9,
        },
    }
    diag_trap = validate_world_frame(venus_trap)
    assert not diag_trap["valid"]
    assert any(i["code"] == "super_refractive_trapping" and i["severity"] == "fatal" for i in diag_trap["issues"])
    diag_warn = validate_world_frame(dense_warn)
    assert diag_warn["valid"]
    assert any(i["code"] == "super_refractive_trapping" and i["severity"] == "warning" for i in diag_warn["issues"])
    try:
        refract_world_true_to_apparent(0.0, venus_trap)
        assert False, "expected ValueError for super_refractive_trapping"
    except ValueError:
        pass

    # 5. Geometric horizon dip
    assert horizon_dip_deg(EARTH_WORLD_FRAME, 0.0) == 0.0
    assert horizon_dip_deg(MARS_WORLD_FRAME, -2500.0) == 0.0
    dip_2km = horizon_dip_deg(EARTH_WORLD_FRAME, 2000.0)
    assert -1.5 < dip_2km < -1.4
    h0_no_dip = world_horizon_altitude_deg(LUNA_VACUUM_FRAME, elevation_m=2000.0, include_dip=False)
    h0_dip = world_horizon_altitude_deg(LUNA_VACUUM_FRAME, elevation_m=2000.0, include_dip=True)
    assert h0_no_dip == 0.0 and h0_dip < -2.0
    print("  ok: refraction_models_and_reciprocity")


def test_authored_obliquity_and_tidal_lock():
    # Solstice invariant: at obliquity=23.5, lam0=0, North Spin Pole = (0, +sin(23.5), +cos(23.5))
    fictional_sys = {
        "id": "fictional-test",
        "bodies": [
            {
                "id": "star_a",
                "mode": "barycenter",
                "physical": {"radiusKm": 696000.0, "gmKm3S2": 1.3271244e11, "luminositySolar": 1.0},
            },
            {
                "id": "tidally_locked_planet",
                "mode": "kepler",
                "parentId": "star_a",
                "a": 0.1,
                "e": 0.08,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 0.0,
                "periodDays": 11.547,
                "epoch": 0.0,
                "physical": {"radiusKm": 6378.0, "gmKm3S2": 398600.0},
            },
        ],
    }
    world_tl = {
        "id": "tl-world",
        "observerBodyId": "tidally_locked_planet",
        "ellipsoid": {"equatorialRadiusKm": 6378.0, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "primeMeridianDeg": 0.0,
            "epochJd": 0.0,
            "rotationPeriodDays": "tidally_locked",
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["star_a"], "moons": []},
    }
    diag = validate_world_frame(world_tl, system=fictional_sys)
    assert diag["valid"], f"unexpected issues: {diag}"

    tl_eng = ENG.with_world(world_tl, fictional_sys)
    # At periapsis (t=0), star_a is directly overhead at (lat=0, lon=0) -> alt ~ 90 deg
    res0 = topocentric_world_az_alt(tl_eng, "star_a", 0.0, 0.0, 0.0)
    assert res0["altitudeTrueDeg"] > 89.9, f"expected substellar zenith at t=0, got {res0}"
    # At quarter orbit (t = P/4), eccentric orbit (e=0.08) produces optical libration ~ 2*e rad = 9.17 deg!
    res_q = topocentric_world_az_alt(tl_eng, "star_a", 11.547 * 0.25, 0.0, 0.0)
    libration = 90.0 - res_q["altitudeTrueDeg"]
    assert 8.5 < libration < 9.8, f"expected ~9.17 deg optical libration, got {libration}"
    # Verify non-zero synchronous spin velocity (not zero!)
    frame = world_surface_frame_ecl(world_tl, 0.0, 0.0, 0.0, system=fictional_sys)
    expected_wdot = 2.0 * math.pi / 11.547
    assert abs(frame["w_dot_rad_d"] - expected_wdot) < 1e-12
    v_mag = math.sqrt(sum(c * c for c in frame["v_surf_ecl"]))
    assert v_mag > 0.0

    # Verify tilted pole orientation invariant at lam0=0
    tilted_world = {
        **world_tl,
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 23.5,
            "equinoxLonDeg": 0.0,
            "primeMeridianDeg": 0.0,
            "epochJd": 0.0,
            "rotationPeriodDays": 1.0,
        },
    }
    ft = world_surface_frame_ecl(tilted_world, 0.0, 0.0, 0.0)
    pole = ft["eq_z_ecl"]
    assert abs(pole[0]) < 1e-15
    assert abs(pole[1] - math.sin(23.5 * DEG)) < 1e-15
    assert abs(pole[2] - math.cos(23.5 * DEG)) < 1e-15
    print("  ok: authored_obliquity_and_tidal_lock")


def test_engine_with_world_and_guards():
    jd = julian_day(2026, 6, 15, 12, 0, 0)
    # Non-mutating parent check
    mars_eng = ENG.with_world(MARS_WORLD_FRAME, MARS_SYNTHETIC_MOONS)
    assert ENG.world is EARTH_WORLD_FRAME
    assert "phobos" not in ENG._runtime
    assert "phobos" in mars_eng._runtime

    # Rapid satellite Phobos speed must be prograde (~ +1129 deg/day) without aliasing
    p_phobos = mars_eng.position("phobos", jd)
    assert 900.0 < p_phobos["speed"] < 1400.0, f"unexpected Phobos speed: {p_phobos['speed']}"
    assert p_phobos["retrograde"] is False
    assert abs(mars_eng.longitude("phobos", jd) - p_phobos["lon"]) < 1e-12

    # Topocentric Mars position differs from planetocentric for nearby Phobos
    p_topo = mars_eng.position(
        "phobos", jd, topocentric=True, observer=(18.38, 77.58, -2500.0)
    )
    sep_deg = abs(((p_topo["lon"] - p_phobos["lon"] + 180.0) % 360.0) - 180.0)
    assert sep_deg > 1.0, f"expected large Martian surface parallax for Phobos, got {sep_deg}"

    # Gate G1 Earth identity: EARTH_WORLD_FRAME matches default Engine identically
    earth_view = ENG.with_world(EARTH_WORLD_FRAME)
    for b in ("sun", "moon", "mars", "venus"):
        p0 = ENG.position(b, jd)
        p1 = earth_view.position(b, jd)
        assert p0 == p1
        assert ENG.longitude(b, jd) == earth_view.longitude(b, jd)
    r_e = topocentric_world_az_alt(earth_view, "sun", jd, 40.71, -74.01)
    p_e = ENG.position("sun", jd, topocentric=True, observer=(40.71, -74.01, 0.0))
    az_e, alt_e = az_alt(p_e["lon"], p_e["lat"], jd, 40.71, -74.01)
    assert r_e["azimuthDeg"] == az_e and r_e["altitudeTrueDeg"] == alt_e

    # Deferred Earth-only guards raise ValueError on non-Earth world
    for fn in (
        lambda: mars_eng.chart_at(jd, 18.38, 77.58),
        lambda: mars_eng.position("sun", jd, zodiac="sidereal:lahiri"),
        lambda: mars_eng.longitude("sun", jd, zodiac="sidereal:lahiri"),
        lambda: mars_eng.position("mars", jd),
    ):
        try:
            fn()
            assert False, "expected ValueError on deferred/invalid non-Earth call"
        except ValueError:
            pass

    # Verify parent_equator spinOrientation + derived periodDays + binary_pair
    # are preserved under zero-cancellation origin_id evaluation, AND fictional
    # bodies named 'moon' cleanly shadow real Earth's Moon in inertial_state6.
    tilted_sys = {
        "id": "tilted-binary-test",
        "bodies": [
            {
                "id": "pair_ab",
                "mode": "binary_pair",
                "a": 0.2,
                "e": 0.05,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 0.0,
                "periodDays": 32.6,
                "epoch": 0.0,
                "secondaryMassFraction": 0.4,
                "primary": {"id": "star_a", "physical": {"radiusKm": 696000.0, "gmKm3S2": 1.3271244e11}},
                "secondary": {"id": "star_b", "physical": {"radiusKm": 500000.0, "gmKm3S2": 8.8475e10}},
            },
            {
                "id": "planet_t",
                "mode": "kepler",
                "parentId": "pair_ab",
                "a": 1.2,
                "e": 0.01,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 10.0,
                "epoch": 0.0,
                "physical": {"radiusKm": 6378.0, "gmKm3S2": 398600.4418},
                "spinOrientation": {
                    "obliquityDeg": 25.0,
                    "equinoxLonDeg": 40.0,
                    "precessionArcsecPerYr": 0.0,
                    "epochJd": 0.0,
                },
            },
            {
                "id": "moon",  # intentionally shadows real Earth's Moon
                "mode": "kepler",
                "parentId": "planet_t",
                "referencePlane": "parent_equator",
                "aKm": 40000.0,
                "e": 0.0,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 0.0,
                "epoch": 0.0,
            },
        ],
    }
    w_planet = {
        "id": "planet-t",
        "observerBodyId": "planet_t",
        "ellipsoid": {"equatorialRadiusKm": 6378.0, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 25.0,
            "equinoxLonDeg": 40.0,
            "primeMeridianDeg": 0.0,
            "epochJd": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["star_a", "star_b"], "moons": ["moon"]},
    }
    p_eng = ENG.with_world(w_planet, tilted_sys)
    # Sample moon over one orbit: parent_equator (obliquity=25 deg) must produce
    # ecliptic latitude reaching ~25 deg while planet-equatorial dec stays ~0 deg!
    max_ecl_lat = 0.0
    max_eq_dec = 0.0
    for k in range(16):
        pos = p_eng.position("moon", k * 0.06)
        assert abs(pos["dist"] - 40000.0 / 149597870.7) < 1e-7, f"wrong moon dist (shadowing broken?): {pos['dist']}"
        max_ecl_lat = max(max_ecl_lat, abs(pos["lat"]))
        max_eq_dec = max(max_eq_dec, abs(pos["dec"]))
    assert 24.5 < max_ecl_lat <= 25.01, f"parent_equator lost obliquity under origin_id: max_ecl_lat={max_ecl_lat}"
    assert max_eq_dec < 0.01, f"moon not in planet_t equator: max_eq_dec={max_eq_dec}"

    # Sequential with_world inherits bound system when system arg omitted
    w_planet_alt = {**w_planet, "id": "planet-t-alt"}
    p_eng2 = p_eng.with_world(w_planet_alt)
    assert p_eng2._world_system is tilted_sys
    assert abs(p_eng2.position("moon", 0.1)["lon"] - p_eng.position("moon", 0.1)["lon"]) < 1e-12

    # Validation rejects misconfigured earth_builtin and non-positive tidalOrbit.periodDays
    bad_eb = {**EARTH_WORLD_FRAME, "observerBodyId": "mars"}
    assert not validate_world_frame(bad_eb)["valid"]
    bad_to = {
        **w_planet,
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "rotationPeriodDays": "tidally_locked",
            "tidalOrbit": {"periodDays": -5.0},
        },
    }
    assert not validate_world_frame(bad_to, system=tilted_sys)["valid"]
    print("  ok: engine_with_world_and_guards")


def test_gate_g3_cached_horizons():
    cache_path = os.path.join(HERE, "world_horizons_cache.json")
    assert os.path.exists(cache_path), "missing python/world_horizons_cache.json"
    with open(cache_path) as f:
        cache = json.load(f)

    worlds = {
        "mars": ENG.with_world(MARS_WORLD_FRAME),
        "luna": ENG.with_world(LUNA_VACUUM_FRAME),
    }

    def jd_ut_from_tt(t_tt):
        u = t_tt - delta_t(t_tt) / 86400.0
        for _ in range(3):
            u -= (jd_tt(u) - t_tt)
        return u

    worst_by_site = {}
    for site_key, site_data in cache["sites"].items():
        w_eng = worlds[site_data["world_id"]]
        lat = site_data["lat_deg"]
        lon = site_data["lon_east_deg"]
        elev = site_data["elevation_m"]
        worst = 0.0
        for body, rows in site_data["targets"].items():
            for t_tt, az_h, alt_h in rows:
                got = topocentric_world_az_alt(
                    w_eng, body, jd_ut_from_tt(t_tt), lat, lon, elevation_m=elev
                )
                daz_c = (((got["azimuthDeg"] - az_h + 180.0) % 360.0) - 180.0) * math.cos(alt_h * DEG) * 3600.0
                dalt = (got["altitudeTrueDeg"] - alt_h) * 3600.0
                sep = math.hypot(daz_c, dalt)
                worst = max(worst, sep)
                assert sep < 5.0, f"Gate G3 failed {site_key}->{body} @ {t_tt}: {sep:.3f}\""
                if site_data["world_id"] == "luna":
                    assert got["refractionDeg"] == 0.0
                    assert got["altitudeApparentDeg"] == got["altitudeTrueDeg"]
        worst_by_site[site_key] = worst
    print(
        f"  ok: gate_g3_cached_horizons "
        f"(mars={worst_by_site['mars_jezero']:.3f}\", luna={worst_by_site['luna_tranquility']:.3f}\" < 5.0\")"
    )


def main():
    print("test_world:")
    test_erfcx_accuracy()
    test_refraction_models_and_reciprocity()
    test_authored_obliquity_and_tidal_lock()
    test_engine_with_world_and_guards()
    test_gate_g3_cached_horizons()
    print("PASS: all test_world checks passed")


if __name__ == "__main__":
    main()
