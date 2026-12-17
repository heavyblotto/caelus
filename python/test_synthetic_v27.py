#!/usr/bin/env python3
"""Tests for v0.27 Chunk 2: hierarchical SyntheticSystem DAG, WorldDiagnosis,
real Solar System 6D inertial state bridge, and Gate G2 (planetocentric Moon
rise/set F1 > 0.995 vs DE441/ELP Moon).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from astroengine import core, events, synthetic as S
from astroengine.chart import Engine


def approx(a, b, tol, msg):
    d = abs(a - b)
    assert d <= tol, f"FAIL {msg}: {a} vs {b} (diff {d}, tol {tol})"


def test_kepler_halley_accuracy():
    for e in (0.0, 0.0167, 0.25, 0.72, 0.95, 0.99):
        for m_deg in (-179.9, -90.0, -13.7, 0.0, 0.01, 42.5, 115.2, 179.9):
            m_rad = S._wrap_pi(m_deg * core.DEG)
            ecc = S.solve_kepler_halley(m_rad, e)
            resid = abs((ecc - e * math.sin(ecc)) - m_rad)
            assert resid < 1e-14, f"Kepler residual {resid} at e={e}, M={m_deg}"
    print("  ok: kepler_halley_accuracy")


def test_kepler_state6_velocity_vs_fd():
    jd = 2461200.35
    h = 1e-3
    tm, tp = jd - h, jd + h
    s0 = S.kepler_relative_state6(1.524, 0.23, 14.5, 49.6, 286.5, 19.4, 687.0, 2451545.0, jd)
    sm = S.kepler_relative_state6(1.524, 0.23, 14.5, 49.6, 286.5, 19.4, 687.0, 2451545.0, tm)
    sp = S.kepler_relative_state6(1.524, 0.23, 14.5, 49.6, 286.5, 19.4, 687.0, 2451545.0, tp)
    for k in range(3):
        v_fd = (sp[k] - sm[k]) / (tp - tm)
        approx(s0[3 + k], v_fd, 1e-11, f"kepler velocity axis {k}")
    print("  ok: kepler_state6_velocity_vs_fd")


def test_binary_pair_conservation_and_hierarchy():
    # Triple hierarchy: binary star -> circumbinary tilted planet -> equatorial moon
    sys_def = {
        "id": "khepri-binary",
        "observer": "khepri",
        "bodies": [
            {
                "id": "sol_pair",
                "mode": "binary_pair",
                "a": 0.14,
                "e": 0.08,
                "i": 1.5,
                "node": 20.0,
                "peri": 40.0,
                "M0": 15.0,
                "periodDays": 14.6,
                "epoch": 2451545.0,
                "secondaryMassFraction": 0.38,
                "primary": {
                    "id": "sol_a",
                    "physical": {"radiusKm": 696000.0, "gmKm3S2": 1.2e11, "luminositySolar": 1.0},
                },
                "secondary": {
                    "id": "sol_b",
                    "physical": {"radiusKm": 520000.0, "gmKm3S2": 7.35e10, "luminositySolar": 0.4},
                },
            },
            {
                "id": "khepri",
                "mode": "kepler",
                "parentId": "sol_pair",
                "a": 1.18,
                "e": 0.03,
                "i": 0.8,
                "node": 10.0,
                "peri": 55.0,
                "M0": 120.0,
                "periodDays": 412.5,
                "epoch": 2451545.0,
                "physical": {"radiusKm": 5920.0, "gmKm3S2": 320000.0},
                "spinOrientation": {
                    "obliquityDeg": 30.0,
                    "equinoxLonDeg": 45.0,
                    "precessionArcsecPerYr": 120.0,
                    "epochJd": 2451545.0,
                },
            },
            {
                "id": "khonsu",
                "mode": "kepler",
                "parentId": "khepri",
                "referencePlane": "parent_equator",
                "aKm": 18500.0,
                "e": 0.01,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 35.0,
                # omit periodDays -> derived automatically from Khepri GM
                "epoch": 2451545.0,
                "physical": {"radiusKm": 820.0, "gmKm3S2": 400.0},
            },
            {
                "id": "outer_bary",
                "mode": "barycenter",
                "parentId": "sol_pair",
                "orbit": {
                    "a": 4.2, "e": 0.05, "i": 2.0, "node": 80.0,
                    "peri": 10.0, "M0": 200.0, "periodDays": 2800.0, "epoch": 2451545.0,
                },
            },
        ],
    }

    diag = S.diagnose_synthetic_system(sys_def)
    assert diag["valid"], f"Expected valid system, got {diag}"

    t = 2461000.25
    st = S.evaluate_synthetic_system6(sys_def, t)
    assert set(st.keys()) == {"sol_pair", "sol_a", "sol_b", "khepri", "khonsu", "outer_bary"}

    # Barycenter conservation (all 6 axes)
    q = 0.38
    for k in range(6):
        cm = (1.0 - q) * st["sol_a"][k] + q * st["sol_b"][k]
        approx(cm, st["sol_pair"][k], 1e-15, f"binary barycenter axis {k}")

    # Parent-equator locking: khonsu relative position must be strictly orthogonal
    # to khepri's precessed spin pole!
    spin = sys_def["bodies"][1]["spinOrientation"]
    lam_deg = spin["equinoxLonDeg"] + (spin["precessionArcsecPerYr"] / 3600.0) * ((t - 2451545.0) / 365.25)
    pole = S.rotate_equatorial_to_system((0.0, 0.0, 1.0), spin["obliquityDeg"], lam_deg)
    rel_r = tuple(st["khonsu"][k] - st["khepri"][k] for k in range(3))
    r_norm = math.sqrt(sum(c * c for c in rel_r))
    dot_pole = sum(rel_r[k] * pole[k] for k in range(3)) / r_norm
    approx(dot_pole, 0.0, 1e-12, "parent_equator moon orthogonal to precessed spin pole")

    # Verify analytic precession + orbital velocity of khonsu vs finite difference!
    h = 2e-5
    tm, tp = t - h, t + h
    stm = S.evaluate_synthetic_system6(sys_def, tm)["khonsu"]
    stp = S.evaluate_synthetic_system6(sys_def, tp)["khonsu"]
    for k in range(3):
        v_fd = (stp[k] - stm[k]) / (tp - tm)
        approx(st["khonsu"][3 + k], v_fd, 2e-9, f"khonsu precessed velocity axis {k}")

    # Dedicated high-rate precession velocity exactness check (100 deg/yr -> 1e-13)
    rel_lin = (0.001, 0.002, 0.0005, 0.01, -0.005, 0.002)
    t_p = 10.0
    hp = 1e-4

    def _rot_lin(tt):
        r_t = (
            rel_lin[0] + rel_lin[3] * (tt - t_p),
            rel_lin[1] + rel_lin[4] * (tt - t_p),
            rel_lin[2] + rel_lin[5] * (tt - t_p),
            rel_lin[3], rel_lin[4], rel_lin[5],
        )
        return S.rotate_state6_equatorial_to_system(r_t, 30.0, 45.0, 360000.0, 0.0, tt)

    rp0, rpm, rpp = _rot_lin(t_p), _rot_lin(t_p - hp), _rot_lin(t_p + hp)
    for k in range(3):
        approx(rp0[3 + k], (rpp[k] - rpm[k]) / (2.0 * hp), 1e-12, f"high-precession vel axis {k}")

    # Verify synthetic_positions and synthetic_ephemeris work cleanly on hierarchical system
    pos = S.synthetic_positions(sys_def, t)
    assert "sol_a" in pos and "sol_b" in pos and "khonsu" in pos
    approx(pos["khonsu"]["r"] * S.AU_KM, 18500.0, 200.0, "khonsu distance from observer khepri")
    eph = S.synthetic_ephemeris(sys_def)
    assert not eph["impossible"]
    assert "sol_a" in eph["bodies"]() and "khonsu" in eph["bodies"]()
    p_kh = eph["position"]("khonsu", t)
    assert p_kh["speed"] > 100.0  # fast inner moon (> 100 deg/day)
    print("  ok: binary_pair_conservation_and_hierarchy")


def test_world_diagnosis_all_codes():
    # 1. Cycle (2-node + self), unknown parent, duplicate id, unknown observer/emitter, bad e & scale
    bad_topo = {
        "id": "bad-topo",
        "observer": "missing_obs",
        "bodies": [
            {"id": "x", "mode": "kepler", "parentId": "y", "a": 1.0, "e": 0.1,
             "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": 100, "epoch": 0},
            {"id": "y", "mode": "kepler", "parentId": "x", "a": 2.0, "e": 0.1,
             "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": 200, "epoch": 0},
            {"id": "dup", "mode": "kepler", "parentId": "ghost", "a": 1.0, "aKm": 1000.0,
             "e": 1.2, "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": -5, "epoch": 0},
            {"id": "dup", "mode": "periodic", "periodDays": 10, "phaseDeg": 0},
        ],
    }
    d1 = S.diagnose_synthetic_system(bad_topo, emitter_ids=("missing_sun",))
    codes1 = {i["code"] for i in d1["issues"]}
    assert not d1["valid"]
    for expected in (
        "duplicate_body_id", "unknown_parent_id", "cycle_in_hierarchy",
        "unknown_observer_body", "unknown_emitter_body",
        "invalid_eccentricity", "invalid_orbit_scale",
    ):
        assert expected in codes1, f"Missing expected issue {expected} in {codes1}"

    # 2. Physical checks: inside_parent_surface, roche_limit_breach, hill_sphere_escape, kepler_3rd_law_mismatch
    phys_sys = {
        "id": "phys-checks",
        "bodies": [
            # Inside Earth surface (periapsis 5000 km < 6378 + 500)
            {"id": "crasher", "mode": "kepler", "parentId": "earth", "aKm": 5000.0,
             "e": 0.0, "i": 0, "node": 0, "peri": 0, "M0": 0, "epoch": 2451545.0,
             "physical": {"radiusKm": 500.0}},
            # Inside Earth-Moon fluid Roche limit (~18365 km), outside surface
            {"id": "roche_moon", "mode": "kepler", "parentId": "earth", "aKm": 12000.0,
             "e": 0.0, "i": 0, "node": 0, "peri": 0, "M0": 0, "epoch": 2451545.0,
             "physical": {"radiusKm": 1737.4, "gmKm3S2": 4902.8}},
            # Outside Earth Hill sphere (~1.47M km) AND wrong periodDays
            {"id": "escaper", "mode": "kepler", "parentId": "earth", "aKm": 2_000_000.0,
             "e": 0.1, "i": 0, "node": 0, "peri": 0, "M0": 0, "periodDays": 10.0,
             "epoch": 2451545.0, "physical": {"radiusKm": 100.0}},
        ],
    }
    d2 = S.diagnose_synthetic_system(phys_sys)
    codes2 = {i["code"] for i in d2["issues"]}
    assert not d2["valid"]  # crasher is fatal
    for expected in (
        "inside_parent_surface", "roche_limit_breach",
        "hill_sphere_escape", "kepler_third_law_mismatch",
    ):
        assert expected in codes2, f"Missing physical issue {expected} in {codes2}"
    # Verify warnings alone still keep valid=True
    warn_only = {"id": "warn", "bodies": [phys_sys["bodies"][1]]}
    dw = S.diagnose_synthetic_system(warn_only)
    assert dw["valid"] and any(i["code"] == "roche_limit_breach" for i in dw["issues"])
    # Honesty contract: synthetic_ephemeris on an invalid legacy system flags impossible without crashing
    eph_bad = S.synthetic_ephemeris({
        "id": "bad",
        "observer": "ghost",
        "bodies": [
            {"id": "k", "mode": "kepler", "a": -1, "e": 1.5, "i": 0, "node": 0,
             "peri": 0, "M0": 0, "periodDays": 0},
        ],
    })
    assert eph_bad["impossible"] and len(eph_bad["problems"]) >= 3
    print("  ok: world_diagnosis_all_codes")


def test_real_solar_system_6d_bridge():
    eng = Engine()
    jde = core.jd_tt(core.julian_day(2026, 6, 15, 12, 0, 0))

    # 1. Exact round-trip of ecl_date_to_ecl_j2000 <-> _ecl_j2000_to_ecl_date
    v = (0.7123, -0.4567, 0.5321)
    rt = core.ecl_date_to_ecl_j2000(core._ecl_j2000_to_ecl_date(v, jde), jde)
    for k in range(3):
        approx(rt[k], v[k], 1e-15, f"ecl J2000 round-trip axis {k}")

    # 2. Check all major bodies: sun, earth, moon, mars, jupiter, pluto, chiron, ceres, cupido
    assert eng.inertial_state6("sun", jde) == (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    h = 1e-3
    tm, tp = jde - h, jde + h
    for body in ("earth", "moon", "mars", "jupiter", "pluto", "chiron", "ceres", "cupido"):
        s = eng.inertial_state6(body, jde)
        sm = eng.inertial_state6(body, tm)
        sp = eng.inertial_state6(body, tp)
        r = math.sqrt(s[0] ** 2 + s[1] ** 2 + s[2] ** 2)
        assert r > 0.1, f"{body} radius sanity failed: {r}"
        for k in range(3):
            v_fd = (sp[k] - sm[k]) / (tp - tm)
            approx(s[3 + k], v_fd, 1e-8, f"{body} 6D velocity vs fd axis {k}")

    # 3. Moon-Earth separation matches real Moon distance (~384,400 km)
    se = eng.inertial_state6("earth", jde)
    sm = eng.inertial_state6("moon", jde)
    d_km = math.sqrt(sum((sm[k] - se[k]) ** 2 for k in range(3))) * S.AU_KM
    assert 355_000.0 < d_km < 407_000.0, f"Moon-Earth distance out of bounds: {d_km} km"
    print("  ok: real_solar_system_6d_bridge")


def _osculating_elements_j2000(rel_state6, mu_km3_s2):
    """Derive exact two-body Kepler elements (a_au, e, i_deg, node_deg, peri_deg, M0_deg, P_days)
    from a 6D state (AU, AU/day) and mu (km^3/s^2)."""
    r_km = [rel_state6[k] * S.AU_KM for k in range(3)]
    v_kms = [rel_state6[3 + k] * (S.AU_KM / S.SECONDS_PER_DAY) for k in range(3)]
    r = math.sqrt(sum(c * c for c in r_km))
    v2 = sum(c * c for c in v_kms)
    rv = sum(r_km[k] * v_kms[k] for k in range(3))

    hx = r_km[1] * v_kms[2] - r_km[2] * v_kms[1]
    hy = r_km[2] * v_kms[0] - r_km[0] * v_kms[2]
    hz = r_km[0] * v_kms[1] - r_km[1] * v_kms[0]
    h = math.sqrt(hx * hx + hy * hy + hz * hz)

    nx, ny = -hy, hx
    n_mag = math.sqrt(nx * nx + ny * ny)

    ex = ((v2 - mu_km3_s2 / r) * r_km[0] - rv * v_kms[0]) / mu_km3_s2
    ey = ((v2 - mu_km3_s2 / r) * r_km[1] - rv * v_kms[1]) / mu_km3_s2
    ez = ((v2 - mu_km3_s2 / r) * r_km[2] - rv * v_kms[2]) / mu_km3_s2
    e = math.sqrt(ex * ex + ey * ey + ez * ez)

    a_km = 1.0 / (2.0 / r - v2 / mu_km3_s2)
    inc = math.acos(max(-1.0, min(1.0, hz / h)))
    node = math.atan2(ny, nx) % (2.0 * math.pi)
    # argument of periapsis
    n_dot_e = (nx * ex + ny * ey) / (n_mag * e)
    w = math.acos(max(-1.0, min(1.0, n_dot_e)))
    if ez < 0.0:
        w = 2.0 * math.pi - w
    # true anomaly
    e_dot_r = (ex * r_km[0] + ey * r_km[1] + ez * r_km[2]) / (e * r)
    nu = math.acos(max(-1.0, min(1.0, e_dot_r)))
    if rv < 0.0:
        nu = 2.0 * math.pi - nu
    # eccentric & mean anomaly
    ecc_anom = 2.0 * math.atan2(
        math.sqrt(1.0 - e) * math.sin(nu / 2.0),
        math.sqrt(1.0 + e) * math.cos(nu / 2.0),
    )
    m0 = (ecc_anom - e * math.sin(ecc_anom)) % (2.0 * math.pi)
    period_days = S.derive_kepler_period_days(a_km / S.AU_KM, mu_km3_s2)
    return a_km, e, inc / core.DEG, node / core.DEG, w / core.DEG, m0 / core.DEG, period_days


def _above_horizon_intervals(eng, body, jd0, jd1, lat, lon):
    """Collect [rise, set] above-horizon intervals in [jd0, jd1] via events.rise_set."""
    # Determine initial state using events._topo_alt_ha
    alt0, _, _ = events._topo_alt_ha(eng, body, jd0, lat, lon, 0.0)
    above = alt0 > -0.01  # rough init; refine by stepping rise/set
    intervals = []
    cur_start = jd0 if above else None
    t = jd0
    while t < jd1:
        r_t = events.rise_set(eng, body, t, lat, lon, "rise", search_days=min(2.0, jd1 - t + 0.01))
        s_t = events.rise_set(eng, body, t, lat, lon, "set", search_days=min(2.0, jd1 - t + 0.01))
        candidates = [(x, k) for x, k in ((r_t, "rise"), (s_t, "set")) if x is not None and x <= jd1]
        if not candidates:
            break
        candidates.sort(key=lambda pair: pair[0])
        ev_t, kind = candidates[0]
        if kind == "rise":
            if cur_start is None:
                cur_start = ev_t
        else:
            if cur_start is not None:
                intervals.append((cur_start, ev_t))
                cur_start = None
            else:
                intervals.append((jd0, ev_t))
        t = ev_t + 1e-3
    if cur_start is not None and cur_start < jd1:
        intervals.append((cur_start, jd1))
    return intervals


def _interval_overlap_f1(a_list, b_list):
    dur_a = sum(e - s for s, e in a_list)
    dur_b = sum(e - s for s, e in b_list)
    overlap = 0.0
    for s1, e1 in a_list:
        for s2, e2 in b_list:
            lo, hi = max(s1, s2), min(e1, e2)
            if hi > lo:
                overlap += hi - lo
    if dur_a + dur_b == 0.0:
        return 1.0
    return 2.0 * overlap / (dur_a + dur_b)


def test_gate_g2_planetocentric_moon_parallax():
    """Gate G2: Earth's Moon authored as parentId='earth' Kepler satellite
    vs DE441/ELP Moon must achieve topocentric rise/set window F1 > 0.995
    (compared to heliocentric parallax collapse)."""
    eng = Engine()
    jd0 = core.julian_day(2026, 6, 1, 0, 0, 0)
    jd1 = jd0 + 14.0  # 14-day multi-latitude window
    jde_mid = core.jd_tt(jd0 + 7.0)
    mu_em = S.STANDARD_GM_KM3_S2["earth"] + S.STANDARD_GM_KM3_S2["moon"]

    se = eng.inertial_state6("earth", jde_mid)
    sm = eng.inertial_state6("moon", jde_mid)
    rel = tuple(sm[k] - se[k] for k in range(6))
    a_km, e, inc, node, peri, m0, period_days = _osculating_elements_j2000(rel, mu_em)

    # Hierarchical planetocentric Moon (parentId='earth', aKm)
    hier_sys = {
        "id": "earth-moon-g2",
        "bodies": [
            {
                "id": "moon_hier",
                "mode": "kepler",
                "parentId": "earth",
                "aKm": a_km,
                "e": e,
                "i": inc,
                "node": node,
                "peri": peri,
                "M0": m0,
                # periodDays intentionally omitted to test GM derivation too!
                "epoch": jde_mid,
                "physical": {"radiusKm": 1737.4, "gmKm3S2": S.STANDARD_GM_KM3_S2["moon"]},
            }
        ],
    }
    diag = S.diagnose_synthetic_system(hier_sys)
    assert diag["valid"], f"Gate G2 hierarchical moon invalid: {diag}"
    S.register_synthetic_system(eng, hier_sys)

    # Control: exact same Moon Kepler elements without parentId (heliocentric around Sun)
    helio_sys = {
        "id": "moon-helio-control",
        "bodies": [
            {
                "id": "moon_helio",
                "mode": "kepler",
                "aKm": a_km,
                "e": e,
                "i": inc,
                "node": node,
                "peri": peri,
                "M0": m0,
                "periodDays": period_days,
                "epoch": jde_mid,
            },
        ],
    }
    S.register_synthetic_system(eng, helio_sys)

    cities = [
        ("Sydney", -33.87, 151.21),
        ("Quito", -0.18, -78.47),
        ("Tokyo", 35.68, 139.69),
        ("London", 51.51, -0.13),
    ]
    f1_hier_list = []
    f1_helio_list = []
    for name, lat, lon in cities:
        ref_iv = _above_horizon_intervals(eng, "moon", jd0, jd1, lat, lon)
        hier_iv = _above_horizon_intervals(eng, "moon_hier", jd0, jd1, lat, lon)
        helio_iv = _above_horizon_intervals(eng, "moon_helio", jd0, jd1, lat, lon)
        f1_h = _interval_overlap_f1(ref_iv, hier_iv)
        f1_c = _interval_overlap_f1(ref_iv, helio_iv)
        f1_hier_list.append(f1_h)
        f1_helio_list.append(f1_c)

    mean_f1_hier = sum(f1_hier_list) / len(f1_hier_list)
    mean_f1_helio = sum(f1_helio_list) / len(f1_helio_list)
    assert mean_f1_hier > 0.995, (
        f"Gate G2 failed: mean hierarchical F1={mean_f1_hier:.5f} (per-city {f1_hier_list})"
    )
    assert mean_f1_helio < 0.65, f"Heliocentric control unexpectedly matched: {mean_f1_helio:.4f}"
    print(f"  ok: gate_g2_planetocentric_moon (mean F1={mean_f1_hier:.5f} vs helio control {mean_f1_helio:.4f})")


def main():
    print("test_synthetic_v27:")
    test_kepler_halley_accuracy()
    test_kepler_state6_velocity_vs_fd()
    test_binary_pair_conservation_and_hierarchy()
    test_world_diagnosis_all_codes()
    test_real_solar_system_6d_bridge()
    test_gate_g2_planetocentric_moon_parallax()
    print("PASS: all test_synthetic_v27 checks passed")


if __name__ == "__main__":
    main()
