"""astroengine.tide -- time-resolved Newtonian quadrupole equilibrium tides.

Computes instantaneous summed equilibrium tidal potential and height across
gravitating suns, moons, or custom bodies at any surface site on `engine.world`
(Earth or synthetic WorldFrame), and detects refined local high/low tide
extrema via bracketed Brent minimization.

Gravity does not refract: zenith angles are computed geometrically from the
observer's outward surface normal and center-to-center body vectors in the
ecliptic J2000 inertial frame.

Mirror of packages/caelus/src/tide.ts. Python >= 3.9 stdlib only.
"""
import math

from .climate import EARTH_MOON_TIDE_S2
from .core import DEG, ecl_date_to_ecl_j2000, jd_tt, nutation, true_obliquity
from .houses import gast
from .synthetic import AU_KM
from .world import (
    EARTH_WORLD_FRAME,
    is_earth_builtin_world,
    resolve_body_gm_km3_s2,
    resolve_body_period_days,
    world_rotation_period_days,
    world_surface_frame_ecl,
    world_synodic_day_days,
    world_time_to_jde,
)

_TWO_PI = 2.0 * math.pi
_CGOLD = 0.3819660112501051  # (3 - sqrt(5)) / 2


def _clamp1(x):
    if x > 1.0:
        return 1.0
    if x < -1.0:
        return -1.0
    return x


def _resolve_tide_bodies(engine, bodies=None):
    """Return deduplicated list of (body_id, gm_km3_s2) for gravitating bodies
    excluding observerBodyId."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    obs_body = w["observerBodyId"]
    if bodies is None:
        emitters = w.get("emitters") or {}
        raw = list(emitters.get("suns") or ()) + list(emitters.get("moons") or ())
    else:
        raw = list(bodies)
    out = []
    seen = set()
    for bid in raw:
        if bid == obs_body or bid in seen:
            continue
        gm = resolve_body_gm_km3_s2(engine, bid)
        if gm is not None and gm > 0.0:
            seen.add(bid)
            out.append((bid, gm))
    return out


def _observer_height_scale_m(engine):
    """Conversion factor from relative tide (Moon-at-Earth units) to meters of
    equilibrium water height, or None if observer GM / radius is unknown.

    h_eq = (R_eq^4 / GM_obs) * (GM_j / d^3) * P2(cos z) * 1000 m/km
         = relative * (1000 * (R_eq^4 / GM_obs) * EARTH_MOON_TIDE_S2)
    """
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    obs_body = w["observerBodyId"]
    gm_obs = resolve_body_gm_km3_s2(engine, obs_body)
    if gm_obs is None or not (gm_obs > 0.0):
        return None
    r_eq_km = float((w.get("ellipsoid") or {}).get("equatorialRadiusKm", 0.0))
    if not (math.isfinite(r_eq_km) and r_eq_km > 0.0):
        return None
    r2 = r_eq_km * r_eq_km
    r4 = r2 * r2
    return 1000.0 * (r4 / gm_obs) * EARTH_MOON_TIDE_S2


def _surface_normal_ecl_j2000(engine, t, lat_deg, lon_east_deg, elevation_m=0.0):
    """Return (jde, unit_up_ecl_j2000) for the observer's outward surface normal."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    if is_earth_builtin_world(w):
        jde = jd_tt(t)
        lst = (gast(t) + lon_east_deg * DEG) % _TWO_PI
        phi = lat_deg * DEG
        c_phi = math.cos(phi)
        ux = c_phi * math.cos(lst)
        uy = c_phi * math.sin(lst)
        uz = math.sin(phi)
        eps = true_obliquity(jde)
        ce, se = math.cos(eps), math.sin(eps)
        ex = ux
        ey = uy * ce + uz * se
        ez = -uy * se + uz * ce
        dpsi, _ = nutation(jde)
        cd, sd = math.cos(dpsi), math.sin(dpsi)
        mx = ex * cd + ey * sd
        my = -ex * sd + ey * cd
        mz = ez
        up = ecl_date_to_ecl_j2000((mx, my, mz), jde)
    else:
        jde = world_time_to_jde(w, t)
        sys_bound = getattr(engine, "_world_system", None)
        frame = world_surface_frame_ecl(
            w, jde, lat_deg, lon_east_deg, elevation_m, system=sys_bound,
        )
        up = frame["up_ecl"]

    norm = math.sqrt(up[0] * up[0] + up[1] * up[1] + up[2] * up[2])
    if norm > 0.0:
        return jde, (up[0] / norm, up[1] / norm, up[2] / norm)
    return jde, up


def _validate_site(lat_deg, lon_east_deg, elevation_m):
    if not (math.isfinite(lat_deg) and -90.0 <= lat_deg <= 90.0):
        raise ValueError(f"tide: lat_deg must be finite in [-90, 90], got {lat_deg!r}")
    if not math.isfinite(lon_east_deg):
        raise ValueError(f"tide: lon_east_deg must be finite, got {lon_east_deg!r}")
    if not math.isfinite(elevation_m):
        raise ValueError(f"tide: elevation_m must be finite, got {elevation_m!r}")


def _eval_tide_total_relative(engine, t, lat_deg, lon_east_deg, elevation_m, active):
    """Fast scalar evaluation of summed relative tidal potential for Brent refinement."""
    if not active:
        return 0.0
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    obs_body = w["observerBodyId"]
    jde, up = _surface_normal_ecl_j2000(engine, t, lat_deg, lon_east_deg, elevation_m)
    so = engine.inertial_state6(obs_body, jde)
    total = 0.0
    for bid, gm in active:
        sb = engine.inertial_state6(bid, jde)
        dx = sb[0] - so[0]
        dy = sb[1] - so[1]
        dz = sb[2] - so[2]
        d_au = math.sqrt(dx * dx + dy * dy + dz * dz)
        d_km = d_au * AU_KM
        if d_km <= 0.0:
            continue
        cos_z = _clamp1((dx * up[0] + dy * up[1] + dz * up[2]) / d_au)
        p2 = 0.5 * (3.0 * cos_z * cos_z - 1.0)
        total += (gm / (d_km * d_km * d_km) / EARTH_MOON_TIDE_S2) * p2
    return total


def _brent_minimize(f, a, b, x_seed, fx_seed, tol):
    """Bounded Brent 1D minimization on [a, b] starting at interior seed x_seed."""
    lo = a
    hi = b
    x = w = v = x_seed
    fx = fw = fv = fx_seed
    d = 0.0
    e = 0.0

    for _ in range(64):
        xm = 0.5 * (lo + hi)
        tol1 = tol
        tol2 = 2.0 * tol1
        if abs(x - xm) <= tol2 - 0.5 * (hi - lo):
            break
        if abs(e) > tol1:
            r = (x - w) * (fx - fv)
            q = (x - v) * (fx - fw)
            p = (x - v) * q - (x - w) * r
            q = 2.0 * (q - r)
            if q > 0.0:
                p = -p
            q = abs(q)
            etemp = e
            e = d
            if abs(p) >= abs(0.5 * q * etemp) or p <= q * (lo - x) or p >= q * (hi - x):
                e = (lo - x) if x >= xm else (hi - x)
                d = _CGOLD * e
            else:
                d = p / q
                u_try = x + d
                if u_try - lo < tol2 or hi - u_try < tol2:
                    d = tol1 if xm >= x else -tol1
        else:
            e = (lo - x) if x >= xm else (hi - x)
            d = _CGOLD * e

        if abs(d) >= tol1:
            u = x + d
        else:
            u = x + (tol1 if d >= 0.0 else -tol1)
        if not (lo < u < hi):
            u = xm
            if not (lo < u < hi):
                break

        fu = f(u)
        if fu <= fx:
            if u >= x:
                lo = x
            else:
                hi = x
            v, fv = w, fw
            w, fw = x, fx
            x, fx = u, fu
        else:
            if u < x:
                lo = u
            else:
                hi = u
            if fu <= fw or w == x:
                v, fv = w, fw
                w, fw = u, fu
            elif fu <= fv or v == x or v == w:
                v, fv = u, fu

    return x, fx


def equilibrium_tide(engine, t, lat_deg, lon_east_deg, bodies=None, elevation_m=0.0):
    """Instantaneous summed Newtonian quadrupole equilibrium tidal potential
    and height at a surface site on `engine.world`.

    For each gravitating body j != observerBodyId with GM_j > 0:
      relative_j = (GM_j / d_km^3 / EARTH_MOON_TIDE_S2) * 0.5 * (3 * cos^2(z) - 1)
      heightM_j  = (R_eq^4 / GM_obs) * (GM_j / d^3) * 0.5 * (3 * cos^2(z) - 1) * 1000

    Returns `heightM: None` when the observer body's GM is unknown.
    """
    if not math.isfinite(t):
        raise ValueError(f"equilibrium_tide: t must be finite, got {t!r}")
    _validate_site(lat_deg, lon_east_deg, elevation_m)

    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    obs_body = w["observerBodyId"]
    active = _resolve_tide_bodies(engine, bodies)
    height_scale = _observer_height_scale_m(engine)

    jde, up = _surface_normal_ecl_j2000(engine, t, lat_deg, lon_east_deg, elevation_m)
    so = engine.inertial_state6(obs_body, jde) if active else None

    breakdown = []
    total_rel = 0.0
    for bid, gm in active:
        sb = engine.inertial_state6(bid, jde)
        dx = sb[0] - so[0]
        dy = sb[1] - so[1]
        dz = sb[2] - so[2]
        d_au = math.sqrt(dx * dx + dy * dy + dz * dz)
        d_km = d_au * AU_KM
        if d_km <= 0.0:
            continue
        cos_z = _clamp1((dx * up[0] + dy * up[1] + dz * up[2]) / d_au)
        zenith_deg = math.acos(cos_z) / DEG
        p2 = 0.5 * (3.0 * cos_z * cos_z - 1.0)
        rel = (gm / (d_km * d_km * d_km) / EARTH_MOON_TIDE_S2) * p2
        h_m = rel * height_scale if height_scale is not None else None
        breakdown.append({
            "id": bid,
            "relative": rel,
            "heightM": h_m,
            "zenithDeg": zenith_deg,
            "distanceKm": d_km,
        })
        total_rel += rel

    return {
        "worldId": w.get("id"),
        "t": t,
        "lat": lat_deg,
        "lonEast": lon_east_deg,
        "relative": total_rel,
        "heightM": (total_rel * height_scale) if height_scale is not None else None,
        "bodies": breakdown,
    }


def tide_series(
    engine, lat_deg, lon_east_deg, start_t, end_t,
    bodies=None, elevation_m=0.0, step_days=None, samples_per_day=None,
):
    """Sample equilibrium tide over [start_t, end_t] and refine all local high
    and low tide extrema with Brent minimization."""
    if not (math.isfinite(start_t) and math.isfinite(end_t) and end_t >= start_t):
        raise ValueError(
            f"tide_series: start_t and end_t must be finite with end_t >= start_t "
            f"(got {start_t!r}, {end_t!r})"
        )
    _validate_site(lat_deg, lon_east_deg, elevation_m)
    if step_days is not None and not (math.isfinite(step_days) and step_days > 0.0):
        raise ValueError(f"tide_series: step_days must be finite and > 0, got {step_days!r}")
    if samples_per_day is not None and not (math.isfinite(samples_per_day) and samples_per_day > 0.0):
        raise ValueError(
            f"tide_series: samples_per_day must be finite and > 0, got {samples_per_day!r}"
        )

    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    active = _resolve_tide_bodies(engine, bodies)
    active_ids = [bid for bid, _ in active]
    height_scale = _observer_height_scale_m(engine)

    def eval_rel(ti):
        return _eval_tide_total_relative(
            engine, ti, lat_deg, lon_east_deg, elevation_m, active,
        )

    span = end_t - start_t
    if span == 0.0:
        y0 = eval_rel(start_t)
        h0 = y0 * height_scale if height_scale is not None else None
        return {
            "worldId": w.get("id"),
            "lat": lat_deg,
            "lonEast": lon_east_deg,
            "startT": start_t,
            "endT": end_t,
            "bodies": active_ids,
            "samples": [{"t": start_t, "relative": y0, "heightM": h0}],
            "extrema": [],
            "minRelative": y0,
            "maxRelative": y0,
            "rangeRelative": 0.0,
            "rangeM": 0.0 if height_scale is not None else None,
        }

    if step_days is not None:
        step = float(step_days)
    elif samples_per_day is not None:
        solar_day = world_synodic_day_days(engine)
        step = (solar_day if solar_day > 0.0 else 1.0) / float(samples_per_day)
    else:
        p_rot = world_rotation_period_days(w, sys_bound) or 1.0
        max_rate = 1.0 / p_rot
        for bid in active_ids:
            p_orb = resolve_body_period_days(engine, bid)
            if p_orb is not None and p_orb > 0.0:
                rate = 1.0 / p_rot + 1.0 / p_orb
                if rate > max_rate:
                    max_rate = rate
        p_char = 1.0 / max_rate if max_rate > 0.0 else p_rot
        step = max(1e-6, p_char / 48.0)

    n_steps = max(2, int(math.ceil(span / step)))
    ts = []
    ys = []
    samples = []
    for i in range(n_steps + 1):
        ti = end_t if i == n_steps else start_t + (span * i) / n_steps
        yi = eval_rel(ti)
        ts.append(ti)
        ys.append(yi)
        samples.append({
            "t": ti,
            "relative": yi,
            "heightM": (yi * height_scale) if height_scale is not None else None,
        })

    brent_tol = max(1e-8, min(1e-7, (span / n_steps) * 1e-4))
    extrema = []
    i = 1
    while i < n_steps:
        if ys[i] > ys[i - 1] and ys[i] >= ys[i + 1]:
            j = i
            while j + 1 < n_steps and ys[j + 1] == ys[i]:
                j += 1
            if ys[j + 1] < ys[i]:
                a, b = ts[i - 1], ts[j + 1]
                x_seed = 0.5 * (ts[i] + ts[j])
                f_seed = -ys[i] if i == j else -eval_rel(x_seed)
                t_star, neg_val = _brent_minimize(
                    lambda u: -eval_rel(u), a, b, x_seed, f_seed, brent_tol,
                )
                val = -neg_val
                extrema.append({
                    "t": t_star,
                    "kind": "high",
                    "relative": val,
                    "heightM": (val * height_scale) if height_scale is not None else None,
                })
            i = j + 1
            continue

        if ys[i] < ys[i - 1] and ys[i] <= ys[i + 1]:
            j = i
            while j + 1 < n_steps and ys[j + 1] == ys[i]:
                j += 1
            if ys[j + 1] > ys[i]:
                a, b = ts[i - 1], ts[j + 1]
                x_seed = 0.5 * (ts[i] + ts[j])
                f_seed = ys[i] if i == j else eval_rel(x_seed)
                t_star, val = _brent_minimize(
                    eval_rel, a, b, x_seed, f_seed, brent_tol,
                )
                extrema.append({
                    "t": t_star,
                    "kind": "low",
                    "relative": val,
                    "heightM": (val * height_scale) if height_scale is not None else None,
                })
            i = j + 1
            continue

        i += 1

    min_rel = min(ys)
    max_rel = max(ys)
    for ex in extrema:
        if ex["relative"] < min_rel:
            min_rel = ex["relative"]
        if ex["relative"] > max_rel:
            max_rel = ex["relative"]
    range_rel = max_rel - min_rel

    return {
        "worldId": w.get("id"),
        "lat": lat_deg,
        "lonEast": lon_east_deg,
        "startT": start_t,
        "endT": end_t,
        "bodies": active_ids,
        "samples": samples,
        "extrema": extrema,
        "minRelative": min_rel,
        "maxRelative": max_rel,
        "rangeRelative": range_rel,
        "rangeM": (range_rel * height_scale) if height_scale is not None else None,
    }
