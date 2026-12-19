"""Synthetic ephemeris -- imaginary and hierarchical celestial systems.

Mirror of the TS module (packages/caelus/src/synthetic.ts), the reference the
synthetic goldens pin.

Five additive body modes:
  - placement: a fixed longitude on a very distant sphere (parity with
    compile_form; direction fixed and parallax-free from any vantage).
  - periodic: a circular, coplanar orbit (e=0, i=0) whose radius defaults to
    Kepler's third law in system units (a = periodDays^(2/3)) or an explicit
    a / aKm, with optional parentId and referencePlane.
  - kepler: constant Keplerian elements solved via deterministic cubic Halley
    iteration (a in AU or aKm in km, optional periodDays derived from parent
    GM, optional parentId and referencePlane "system" | "parent_equator").
  - barycenter: virtual reference node (static at parent origin or orbiting
    parent via optional Kepler elements).
  - binary_pair: closed-form two-body binary around a virtual barycenter node
    (id) yielding primary (primary.id) and secondary (secondary.id) inertial 6D
    states with exact barycenter conservation.

Determinism is non-negotiable: every function here is pure in (system, t).
Python >= 3.9 stdlib only.
"""
import math

from .core import ARCSEC, DEG, J2000, KeplerOrbit

TWO_PI = 2.0 * math.pi
AU_KM = 149_597_870.7
LIGHT_SPEED_AU_PER_DAY = 173.14463267424034  # 299792.458 * 86400 / AU_KM
SECONDS_PER_DAY = 86400.0

# IAU 2015 / DE441 nominal GM constants (km^3 / s^2) for built-in Solar System
# bodies so hierarchical moons attached to real parents can derive periods and
# run Roche / Hill / Kepler-3rd-law diagnostics automatically.
STANDARD_GM_KM3_S2 = {
    "sun": 132_712_440_041.27942,
    "mercury": 22_031.868551,
    "venus": 324_858.592000,
    "earth": 398_600.435507,
    "moon": 4_902.800118,
    "mars": 42_828.375816,
    "jupiter": 126_712_764.100000,
    "saturn": 37_940_584.841800,
    "uranus": 5_794_556.400000,
    "neptune": 6_836_527.100580,
    "pluto": 975.500000,
}

# Equatorial radii (km) for built-in Solar System bodies.
STANDARD_RADIUS_KM = {
    "sun": 696_000.0,
    "mercury": 2_439.7,
    "venus": 6_051.8,
    "earth": 6_378.137,
    "moon": 1_737.4,
    "mars": 3_396.19,
    "jupiter": 71_492.0,
    "saturn": 60_268.0,
    "uranus": 25_559.0,
    "neptune": 24_764.0,
    "pluto": 1_188.3,
}

# Approximate semi-major axis (AU) and eccentricity around Sun for Hill-sphere
# diagnostics when a synthetic moon attaches directly to a real planet.
_STANDARD_SOLAR_ORBIT = {
    "mercury": (0.387099, 0.20563),
    "venus": (0.723332, 0.00677),
    "earth": (1.000000, 0.01671),
    "mars": (1.523679, 0.09340),
    "jupiter": (5.204400, 0.04890),
    "saturn": (9.582600, 0.05650),
    "uranus": (19.218400, 0.04638),
    "neptune": (30.110387, 0.00946),
    "pluto": (39.482000, 0.24880),
}

# Default J2000 ecliptic spin orientations for built-in real planets when a
# synthetic moon specifies referencePlane="parent_equator".
_STANDARD_SPIN_ORIENTATION = {
    "earth": {"obliquityDeg": 23.43929111, "equinoxLonDeg": 0.0},
    "mars": {"obliquityDeg": 26.718, "equinoxLonDeg": 262.908},
}

SOLAR_SYSTEM_BODIES = frozenset(STANDARD_GM_KM3_S2.keys())
ZERO_STATE6 = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)


def _num(x):
    """Render a number the way JS template literals do (5 not 5.0)."""
    if isinstance(x, float) and x.is_integer():
        return int(x)
    return x


def _is_finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


# ------------------------------------------------------------------ 6D math
def _wrap_pi(angle_rad):
    return (angle_rad + math.pi) % TWO_PI - math.pi


def solve_kepler_halley(mean_anomaly_rad, e):
    """Deterministic cubic Halley solver for E - e*sin(E) = M.
    Wraps M into [-pi, pi) and converges to <= 1e-15 residual for all e in [0, 1)."""
    if not (_is_finite(e) and 0.0 <= e < 1.0):
        raise ValueError(f"eccentricity out of elliptic bounds [0, 1): {e}")
    m = _wrap_pi(mean_anomaly_rad)
    if e == 0.0:
        return m
    s = 1.0 if math.sin(m) >= 0.0 else -1.0
    ecc = m + 0.85 * e * s
    for _ in range(7):
        sin_e = math.sin(ecc)
        cos_e = math.cos(ecc)
        f = ecc - e * sin_e - m
        if abs(f) <= 1e-15:
            break
        fp = 1.0 - e * cos_e
        fpp = e * sin_e
        denom = 2.0 * fp * fp - f * fpp
        delta = (2.0 * f * fp) / denom
        ecc -= delta
        if abs(delta) <= 1e-15:
            break
    return ecc


def derive_kepler_period_days(a_au, mu_km3_s2):
    """Two-body Keplerian orbital period in days from a (AU) and mu = G(M1+M2) (km^3/s^2)."""
    a_km = a_au * AU_KM
    return (TWO_PI / SECONDS_PER_DAY) * math.sqrt((a_km * a_km * a_km) / mu_km3_s2)


def kepler_relative_state6(
    a_au, e, i_deg, node_deg, peri_deg, m0_deg, period_days, epoch_jd, jd,
):
    """Closed-form parent-relative 6D state (x, y, z, vx, vy, vz) in AU and AU/day."""
    n = TWO_PI / period_days
    m = (m0_deg * DEG) + n * (jd - epoch_jd)
    ecc = solve_kepler_halley(m, e)

    cos_e = math.cos(ecc)
    sin_e = math.sin(ecc)
    root_1me2 = math.sqrt(1.0 - e * e)
    b = a_au * root_1me2
    denom = 1.0 - e * cos_e

    xp = a_au * (cos_e - e)
    yp = b * sin_e
    vxp = -(n * a_au * sin_e) / denom
    vyp = (n * b * cos_e) / denom

    om = node_deg * DEG
    w = peri_deg * DEG
    inc = i_deg * DEG

    cos_om, sin_om = math.cos(om), math.sin(om)
    cos_w, sin_w = math.cos(w), math.sin(w)
    cos_i, sin_i = math.cos(inc), math.sin(inc)

    px = cos_om * cos_w - sin_om * sin_w * cos_i
    py = sin_om * cos_w + cos_om * sin_w * cos_i
    pz = sin_w * sin_i

    qx = -cos_om * sin_w - sin_om * cos_w * cos_i
    qy = -sin_om * sin_w + cos_om * cos_w * cos_i
    qz = cos_w * sin_i

    return (
        px * xp + qx * yp,
        py * xp + qy * yp,
        pz * xp + qz * yp,
        px * vxp + qx * vyp,
        py * vxp + qy * vyp,
        pz * vxp + qz * vyp,
    )


def binary_pair_states6(
    bary_state, a_au, e, i_deg, node_deg, peri_deg, m0_deg, period_days,
    epoch_jd, secondary_mass_fraction, jd,
):
    """Inertial 6D states (primary, secondary) around bary_state.
    Conserves (1 - q) * S_A + q * S_B == bary_state identically."""
    q = secondary_mass_fraction
    if not (_is_finite(q) and 0.0 < q < 1.0):
        raise ValueError(f"secondaryMassFraction must be in (0, 1): {q}")
    rel = kepler_relative_state6(
        a_au, e, i_deg, node_deg, peri_deg, m0_deg, period_days, epoch_jd, jd,
    )
    one_m_q = 1.0 - q
    p = (
        bary_state[0] - q * rel[0],
        bary_state[1] - q * rel[1],
        bary_state[2] - q * rel[2],
        bary_state[3] - q * rel[3],
        bary_state[4] - q * rel[4],
        bary_state[5] - q * rel[5],
    )
    s = (
        bary_state[0] + one_m_q * rel[0],
        bary_state[1] + one_m_q * rel[1],
        bary_state[2] + one_m_q * rel[2],
        bary_state[3] + one_m_q * rel[3],
        bary_state[4] + one_m_q * rel[4],
        bary_state[5] + one_m_q * rel[5],
    )
    return p, s


def rotate_equatorial_to_system(v, obliquity_deg, equinox_lon_deg=0.0):
    """Explicit equatorial-to-system rotation (docs/v0.27-world-frame-spec.md 3.3):
    maps North Spin Pole (0, 0, 1)_eq -> (0, +sin(eps), +cos(eps))_sys at lam0=0."""
    eps = obliquity_deg * DEG
    lam0 = equinox_lon_deg * DEG
    ce, se = math.cos(eps), math.sin(eps)
    cl, sl = math.cos(lam0), math.sin(lam0)
    x1 = v[0]
    y1 = v[1] * ce + v[2] * se
    z1 = -v[1] * se + v[2] * ce
    return (x1 * cl - y1 * sl, x1 * sl + y1 * cl, z1)


def rotate_state6_equatorial_to_system(
    rel_state6, obliquity_deg, equinox_lon_deg=0.0,
    precession_arcsec_per_yr=0.0, epoch_jd=J2000, t=J2000,
):
    """Rotate a parent-relative 6D state from the parent's equatorial plane
    into system inertial coordinates, including dR/dt * r for spin precession."""
    lam_dot_rad_day = (precession_arcsec_per_yr * ARCSEC) / 365.25
    lam_deg = equinox_lon_deg + (precession_arcsec_per_yr / 3600.0) * ((t - epoch_jd) / 365.25)
    r_rot = rotate_equatorial_to_system(rel_state6[:3], obliquity_deg, lam_deg)
    v_rot = rotate_equatorial_to_system(rel_state6[3:], obliquity_deg, lam_deg)
    # d/dt R_z(lam(t)) * r = (0, 0, lam_dot) x r_rot = (-lam_dot * ry, +lam_dot * rx, 0)
    return (
        r_rot[0],
        r_rot[1],
        r_rot[2],
        v_rot[0] - lam_dot_rad_day * r_rot[1],
        v_rot[1] + lam_dot_rad_day * r_rot[0],
        v_rot[2],
    )


# ------------------------------------------------------------ system helpers
def _collect_node_registry(sys):
    """Map every defined body id -> (defining_node, role) where role is
    'node' | 'binary_primary' | 'binary_secondary', plus ordered id list and
    duplicate ids."""
    reg = {}
    ordered_ids = []
    duplicates = []
    for b in sys["bodies"]:
        bid = b["id"]
        if bid in reg:
            duplicates.append(bid)
        else:
            reg[bid] = (b, "node")
            ordered_ids.append(bid)
        if b["mode"] == "binary_pair":
            for role, key in (("binary_primary", "primary"), ("binary_secondary", "secondary")):
                sub = b.get(key)
                if sub and "id" in sub:
                    sid = sub["id"]
                    if sid in reg:
                        duplicates.append(sid)
                    else:
                        reg[sid] = (b, role)
                        ordered_ids.append(sid)
    return reg, ordered_ids, duplicates


def _resolve_gm_km3_s2(body_id, reg):
    entry = reg.get(body_id)
    if entry is not None:
        node, role = entry
        if role == "binary_primary":
            phys = node.get("primary", {}).get("physical") or {}
            return phys.get("gmKm3S2")
        if role == "binary_secondary":
            phys = node.get("secondary", {}).get("physical") or {}
            return phys.get("gmKm3S2")
        if node["mode"] == "binary_pair":
            p_gm = (node.get("primary", {}).get("physical") or {}).get("gmKm3S2")
            s_gm = (node.get("secondary", {}).get("physical") or {}).get("gmKm3S2")
            if _is_finite(p_gm) and _is_finite(s_gm):
                return p_gm + s_gm
            return None
        phys = node.get("physical") or {}
        return phys.get("gmKm3S2")
    return STANDARD_GM_KM3_S2.get(body_id)


def _resolve_radius_km(body_id, reg):
    entry = reg.get(body_id)
    if entry is not None:
        node, role = entry
        if role == "binary_primary":
            return (node.get("primary", {}).get("physical") or {}).get("radiusKm")
        if role == "binary_secondary":
            return (node.get("secondary", {}).get("physical") or {}).get("radiusKm")
        if node["mode"] in ("barycenter", "binary_pair"):
            return None
        return (node.get("physical") or {}).get("radiusKm")
    return STANDARD_RADIUS_KM.get(body_id)


def _resolve_spin_orientation(body_id, reg):
    entry = reg.get(body_id)
    if entry is not None:
        node, role = entry
        if role == "binary_primary":
            return node.get("primary", {}).get("spinOrientation")
        if role == "binary_secondary":
            return node.get("secondary", {}).get("spinOrientation")
        return node.get("spinOrientation")
    return _STANDARD_SPIN_ORIENTATION.get(body_id)


def _is_virtual_node(body_id, reg):
    entry = reg.get(body_id)
    if entry is None:
        return False
    node, role = entry
    return role == "node" and node["mode"] in ("barycenter", "binary_pair")


def _extract_a_au(spec):
    """Resolve semi-major axis in AU from `a` (AU) or `aKm` (km).
    Returns (a_au, error_kind) where error_kind is None | 'both' | 'neither' | 'nonpositive'."""
    has_a = "a" in spec and spec["a"] is not None
    has_akm = "aKm" in spec and spec["aKm"] is not None
    if has_a and has_akm:
        return None, "both"
    if not has_a and not has_akm:
        return None, "neither"
    val = spec["a"] if has_a else spec["aKm"] / AU_KM
    if not (_is_finite(val) and val > 0.0):
        return None, "nonpositive"
    return float(val), None


def _topo_order(sys, reg):
    """Deterministic Kahn topological sort over sys['bodies'].
    Returns (ordered_nodes, cycle_node_ids)."""
    nodes = sys["bodies"]
    # Map node index -> list of dependent node indices, plus in-degree.
    id_to_idx = {}
    for idx, b in enumerate(nodes):
        if b["id"] not in id_to_idx:
            id_to_idx[b["id"]] = idx
        if b["mode"] == "binary_pair":
            for key in ("primary", "secondary"):
                sub = b.get(key)
                if sub and "id" in sub and sub["id"] not in id_to_idx:
                    id_to_idx[sub["id"]] = idx

    n = len(nodes)
    indeg = [0] * n
    children = [[] for _ in range(n)]
    for idx, b in enumerate(nodes):
        pid = b.get("parentId")
        if pid is not None and pid in id_to_idx:
            pidx = id_to_idx[pid]
            if pidx == idx:
                indeg[idx] += 1  # self-cycle
            else:
                children[pidx].append(idx)
                indeg[idx] += 1

    queue = [i for i in range(n) if indeg[i] == 0]
    order = []
    q_head = 0
    while q_head < len(queue):
        cur = queue[q_head]
        q_head += 1
        order.append(nodes[cur])
        for ch in children[cur]:
            indeg[ch] -= 1
            if indeg[ch] == 0:
                queue.append(ch)

    cycle_ids = [nodes[i]["id"] for i in range(n) if indeg[i] > 0]
    return order, cycle_ids


def _uses_v27_features(sys):
    """True if any body uses hierarchical or v0.27-only fields/modes."""
    for b in sys["bodies"]:
        if b["mode"] in ("barycenter", "binary_pair"):
            return True
        if b.get("parentId") is not None:
            return True
        if b.get("referencePlane") == "parent_equator":
            return True
        if b.get("aKm") is not None:
            return True
        if b["mode"] == "periodic" and b.get("a") is not None:
            return True
        if b["mode"] == "kepler" and b.get("periodDays") is None:
            return True
    return False


# ---------------------------------------------------------------- diagnostics
def diagnose_synthetic_system(
    sys,
    known_external_bodies=None,
    allow_solar_system_parents=True,
    observer_body_id=None,
    emitter_ids=None,
):
    """Structured physical & topological diagnosis (WorldDiagnosis).
    Checks duplicate ids, unknown parents, hierarchy cycles, observer/emitter
    existence, eccentricity, orbit scale, Kepler 3rd-law consistency, surface
    collision, fluid Roche limit, and Hill-sphere escape."""
    issues = []
    reg, _ordered, duplicates = _collect_node_registry(sys)

    external = set(known_external_bodies) if known_external_bodies is not None else set()
    if allow_solar_system_parents:
        external |= SOLAR_SYSTEM_BODIES

    def add(code, severity, target_id, message, residual=None):
        item = {
            "code": code,
            "severity": severity,
            "targetId": target_id,
            "message": message,
        }
        if residual is not None:
            item["residual"] = residual
        issues.append(item)

    for dup in duplicates:
        add("duplicate_body_id", "fatal", dup, f"duplicate body id '{dup}'")

    # Unknown parents & cycle check
    for b in sys["bodies"]:
        bid = b["id"]
        pid = b.get("parentId")
        if pid is not None and pid not in reg and pid not in external:
            add("unknown_parent_id", "fatal", bid,
                f"body '{bid}': parentId '{pid}' is not defined in system or external bodies")
        plane = (b.get("orbit") or {}).get("referencePlane") if b["mode"] == "barycenter" \
            else b.get("referencePlane")
        if plane == "parent_equator" and (pid is None or _resolve_spin_orientation(pid, reg) is None):
            add("missing_parent_spin", "warning", bid,
                f"body '{bid}': referencePlane 'parent_equator' has no effect because "
                f"parent '{pid}' has no spinOrientation (orbit stays in the system plane)")

    _order, cycle_ids = _topo_order(sys, reg)
    for cid in cycle_ids:
        add("cycle_in_hierarchy", "fatal", cid,
            f"body '{cid}' participates in or depends on a parentId cycle")

    # Observer & emitter checks
    obs_id = observer_body_id if observer_body_id is not None else sys.get("observer")
    if obs_id is not None and obs_id not in reg and obs_id not in external:
        add("unknown_observer_body", "fatal", obs_id,
            f"observer '{obs_id}' is not a body in the system")

    if emitter_ids is not None:
        for eid in emitter_ids:
            if eid not in reg and eid not in external:
                add("unknown_emitter_body", "fatal", eid,
                    f"emitter '{eid}' is not defined in system or external bodies")

    # Per-body orbital & physical checks
    for b in sys["bodies"]:
        bid = b["id"]
        mode = b["mode"]
        pid = b.get("parentId")

        if mode == "periodic":
            p = b.get("periodDays")
            if not (_is_finite(p) and p > 0.0):
                add("invalid_orbit_scale", "fatal", bid,
                    f"body '{bid}': periodDays must be > 0 (got {_num(p)})")
            if "a" in b or "aKm" in b:
                _a_au, a_err = _extract_a_au(b)
                if a_err is not None:
                    add("invalid_orbit_scale", "fatal", bid,
                        f"body '{bid}': invalid orbital scale ({a_err})")
            continue

        if mode == "placement":
            continue

        if mode == "barycenter":
            orb = b.get("orbit")
            if orb is not None:
                _check_kepler_spec(bid, orb, pid, b.get("physical"), reg, add, is_binary=False)
            continue

        if mode == "binary_pair":
            q = b.get("secondaryMassFraction")
            if not (_is_finite(q) and 0.0 < q < 1.0):
                add("invalid_orbit_scale", "fatal", bid,
                    f"binary_pair '{bid}': secondaryMassFraction must be in (0, 1) (got {_num(q)})")
            _check_kepler_spec(bid, b, None, None, reg, add, is_binary=True)
            continue

        if mode == "kepler":
            _check_kepler_spec(bid, b, pid, b.get("physical"), reg, add, is_binary=False)

    valid = not any(i["severity"] == "fatal" for i in issues)
    return {"valid": valid, "issues": issues}


def _check_kepler_spec(bid, spec, pid, child_phys, reg, add, is_binary):
    a_au, a_err = _extract_a_au(spec)
    if a_err == "both":
        add("invalid_orbit_scale", "fatal", bid,
            f"body '{bid}': specify either 'a' (AU) or 'aKm' (km), not both")
    elif a_err == "neither":
        add("invalid_orbit_scale", "fatal", bid,
            f"body '{bid}': must specify either 'a' (AU) or 'aKm' (km)")
    elif a_err == "nonpositive":
        raw = spec.get("a") if spec.get("a") is not None else spec.get("aKm")
        add("invalid_orbit_scale", "fatal", bid,
            f"body '{bid}': semi-major axis must be > 0 (got {_num(raw)})")

    e = spec.get("e")
    e_ok = _is_finite(e) and 0.0 <= e < 1.0
    if not e_ok:
        add("invalid_eccentricity", "fatal", bid,
            f"body '{bid}': e must be in [0, 1) (got {_num(e)})")

    # Determine gravitational parameter mu = G*(M_parent + M_child) or G*(M_A + M_B)
    if is_binary:
        p_phys = (spec.get("primary") or {}).get("physical") or {}
        s_phys = (spec.get("secondary") or {}).get("physical") or {}
        gm_a = p_phys.get("gmKm3S2")
        gm_b = s_phys.get("gmKm3S2")
        mu = (gm_a + gm_b) if (_is_finite(gm_a) and _is_finite(gm_b)) else None
        r_a = p_phys.get("radiusKm")
        r_b = s_phys.get("radiusKm")
    else:
        gm_p = _resolve_gm_km3_s2(pid, reg) if pid is not None else None
        gm_c = (child_phys or {}).get("gmKm3S2")
        mu = (gm_p + (gm_c if _is_finite(gm_c) else 0.0)) if _is_finite(gm_p) else None
        r_a = _resolve_radius_km(pid, reg) if (pid is not None and not _is_virtual_node(pid, reg)) else None
        r_b = (child_phys or {}).get("radiusKm")

    period = spec.get("periodDays")
    if period is not None:
        if not (_is_finite(period) and period > 0.0):
            add("invalid_orbit_scale", "fatal", bid,
                f"body '{bid}': periodDays must be > 0 (got {_num(period)})")
        elif a_au is not None and mu is not None and mu > 0.0:
            p_kep = derive_kepler_period_days(a_au, mu)
            rel_diff = abs(period - p_kep) / p_kep
            if rel_diff > 0.02:
                add("kepler_third_law_mismatch", "warning", bid,
                    f"body '{bid}': periodDays {_num(period)} differs from Kepler 3rd law "
                    f"({p_kep:.4f} d) by {rel_diff * 100:.1f}%",
                    residual=rel_diff)
    else:
        if mu is None or not (mu > 0.0):
            add("invalid_orbit_scale", "fatal", bid,
                f"body '{bid}': periodDays omitted and parent GM is unavailable to derive it")

    if a_au is None or not e_ok:
        return

    a_km = a_au * AU_KM
    peri_km = a_km * (1.0 - e)
    apo_km = a_km * (1.0 + e)

    # Surface collision check
    collided = False
    if _is_finite(r_a) and r_a > 0.0:
        min_sep = r_a + (r_b if _is_finite(r_b) and r_b > 0.0 else 0.0)
        if peri_km <= min_sep:
            collided = True
            add("inside_parent_surface", "fatal", bid,
                f"body '{bid}': periapsis {peri_km:.1f} km <= contact radius {min_sep:.1f} km",
                residual=peri_km / min_sep)

    if is_binary or pid is None or _is_virtual_node(pid, reg):
        return

    # Fluid Roche limit warning (satellites around physical parents)
    child_lum = (child_phys or {}).get("luminositySolar", 0.0) or 0.0
    if not collided and child_lum == 0.0 and _is_finite(r_a) and r_a > 0.0:
        gm_p = _resolve_gm_km3_s2(pid, reg)
        gm_c = (child_phys or {}).get("gmKm3S2")
        if _is_finite(gm_p) and _is_finite(gm_c) and gm_c > 0.0 and _is_finite(r_b) and r_b > 0.0:
            d_roche = 2.44 * r_b * ((gm_p / gm_c) ** (1.0 / 3.0))
        else:
            d_roche = 2.44 * r_a
        if peri_km < d_roche:
            add("roche_limit_breach", "warning", bid,
                f"body '{bid}': periapsis {peri_km:.1f} km is inside fluid Roche limit {d_roche:.1f} km",
                residual=peri_km / d_roche)

    # Hill sphere check when parent orbits a grandparent (or Sun for built-in planets)
    gm_p = _resolve_gm_km3_s2(pid, reg)
    if _is_finite(gm_p) and gm_p > 0.0:
        gp_gm = None
        parent_peri_km = None
        parent_entry = reg.get(pid)
        if parent_entry is not None:
            pnode, prole = parent_entry
            if prole == "node" and pnode["mode"] == "kepler":
                p_a_au, p_err = _extract_a_au(pnode)
                p_e = pnode.get("e", 0.0)
                if p_err is None and _is_finite(p_e) and 0.0 <= p_e < 1.0:
                    parent_peri_km = p_a_au * AU_KM * (1.0 - p_e)
                    gpid = pnode.get("parentId")
                    if gpid is not None:
                        gp_gm = _resolve_gm_km3_s2(gpid, reg)
                    else:
                        gp_gm = STANDARD_GM_KM3_S2["sun"]
        elif pid in _STANDARD_SOLAR_ORBIT:
            p_a_au, p_e = _STANDARD_SOLAR_ORBIT[pid]
            parent_peri_km = p_a_au * AU_KM * (1.0 - p_e)
            gp_gm = STANDARD_GM_KM3_S2["sun"]

        if parent_peri_km is not None and _is_finite(gp_gm) and gp_gm > 0.0:
            r_hill = parent_peri_km * ((gm_p / (3.0 * gp_gm)) ** (1.0 / 3.0))
            if apo_km > r_hill:
                add("hill_sphere_escape", "warning", bid,
                    f"body '{bid}': apoapsis {apo_km:.1f} km exceeds parent Hill radius {r_hill:.1f} km",
                    residual=apo_km / r_hill)


def validate_synthetic_system(sys):
    """Diagnose an authored system (backwards-compatible v0.26 signature and
    exact messages for legacy cases, extended for v0.27 hierarchical nodes)."""
    problems = []
    seen = set()
    reg, _ordered, _dups = _collect_node_registry(sys)

    for b in sys["bodies"]:
        bid = b["id"]
        if bid in seen:
            problems.append(f"duplicate body id '{bid}'")
        seen.add(bid)
        mode = b["mode"]

        if mode == "periodic" and not b["periodDays"] > 0:
            problems.append(
                f"body '{bid}': periodDays must be > 0 (got {_num(b['periodDays'])})")
        elif mode == "kepler":
            period = b.get("periodDays")
            if period is not None:
                if not period > 0:
                    problems.append(
                        f"body '{bid}': periodDays must be > 0 (got {_num(period)})")
            else:
                pid = b.get("parentId")
                gm_p = _resolve_gm_km3_s2(pid, reg) if pid is not None else None
                if not (_is_finite(gm_p) and gm_p > 0):
                    problems.append(
                        f"body '{bid}': periodDays omitted and parent GM is unavailable")
            a_au, a_err = _extract_a_au(b)
            if a_err == "nonpositive" and "a" in b and b["a"] is not None:
                problems.append(f"body '{bid}': a must be > 0 (got {_num(b['a'])})")
            elif a_err is not None:
                problems.append(f"body '{bid}': invalid orbital scale ({a_err})")
            if not (b["e"] >= 0 and b["e"] < 1):
                problems.append(f"body '{bid}': e must be in [0, 1) (got {_num(b['e'])})")
        elif mode == "binary_pair":
            for key in ("primary", "secondary"):
                sub = b.get(key)
                if sub and "id" in sub:
                    sid = sub["id"]
                    if sid in seen:
                        problems.append(f"duplicate body id '{sid}'")
                    seen.add(sid)
            q = b.get("secondaryMassFraction")
            if not (_is_finite(q) and 0.0 < q < 1.0):
                problems.append(
                    f"body '{bid}': secondaryMassFraction must be in (0, 1) (got {_num(q)})")
            a_au, a_err = _extract_a_au(b)
            if a_err is not None:
                problems.append(f"body '{bid}': invalid orbital scale ({a_err})")
            if not (b["e"] >= 0 and b["e"] < 1):
                problems.append(f"body '{bid}': e must be in [0, 1) (got {_num(b['e'])})")

    # Check hierarchy parents and cycles
    for b in sys["bodies"]:
        pid = b.get("parentId")
        if pid is not None and pid not in seen and pid not in SOLAR_SYSTEM_BODIES:
            problems.append(f"body '{b['id']}': unknown parentId '{pid}'")
    _order, cycle_ids = _topo_order(sys, reg)
    for cid in cycle_ids:
        problems.append(f"body '{cid}': cycle in parentId hierarchy")

    observer = sys.get("observer")
    if observer is not None and observer not in seen:
        problems.append(f"observer '{observer}' is not a body in the system")
    return {"impossible": len(problems) > 0, "problems": problems}


# --------------------------------------------------------------- DAG evaluator
def _resolve_node_period(spec, pid, child_phys, reg, is_binary):
    period = spec.get("periodDays")
    if period is not None:
        return float(period)
    a_au, a_err = _extract_a_au(spec)
    if a_err is not None:
        raise ValueError(f"cannot derive periodDays without valid a/aKm ({a_err})")
    if is_binary:
        gm_a = ((spec.get("primary") or {}).get("physical") or {}).get("gmKm3S2")
        gm_b = ((spec.get("secondary") or {}).get("physical") or {}).get("gmKm3S2")
        if not (_is_finite(gm_a) and _is_finite(gm_b)):
            raise ValueError("cannot derive binary_pair periodDays without primary and secondary GM")
        mu = gm_a + gm_b
    else:
        gm_p = _resolve_gm_km3_s2(pid, reg) if pid is not None else None
        if not (_is_finite(gm_p) and gm_p > 0.0):
            raise ValueError(f"cannot derive periodDays without parent GM for parentId={pid!r}")
        gm_c = (child_phys or {}).get("gmKm3S2")
        mu = gm_p + (gm_c if _is_finite(gm_c) else 0.0)
    return derive_kepler_period_days(a_au, mu)


def _apply_parent_plane(rel_state6, node, reg, t_days):
    if node.get("referencePlane") != "parent_equator":
        return rel_state6
    pid = node.get("parentId")
    if pid is None:
        return rel_state6
    spin = _resolve_spin_orientation(pid, reg)
    if spin is None:
        return rel_state6
    return rotate_state6_equatorial_to_system(
        rel_state6,
        spin.get("obliquityDeg", 0.0),
        spin.get("equinoxLonDeg", 0.0),
        spin.get("precessionArcsecPerYr", 0.0),
        spin.get("epochJd", J2000),
        t_days,
    )


def _add_state6(a, b):
    return (
        a[0] + b[0], a[1] + b[1], a[2] + b[2],
        a[3] + b[3], a[4] + b[4], a[5] + b[5],
    )


def evaluate_synthetic_system6(sys, t_days, external_state_fn=None, origin_id=None):
    """Evaluate every node in a (possibly hierarchical) SyntheticSystem to its
    6D inertial state (x, y, z, vx, vy, vz) in system ecliptic J2000 (AU, AU/day).

    When a node references a parentId outside sys['bodies'] (e.g. 'earth' or
    'mars'), `external_state_fn(parent_id, t_days)` supplies the parent's 6D
    inertial state.

    When `origin_id` is given, that node (or external parent) is pinned to
    ZERO_STATE6 while preserving the full node registry (spin orientations and
    masses), so descendants of `origin_id` evaluate directly relative to it
    without heliocentric floating-point cancellation.
    """
    reg, _ordered, _dups = _collect_node_registry(sys)
    order, cycle_ids = _topo_order(sys, reg)
    if cycle_ids:
        raise ValueError(f"cycle in SyntheticSystem hierarchy involving {cycle_ids}")

    states = {}

    def parent_state(pid):
        if pid is None:
            return ZERO_STATE6
        if origin_id is not None and pid == origin_id:
            return ZERO_STATE6
        if pid in states:
            return states[pid]
        if external_state_fn is not None:
            ext = external_state_fn(pid, t_days)
            if ext is not None:
                return ext
        raise ValueError(f"unknown parentId {pid!r}")

    for b in order:
        bid = b["id"]
        mode = b["mode"]
        if origin_id is not None and bid == origin_id and mode != "binary_pair":
            states[bid] = ZERO_STATE6
            continue
        pid = b.get("parentId")
        p_state = parent_state(pid)

        if mode == "placement":
            R = 1e9
            lam = b["lonDeg"] * DEG
            states[bid] = (R * math.cos(lam), R * math.sin(lam), 0.0, 0.0, 0.0, 0.0)
            continue

        if mode == "barycenter":
            orb = b.get("orbit")
            if orb is None:
                states[bid] = p_state
            else:
                a_au, a_err = _extract_a_au(orb)
                if a_err is not None:
                    raise ValueError(f"barycenter '{bid}': invalid orbit scale ({a_err})")
                period = _resolve_node_period(orb, pid, b.get("physical"), reg, is_binary=False)
                rel = kepler_relative_state6(
                    a_au, orb["e"], orb["i"], orb["node"], orb["peri"], orb["M0"],
                    period, orb.get("epoch", 0.0), t_days,
                )
                rel = _apply_parent_plane(rel, orb if "referencePlane" in orb else b, reg, t_days)
                states[bid] = _add_state6(p_state, rel)
            continue

        if mode == "periodic":
            period = float(b["periodDays"])
            if "a" in b or "aKm" in b:
                a_au, a_err = _extract_a_au(b)
                if a_err is not None:
                    raise ValueError(f"periodic '{bid}': invalid orbit scale ({a_err})")
            else:
                a_au = (period * period) ** (1.0 / 3.0)
            rel = kepler_relative_state6(
                a_au, 0.0, 0.0, 0.0, 0.0, b["phaseDeg"],
                period, b.get("epoch", 0.0), t_days,
            )
            rel = _apply_parent_plane(rel, b, reg, t_days)
            states[bid] = _add_state6(p_state, rel)
            continue

        if mode == "kepler":
            a_au, a_err = _extract_a_au(b)
            if a_err is not None:
                raise ValueError(f"kepler '{bid}': invalid orbit scale ({a_err})")
            period = _resolve_node_period(b, pid, b.get("physical"), reg, is_binary=False)
            rel = kepler_relative_state6(
                a_au, b["e"], b["i"], b["node"], b["peri"], b["M0"],
                period, b.get("epoch", 0.0), t_days,
            )
            rel = _apply_parent_plane(rel, b, reg, t_days)
            states[bid] = _add_state6(p_state, rel)
            continue

        if mode == "binary_pair":
            a_au, a_err = _extract_a_au(b)
            if a_err is not None:
                raise ValueError(f"binary_pair '{bid}': invalid orbit scale ({a_err})")
            period = _resolve_node_period(b, pid, None, reg, is_binary=True)
            rel = kepler_relative_state6(
                a_au, b["e"], b["i"], b["node"], b["peri"], b["M0"],
                period, b.get("epoch", 0.0), t_days,
            )
            rel = _apply_parent_plane(rel, b, reg, t_days)
            q = b["secondaryMassFraction"]
            if not (_is_finite(q) and 0.0 < q < 1.0):
                raise ValueError(f"binary_pair '{bid}': secondaryMassFraction must be in (0, 1)")
            one_m_q = 1.0 - q
            prim_id = b["primary"]["id"]
            sec_id = b["secondary"]["id"]
            if origin_id is not None and bid == origin_id:
                p_state = ZERO_STATE6
            if origin_id is not None and prim_id == origin_id:
                states[prim_id] = ZERO_STATE6
                states[bid] = (
                    q * rel[0], q * rel[1], q * rel[2],
                    q * rel[3], q * rel[4], q * rel[5],
                )
                states[sec_id] = rel
            elif origin_id is not None and sec_id == origin_id:
                states[sec_id] = ZERO_STATE6
                states[bid] = (
                    -one_m_q * rel[0], -one_m_q * rel[1], -one_m_q * rel[2],
                    -one_m_q * rel[3], -one_m_q * rel[4], -one_m_q * rel[5],
                )
                states[prim_id] = (
                    -rel[0], -rel[1], -rel[2], -rel[3], -rel[4], -rel[5],
                )
            else:
                states[bid] = p_state
                states[prim_id] = (
                    p_state[0] - q * rel[0], p_state[1] - q * rel[1], p_state[2] - q * rel[2],
                    p_state[3] - q * rel[3], p_state[4] - q * rel[4], p_state[5] - q * rel[5],
                )
                states[sec_id] = (
                    p_state[0] + one_m_q * rel[0], p_state[1] + one_m_q * rel[1],
                    p_state[2] + one_m_q * rel[2], p_state[3] + one_m_q * rel[3],
                    p_state[4] + one_m_q * rel[4], p_state[5] + one_m_q * rel[5],
                )
            continue

        raise ValueError(f"unknown synthetic body mode {mode!r}")

    return states


# -------------------------------------------------------------------- sources
class _Placement:
    def __init__(self, lon_deg):
        R = 1e9
        lam = lon_deg * DEG
        self._v = (R * math.cos(lam), R * math.sin(lam), 0.0)

    def xyz(self, _t):
        return self._v

    def xyz_vel(self, _t):
        return self._v, (0.0, 0.0, 0.0)


class _HierarchicalBodySource:
    """XyzSource + xyz_vel wrapper backed by evaluate_synthetic_system6."""

    def __init__(self, sys, body_id, external_state_fn=None):
        self._sys = sys
        self._id = body_id
        self._ext = external_state_fn

    def xyz(self, t):
        s = evaluate_synthetic_system6(self._sys, t, self._ext)[self._id]
        return (s[0], s[1], s[2])

    def xyz_vel(self, t):
        s = evaluate_synthetic_system6(self._sys, t, self._ext)[self._id]
        return (s[0], s[1], s[2]), (s[3], s[4], s[5])


def body_source(body):
    """Heliocentric xyz source for one standalone flat authored body."""
    if body["mode"] == "placement":
        return _Placement(body["lonDeg"])
    if body["mode"] == "periodic":
        period = body["periodDays"]
        els = {
            "a": (period * period) ** (1.0 / 3.0),
            "e": 0.0, "i": 0.0, "node": 0.0, "peri": 0.0,
            "M0": body["phaseDeg"] * DEG,
            "n": TWO_PI / period if period else float("nan"),
        }
        return KeplerOrbit(els, body.get("epoch", 0))
    if body["mode"] == "kepler":
        if body.get("a") is not None:
            a_au = body["a"]
        elif body.get("aKm") is not None:
            a_au = body["aKm"] / AU_KM
        else:
            a_au = float("nan")
        period = body.get("periodDays")
        n = TWO_PI / period if period else float("nan")
        els = {
            "a": a_au, "e": body["e"], "i": body["i"] * DEG,
            "node": body["node"] * DEG, "peri": body["peri"] * DEG,
            "M0": body["M0"] * DEG, "n": n,
        }
        return KeplerOrbit(els, body.get("epoch", 0))
    raise ValueError(f"body_source requires a standalone flat body (got mode={body['mode']!r})")


def synthetic_sources(sys, external_state_fn=None):
    """Build {body_id: XyzSource} for every body in a system (flat or hierarchical)."""
    if not _uses_v27_features(sys):
        return {b["id"]: body_source(b) for b in sys["bodies"]}
    _reg, ordered_ids, _dups = _collect_node_registry(sys)
    return {bid: _HierarchicalBodySource(sys, bid, external_state_fn) for bid in ordered_ids}


def register_synthetic_system(engine, sys):
    """Register a system's bodies (flat or hierarchical) on a real Engine.
    When a body has parentId referencing a built-in Solar System body such as
    'earth' or 'mars', its source composes automatically with engine.inertial_state6."""
    ext_fn = getattr(engine, "inertial_state6", None)
    sources = synthetic_sources(sys, external_state_fn=ext_fn)
    ids = list(sources.keys())
    for bid, src in sources.items():
        engine.register_source(bid, src)
    synth_list = getattr(engine, "_synthetic_systems", None)
    if synth_list is not None:
        synth_list.append(sys)
    return ids


def _vec_to_pos(v):
    # sqrt of the dot product, not math.hypot, to match the TS side exactly
    # (JS Math.hypot is not correctly rounded; the golden pins bit-for-bit).
    r = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    return {
        "lonDeg": (math.atan2(v[1], v[0]) / DEG) % 360,
        "latDeg": 0.0 if r == 0 else math.asin(v[2] / r) / DEG,
        "r": r,
    }


def synthetic_positions(sys, t_days, external_state_fn=None):
    """Positions of every body at one instant (mirrors TS syntheticPositions).
    With an observer, other bodies are seen from it (vector difference); the
    observer itself is reported at its heliocentric/system place."""
    if not _uses_v27_features(sys):
        sources = synthetic_sources(sys)
        observer = sys.get("observer")
        obs = sources[observer].xyz(t_days) if observer in sources else None
        out = {}
        for b in sys["bodies"]:
            v = sources[b["id"]].xyz(t_days)
            if obs is not None and observer != b["id"]:
                out[b["id"]] = _vec_to_pos((v[0] - obs[0], v[1] - obs[1], v[2] - obs[2]))
            else:
                out[b["id"]] = _vec_to_pos(v)
        return out

    states = evaluate_synthetic_system6(sys, t_days, external_state_fn)
    observer = sys.get("observer")
    obs = states.get(observer) if observer is not None else None
    out = {}
    for bid, s in states.items():
        if obs is not None and observer != bid:
            out[bid] = _vec_to_pos((s[0] - obs[0], s[1] - obs[1], s[2] - obs[2]))
        else:
            out[bid] = _vec_to_pos(s[:3])
    return out


def synthetic_ephemeris(sys, external_state_fn=None):
    """BodyPositionSource over a system (flat or hierarchical):
    exposes bodies(), longitude(id, t), position(id, t) with a central-
    difference speed (h = 0.05 days) and retrograde flag, plus the
    impossible/problems diagnosis."""
    diag = validate_synthetic_system(sys)
    hierarchical = _uses_v27_features(sys)
    if not hierarchical:
        sources = synthetic_sources(sys)
        ids = [b["id"] for b in sys["bodies"]]
    else:
        _reg, ids, _dups = _collect_node_registry(sys)
        sources = None
    observer = sys.get("observer")

    def apparent(body_id, t):
        if not hierarchical:
            v = sources[body_id].xyz(t)
            if observer is not None and observer != body_id:
                o = sources[observer].xyz(t)
                return _vec_to_pos((v[0] - o[0], v[1] - o[1], v[2] - o[2]))
            return _vec_to_pos(v)
        states = evaluate_synthetic_system6(sys, t, external_state_fn)
        s = states[body_id]
        if observer is not None and observer != body_id and observer in states:
            o = states[observer]
            return _vec_to_pos((s[0] - o[0], s[1] - o[1], s[2] - o[2]))
        return _vec_to_pos(s[:3])

    def position(body_id, t):
        p = apparent(body_id, t)
        h = 0.05  # days; central difference, matching Engine.position
        l0 = apparent(body_id, t - h)["lonDeg"]
        l1 = apparent(body_id, t + h)["lonDeg"]
        speed = ((l1 - l0 + 540) % 360 - 180) / (2 * h)
        return {**p, "speed": speed, "retrograde": speed < 0}

    return {
        "impossible": diag["impossible"],
        "problems": diag["problems"],
        "bodies": lambda: list(ids),
        "longitude": lambda body_id, t: apparent(body_id, t)["lonDeg"],
        "position": position,
    }
