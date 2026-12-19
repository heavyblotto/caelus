#!/usr/bin/env python3
"""Export 400 cross-runtime parity golden fixtures (Gate G5) for v0.27:
- 80 topocentricWorldAzAlt + world position fixtures
- 60 refraction / horizonDip / twilight-threshold fixtures
- 80 world-aware riseSet fixtures
- 100 world-aware sceneGeometry fixtures (multi-sun, multi-moon, vacuum,
  Mars, Luna, Earth, circumpolar & tidally locked typed-null regimes)
- 60 Nyquist & bracketed peak/dip when() fixtures (aboveHorizon, inTwilight,
  inEclipse, notOf dropouts, allOf/anyOf compositions)
- 20 erfcx, composite twilight, validateWorldFrame, and 6D hierarchy fixtures

Writes packages/caelus/test/world-golden.json.
Run: python3 python/export_world_golden.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.core import J2000, julian_day
from astroengine.events import rise_set
from astroengine.observe import scene_geometry
from astroengine.query import (
    above_horizon,
    all_,
    any_,
    aspect,
    in_eclipse,
    in_twilight,
    not_,
    when,
)
from astroengine.synthetic import evaluate_synthetic_system6
from astroengine.world import (
    EARTH_WORLD_FRAME,
    LUNA_VACUUM_FRAME,
    MARS_SYNTHETIC_MOONS,
    MARS_WORLD_FRAME,
    composite_twilight_depression,
    erfcx,
    horizon_dip_deg,
    refract_world_apparent_to_true,
    refract_world_true_to_apparent,
    stage_from_depression,
    topocentric_world_az_alt,
    validate_world_frame,
    world_horizon_altitude_deg,
    world_twilight_thresholds,
)


def make_worlds_and_systems():
    mars_moons_world = {
        **MARS_WORLD_FRAME,
        "id": "mars-moons",
        "emitters": {
            **MARS_WORLD_FRAME["emitters"],
            "moons": ["phobos", "deimos"],
        },
    }

    tatooine_sys = {
        "id": "tatooine-binary",
        "bodies": [
            {
                "id": "twin_bary",
                "mode": "binary_pair",
                "a": 0.22,
                "e": 0.12,
                "i": 0.0,
                "node": 0.0,
                "peri": 30.0,
                "M0": 15.0,
                "periodDays": 28.0,
                "epoch": J2000,
                "secondaryMassFraction": 0.42,
                "primary": {
                    "id": "tatoo_a",
                    "physical": {
                        "radiusKm": 760000.0,
                        "gmKm3S2": 1.45e11,
                        "luminositySolar": 1.35,
                    },
                },
                "secondary": {
                    "id": "tatoo_b",
                    "physical": {
                        "radiusKm": 580000.0,
                        "gmKm3S2": 1.05e11,
                        "luminositySolar": 0.45,
                    },
                },
            },
            {
                "id": "tatooine",
                "mode": "kepler",
                "parentId": "twin_bary",
                "a": 1.35,
                "e": 0.02,
                "i": 0.5,
                "node": 40.0,
                "peri": 70.0,
                "M0": 10.0,
                "periodDays": 410.0,
                "epoch": J2000,
                "spinOrientation": {"obliquityDeg": 12.0, "equinoxLonDeg": 20.0},
                "physical": {"radiusKm": 5232.0, "gmKm3S2": 290000.0},
            },
            {
                "id": "gromas",
                "mode": "kepler",
                "parentId": "tatooine",
                "referencePlane": "parent_equator",
                "aKm": 68000.0,
                "e": 0.01,
                "i": 1.5,
                "node": 15.0,
                "peri": 45.0,
                "M0": 80.0,
                "periodDays": 2.4,
                "epoch": J2000,
                "physical": {"radiusKm": 420.0, "gmKm3S2": 25.0, "albedo": 0.18},
            },
            {
                "id": "chenini",
                "mode": "kepler",
                "parentId": "tatooine",
                "referencePlane": "parent_equator",
                "aKm": 145000.0,
                "e": 0.03,
                "i": 2.0,
                "node": 110.0,
                "peri": 20.0,
                "M0": 230.0,
                "periodDays": 7.5,
                "epoch": J2000,
                "physical": {"radiusKm": 610.0, "gmKm3S2": 60.0, "albedo": 0.24},
            },
        ],
    }

    tatooine_world = {
        "id": "tatooine-world",
        "observerBodyId": "tatooine",
        "ellipsoid": {"equatorialRadiusKm": 5232.0, "flattening": 0.002},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 12.0,
            "equinoxLonDeg": 20.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 0.96,
        },
        "timescale": "linear_t",
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 920.0,
            "datumTempK": 302.0,
            "refractivityStp": 2.93e-4,
            "scaleHeightKm": 9.8,
            "zenithExtinctionMag": 0.25,
        },
        "emitters": {
            "suns": ["tatoo_a", "tatoo_b"],
            "moons": ["gromas", "chenini"],
        },
    }

    exo_sys = {
        "id": "exo-suite",
        "bodies": [
            {
                "id": "exo_star",
                "mode": "barycenter",
                "physical": {
                    "radiusKm": 696000.0,
                    "gmKm3S2": 1.3271244e11,
                    "luminositySolar": 1.0,
                },
            },
            {
                "id": "exo_planet",
                "mode": "kepler",
                "parentId": "exo_star",
                "a": 1.0,
                "e": 0.0,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 0.0,
                "periodDays": 365.25,
                "epoch": J2000,
                "physical": {"radiusKm": 4000.0, "gmKm3S2": 3.0e6},
            },
            {
                "id": "fast_moon",
                "mode": "kepler",
                "parentId": "exo_planet",
                "aKm": 24000.0,
                "e": 0.0,
                "i": 0.27,
                "node": 90.0,
                "peri": 0.0,
                "M0": 13.0,
                "periodDays": 0.55,
                "epoch": J2000,
                "physical": {"radiusKm": 45.0, "gmKm3S2": 50.0, "albedo": 0.12},
            },
            {
                "id": "ecc_locked",
                "mode": "kepler",
                "parentId": "exo_star",
                "a": 0.14,
                "e": 0.08,
                "i": 0.0,
                "node": 25.0,
                "peri": 60.0,
                "M0": 10.0,
                "periodDays": 19.1,
                "epoch": J2000,
                "physical": {"radiusKm": 5800.0, "gmKm3S2": 320000.0},
            },
        ],
    }

    exo_locked_world = {
        "id": "exo-locked",
        "observerBodyId": "exo_planet",
        "ellipsoid": {"equatorialRadiusKm": 4000.0, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": "tidally_locked",
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["exo_star"], "moons": ["fast_moon"]},
    }

    exo_retro_world = {
        **exo_locked_world,
        "id": "exo-retro",
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 8.0,
            "equinoxLonDeg": 15.0,
            "precessionArcsecPerYr": 300.0,
            "epochJd": J2000,
            "primeMeridianDeg": 45.0,
            "rotationPeriodDays": -1.8,
        },
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 650.0,
            "datumTempK": 265.0,
            "refractivityStp": 2.93e-4,
            "scaleHeightKm": 10.5,
        },
    }

    exo_polar_world = {
        **exo_locked_world,
        "id": "exo-polar",
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 32.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 1013.25,
            "datumTempK": 288.15,
            "refractivityStp": 2.93e-4,
            "scaleHeightKm": 8.5,
        },
        "emitters": {"suns": ["exo_star"], "moons": []},
    }

    exo_ecc_locked_world = {
        "id": "exo-ecc-locked",
        "observerBodyId": "ecc_locked",
        "ellipsoid": {"equatorialRadiusKm": 5800.0, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": "tidally_locked",
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["exo_star"], "moons": []},
    }

    rogue_world = {
        **exo_polar_world,
        "id": "rogue-world",
        "emitters": {"suns": [], "moons": []},
    }

    titan_world = {
        "id": "titan",
        "observerBodyId": "saturn",
        "ellipsoid": {"equatorialRadiusKm": 2574.7, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 26.7,
            "rotationPeriodDays": 15.945,
        },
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

    dense_warn_world = {
        **titan_world,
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

    venus_trap_world = {
        **titan_world,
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

    systems = {
        "mars_moons": MARS_SYNTHETIC_MOONS,
        "tatooine": tatooine_sys,
        "exo": exo_sys,
    }
    worlds = {
        "earth": EARTH_WORLD_FRAME,
        "mars": MARS_WORLD_FRAME,
        "mars_moons": mars_moons_world,
        "luna": LUNA_VACUUM_FRAME,
        "tatooine": tatooine_world,
        "exo_locked": exo_locked_world,
        "exo_retro": exo_retro_world,
        "exo_polar": exo_polar_world,
        "exo_ecc_locked": exo_ecc_locked_world,
        "rogue": rogue_world,
        "titan": titan_world,
        "dense_warn": dense_warn_world,
        "venus_trap": venus_trap_world,
    }
    world_sys_map = {
        "earth": None,
        "mars": None,
        "mars_moons": "mars_moons",
        "luna": None,
        "tatooine": "tatooine",
        "exo_locked": "exo",
        "exo_retro": "exo",
        "exo_polar": "exo",
        "exo_ecc_locked": "exo",
        "rogue": "exo",
        "titan": None,
        "dense_warn": None,
        "venus_trap": None,
    }
    return systems, worlds, world_sys_map


def build_pred(spec):
    k = spec["kind"]
    if k == "above_horizon":
        return above_horizon(
            spec["body"], spec["lat"], spec["lon"],
            spec.get("altDeg", 0.0), spec.get("elevationM", 0.0),
        )
    if k == "in_twilight":
        return in_twilight(
            spec["stage"], spec["lat"], spec["lon"], spec.get("elevationM", 0.0),
        )
    if k == "in_eclipse":
        return in_eclipse(
            spec["sunId"], spec["occulterId"],
            spec["lat"], spec["lon"], spec.get("elevationM", 0.0),
        )
    if k == "aspect":
        return aspect(spec["body"], spec["aspect"], spec["target"], spec.get("orb", 1.0))
    if k == "all":
        return all_(*[build_pred(s) for s in spec["of"]])
    if k == "any":
        return any_(*[build_pred(s) for s in spec["of"]])
    if k == "not":
        return not_(build_pred(spec["of"]))
    raise ValueError(f"unknown spec kind {k!r}")


def main():
    # Match golden tier: embedded VSOP + full Moon pack
    eng = Engine("embedded")
    systems, worlds, world_sys_map = make_worlds_and_systems()

    views = {}
    for wk, w in worlds.items():
        if wk == "venus_trap":
            continue
        sk = world_sys_map[wk]
        views[wk] = eng.with_world(w, systems[sk] if sk is not None else None)

    fixtures = []
    jd_a = julian_day(2026, 6, 15, 12, 0, 0)
    jd_b = julian_day(2028, 3, 20, 6, 30, 0)
    jd_c = julian_day(2029, 11, 3, 18, 15, 0)

    # ========================================================== A. 80 topo fixtures
    topo_specs = []
    # Mars Jezero + Olympus Mons (24)
    for idx, jd in enumerate((jd_a, jd_b, jd_c)):
        for b in ("sun", "earth", "jupiter", "phobos", "deimos"):
            topo_specs.append((f"topo_mars_jezero_{idx}_{b}", "mars_moons", b, jd, 18.38, 77.58, -2500.0, False))
        for b in ("sun", "earth", "phobos"):
            topo_specs.append((f"topo_mars_olympus_{idx}_{b}", "mars_moons", b, jd, 18.65, -133.8, 21229.0, True))
    # Luna Tranquility + Shackleton Rim (16)
    for idx, jd in enumerate((jd_a, jd_b)):
        for b in ("sun", "earth", "mars", "jupiter"):
            topo_specs.append((f"topo_luna_tranq_{idx}_{b}", "luna", b, jd, 0.674, 23.473, 0.0, False))
            topo_specs.append((f"topo_luna_shack_{idx}_{b}", "luna", b, jd, -89.5, 0.0, 2000.0, True))
    # Earth (8)
    for idx, (lat, lon, elev, dip) in enumerate(((40.71, -74.01, 0.0, False), (39.74, -104.99, 1609.0, True))):
        for b in ("sun", "moon", "mars", "venus"):
            topo_specs.append((f"topo_earth_{idx}_{b}", "earth", b, jd_a + idx * 12.3, lat, lon, elev, dip))
    # Tatooine binary suns + two moons (16)
    for idx, tv in enumerate((J2000 + 3.1, J2000 + 14.7, J2000 + 102.4, J2000 + 280.9)):
        for b in ("tatoo_a", "tatoo_b", "gromas", "chenini"):
            topo_specs.append((f"topo_tat_{idx}_{b}", "tatooine", b, tv, 20.0, 35.0, 450.0, idx % 2 == 1))
    # Exo retrograde, tidally locked, eccentric locked (16)
    for idx, tv in enumerate((J2000 + 1.2, J2000 + 5.6, J2000 + 19.3, J2000 + 61.8)):
        topo_specs.append((f"topo_retro_{idx}_star", "exo_retro", "exo_star", tv, 25.0, -40.0, 800.0, True))
        topo_specs.append((f"topo_retro_{idx}_moon", "exo_retro", "fast_moon", tv, 25.0, -40.0, 800.0, False))
        topo_specs.append((f"topo_locked_{idx}_moon", "exo_locked", "fast_moon", tv, 0.0, 0.0, 0.0, False))
        topo_specs.append((f"topo_eccl_{idx}_star", "exo_ecc_locked", "exo_star", tv, 10.0, 5.0, 0.0, False))

    assert len(topo_specs) == 80, len(topo_specs)
    for fid, wk, body, tv, lat, lon, elev, dip in topo_specs:
        w_eng = views[wk]
        fixtures.append({
            "id": fid,
            "type": "topo",
            "worldKey": wk,
            "body": body,
            "t": tv,
            "lat": lat,
            "lon": lon,
            "elevationM": elev,
            "includeDip": dip,
            "result": topocentric_world_az_alt(
                w_eng, body, tv, lat, lon, elevation_m=elev, include_dip=dip,
            ),
        })

    # ========================================================== B. 60 refract fixtures
    refract_alts = [-6.0, -3.5, -1.8, -0.6, -0.1, 0.0, 0.5, 3.0, 15.0, 75.0]
    refract_worlds = [
        ("luna", 0.0),
        ("earth", 0.0),
        ("mars", 0.0),
        ("mars", -2500.0),
        ("titan", 0.0),
        ("dense_warn", 0.0),
    ]
    for wk, elev in refract_worlds:
        w = worlds[wk]
        for idx_a, h in enumerate(refract_alts):
            app = refract_world_true_to_apparent(h, w, elevation_m=elev)
            inv = refract_world_apparent_to_true(app, w, elevation_m=elev)
            fixtures.append({
                "id": f"refract_{wk}_{int(elev)}_{idx_a}",
                "type": "refract",
                "worldKey": wk,
                "elevationM": elev,
                "altGeomDeg": h,
                "result": {
                    "trueToApp": app,
                    "appToTrue": inv,
                    "dip1500": horizon_dip_deg(w, 1500.0),
                    "h0NoDip": world_horizon_altitude_deg(w, elevation_m=elev, include_dip=False),
                    "h0Dip1500": world_horizon_altitude_deg(w, elevation_m=1500.0, include_dip=True),
                    "thresholds": world_twilight_thresholds(w, elevation_m=elev),
                },
            })
    assert len(fixtures) == 140, len(fixtures)

    # ========================================================== C. 80 rise_set fixtures
    rs_specs = []
    # Earth: 16 (4 kinds x 2 bodies + elevated dip + polar null)
    for k in ("rise", "set", "mtransit", "itransit"):
        rs_specs.append((f"rs_earth_nyc_sun_{k}", "earth", "sun", jd_a, 40.7128, -74.006, k, 0.0, False, False, None))
        rs_specs.append((f"rs_earth_syd_moon_{k}", "earth", "moon", jd_a, -33.8688, 151.2093, k, 0.0, False, False, None))
    for k in ("rise", "set"):
        rs_specs.append((f"rs_earth_den_dip_{k}", "earth", "sun", jd_a, 39.7392, -104.9903, k, 3000.0, False, True, None))
        rs_specs.append((f"rs_earth_dc_{k}", "earth", "sun", jd_a, 51.5, -0.12, k, 0.0, True, False, None))
        rs_specs.append((f"rs_earth_polar_day_{k}", "earth", "sun", julian_day(2026, 6, 21, 0, 0, 0), 78.2, 15.6, k, 0.0, False, False, 2.0))
        rs_specs.append((f"rs_earth_polar_night_{k}", "earth", "sun", julian_day(2026, 12, 21, 0, 0, 0), 78.2, 15.6, k, 0.0, False, False, 2.0))
    # Mars Jezero + Phobos + Deimos + Earth (20)
    for k in ("rise", "set", "mtransit", "itransit"):
        rs_specs.append((f"rs_mars_sun_{k}", "mars_moons", "sun", jd_a, 18.38, 77.58, k, -2500.0, False, False, None))
        rs_specs.append((f"rs_mars_phobos_{k}", "mars_moons", "phobos", jd_a, 18.38, 77.58, k, -2500.0, False, False, None))
        rs_specs.append((f"rs_mars_deimos_{k}", "mars_moons", "deimos", jd_a, 18.38, 77.58, k, -2500.0, False, False, 6.0))
        rs_specs.append((f"rs_mars_earth_{k}", "mars_moons", "earth", jd_a, 18.38, 77.58, k, -2500.0, False, False, None))
    for k in ("rise", "set"):
        rs_specs.append((f"rs_mars_sun_dc_{k}", "mars_moons", "sun", jd_b, 18.38, 77.58, k, -2500.0, True, False, None))
        rs_specs.append((f"rs_mars_olymp_dip_{k}", "mars_moons", "sun", jd_b, 18.65, -133.8, k, 21229.0, False, True, None))
    # Luna vacuum Sun + Mars + Jupiter + Earth (12)
    for k in ("rise", "set", "mtransit", "itransit"):
        rs_specs.append((f"rs_luna_sun_{k}", "luna", "sun", jd_a, 0.674, 23.473, k, 0.0, False, False, None))
        rs_specs.append((f"rs_luna_mars_{k}", "luna", "mars", jd_a, 0.674, 23.473, k, 0.0, False, False, None))
    for k in ("rise", "set"):
        rs_specs.append((f"rs_luna_sun_dc_{k}", "luna", "sun", jd_a, 0.674, 23.473, k, 0.0, True, False, None))
        rs_specs.append((f"rs_luna_earth_null_{k}", "luna", "earth", jd_a, 0.674, 23.473, k, 0.0, False, False, 35.0))
    # Tatooine binary stars + moons (16)
    for b in ("tatoo_a", "tatoo_b", "gromas", "chenini"):
        for k in ("rise", "set", "mtransit", "itransit"):
            rs_specs.append((f"rs_tat_{b}_{k}", "tatooine", b, J2000 + 2.0, 20.0, 35.0, k, 0.0, False, False, 3.0))
    # Retrograde + Polar null + Tidally locked null + Fast moon on locked planet (16)
    for k in ("rise", "set", "mtransit", "itransit"):
        rs_specs.append((f"rs_retro_star_{k}", "exo_retro", "exo_star", J2000 + 1.0, 15.0, 10.0, k, 0.0, False, False, 4.0))
        rs_specs.append((f"rs_locked_fastmoon_{k}", "exo_locked", "fast_moon", J2000 + 1.0, 0.0, 0.0, k, 0.0, False, False, 2.0))
    for k in ("rise", "set"):
        rs_specs.append((f"rs_polar_day_null_{k}", "exo_polar", "exo_star", J2000 + 91.3, 89.0, 0.0, k, 0.0, False, False, 2.0))
        rs_specs.append((f"rs_polar_night_null_{k}", "exo_polar", "exo_star", J2000 + 91.3, -89.0, 0.0, k, 0.0, False, False, 2.0))
        rs_specs.append((f"rs_locked_day_null_{k}", "exo_locked", "exo_star", J2000 + 1.0, 0.0, 0.0, k, 0.0, False, False, 5.0))
        rs_specs.append((f"rs_locked_night_null_{k}", "exo_locked", "exo_star", J2000 + 1.0, 0.0, 180.0, k, 0.0, False, False, 5.0))

    assert len(rs_specs) == 80, len(rs_specs)
    for fid, wk, body, tv, lat, lon, kind, elev, dc, dip, sdays in rs_specs:
        w_eng = views[wk]
        fixtures.append({
            "id": fid,
            "type": "rise_set",
            "worldKey": wk,
            "body": body,
            "t": tv,
            "lat": lat,
            "lon": lon,
            "kind": kind,
            "altM": elev,
            "discCenter": dc,
            "includeDip": dip,
            "searchDays": sdays,
            "result": rise_set(
                w_eng, body, tv, lat, lon, kind=kind,
                alt_m=elev, disc_center=dc, include_dip=dip, search_days=sdays,
            ),
        })
    assert len(fixtures) == 220, len(fixtures)

    # ========================================================== D. 100 scene fixtures
    scene_specs = []
    # Earth: 16 (midday, sunset, twilight, night, Sydney, polar day, polar night, elevated dip)
    for idx in range(8):
        scene_specs.append((f"scene_earth_diurnal_{idx}", "earth", jd_a + idx * 0.125, 40.7128, -74.006, {"elevation_m": 0.0}))
    scene_specs.append(("scene_earth_sydney", "earth", jd_a + 0.1, -33.8688, 151.2093, {"slope_deg": 12.0, "slope_azimuth_deg": 45.0, "camera_aim_az_deg": 30.0, "camera_aim_alt_deg": 10.0}))
    scene_specs.append(("scene_earth_denver_dip", "earth", jd_a + 0.3, 39.7392, -104.9903, {"elevation_m": 1609.0, "include_dip": True}))
    scene_specs.append(("scene_earth_polar_day", "earth", julian_day(2026, 6, 21, 12, 0, 0), 78.2, 15.6, {}))
    scene_specs.append(("scene_earth_polar_night", "earth", julian_day(2026, 12, 21, 12, 0, 0), 78.2, 15.6, {}))
    scene_specs.append(("scene_earth_bortle1", "earth", jd_a + 0.55, 51.5, -0.12, {"bortle": 1}))
    scene_specs.append(("scene_earth_bortle9", "earth", jd_a + 0.55, 51.5, -0.12, {"bortle": 9}))
    scene_specs.append(("scene_earth_prev_dead", "earth", jd_a + 0.2, 40.7128, -74.006, {"prev_jd_ut": jd_a - 0.6, "deadline_jd_ut": jd_a + 0.25}))
    scene_specs.append(("scene_earth_slope_self", "earth", jd_a + 0.4, 40.7128, -74.006, {"slope_deg": 35.0, "slope_azimuth_deg": 90.0}))

    # Mars default (moons: []) across a full sol: 12
    for idx in range(12):
        opts = {"elevation_m": -2500.0}
        if idx == 3:
            opts.update({"slope_deg": 10.0, "slope_azimuth_deg": 180.0, "camera_aim_az_deg": 200.0, "camera_aim_alt_deg": 15.0})
        elif idx == 7:
            opts.update({"prev_jd_ut": jd_a + idx * 0.085 - 0.8, "deadline_jd_ut": jd_a + idx * 0.085 + 0.03})
        scene_specs.append((f"scene_mars_plain_{idx}", "mars", jd_a + idx * 0.085, 18.38, 77.58, opts))

    # Mars with MARS_SYNTHETIC_MOONS (Phobos + Deimos) across a full sol: 12
    for idx in range(12):
        scene_specs.append((f"scene_mars_moons_{idx}", "mars_moons", jd_a + idx * 0.085, 18.38, 77.58, {"elevation_m": -2500.0}))

    # Luna vacuum across a full 29.5 d lunar month: 16
    for idx in range(16):
        opts = {}
        if idx == 4:
            opts = {"slope_deg": 15.0, "slope_azimuth_deg": 270.0, "camera_aim_az_deg": 90.0, "camera_aim_alt_deg": 20.0}
        elif idx == 12:
            opts = {"elevation_m": 2000.0, "include_dip": True}
        scene_specs.append((f"scene_luna_{idx}", "luna", jd_a + idx * 1.9, 0.674, 23.473, opts))

    # Tatooine two-sun + two-moon across full rotation & orbital phases: 20
    for idx in range(20):
        tv = J2000 + 2.0 + idx * 0.05 + (idx // 5) * 3.5
        scene_specs.append((f"scene_tatooine_{idx}", "tatooine", tv, 20.0, 35.0, {"elevation_m": 200.0}))

    # Exo retrograde world across full retrograde day: 8
    for idx in range(8):
        scene_specs.append((f"scene_retro_{idx}", "exo_retro", J2000 + 3.0 + idx * 0.225, 15.0, 10.0, {}))

    # Exo polar circumpolar_day & circumpolar_night + mid-lat: 6
    scene_specs.append(("scene_polar_north_solstice", "exo_polar", J2000 + 91.3125, 89.0, 0.0, {}))
    scene_specs.append(("scene_polar_south_solstice", "exo_polar", J2000 + 91.3125, -89.0, 0.0, {}))
    scene_specs.append(("scene_polar_north_opp", "exo_polar", J2000 + 273.9375, 89.0, 0.0, {}))
    scene_specs.append(("scene_polar_south_opp", "exo_polar", J2000 + 273.9375, -89.0, 0.0, {}))
    scene_specs.append(("scene_polar_midlat_day", "exo_polar", J2000 + 91.3125, 45.0, 0.0, {}))
    scene_specs.append(("scene_polar_midlat_night", "exo_polar", J2000 + 91.8125, 45.0, 0.0, {}))

    # Tidally locked day/night (circular + eccentric libration): 8
    for idx, (wk, lat, lon, tv) in enumerate((
        ("exo_locked", 0.0, 0.0, J2000 + 5.0),
        ("exo_locked", 0.0, 180.0, J2000 + 5.0),
        ("exo_locked", 30.0, 20.0, J2000 + 12.3),
        ("exo_locked", -20.0, 160.0, J2000 + 12.3),
        ("exo_ecc_locked", 0.0, 0.0, J2000 + 2.0),
        ("exo_ecc_locked", 0.0, 180.0, J2000 + 2.0),
        ("exo_ecc_locked", 0.0, 88.0, J2000 + 4.7),
        ("exo_ecc_locked", 0.0, -88.0, J2000 + 9.5),
    )):
        scene_specs.append((f"scene_tl_{idx}", wk, tv, lat, lon, {}))

    # Rogue sunless world: 2
    scene_specs.append(("scene_rogue_0", "rogue", J2000 + 1.0, 10.0, 20.0, {}))
    scene_specs.append(("scene_rogue_1", "rogue", J2000 + 5.0, -40.0, 120.0, {}))

    assert len(scene_specs) == 100, len(scene_specs)
    for fid, wk, tv, lat, lon, opts in scene_specs:
        w_eng = views[wk]
        fixtures.append({
            "id": fid,
            "type": "scene",
            "worldKey": wk,
            "t": tv,
            "lat": lat,
            "lon": lon,
            "options": opts,
            "result": scene_geometry(w_eng, tv, lat, lon, **opts),
        })
    assert len(fixtures) == 320, len(fixtures)

    # ========================================================== E. 60 when() fixtures
    when_specs = []
    # above_horizon (14)
    when_specs.extend([
        ("when_ah_earth_sun", "earth", jd_a, jd_a + 1.5, {"kind": "above_horizon", "body": "sun", "lat": 40.71, "lon": -74.01}),
        ("when_ah_earth_sun_20", "earth", jd_a, jd_a + 1.5, {"kind": "above_horizon", "body": "sun", "lat": 40.71, "lon": -74.01, "altDeg": 20.0}),
        ("when_ah_earth_moon", "earth", jd_a, jd_a + 2.0, {"kind": "above_horizon", "body": "moon", "lat": 51.5, "lon": -0.12}),
        ("when_ah_mars_sun", "mars_moons", jd_a, jd_a + 2.2, {"kind": "above_horizon", "body": "sun", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}),
        ("when_ah_mars_phobos", "mars_moons", jd_a, jd_a + 1.0, {"kind": "above_horizon", "body": "phobos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}),
        ("when_ah_mars_deimos", "mars_moons", jd_a, jd_a + 6.0, {"kind": "above_horizon", "body": "deimos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}),
        ("when_ah_mars_earth", "mars_moons", jd_a, jd_a + 2.0, {"kind": "above_horizon", "body": "earth", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}),
        ("when_ah_luna_sun", "luna", jd_a, jd_a + 35.0, {"kind": "above_horizon", "body": "sun", "lat": 0.674, "lon": 23.473}),
        ("when_ah_luna_earth", "luna", jd_a, jd_a + 10.0, {"kind": "above_horizon", "body": "earth", "lat": 0.674, "lon": 23.473}),
        ("when_ah_tat_a", "tatooine", J2000, J2000 + 2.0, {"kind": "above_horizon", "body": "tatoo_a", "lat": 20.0, "lon": 35.0}),
        ("when_ah_tat_b", "tatooine", J2000, J2000 + 2.0, {"kind": "above_horizon", "body": "tatoo_b", "lat": 20.0, "lon": 35.0}),
        ("when_ah_tat_gromas", "tatooine", J2000, J2000 + 2.5, {"kind": "above_horizon", "body": "gromas", "lat": 20.0, "lon": 35.0}),
        ("when_ah_retro_star", "exo_retro", J2000, J2000 + 4.0, {"kind": "above_horizon", "body": "exo_star", "lat": 15.0, "lon": 10.0}),
        ("when_ah_locked_fastmoon", "exo_locked", J2000, J2000 + 2.0, {"kind": "above_horizon", "body": "fast_moon", "lat": 0.0, "lon": 0.0}),
    ])
    # in_twilight (20: 5 stages x 4 worlds: Earth, Mars, Luna vacuum, Tatooine)
    for st in ("day", "civil", "nautical", "astronomical", "night"):
        when_specs.append((f"when_twi_earth_{st}", "earth", jd_a, jd_a + 1.2, {"kind": "in_twilight", "stage": st, "lat": 40.71, "lon": -74.01}))
        when_specs.append((f"when_twi_mars_{st}", "mars_moons", jd_a, jd_a + 1.2, {"kind": "in_twilight", "stage": st, "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}))
        when_specs.append((f"when_twi_luna_{st}", "luna", jd_a, jd_a + 32.0, {"kind": "in_twilight", "stage": st, "lat": 0.674, "lon": 23.473}))
        when_specs.append((f"when_twi_tat_{st}", "tatooine", J2000 + 1.0, J2000 + 2.2, {"kind": "in_twilight", "stage": st, "lat": 20.0, "lon": 35.0}))
    # in_eclipse + notOf grazing dropouts (16)
    jd_ecl0 = julian_day(2024, 4, 8, 12, 0, 0)
    jd_ecl1 = julian_day(2024, 4, 9, 0, 0, 0)
    when_specs.extend([
        ("when_ecl_dallas_2024", "earth", jd_ecl0, jd_ecl1, {"kind": "in_eclipse", "sunId": "sun", "occulterId": "moon", "lat": 32.7767, "lon": -96.7970}),
        ("when_not_ecl_dallas_2024", "earth", jd_ecl0, jd_ecl1, {"kind": "not", "of": {"kind": "in_eclipse", "sunId": "sun", "occulterId": "moon", "lat": 32.7767, "lon": -96.7970}}),
        ("when_ecl_none_london", "earth", jd_ecl0, jd_ecl1, {"kind": "in_eclipse", "sunId": "sun", "occulterId": "moon", "lat": 51.5, "lon": -0.12}),
        ("when_ecl_fastmoon_w1", "exo_locked", J2000, J2000 + 3.0, {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}),
        ("when_not_ecl_fastmoon_w1", "exo_locked", J2000, J2000 + 3.0, {"kind": "not", "of": {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}}),
        ("when_ecl_fastmoon_w2", "exo_locked", J2000 + 15.0, J2000 + 18.0, {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}),
        ("when_not_ecl_fastmoon_w2", "exo_locked", J2000 + 15.0, J2000 + 18.0, {"kind": "not", "of": {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}}),
        ("when_ecl_fastmoon_w3", "exo_locked", J2000 + 40.0, J2000 + 43.0, {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}),
        ("when_not_ecl_fastmoon_w3", "exo_locked", J2000 + 40.0, J2000 + 43.0, {"kind": "not", "of": {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}}),
        ("when_ecl_nightside_none", "exo_locked", J2000, J2000 + 3.0, {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 180.0}),
        ("when_ecl_mars_phobos", "mars_moons", jd_a, jd_a + 1.5, {"kind": "in_eclipse", "sunId": "sun", "occulterId": "phobos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}),
        ("when_ecl_retro_fastmoon", "exo_retro", J2000, J2000 + 4.0, {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}),
        ("when_not_ecl_retro_fastmoon", "exo_retro", J2000, J2000 + 4.0, {"kind": "not", "of": {"kind": "in_eclipse", "sunId": "exo_star", "occulterId": "fast_moon", "lat": 0.0, "lon": 0.0}}),
        ("when_ecl_sup_conj_reject", "earth", jd_a, jd_a + 3.0, {"kind": "in_eclipse", "sunId": "sun", "occulterId": "mars", "lat": 0.0, "lon": 0.0}),
        ("when_ecl_tat_gromas", "tatooine", J2000, J2000 + 5.0, {"kind": "in_eclipse", "sunId": "tatoo_a", "occulterId": "gromas", "lat": 0.0, "lon": 0.0}),
        ("when_ecl_luna_earth", "luna", julian_day(2025, 3, 14, 0, 0, 0), julian_day(2025, 3, 14, 14, 0, 0), {"kind": "in_eclipse", "sunId": "sun", "occulterId": "earth", "lat": 0.674, "lon": 23.473}),
    ])
    # Composed allOf / anyOf / notOf (10)
    when_specs.extend([
        ("when_comp_mars_day_phobos", "mars_moons", jd_a, jd_a + 2.0, {"kind": "all", "of": [{"kind": "in_twilight", "stage": "day", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}, {"kind": "above_horizon", "body": "phobos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}]}),
        ("when_comp_mars_night_phobos", "mars_moons", jd_a, jd_a + 2.0, {"kind": "all", "of": [{"kind": "in_twilight", "stage": "night", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}, {"kind": "above_horizon", "body": "phobos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}]}),
        ("when_comp_mars_either_moon", "mars_moons", jd_a, jd_a + 2.0, {"kind": "any", "of": [{"kind": "above_horizon", "body": "phobos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}, {"kind": "above_horizon", "body": "deimos", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}]}),
        ("when_comp_tat_both_suns", "tatooine", J2000, J2000 + 2.0, {"kind": "all", "of": [{"kind": "above_horizon", "body": "tatoo_a", "lat": 20.0, "lon": 35.0}, {"kind": "above_horizon", "body": "tatoo_b", "lat": 20.0, "lon": 35.0}]}),
        ("when_comp_tat_only_one_sun", "tatooine", J2000, J2000 + 2.0, {"kind": "all", "of": [{"kind": "above_horizon", "body": "tatoo_a", "lat": 20.0, "lon": 35.0}, {"kind": "not", "of": {"kind": "above_horizon", "body": "tatoo_b", "lat": 20.0, "lon": 35.0}}]}),
        ("when_comp_tat_night_gromas", "tatooine", J2000, J2000 + 3.0, {"kind": "all", "of": [{"kind": "in_twilight", "stage": "night", "lat": 20.0, "lon": 35.0}, {"kind": "above_horizon", "body": "gromas", "lat": 20.0, "lon": 35.0}]}),
        ("when_comp_earth_not_day", "earth", jd_a, jd_a + 1.5, {"kind": "not", "of": {"kind": "in_twilight", "stage": "day", "lat": 40.71, "lon": -74.01}}),
        ("when_comp_earth_civil_or_naut", "earth", jd_a, jd_a + 1.5, {"kind": "any", "of": [{"kind": "in_twilight", "stage": "civil", "lat": 40.71, "lon": -74.01}, {"kind": "in_twilight", "stage": "nautical", "lat": 40.71, "lon": -74.01}]}),
        ("when_comp_mars_aspect_and_up", "mars_moons", jd_a, jd_a + 2.0, {"kind": "all", "of": [{"kind": "aspect", "body": "phobos", "aspect": "conjunction", "target": "sun", "orb": 20.0}, {"kind": "above_horizon", "body": "sun", "lat": 18.38, "lon": 77.58, "elevationM": -2500.0}]}),
        ("when_comp_luna_night_mars_up", "luna", jd_a, jd_a + 35.0, {"kind": "all", "of": [{"kind": "in_twilight", "stage": "night", "lat": 0.674, "lon": 23.473}, {"kind": "above_horizon", "body": "mars", "lat": 0.674, "lon": 23.473}]}),
    ])

    assert len(when_specs) == 60, len(when_specs)
    for fid, wk, t0, t1, spec in when_specs:
        w_eng = views[wk]
        ivs = when(w_eng, build_pred(spec), t0, t1)
        fixtures.append({
            "id": fid,
            "type": "when",
            "worldKey": wk,
            "t0": t0,
            "t1": t1,
            "spec": spec,
            "result": [[a, b] for a, b in ivs],
        })
    assert len(fixtures) == 380, len(fixtures)

    # ========================================================== F. 20 core_world fixtures
    # 5 erfcx points
    for idx, x in enumerate((-0.75, 0.0, 0.46875, 4.0, 125.0)):
        fixtures.append({
            "id": f"core_erfcx_{idx}",
            "type": "erfcx",
            "x": x,
            "result": erfcx(x),
        })
    # 5 composite twilight depression cases
    thr_e = world_twilight_thresholds(EARTH_WORLD_FRAME)
    for idx, (deps, weights, vac) in enumerate((
        ([10.0], [1.0], False),
        ([25.0, 17.2], [1.5, 0.2], False),
        ([25.0, 18.5], [1.5, 0.2], False),
        ([3.0, 14.0], [1.2, 0.4], False),
        ([20.0, -0.8], [5.0, 0.2], True),
    )):
        thr = None if vac else thr_e
        d_eff = composite_twilight_depression(deps, weights, thr)
        fixtures.append({
            "id": f"core_comp_twi_{idx}",
            "type": "composite_twilight",
            "depressions": deps,
            "fluxWeights": weights,
            "vacuum": vac,
            "result": {
                "effectiveDepressionDeg": d_eff,
                "stage": stage_from_depression(d_eff, thr),
            },
        })
    # 6 validateWorldFrame cases
    for idx, (wk, sk) in enumerate((
        ("earth", None),
        ("mars", None),
        ("mars_moons", "mars_moons"),
        ("luna", None),
        ("dense_warn", None),
        ("venus_trap", None),
    )):
        sys_opt = systems[sk] if sk is not None else None
        fixtures.append({
            "id": f"core_validate_{idx}_{wk}",
            "type": "validate",
            "worldKey": wk,
            "systemKey": sk,
            "result": validate_world_frame(worlds[wk], system=sys_opt),
        })
    # 4 hierarchical 6D state evaluations (Tatooine binary pair + moons)
    for idx, tv in enumerate((J2000, J2000 + 7.5, J2000 + 42.125, J2000 + 215.75)):
        st = evaluate_synthetic_system6(systems["tatooine"], tv)
        fixtures.append({
            "id": f"core_sys6_{idx}",
            "type": "system6",
            "systemKey": "tatooine",
            "t": tv,
            "result": {k: list(v) for k, v in st.items()},
        })

    assert len(fixtures) == 400, f"expected 400 fixtures, got {len(fixtures)}"

    out = {
        "basis": "Python astroengine v0.27 reference (embedded VSOP + full moon pack)",
        "fixtureCount": len(fixtures),
        "systems": systems,
        "worlds": worlds,
        "worldSystems": world_sys_map,
        "fixtures": fixtures,
    }
    out_path = os.path.join(HERE, "..", "packages", "caelus", "test", "world-golden.json")
    with open(out_path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"Wrote {len(fixtures)} fixtures ({size_kb:.1f} KB) -> {out_path}")


if __name__ == "__main__":
    main()
