#!/usr/bin/env python3
"""Export cross-runtime parity golden fixtures for equilibrium_tide(),
tide_series(), and world_almanac()
(astroengine.tide & astroengine.almanac / packages/caelus/src/tide.ts & almanac.ts).

Writes packages/caelus/test/tide-almanac-golden.json.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.almanac import world_almanac
from astroengine.chart import Engine
from astroengine.core import J2000, julian_day
from astroengine.tide import equilibrium_tide, tide_series
from astroengine.world import (
    LUNA_VACUUM_FRAME,
    MARS_SYNTHETIC_MOONS,
    MARS_WORLD_FRAME,
)
from test_tide_almanac import (
    build_circular_earth_moon_world,
    build_two_moon_world,
    build_unknown_gm_world,
)

TEST_DIR = os.path.join(HERE, "..", "packages", "caelus", "test")


def main():
    eng = Engine("full")
    with open(os.path.join(TEST_DIR, "fixtures", "sky-climate-worlds.json")) as f:
        demo_worlds = {w["id"]: w for w in json.load(f)}

    w_2m, s_2m = build_two_moon_world()
    w_ref, s_ref = build_circular_earth_moon_world()
    w_ugm, s_ugm = build_unknown_gm_world()
    mars_moons_world = dict(MARS_WORLD_FRAME)
    mars_moons_world["emitters"] = {
        "suns": ["sun"],
        "moons": ["phobos", "deimos"],
        "planets": MARS_WORLD_FRAME["emitters"]["planets"],
    }

    custom_worlds = {
        "pelagia_two_moons": {"world": w_2m, "system": s_2m},
        "terra_ref": {"world": w_ref, "system": s_ref},
        "mist_world": {"world": w_ugm, "system": s_ugm},
    }

    def eng_for(ref):
        if ref == "earth":
            return eng
        if ref == "mars_moons":
            return eng.with_world(mars_moons_world, MARS_SYNTHETIC_MOONS)
        if ref == "luna":
            return eng.with_world(LUNA_VACUUM_FRAME)
        if ref in custom_worlds:
            cw = custom_worlds[ref]
            return eng.with_world(cw["world"], cw["system"])
        dw = demo_worlds[ref]
        return eng.with_world(dw["world"], dw["system"])

    cases = []

    # ---- equilibriumTide cases
    for cid, ref, t, lat, lon, opts in (
        ("eq_earth_equator", "earth", J2000 + 12.345, 0.0, 0.0, {}),
        ("eq_earth_moon_only", "earth", J2000 + 353.25, 0.0, 0.0, {"bodies": ["moon"]}),
        ("eq_earth_london", "earth", julian_day(2024, 4, 8, 18, 0, 0), 51.5, -0.1, {}),
        ("eq_terra_ref_sublunar", "terra_ref", J2000, 0.0, 0.0, {}),
        ("eq_terra_ref_quad", "terra_ref", J2000, 0.0, 90.0, {}),
        ("eq_pelagia_two_moons", "pelagia_two_moons", J2000 + 0.3, 0.0, 0.0, {}),
        ("eq_mist_unknown_gm", "mist_world", J2000 + 0.125, 10.0, 20.0, {}),
        ("eq_mars_jezero", "mars_moons", J2000 + 0.5, 18.38, 77.58, {"elevationM": -2500.0}),
        ("eq_luna_tranquility", "luna", J2000 + 5.0, 0.674, 23.473, {}),
        ("eq_red_dwarf", "red-dwarf-eclipse", J2000 + 0.25, 1.5, 0.0, {}),
        ("eq_ice_moon_binary", "ice-moon-binary", J2000 + 1.1, 24.0, 0.0, {}),
    ):
        e = eng_for(ref)
        res = equilibrium_tide(
            e, t, lat, lon,
            bodies=opts.get("bodies"),
            elevation_m=opts.get("elevationM", 0.0),
        )
        cases.append({
            "id": cid, "type": "equilibriumTide", "worldRef": ref,
            "t": t, "lat": lat, "lon": lon, "opts": opts, "result": res,
        })

    # ---- tideSeries cases
    for cid, ref, lat, lon, t0, t1, opts in (
        ("series_earth_moon_only", "earth", 0.0, 0.0, J2000 + 353.0, J2000 + 354.05, {"bodies": ["moon"]}),
        ("series_earth_spring", "earth", 0.0, 0.0, 2451580.04 - 0.52, 2451580.04 + 0.52, {}),
        ("series_earth_neap", "earth", 0.0, 0.0, 2451571.83 - 0.52, 2451571.83 + 0.52, {}),
        ("series_pelagia_three_highs", "pelagia_two_moons", 0.0, 0.0, J2000, J2000 + 1.0, {"bodies": ["luna_inner", "luna_outer"]}),
        ("series_mist_unknown_gm", "mist_world", 0.0, 0.0, J2000, J2000 + 1.0, {"samplesPerDay": 24}),
        ("series_red_dwarf", "red-dwarf-eclipse", 1.5, 0.0, J2000, J2000 + 2.0, {"stepDays": 0.05}),
    ):
        e = eng_for(ref)
        res = tide_series(
            e, lat, lon, t0, t1,
            bodies=opts.get("bodies"),
            elevation_m=opts.get("elevationM", 0.0),
            step_days=opts.get("stepDays"),
            samples_per_day=opts.get("samplesPerDay"),
        )
        cases.append({
            "id": cid, "type": "tideSeries", "worldRef": ref,
            "lat": lat, "lon": lon, "startT": t0, "endT": t1, "opts": opts, "result": res,
        })

    # ---- worldAlmanac cases
    t_ecl = julian_day(2024, 4, 8, 0, 0, 0)
    for cid, ref, lat, lon, t0, t1, opts in (
        ("almanac_earth_2024_eclipse", "earth", 23.2494, -106.4111, t_ecl, t_ecl + 2.0, {}),
        ("almanac_earth_pole_summer", "earth", 89.0, 0.0, julian_day(2000, 6, 20), julian_day(2000, 6, 22), {"includeTides": False}),
        ("almanac_pelagia_two_moons", "pelagia_two_moons", 0.0, 0.0, J2000, J2000 + 2.0, {}),
        ("almanac_red_dwarf", "red-dwarf-eclipse", 1.5, 0.0, J2000, J2000 + 3.5, {}),
        ("almanac_ice_moon_binary", "ice-moon-binary", 24.0, 0.0, J2000, J2000 + 5.0, {}),
        ("almanac_copper_terminator", "copper-terminator", 4.0, 74.0, J2000, J2000 + 5.0, {"includeTides": False}),
        ("almanac_mars_moons", "mars_moons", 18.38, 77.58, J2000, J2000 + 2.055, {"elevationM": -2500.0}),
        ("almanac_luna_vacuum", "luna", 0.674, 23.473, J2000, J2000 + 30.0, {}),
    ):
        e = eng_for(ref)
        res = world_almanac(
            e, lat, lon, t0, t1,
            elevation_m=opts.get("elevationM", 0.0),
            include_tides=opts.get("includeTides", True),
            tide_bodies=opts.get("tideBodies"),
            tide_step_days=opts.get("tideStepDays"),
            include_dip=opts.get("includeDip", False),
        )
        cases.append({
            "id": cid, "type": "worldAlmanac", "worldRef": ref,
            "lat": lat, "lon": lon, "startT": t0, "endT": t1, "opts": opts, "result": res,
        })

    out = os.path.join(TEST_DIR, "tide-almanac-golden.json")
    with open(out, "w") as f:
        json.dump({"customWorlds": custom_worlds, "cases": cases}, f, indent=1)
        f.write("\n")
    print(f"wrote {len(cases)} cases to {out}")


if __name__ == "__main__":
    main()
