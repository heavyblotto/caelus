#!/usr/bin/env python3
"""Export cross-runtime parity golden fixtures for v0.27 Chunk 3
(WorldFrame, dual-mode orientation, erfcx refraction, Engine.withWorld).

Writes packages/caelus/test/world-chunk3-golden.json.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.core import J2000, julian_day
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


def main():
    eng = Engine("full")
    cases = []

    # 1. erfcx across all 3 Cody branches + negative + large x
    erfcx_xs = [-1.5, -0.25, 0.0, 1e-6, 0.1, 0.46874, 0.46875, 0.46876, 1.0, 2.5, 3.999, 4.0, 4.001, 10.0, 100.0, 1e6]
    cases.append({
        "id": "erfcx_samples",
        "type": "erfcx",
        "xs": erfcx_xs,
        "result": [erfcx(x) for x in erfcx_xs],
    })

    # 2. Refraction across vacuum, Earth, Mars (0m & -2500m), Titan, dense beta=0.79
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
    alts = [-10.0, -4.0, -2.5, -1.2, -0.5, -0.05, 0.0, 0.25, 1.0, 5.0, 15.0, 45.0, 89.0]
    for label, w, elev in (
        ("refract_luna_vacuum", LUNA_VACUUM_FRAME, 0.0),
        ("refract_earth_saemundsson", EARTH_WORLD_FRAME, 0.0),
        ("refract_mars_datum", MARS_WORLD_FRAME, 0.0),
        ("refract_mars_jezero", MARS_WORLD_FRAME, -2500.0),
        ("refract_titan", titan, 0.0),
        ("refract_dense_warn", dense_warn, 0.0),
    ):
        t2a = [refract_world_true_to_apparent(h, w, elevation_m=elev) for h in alts]
        a2t = [refract_world_apparent_to_true(h, w, elevation_m=elev) for h in t2a]
        cases.append({
            "id": label,
            "type": "refract",
            "world": w,
            "elevationM": elev,
            "alts": alts,
            "result": {
                "trueToApp": t2a,
                "appToTrue": a2t,
                "dip2000": horizon_dip_deg(w, 2000.0),
                "h0NoDip": world_horizon_altitude_deg(w, elevation_m=elev, include_dip=False),
                "h0Dip2000": world_horizon_altitude_deg(w, elevation_m=2000.0, include_dip=True),
            },
        })

    # 3. Mars (Jezero Crater + Phobos/Deimos) and Luna (Tranquility Base) via Engine.with_world
    jd1 = julian_day(2026, 6, 15, 12, 0, 0)
    jd2 = julian_day(2029, 11, 3, 4, 30, 0)
    mars_eng = eng.with_world(MARS_WORLD_FRAME, MARS_SYNTHETIC_MOONS)
    luna_eng = eng.with_world(LUNA_VACUUM_FRAME)

    for label, w_id, w_eng, lat, lon, elev, bodies, jds in (
        ("mars_jezero_world", "mars", mars_eng, 18.38, 77.58, -2500.0,
         ["sun", "earth", "jupiter", "phobos", "deimos"], [jd1, jd2]),
        ("luna_tranquility_world", "luna", luna_eng, 0.674, 23.473, 0.0,
         ["sun", "earth", "mars", "jupiter"], [jd1, jd2]),
    ):
        out = []
        for jd in jds:
            entry = {"jdUt": jd, "topo": {}, "pos": {}, "topoPos": {}, "lon": {}}
            for b in bodies:
                entry["topo"][b] = topocentric_world_az_alt(
                    w_eng, b, jd, lat, lon, elevation_m=elev, include_dip=False
                )
                entry["pos"][b] = w_eng.position(b, jd)
                entry["topoPos"][b] = w_eng.position(
                    b, jd, topocentric=True, observer=(lat, lon, elev)
                )
                entry["lon"][b] = w_eng.longitude(b, jd)
            out.append(entry)
        cases.append({
            "id": label,
            "type": "preset_world",
            "preset": w_id,
            "withMarsMoons": (w_id == "mars"),
            "lat": lat,
            "lon": lon,
            "elevationM": elev,
            "bodies": bodies,
            "jds": jds,
            "result": out,
        })

    # 4. Authored obliquity: tilted precessing prograde world + retrograde world + tidally locked eccentric world
    fictional_sys = {
        "id": "fictional-multi",
        "bodies": [
            {
                "id": "alpha_star",
                "mode": "barycenter",
                "physical": {"radiusKm": 696000.0, "gmKm3S2": 1.3271244e11, "luminositySolar": 1.0},
            },
            {
                "id": "arrakis_like",
                "mode": "kepler",
                "parentId": "alpha_star",
                "a": 1.15,
                "e": 0.04,
                "i": 2.5,
                "node": 45.0,
                "peri": 120.0,
                "M0": 30.0,
                "periodDays": 450.0,
                "epoch": J2000,
                "spinOrientation": {"obliquityDeg": 25.0, "equinoxLonDeg": 40.0, "precessionArcsecPerYr": 500.0, "epochJd": J2000},
                "physical": {"radiusKm": 6100.0, "gmKm3S2": 360000.0},
            },
            {
                "id": "inner_moon",
                "mode": "kepler",
                "parentId": "arrakis_like",
                "referencePlane": "parent_equator",
                "aKm": 42000.0,
                "e": 0.02,
                "i": 1.2,
                "node": 10.0,
                "peri": 80.0,
                "M0": 15.0,
                "epoch": J2000,
                "physical": {"radiusKm": 320.0, "gmKm3S2": 12.0},
            },
            {
                "id": "locked_world",
                "mode": "kepler",
                "parentId": "alpha_star",
                "a": 0.12,
                "e": 0.08,
                "i": 0.0,
                "node": 25.0,
                "peri": 60.0,
                "M0": 10.0,
                "periodDays": 15.2,
                "epoch": J2000,
                "physical": {"radiusKm": 5800.0, "gmKm3S2": 320000.0},
            },
        ],
    }

    world_tilted = {
        "id": "arrakis-world",
        "observerBodyId": "arrakis_like",
        "ellipsoid": {"equatorialRadiusKm": 6100.0, "flattening": 0.004},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 25.0,
            "equinoxLonDeg": 40.0,
            "precessionArcsecPerYr": 500.0,
            "epochJd": J2000,
            "primeMeridianDeg": 15.0,
            "rotationPeriodDays": 0.935,
        },
        "timescale": "linear_t",
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 850.0,
            "datumTempK": 305.0,
            "refractivityStp": 2.93e-4,
            "scaleHeightKm": 9.2,
        },
        "emitters": {"suns": ["alpha_star"], "moons": ["inner_moon"]},
    }
    world_retro = {
        **world_tilted,
        "id": "retro-world",
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 3.0,
            "equinoxLonDeg": 12.0,
            "epochJd": J2000,
            "primeMeridianDeg": 90.0,
            "rotationPeriodDays": -2.5,
        },
    }
    world_locked = {
        "id": "locked-world",
        "observerBodyId": "locked_world",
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
        "emitters": {"suns": ["alpha_star"], "moons": []},
    }

    for label, w, targets, t_vals in (
        ("authored_tilted_precessing", world_tilted, ["alpha_star", "inner_moon", "locked_world"],
         [J2000 + 123.45, J2000 + 4567.89]),
        ("authored_retrograde", world_retro, ["alpha_star", "inner_moon"], [J2000 + 31.25]),
        ("authored_tidally_locked", world_locked, ["alpha_star", "arrakis_like"],
         [J2000, J2000 + 3.8, J2000 + 7.6]),
    ):
        w_eng = eng.with_world(w, fictional_sys)
        rows = []
        for tv in t_vals:
            frame = world_surface_frame_ecl(w, tv, 22.5, -63.4, elevation_m=1200.0, system=fictional_sys)
            row = {
                "t": tv,
                "frame": {
                    "rSurfEcl": list(frame["r_surf_ecl"]),
                    "vSurfEcl": list(frame["v_surf_ecl"]),
                    "eastEcl": list(frame["east_ecl"]),
                    "northEcl": list(frame["north_ecl"]),
                    "upEcl": list(frame["up_ecl"]),
                    "wRad": frame["w_rad"],
                    "wDotRadDay": frame["w_dot_rad_d"],
                },
                "topo": {},
                "pos": {},
            }
            for b in targets:
                row["topo"][b] = topocentric_world_az_alt(
                    w_eng, b, tv, 22.5, -63.4, elevation_m=1200.0, include_dip=True
                )
                row["pos"][b] = w_eng.position(b, tv)
            rows.append(row)
        cases.append({
            "id": label,
            "type": "authored_world",
            "world": w,
            "system": fictional_sys,
            "lat": 22.5,
            "lon": -63.4,
            "elevationM": 1200.0,
            "targets": targets,
            "ts": t_vals,
            "result": rows,
        })

    # 5. validateWorldFrame diagnostics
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
    bad_world = {
        **MARS_WORLD_FRAME,
        "id": "bad-world",
        "observerBodyId": "missing_planet",
        "emitters": {"suns": ["sun", "ghost_sun"], "moons": []},
    }
    for label, w, sys_opt in (
        ("diag_earth", EARTH_WORLD_FRAME, None),
        ("diag_mars", MARS_WORLD_FRAME, None),
        ("diag_mars_moons", MARS_WORLD_FRAME, MARS_SYNTHETIC_MOONS),
        ("diag_luna", LUNA_VACUUM_FRAME, None),
        ("diag_dense_warn", dense_warn, None),
        ("diag_venus_trap", venus_trap, None),
        ("diag_bad_refs", bad_world, None),
        ("diag_authored_tl", world_locked, fictional_sys),
    ):
        cases.append({
            "id": label,
            "type": "validate_world",
            "world": w,
            "system": sys_opt,
            "result": validate_world_frame(w, system=sys_opt),
        })

    out_path = os.path.join(HERE, "..", "packages", "caelus", "test", "world-chunk3-golden.json")
    with open(out_path, "w") as f:
        json.dump({"cases": cases}, f, indent=2)
    print(f"Wrote {len(cases)} case groups -> {out_path}")


if __name__ == "__main__":
    main()
