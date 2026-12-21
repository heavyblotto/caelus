#!/usr/bin/env python3
"""Unit and physics checks for astroengine.climate.sky_climate():
- Earth sanity against textbook values (annual-mean level-ground insolation,
  day-length range, lunar and solar tide ratio).
- The four /worlds demo systems: seasonless equatorial jungle, circumbinary
  ice moon, 65 deg obliquity polar night, tidally locked terminator.
- Record invariants, option validation, and disc-overlap limits.

Run: python3 python/test_sky_climate.py
"""
import json
import math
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


def invariants(label, c):
    ins, ph = c["insolation"], c["photoperiod"]
    ok(f"{label}: series lengths", len(ins["series"]) == c["bins"] and len(ph["series"]) == c["bins"])
    near(f"{label}: insolation mean is the series mean", ins["mean"], sum(ins["series"]) / c["bins"], 1e-12)
    near(f"{label}: photoperiod mean is the series mean", ph["mean"], sum(ph["series"]) / c["bins"], 1e-12)
    ok(f"{label}: insolation ordered", ins["min"] <= ins["mean"] <= ins["max"])
    ok(f"{label}: seasonality in 0..1", 0.0 <= ins["seasonality"] <= 1.0)
    ok(f"{label}: photoperiod in 0..1", 0.0 <= ph["min"] <= ph["max"] <= 1.0)
    near(f"{label}: night + lit = 1", c["night"]["fraction"] + ph["mean"], 1.0, 1e-12)
    ok(f"{label}: insolation never exceeds peak flux", ins["max"] <= c["peakFlux"] + 1e-12)
    ok(f"{label}: window fits the bin", 0.0 < c["windowDays"] <= c["binDays"] + 1e-12)
    shares = sum(s["share"] for s in c["spectrum"]["suns"])
    ok(f"{label}: spectrum shares sum to 1", ins["mean"] == 0.0 or abs(shares - 1.0) < 1e-9, str(shares))
    ok(f"{label}: eclipse fractions in 0..1", 0.0 <= c["eclipse"]["lossFraction"] <= 1.0 and 0.0 <= c["eclipse"]["maxFraction"] <= 1.0)
    for b in c["tide"]["bodies"]:
        ok(f"{label}: tide {b['id']} ordered", b["min"] <= b["mean"] <= b["max"])


def main():
    eng = Engine("full")

    # ---- disc overlap limits
    near("overlap: disjoint", disc_overlap_fraction(0.5, 0.5, 1.0), 0.0, 0.0)
    near("overlap: total", disc_overlap_fraction(0.5, 0.6, 0.05), 1.0, 0.0)
    near("overlap: annular", disc_overlap_fraction(0.5, 0.25, 0.0), 0.25, 1e-15)
    near("overlap: equal discs, centre on limb", disc_overlap_fraction(1.0, 1.0, 1.0), 2.0 / 3.0 - math.sqrt(3.0) / (2.0 * math.pi), 1e-14)
    near("overlap: zero radius", disc_overlap_fraction(0.0, 0.5, 0.0), 0.0, 0.0)

    # ---- Earth
    eq = sky_climate(eng, 0.0, 0.0)
    invariants("earth equator", eq)
    near("earth equator: annual-mean insolation ~ 0.305", eq["insolation"]["mean"], 0.305, 0.01)
    ok("earth equator: weak seasonality", eq["insolation"]["seasonality"] < 0.12)
    near("earth equator: day length ~ half", eq["photoperiod"]["mean"], 0.505, 0.02)
    near("earth: solar day", eq["solarDayDays"], 1.0, 1e-4)
    near("earth: span is the year", eq["spanDays"], 365.25, 0.05)
    tide = {b["id"]: b for b in eq["tide"]["bodies"]}
    near("earth: lunar tide ~ 1", tide["moon"]["mean"], 1.0, 0.03)
    near("earth: solar tide ~ 0.46 of lunar", tide["sun"]["mean"], 0.459, 0.01)
    ok("earth: moon dominates tide", eq["tide"]["dominantId"] == "moon")
    near("earth: sun is 5772 K", eq["spectrum"]["meanTempK"], 5772.0, 1e-9)
    ok("earth: full moonlight order 1e-6", 5e-7 < eq["night"]["maxMoonlight"] < 6e-6, str(eq["night"]["maxMoonlight"]))

    lon = sky_climate(eng, 51.5, 0.0)
    invariants("earth 51.5N", lon)
    near("earth 51.5N: annual-mean insolation ~ 0.20", lon["insolation"]["mean"], 0.20, 0.015)
    ok("earth 51.5N: strong seasonality", 0.6 < lon["insolation"]["seasonality"] < 0.85)
    near("earth 51.5N: shortest day ~ 8 h", lon["photoperiod"]["min"], 8.0 / 24.0, 0.03)
    near("earth 51.5N: longest day ~ 16.6 h", lon["photoperiod"]["max"], 16.6 / 24.0, 0.03)
    # Northern summer: the brightest bin falls mid-year for a span that starts at J2000 (1 January).
    peak_bin = lon["insolation"]["series"].index(lon["insolation"]["max"])
    ok("earth 51.5N: peak near the June solstice", 15 <= peak_bin <= 18, str(peak_bin))
    south = sky_climate(eng, -51.5, 0.0, bins=12)
    s_peak = south["insolation"]["series"].index(south["insolation"]["max"])
    ok("earth 51.5S: peak in southern summer", s_peak in (0, 11), str(s_peak))

    pole = sky_climate(eng, 89.0, 0.0, bins=12)
    invariants("earth pole", pole)
    near("earth pole: polar night", pole["photoperiod"]["min"], 0.0, 0.0)
    near("earth pole: midnight sun", pole["photoperiod"]["max"], 1.0, 0.0)
    near("earth pole: seasonality 1", pole["insolation"]["seasonality"], 1.0, 1e-12)

    # ---- the four demo worlds
    with open(WORLDS_PATH) as f:
        worlds = {w["id"]: w for w in json.load(f)}
    out = {}
    for wid, w in worlds.items():
        e2 = eng.with_world(w["world"], w["system"])
        out[wid] = sky_climate(e2, w["lat"], w["lon"], elevation_m=w["elevationM"])
        invariants(wid, out[wid])

    jungle = out["red-dwarf-eclipse"]
    ok("jungle: nearly seasonless", jungle["insolation"]["seasonality"] < 0.1)
    ok("jungle: eclipses cost under 1% of the light", 0.0 < jungle["eclipse"]["lossFraction"] < 0.01)
    ok("jungle: eclipses reach near totality", jungle["eclipse"]["maxFraction"] > 0.9)
    ok("jungle: moon dominates a strong tide", jungle["tide"]["dominantId"] == "crimson_moon" and jungle["tide"]["totalMean"] > 30.0)
    near("jungle: 3100 K light", jungle["spectrum"]["meanTempK"], 3100.0, 1e-9)

    ice = out["ice-moon-binary"]
    shares = {s["id"]: s["share"] for s in ice["spectrum"]["suns"]}
    near("ice moon: amber share tracks luminosity", shares["sol_amber"], 0.28, 0.03)
    ok("ice moon: blended temperature between the stars", 3900.0 < ice["spectrum"]["meanTempK"] < 5600.0)
    ok("ice moon: giant eclipses a few percent", 0.01 < ice["eclipse"]["lossFraction"] < 0.1)
    ok("ice moon: giant dominates tide", ice["tide"]["dominantId"] == "frost_giant")
    ok("ice moon: giant-shine beats Earth moonlight", ice["night"]["maxMoonlight"] > 100.0 * eq["night"]["maxMoonlight"])

    meadow = out["blue-star-seasons"]
    near("meadow: polar night", meadow["photoperiod"]["min"], 0.0, 0.0)
    near("meadow: midnight sun", meadow["photoperiod"]["max"], 1.0, 0.0)
    near("meadow: seasonality 1", meadow["insolation"]["seasonality"], 1.0, 1e-12)
    dark_bins = sum(1 for v in meadow["photoperiod"]["series"] if v == 0.0)
    ok("meadow: dark for over a quarter of the year", dark_bins >= 9, str(dark_bins))

    copper = out["copper-terminator"]
    near("copper: sun never sets", copper["photoperiod"]["min"], 1.0, 0.0)
    ok("copper: no night record", copper["night"]["fraction"] == 0.0 and copper["night"]["meanMoonlight"] is None)
    ok("copper: strong libration season", copper["insolation"]["seasonality"] > 0.5)
    near("copper: window is the whole bin", copper["windowDays"], copper["binDays"], 1e-12)

    # ---- sampling window and options
    e_ice = eng.with_world(worlds["ice-moon-binary"]["world"], worlds["ice-moon-binary"]["system"])
    win = sky_climate_window_days(e_ice, ice["binDays"])
    near("window: whole solar days", win / ice["solarDayDays"], round(win / ice["solarDayDays"]), 1e-9)
    ok("window: covers the moon's own orbit", win >= 2.9, str(win))
    custom = sky_climate(e_ice, 24.0, 0.0, start_t=2451545.0 + 100.0, span_days=30.0, bins=3, samples_per_day=12, window_days=5.0)
    invariants("custom", custom)
    ok("custom: options honoured", custom["bins"] == 3 and custom["spanDays"] == 30.0 and custom["windowDays"] == 5.0 and custom["startT"] == 2451645.0)
    clipped = sky_climate(e_ice, 24.0, 0.0, span_days=30.0, bins=3, window_days=99.0)
    near("window: clipped to the bin", clipped["windowDays"], 10.0, 1e-12)
    for bad in ({"bins": 0}, {"bins": 2.5}, {"samples_per_day": 0}, {"span_days": 0.0}, {"span_days": float("nan")}, {"window_days": -1.0}):
        try:
            sky_climate(eng, 0.0, 0.0, **bad)
            ok(f"rejects {bad}", False)
        except ValueError:
            ok(f"rejects {bad}", True)

    # ---- eclipse fraction agrees with the record's maximum
    e_j = eng.with_world(worlds["red-dwarf-eclipse"]["world"], worlds["red-dwarf-eclipse"]["system"])
    near("eclipse fraction: none far from syzygy", sun_eclipse_fraction(e_j, "red_dwarf", 2451545.7, 1.5, 0.0), 0.0, 0.0)

    print(f"sky climate: {checks} checks, {failures} failures")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
