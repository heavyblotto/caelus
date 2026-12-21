#!/usr/bin/env python3
"""Export cross-runtime parity golden fixtures for sky_climate()
(astroengine.climate / packages/caelus/src/climate.ts).

Reads the frozen world inputs in
packages/caelus/test/fixtures/sky-climate-worlds.json and writes
packages/caelus/test/sky-climate-golden.json.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.climate import (
    disc_overlap_fraction,
    sky_climate,
    sky_climate_window_days,
    sun_eclipse_fraction,
)
from astroengine.core import J2000
from astroengine.world import (
    MARS_SYNTHETIC_MOONS,
    MARS_WORLD_FRAME,
    resolve_body_effective_temp_k,
    resolve_body_gm_km3_s2,
)

TEST_DIR = os.path.join(HERE, "..", "packages", "caelus", "test")


def main():
    eng = Engine("full")
    with open(os.path.join(TEST_DIR, "fixtures", "sky-climate-worlds.json")) as f:
        worlds = json.load(f)
    cases = []

    overlap_args = [
        [0.5, 0.5, 1.0], [0.5, 0.6, 0.05], [0.5, 0.25, 0.0], [1.0, 1.0, 1.0], [0.0, 0.5, 0.0],
        [0.51, 0.96, 0.7], [0.51, 0.96, 1.2], [0.27, 0.26, 0.1], [0.27, 0.26, 0.52], [2.0, 5.7, 4.0],
    ]
    cases.append({
        "id": "disc_overlap",
        "type": "overlap",
        "args": overlap_args,
        "result": [disc_overlap_fraction(*a) for a in overlap_args],
    })

    # The four /worlds demo systems at their demo sites, default options.
    for w in worlds:
        e2 = eng.with_world(w["world"], w["system"])
        suns = w["world"]["emitters"]["suns"]
        moons = w["world"]["emitters"]["moons"]
        probe_ts = [J2000 + 0.31 * k for k in range(40)]
        cases.append({
            "id": "demo_" + w["id"],
            "type": "climate",
            "worldRef": w["id"],
            "lat": w["lat"],
            "lon": w["lon"],
            "opts": {"elevationM": w["elevationM"]},
            "result": sky_climate(e2, w["lat"], w["lon"], elevation_m=w["elevationM"]),
            "resolved": {
                "tempK": {b: resolve_body_effective_temp_k(e2, b) for b in suns + moons},
                "gm": {b: resolve_body_gm_km3_s2(e2, b) for b in suns + moons},
                "windowFor7d": sky_climate_window_days(e2, 7.0),
                "windowFor40d": sky_climate_window_days(e2, 40.0),
                "eclipse": {s: [sun_eclipse_fraction(e2, s, t, w["lat"], w["lon"], w["elevationM"]) for t in probe_ts] for s in suns},
                "eclipseTs": probe_ts,
            },
        })

    # Explicit options on the circumbinary ice moon.
    ice = next(w for w in worlds if w["id"] == "ice-moon-binary")
    e_ice = eng.with_world(ice["world"], ice["system"])
    for cid, lat, lon, opts in (
        ("ice_custom_window", 24.0, 0.0, {"startT": J2000 + 100.0, "spanDays": 30.0, "bins": 3, "samplesPerDay": 12, "windowDays": 5.0}),
        ("ice_high_lat_elev", 71.0, 133.0, {"elevationM": 1800.0, "bins": 12, "samplesPerDay": 16}),
        ("ice_clipped_window", -40.0, -75.5, {"spanDays": 30.0, "bins": 3, "windowDays": 99.0}),
    ):
        cases.append({
            "id": cid, "type": "climate", "worldRef": ice["id"], "lat": lat, "lon": lon, "opts": opts,
            "result": sky_climate(
                e_ice, lat, lon,
                elevation_m=opts.get("elevationM", 0.0), start_t=opts.get("startT"), span_days=opts.get("spanDays"),
                bins=opts.get("bins", 36), samples_per_day=opts.get("samplesPerDay", 24), window_days=opts.get("windowDays"),
            ),
        })

    # Earth (built-in frame) and Mars (IAU orientation, erfcx air, Phobos and Deimos).
    for cid, lat, lon, opts in (
        ("earth_equator", 0.0, 0.0, {"bins": 12}),
        ("earth_51n", 51.5, -0.1, {}),
        ("earth_pole", 89.0, 0.0, {"bins": 12}),
        ("earth_south_elev", -33.9, 18.4, {"elevationM": 1000.0, "bins": 8, "samplesPerDay": 12}),
    ):
        cases.append({
            "id": cid, "type": "climate", "worldRef": "earth", "lat": lat, "lon": lon, "opts": opts,
            "result": sky_climate(
                eng, lat, lon, elevation_m=opts.get("elevationM", 0.0),
                bins=opts.get("bins", 36), samples_per_day=opts.get("samplesPerDay", 24),
            ),
        })
    mars = eng.with_world(MARS_WORLD_FRAME, MARS_SYNTHETIC_MOONS)
    m_opts = {"elevationM": -2500.0, "bins": 12}
    cases.append({
        "id": "mars_jezero", "type": "climate", "worldRef": "mars", "lat": 18.38, "lon": 77.58, "opts": m_opts,
        "result": sky_climate(mars, 18.38, 77.58, elevation_m=-2500.0, bins=12),
    })

    out = os.path.join(TEST_DIR, "sky-climate-golden.json")
    with open(out, "w") as f:
        json.dump({"cases": cases}, f, indent=1)
        f.write("\n")
    print(f"wrote {len(cases)} cases to {out}")


if __name__ == "__main__":
    main()
