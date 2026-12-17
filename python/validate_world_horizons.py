#!/usr/bin/env python3
"""Validate WorldFrame topocentric geometry directly against JPL Horizons
(Gate G3: Mars Jezero Crater and Luna Tranquility Base, 2020-2030).

Fetches airless topocentric Azimuth/Elevation (Horizons OBSERVER quantity 4,
APPARENT='AIRLESS', TIME_TYPE='TT') for Mars Jezero Crater (18.38 N, 77.58 E,
-2500 m) and Luna Tranquility Base (0.674 N, 23.473 E, 0 m), caches the oracle
rows in python/world_horizons_cache.json for offline CI reproducibility, and
asserts:
  - Geometric topocentric az/alt sky separation < 5.0" across all 2020-2030
    sampled epochs for both Mars and Luna.
  - Vacuum refraction === 0.0 at all altitudes on LUNA_VACUUM_FRAME.

Usage:
  python3 python/validate_world_horizons.py [--refresh]
"""
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.core import delta_t, jd_tt, julian_day
from astroengine.world import (
    LUNA_VACUUM_FRAME,
    MARS_WORLD_FRAME,
    refract_world_true_to_apparent,
    topocentric_world_az_alt,
)

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
CACHE = os.path.join(HERE, "world_horizons_cache.json")
GATE_G3_LIMIT_ARCSEC = 5.0

# 24 sampled TT epochs across 2020-2030 with golden-ratio time-of-day spread.
EPOCHS_TT = [
    round(
        jd_tt(
            julian_day(2020 + (k * 10) // 24, (k * 5) % 12 + 1, (k * 7) % 27 + 1)
            + (k * 0.618033988749895) % 1.0
        ),
        6,
    )
    for k in range(24)
]

# Sites and target rosters.
# Note: JPL Horizons IAU_MARS uses west-positive longitude, so 77.58 E is
# supplied to Horizons as '-77.58' (Horizons prints '282.42 W-lon').
SITES = {
    "mars_jezero": {
        "world_id": "mars",
        "label": "Mars Jezero Crater (18.38 N, 77.58 E, -2500 m)",
        "lat_deg": 18.38,
        "lon_east_deg": 77.58,
        "elevation_m": -2500.0,
        "horizons_center": "coord@499",
        "horizons_site_coord": "-77.58,18.38,-2.5",
        "targets": {
            "sun": "10",
            "earth": "399",
            "venus": "299",
            "jupiter": "5",
            "saturn": "6",
        },
    },
    "luna_tranquility": {
        "world_id": "luna",
        "label": "Luna Tranquility Base (0.674 N, 23.473 E, 0 m)",
        "lat_deg": 0.674,
        "lon_east_deg": 23.473,
        "elevation_m": 0.0,
        "horizons_center": "coord@301",
        "horizons_site_coord": "23.473,0.674,0.0",
        "targets": {
            "sun": "10",
            "earth": "399",
            "mars": "4",
            "jupiter": "5",
        },
    },
}


def _jd_ut_from_tt(jd_tt_val):
    """Invert jd_tt(jd_ut) = jd_tt_val to < 1e-12 days."""
    u = jd_tt_val - delta_t(jd_tt_val) / 86400.0
    for _ in range(3):
        u -= (jd_tt(u) - jd_tt_val)
    return u


def fetch_topocentric(command, center, site_coord, jds_tt):
    rows = []
    for i in range(0, len(jds_tt), 40):
        chunk = jds_tt[i:i + 40]
        tlist = ",".join(f"'{jd:.6f}'" for jd in chunk)
        params = {
            "format": "text",
            "COMMAND": f"'{command}'",
            "OBJ_DATA": "NO",
            "MAKE_EPHEM": "YES",
            "EPHEM_TYPE": "OBSERVER",
            "CENTER": f"'{center}'",
            "COORD_TYPE": "'GEODETIC'",
            "SITE_COORD": f"'{site_coord}'",
            "QUANTITIES": "'4'",
            "CAL_FORMAT": "'JD'",
            "ANG_FORMAT": "'DEG'",
            "EXTRA_PREC": "'YES'",
            "APPARENT": "'AIRLESS'",
            "TIME_TYPE": "'TT'",
            "TLIST": tlist,
        }
        url = API + "?" + urllib.parse.urlencode(params)
        with urllib.request.urlopen(url, timeout=90) as resp:
            text = resp.read().decode()
        if "$$SOE" not in text:
            raise RuntimeError(f"Horizons error for {command}@{center}: {text[:1000]}")
        for line in text.split("$$SOE")[1].split("$$EOE")[0].splitlines():
            nums = []
            for tok in line.split():
                try:
                    nums.append(float(tok))
                except ValueError:
                    pass
            if len(nums) >= 3:
                rows.append([nums[0], nums[1], nums[2]])
        time.sleep(0.15)
    return rows


def load_or_fetch_cache(refresh=False):
    if not refresh and os.path.exists(CACHE):
        with open(CACHE) as f:
            return json.load(f)
    cache = {
        "basis": (
            "JPL Horizons OBSERVER quantity 4 (airless apparent topocentric Az/Alt, "
            "TIME_TYPE=TT) for Mars Jezero Crater (coord@499, IAU_MARS) and Luna "
            "Tranquility Base (coord@301, DE441 MEAN_ME), 2020-2030"
        ),
        "epochs_tt": EPOCHS_TT,
        "sites": {},
    }
    for site_key, spec in SITES.items():
        site_out = {
            "world_id": spec["world_id"],
            "label": spec["label"],
            "lat_deg": spec["lat_deg"],
            "lon_east_deg": spec["lon_east_deg"],
            "elevation_m": spec["elevation_m"],
            "targets": {},
        }
        for body, cmd in spec["targets"].items():
            print(f"Fetching JPL Horizons {site_key} -> {body} ({len(EPOCHS_TT)} epochs)...")
            site_out["targets"][body] = fetch_topocentric(
                cmd, spec["horizons_center"], spec["horizons_site_coord"], EPOCHS_TT
            )
        cache["sites"][site_key] = site_out
    tmp = CACHE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(cache, f, indent=2)
    os.replace(tmp, CACHE)
    print(f"-> wrote {CACHE}")
    return cache


def validate(cache):
    eng = Engine("full")
    worlds = {
        "mars": eng.with_world(MARS_WORLD_FRAME),
        "luna": eng.with_world(LUNA_VACUUM_FRAME),
    }

    failures = []
    summary = {}

    for site_key, site_data in cache["sites"].items():
        w_eng = worlds[site_data["world_id"]]
        lat = site_data["lat_deg"]
        lon = site_data["lon_east_deg"]
        elev = site_data["elevation_m"]
        print(f"\n=== {site_data['label']} ===")
        site_worst = 0.0
        target_stats = {}
        for body, rows in site_data["targets"].items():
            seps = []
            for jd_tt_val, az_h, alt_h in rows:
                jd_ut = _jd_ut_from_tt(jd_tt_val)
                got = topocentric_world_az_alt(
                    w_eng, body, jd_ut, lat, lon, elevation_m=elev
                )
                daz_cos = (
                    ((got["azimuthDeg"] - az_h + 180.0) % 360.0 - 180.0)
                    * math.cos(math.radians(alt_h))
                    * 3600.0
                )
                dalt = (got["altitudeTrueDeg"] - alt_h) * 3600.0
                sep = math.hypot(daz_cos, dalt)
                seps.append(sep)
                if site_data["world_id"] == "luna":
                    if got["refractionDeg"] != 0.0 or got["altitudeApparentDeg"] != got["altitudeTrueDeg"]:
                        failures.append(
                            f"vacuum refraction non-zero on Luna {body} @ {jd_tt_val}: {got['refractionDeg']}"
                        )
                if sep >= GATE_G3_LIMIT_ARCSEC:
                    failures.append(
                        f"{site_key}->{body} @ JD {jd_tt_val}: sep={sep:.3f}\" >= {GATE_G3_LIMIT_ARCSEC}\""
                    )
            worst_t = max(seps)
            med_t = sorted(seps)[len(seps) // 2]
            site_worst = max(site_worst, worst_t)
            target_stats[body] = {"worst_arcsec": round(worst_t, 4), "median_arcsec": round(med_t, 4), "n": len(seps)}
            print(f"  {body:8s} ({len(seps):2d} epochs): worst = {worst_t:6.3f}\", median = {med_t:6.3f}\"")
        summary[site_key] = {"worst_arcsec": round(site_worst, 4), "targets": target_stats}

    # Explicit vacuum refraction === 0.0 sweep across all altitudes [-89, +89]
    for alt_deg in (-89.0, -45.0, -5.0, -1.0, -0.5, 0.0, 0.5, 1.0, 5.0, 30.0, 89.0):
        app = refract_world_true_to_apparent(alt_deg, LUNA_VACUUM_FRAME)
        if app != alt_deg:
            failures.append(f"LUNA_VACUUM_FRAME refraction at {alt_deg} deg: got {app}")

    print("\n=== Gate G3 Summary ===")
    for site_key, st in summary.items():
        status = "PASS" if st["worst_arcsec"] < GATE_G3_LIMIT_ARCSEC else "FAIL"
        print(f"  {site_key:18s}: worst = {st['worst_arcsec']:6.3f}\" (< {GATE_G3_LIMIT_ARCSEC}\") [{status}]")
    print(f"  vacuum refraction : exact 0.0 across all altitudes [{'PASS' if not any('vacuum' in f or 'LUNA_VACUUM' in f for f in failures) else 'FAIL'}]")

    if failures:
        print("\nFAILURES:")
        for f in failures:
            print(" ", f)
        return 1
    print("\nPASS: Gate G3 cleared.")
    return 0


def main():
    refresh = "--refresh" in sys.argv
    cache = load_or_fetch_cache(refresh=refresh)
    sys.exit(validate(cache))


if __name__ == "__main__":
    main()
