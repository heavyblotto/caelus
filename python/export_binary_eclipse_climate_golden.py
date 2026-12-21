#!/usr/bin/env python3
"""Export cross-runtime parity golden fixtures for sun-by-sun binary stellar
eclipses in sky_climate() and sun_eclipse_fraction()
(astroengine.climate / packages/caelus/src/climate.ts).

Uses Doyle et al. (2011) parameters for Kepler-16b and Orosz et al. (2019)
parameters for Kepler-47c (matching lab/experiments/exp-circumbinary-seasons/repro.mjs),
plus a non-eclipsing high-inclination binary control.

Writes packages/caelus/test/binary-eclipse-climate-golden.json.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.climate import sky_climate, sun_eclipse_fraction
from astroengine.core import J2000
from astroengine.synthetic import STANDARD_GM_KM3_S2, STANDARD_RADIUS_KM

TEST_DIR = os.path.join(HERE, "..", "packages", "caelus", "test")

GM_SUN = STANDARD_GM_KM3_S2["sun"]
R_SUN_KM = STANDARD_RADIUS_KM["sun"]
T_SUN_K = 5772.0
EARTH_RADIUS_KM = 6378.137
EARTH_FLATTENING = 1.0 / 298.257223563
EARTH_GM = STANDARD_GM_KM3_S2["earth"]

EARTH_LIKE_ATMOSPHERE = {
    "model": "exponential_erfcx",
    "datumPressureHpa": 1013.25,
    "datumTempK": 288.15,
    "refractivityStp": 2.88e-4,
    "scaleHeightKm": 8.5,
    "zenithExtinctionMag": 0.2,
}


def stefan_boltzmann_lum_solar(r_solar, t_eff_k):
    return r_solar * r_solar * ((t_eff_k / T_SUN_K) ** 4)


def build_circumbinary_world(
    world_id,
    star_a,
    star_b,
    binary,
    planet,
    planet_incl_deg=0.0,
    extra_moons=None,
):
    q = star_b["massSolar"] / (star_a["massSolar"] + star_b["massSolar"])
    bodies = [
        {
            "id": binary["id"],
            "mode": "binary_pair",
            "a": binary["aAu"],
            "e": binary["e"],
            "i": 0.0,
            "node": 0.0,
            "peri": 0.0,
            "M0": 0.0,
            "periodDays": binary["periodDays"],
            "epoch": J2000,
            "secondaryMassFraction": q,
            "primary": {
                "id": star_a["id"],
                "physical": {
                    "radiusKm": star_a["radiusSolar"] * R_SUN_KM,
                    "gmKm3S2": star_a["massSolar"] * GM_SUN,
                    "luminositySolar": stefan_boltzmann_lum_solar(
                        star_a["radiusSolar"], star_a["tEffK"]
                    ),
                    "effectiveTempK": star_a["tEffK"],
                },
            },
            "secondary": {
                "id": star_b["id"],
                "physical": {
                    "radiusKm": star_b["radiusSolar"] * R_SUN_KM,
                    "gmKm3S2": star_b["massSolar"] * GM_SUN,
                    "luminositySolar": stefan_boltzmann_lum_solar(
                        star_b["radiusSolar"], star_b["tEffK"]
                    ),
                    "effectiveTempK": star_b["tEffK"],
                },
            },
        },
        {
            "id": planet["id"],
            "mode": "kepler",
            "parentId": binary["id"],
            "a": planet["aAu"],
            "e": planet["e"],
            "i": planet_incl_deg,
            "node": 0.0,
            "peri": 0.0,
            "M0": 0.0,
            "periodDays": planet["periodDays"],
            "epoch": J2000,
            "physical": {"radiusKm": EARTH_RADIUS_KM, "gmKm3S2": EARTH_GM},
            "spinOrientation": {"obliquityDeg": 23.44, "equinoxLonDeg": 0.0},
        },
    ]
    moon_ids = []
    if extra_moons:
        for m in extra_moons:
            bodies.append(m)
            moon_ids.append(m["id"])

    system = {
        "id": f"sys-{world_id}",
        "observer": planet["id"],
        "bodies": bodies,
    }
    world = {
        "id": world_id,
        "observerBodyId": planet["id"],
        "ellipsoid": {
            "equatorialRadiusKm": EARTH_RADIUS_KM,
            "flattening": EARTH_FLATTENING,
        },
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 23.44,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "timescale": "linear_t",
        "atmosphere": EARTH_LIKE_ATMOSPHERE,
        "emitters": {
            "suns": [star_a["id"], star_b["id"]],
            "moons": moon_ids,
        },
    }
    return {"world": world, "system": system}


KEPLER_16_STAR_A = {"id": "kepler_16a", "massSolar": 0.6897, "radiusSolar": 0.6489, "tEffK": 4450.0}
KEPLER_16_STAR_B = {"id": "kepler_16b_star", "massSolar": 0.20255, "radiusSolar": 0.22623, "tEffK": 3311.0}
KEPLER_16_BIN = {"id": "kepler_16_ab", "aAu": 0.22431, "e": 0.15944, "periodDays": 41.07922}
KEPLER_16_PLANET = {"id": "kepler_16b", "aAu": 0.7048, "e": 0.0069, "periodDays": 228.776}

KEPLER_47_STAR_A = {"id": "kepler_47a", "massSolar": 0.957, "radiusSolar": 0.936, "tEffK": 5636.0}
KEPLER_47_STAR_B = {"id": "kepler_47b_star", "massSolar": 0.342, "radiusSolar": 0.338, "tEffK": 3357.0}
KEPLER_47_BIN = {"id": "kepler_47_ab", "aAu": 0.08145, "e": 0.0288, "periodDays": 7.448365}
KEPLER_47C_PLANET = {"id": "kepler_47c", "aAu": 0.9638, "e": 0.044, "periodDays": 303.227}


def build_worlds():
    return {
        "kepler_16b_coplanar": build_circumbinary_world(
            "kepler_16b_coplanar",
            KEPLER_16_STAR_A,
            KEPLER_16_STAR_B,
            KEPLER_16_BIN,
            KEPLER_16_PLANET,
            planet_incl_deg=0.0,
        ),
        "kepler_16b_observed_incl": build_circumbinary_world(
            "kepler_16b_observed_incl",
            KEPLER_16_STAR_A,
            KEPLER_16_STAR_B,
            KEPLER_16_BIN,
            KEPLER_16_PLANET,
            planet_incl_deg=0.308,
        ),
        "kepler_16b_non_eclipsing": build_circumbinary_world(
            "kepler_16b_non_eclipsing",
            KEPLER_16_STAR_A,
            KEPLER_16_STAR_B,
            KEPLER_16_BIN,
            KEPLER_16_PLANET,
            planet_incl_deg=10.0,
        ),
        "kepler_47c_coplanar": build_circumbinary_world(
            "kepler_47c_coplanar",
            KEPLER_47_STAR_A,
            KEPLER_47_STAR_B,
            KEPLER_47_BIN,
            KEPLER_47C_PLANET,
            planet_incl_deg=0.0,
        ),
        "kepler_47c_observed_incl": build_circumbinary_world(
            "kepler_47c_observed_incl",
            KEPLER_47_STAR_A,
            KEPLER_47_STAR_B,
            KEPLER_47_BIN,
            KEPLER_47C_PLANET,
            planet_incl_deg=1.16,
        ),
    }


def main():
    eng = Engine("full")
    worlds = build_worlds()
    engines = {
        wid: eng.with_world(spec["world"], spec["system"])
        for wid, spec in worlds.items()
    }

    # Direct sun_eclipse_fraction probes at known primary/secondary peaks,
    # partial ingress/egress, quadrature, and non-eclipsing control instants.
    k16_t_prim3 = J2000 + 99.08229167
    k16_t_prim2 = J2000 + 47.83333333
    k16_t_sec1 = J2000 + 26.89166667
    k16_t_quad = J2000 + 10.0

    k47_t_prim1 = J2000 + 0.00416667
    k47_t_sec1 = J2000 + 3.79166667
    k47_t_quad = J2000 + 1.9

    probe_specs = [
        ("k16_prim3_peak", "kepler_16b_coplanar", k16_t_prim3, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_prim3_ingress", "kepler_16b_coplanar", k16_t_prim3 - 0.08, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_prim3_egress", "kepler_16b_coplanar", k16_t_prim3 + 0.08, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_prim2_peak", "kepler_16b_coplanar", k16_t_prim2, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_sec1_peak", "kepler_16b_coplanar", k16_t_sec1, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_quadrature", "kepler_16b_coplanar", k16_t_quad, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_obs_incl_prim3", "kepler_16b_observed_incl", k16_t_prim3, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_non_eclipsing_prim3", "kepler_16b_non_eclipsing", k16_t_prim3, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k16_non_eclipsing_sec1", "kepler_16b_non_eclipsing", k16_t_sec1, 0.0, 0.0, 0.0, ["kepler_16a", "kepler_16b_star"]),
        ("k47c_prim1_peak", "kepler_47c_coplanar", k47_t_prim1, 0.0, 0.0, 0.0, ["kepler_47a", "kepler_47b_star"]),
        ("k47c_prim1_ingress", "kepler_47c_coplanar", k47_t_prim1 + 0.06, 0.0, 0.0, 0.0, ["kepler_47a", "kepler_47b_star"]),
        ("k47c_sec1_peak", "kepler_47c_coplanar", k47_t_sec1, 0.0, 0.0, 0.0, ["kepler_47a", "kepler_47b_star"]),
        ("k47c_quadrature", "kepler_47c_coplanar", k47_t_quad, 0.0, 0.0, 0.0, ["kepler_47a", "kepler_47b_star"]),
        ("k47c_obs_incl_prim1", "kepler_47c_observed_incl", k47_t_prim1, 0.0, 0.0, 0.0, ["kepler_47a", "kepler_47b_star"]),
    ]

    probes = []
    for pid, wref, t, lat, lon, elev, suns in probe_specs:
        e = engines[wref]
        probes.append({
            "id": pid,
            "worldRef": wref,
            "t": t,
            "lat": lat,
            "lon": lon,
            "elevationM": elev,
            "fractions": {
                s: sun_eclipse_fraction(e, s, t, lat, lon, elev)
                for s in suns
            },
        })

    # Full sky_climate() parity cases
    climate_specs = [
        (
            "kepler_16b_coplanar_full_orbit",
            "kepler_16b_coplanar",
            0.0,
            0.0,
            {"startT": J2000, "bins": 36, "samplesPerDay": 24, "windowDays": 228.776 / 36.0},
        ),
        (
            "kepler_16b_coplanar_default",
            "kepler_16b_coplanar",
            0.0,
            0.0,
            {"startT": J2000},
        ),
        (
            "kepler_16b_observed_incl_full_orbit",
            "kepler_16b_observed_incl",
            0.0,
            0.0,
            {"startT": J2000, "bins": 36, "samplesPerDay": 24, "windowDays": 228.776 / 36.0},
        ),
        (
            "kepler_16b_non_eclipsing",
            "kepler_16b_non_eclipsing",
            0.0,
            0.0,
            {"startT": J2000, "bins": 12, "samplesPerDay": 12},
        ),
        (
            "kepler_47c_coplanar_default",
            "kepler_47c_coplanar",
            0.0,
            0.0,
            {"startT": J2000},
        ),
        (
            "kepler_47c_observed_incl_default",
            "kepler_47c_observed_incl",
            0.0,
            0.0,
            {"startT": J2000},
        ),
        (
            "kepler_47c_coplanar_high_lat",
            "kepler_47c_coplanar",
            75.0,
            0.0,
            {"startT": J2000, "bins": 12, "samplesPerDay": 12},
        ),
    ]

    climates = []
    for cid, wref, lat, lon, opts in climate_specs:
        e = engines[wref]
        res = sky_climate(
            e,
            lat,
            lon,
            elevation_m=opts.get("elevationM", 0.0),
            start_t=opts.get("startT"),
            span_days=opts.get("spanDays"),
            bins=opts.get("bins", 36),
            samples_per_day=opts.get("samplesPerDay", 24),
            window_days=opts.get("windowDays"),
        )
        climates.append({
            "id": cid,
            "worldRef": wref,
            "lat": lat,
            "lon": lon,
            "opts": opts,
            "result": res,
        })

    out = os.path.join(TEST_DIR, "binary-eclipse-climate-golden.json")
    payload = {"worlds": worlds, "probes": probes, "climates": climates}
    with open(out, "w") as f:
        json.dump(payload, f, indent=1)
        f.write("\n")
    print(f"wrote {len(probes)} probes and {len(climates)} climate cases to {out}")


if __name__ == "__main__":
    main()
