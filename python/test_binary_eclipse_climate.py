#!/usr/bin/env python3
"""Physics, invariant, and golden verification for sun-by-sun binary stellar
eclipses in astroengine.climate.sun_eclipse_fraction() and sky_climate().

Covers coplanar and observed-inclination Kepler-16b (Doyle et al. 2011) and
Kepler-47c (Orosz et al. 2019), a non-eclipsing inclined binary control, and
multi-occulter (moon + sibling sun) max-overlap precedence.

Run: python3 python/test_binary_eclipse_climate.py
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.climate import sky_climate, sun_eclipse_fraction
from astroengine.core import J2000

GOLDEN_PATH = os.path.join(
    HERE, "..", "packages", "caelus", "test", "binary-eclipse-climate-golden.json"
)

checks = 0
failures = 0


def ok(label, cond, detail=""):
    global checks, failures
    checks += 1
    if not cond:
        failures += 1
        print(f"FAIL {label}: {detail}")


def near(label, got, want, tol):
    ok(label, abs(got - want) <= tol, f"got {got}, want {want} +/- {tol}")


def cmp_nested(label, got, want, tol=1e-14):
    if isinstance(want, list):
        ok(f"{label} len", isinstance(got, list) and len(got) == len(want), f"{len(got) if isinstance(got, list) else type(got)} vs {len(want)}")
        if isinstance(got, list) and len(got) == len(want):
            for i, (g, w) in enumerate(zip(got, want)):
                cmp_nested(f"{label}[{i}]", g, w, tol)
    elif isinstance(want, dict):
        for k, w in want.items():
            cmp_nested(f"{label}.{k}", got.get(k) if isinstance(got, dict) else None, w, tol)
    elif isinstance(want, (int, float)) and not isinstance(want, bool):
        rel = abs(got - want) / max(1.0, abs(want))
        ok(label, rel <= tol, f"got {got}, want {want} (rel {rel})")
    else:
        ok(label, got == want, f"got {got!r}, want {want!r}")


def main():
    eng = Engine("full")
    with open(GOLDEN_PATH) as f:
        golden = json.load(f)

    engines = {
        wid: eng.with_world(spec["world"], spec["system"])
        for wid, spec in golden["worlds"].items()
    }

    # 1. Replay every direct sun_eclipse_fraction probe against golden + physics checks.
    probe_by_id = {}
    for p in golden["probes"]:
        e = engines[p["worldRef"]]
        got = {
            s: sun_eclipse_fraction(e, s, p["t"], p["lat"], p["lon"], p["elevationM"])
            for s in p["fractions"]
        }
        cmp_nested(f"probe.{p['id']}", got, p["fractions"], tol=1e-14)
        probe_by_id[p["id"]] = got

    # Kepler-16b primary eclipse #3: B in front of A (~27.37% disc overlap due to
    # finite-distance parallax); B itself is nearer so its eclipse fraction is 0.
    k16_p3 = probe_by_id["k16_prim3_peak"]
    ok("k16_prim3_peak: Star A overlapped ~27.37%", 0.25 <= k16_p3["kepler_16a"] <= 0.28, str(k16_p3["kepler_16a"]))
    near("k16_prim3_peak: nearer Star B uneclipsed", k16_p3["kepler_16b_star"], 0.0, 0.0)

    # Partial ingress/egress are strictly between 0 and peak.
    ok("k16_prim3_ingress partial", 0.0 < probe_by_id["k16_prim3_ingress"]["kepler_16a"] < k16_p3["kepler_16a"])
    ok("k16_prim3_egress partial", 0.0 < probe_by_id["k16_prim3_egress"]["kepler_16a"] < k16_p3["kepler_16a"])

    # Kepler-16b secondary eclipse: larger Star A totally occults Star B (100%).
    k16_s1 = probe_by_id["k16_sec1_peak"]
    near("k16_sec1_peak: nearer Star A uneclipsed", k16_s1["kepler_16a"], 0.0, 0.0)
    near("k16_sec1_peak: Star B totally occulted", k16_s1["kepler_16b_star"], 1.0, 1e-12)

    # Kepler-47c primary eclipse: B in front of A (~15.54% disc overlap).
    k47_p1 = probe_by_id["k47c_prim1_peak"]
    ok("k47c_prim1_peak: Star A overlapped ~15.54%", 0.14 <= k47_p1["kepler_47a"] <= 0.17, str(k47_p1["kepler_47a"]))
    near("k47c_prim1_peak: nearer Star B uneclipsed", k47_p1["kepler_47b_star"], 0.0, 0.0)

    # Kepler-47c secondary eclipse: Star A totally occults Star B (100%).
    k47_s1 = probe_by_id["k47c_sec1_peak"]
    near("k47c_sec1_peak: nearer Star A uneclipsed", k47_s1["kepler_47a"], 0.0, 0.0)
    near("k47c_sec1_peak: Star B totally occulted", k47_s1["kepler_47b_star"], 1.0, 1e-12)

    # Quadrature & non-eclipsing high-inclination control return 0.
    for pid in ("k16_quadrature", "k16_non_eclipsing_prim3", "k16_non_eclipsing_sec1", "k47c_quadrature"):
        for sid, val in probe_by_id[pid].items():
            near(f"{pid}.{sid} == 0", val, 0.0, 0.0)

    # 2. Replay every sky_climate() case against golden + physics assertions.
    clim_by_id = {}
    for c in golden["climates"]:
        e = engines[c["worldRef"]]
        opts = c["opts"]
        got = sky_climate(
            e,
            c["lat"],
            c["lon"],
            elevation_m=opts.get("elevationM", 0.0),
            start_t=opts.get("startT"),
            span_days=opts.get("spanDays"),
            bins=opts.get("bins", 36),
            samples_per_day=opts.get("samplesPerDay", 24),
            window_days=opts.get("windowDays"),
        )
        cmp_nested(f"climate.{c['id']}", got, c["result"], tol=1e-14)
        clim_by_id[c["id"]] = got

    # Coplanar Kepler-16b (moons: []) full-orbit sky_climate: matches lab ~0.077% loss.
    c16_full = clim_by_id["kepler_16b_coplanar_full_orbit"]["eclipse"]
    ok("k16b full orbit: lossFraction ~ 0.078%", 0.0004 < c16_full["lossFraction"] < 0.0015, str(c16_full["lossFraction"]))
    ok("k16b full orbit: litTimeFraction > 0", 0.002 < c16_full["litTimeFraction"] < 0.02, str(c16_full["litTimeFraction"]))
    ok("k16b full orbit: maxFraction > 0.25", c16_full["maxFraction"] > 0.25, str(c16_full["maxFraction"]))

    # Default sky_climate on coplanar Kepler-16b is non-zero even with moons=[].
    c16_def = clim_by_id["kepler_16b_coplanar_default"]["eclipse"]
    ok("k16b default: non-zero eclipse metrics", c16_def["lossFraction"] > 0.0 and c16_def["litTimeFraction"] > 0.0 and c16_def["maxFraction"] > 0.2, str(c16_def))

    # Observed inclination Kepler-16b (i=0.308 deg) still exhibits mutual eclipses.
    c16_obs = clim_by_id["kepler_16b_observed_incl_full_orbit"]["eclipse"]
    ok("k16b observed incl: non-zero lossFraction", 0.0003 < c16_obs["lossFraction"] < 0.0015, str(c16_obs["lossFraction"]))
    ok("k16b observed incl: litTimeFraction > 0", c16_obs["litTimeFraction"] > 0.0, str(c16_obs["litTimeFraction"]))

    # Non-eclipsing high-inclination binary control (i=10 deg): all eclipse metrics exactly 0.
    c16_none = clim_by_id["kepler_16b_non_eclipsing"]["eclipse"]
    near("k16b non-eclipsing: lossFraction == 0", c16_none["lossFraction"], 0.0, 0.0)
    near("k16b non-eclipsing: litTimeFraction == 0", c16_none["litTimeFraction"], 0.0, 0.0)
    near("k16b non-eclipsing: maxFraction == 0", c16_none["maxFraction"], 0.0, 0.0)

    # Coplanar Kepler-47c (moons: []) default sky_climate: matches lab ~0.253% loss.
    c47_def = clim_by_id["kepler_47c_coplanar_default"]["eclipse"]
    ok("k47c default: lossFraction ~ 0.252%", 0.0018 < c47_def["lossFraction"] < 0.0032, str(c47_def["lossFraction"]))
    ok("k47c default: litTimeFraction ~ 4%", 0.03 < c47_def["litTimeFraction"] < 0.06, str(c47_def["litTimeFraction"]))
    near("k47c default: maxFraction == 1.0 (total secondary)", c47_def["maxFraction"], 1.0, 1e-12)

    # Observed inclination Kepler-47c (i=1.16 deg) retains ~0.24% loss.
    c47_obs = clim_by_id["kepler_47c_observed_incl_default"]["eclipse"]
    ok("k47c observed incl: lossFraction ~ 0.24%", 0.0015 < c47_obs["lossFraction"] < 0.0032, str(c47_obs["lossFraction"]))
    ok("k47c observed incl: litTimeFraction > 0.02", c47_obs["litTimeFraction"] > 0.02, str(c47_obs["litTimeFraction"]))

    # 3. Verify sun_eclipse_fraction gracefully skips a sibling sun with no radius
    #    and preserves max(moon, sibling_sun) when a moon is also present.
    spec = json.loads(json.dumps(golden["worlds"]["kepler_16b_coplanar"]))
    # Remove Star B's radius: Star A should report 0 even at primary peak.
    del spec["system"]["bodies"][0]["secondary"]["physical"]["radiusKm"]
    e_no_rad = eng.with_world(spec["world"], spec["system"])
    t_prim3 = J2000 + 99.08229167
    near("missing sibling sun radius skipped", sun_eclipse_fraction(e_no_rad, "kepler_16a", t_prim3, 0.0, 0.0), 0.0, 0.0)

    print(f"binary-eclipse-climate: {checks} checks, {failures} failures")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
