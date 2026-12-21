"""astroengine.almanac -- multi-moon, multi-sun world almanac helper.

Builds a clean, deterministic almanac over `[start_t, end_t]` for any
WorldFrame (Earth, Mars, Luna, or arbitrary synthetic multi-sun / multi-moon
worlds): per-day sun rise/set/horizonRegime/daylightFraction, per-day moon
phase snapshots and rise/set events, all (sun, moon) solar eclipse windows
via `when(in_eclipse(...))`, and optional refined equilibrium tide extrema.

Mirror of packages/caelus/src/almanac.ts. Python >= 3.9 stdlib only.
"""
import math

from .climate import disc_overlap_fraction
from .core import DEG
from .query import in_eclipse, when
from .synthetic import AU_KM
from .tide import _brent_minimize, _resolve_tide_bodies, tide_series
from .world import (
    EARTH_WORLD_FRAME,
    resolve_body_radius_km,
    topocentric_world_az_alt,
    world_moon_emitters,
    world_synodic_day_days,
    world_topocentric_separation_deg,
)


def _body_above_horizon_predicate(body_id, lat_deg, lon_east_deg, elevation_m, include_dip):
    """Margin predicate >= 0 while `body_id` is above the local horizon,
    matching `world_sun_emitters` / `world_moon_emitters` (`aboveHorizon`)."""
    def margin(engine, t):
        w = getattr(engine, "world", EARTH_WORLD_FRAME)
        res = topocentric_world_az_alt(
            engine, body_id, t, lat_deg, lon_east_deg,
            elevation_m=elevation_m, include_dip=include_dip,
        )
        if w.get("atmosphere") is None:
            r_km = resolve_body_radius_km(engine, body_id)
            dist = res["distanceAu"]
            sd_deg = (
                math.asin(min(1.0, r_km / (dist * AU_KM))) / DEG
                if (r_km is not None and r_km > 0.0 and dist > 0.0)
                else 0.0
            )
            return res["altitudeTrueDeg"] + sd_deg - res["horizonDipDeg"]
        return res["altitudeApparentDeg"] - res["horizonDipDeg"]

    margin._bodies = {body_id}
    margin._uses_world_spin = True
    margin._uses_world_suns = False
    return margin


def _clip_intervals(intervals, d_start, d_end):
    """Clip sorted disjoint [a, b] intervals to [d_start, d_end]."""
    out = []
    for a, b in intervals:
        if b <= d_start:
            continue
        if a >= d_end:
            break
        lo = a if a > d_start else d_start
        hi = b if b < d_end else d_end
        if hi > lo:
            out.append((lo, hi))
    return out


def _union_length(intervals):
    """Total length of the union of (possibly overlapping) [lo, hi] intervals."""
    if not intervals:
        return 0.0
    ordered = sorted(intervals, key=lambda iv: iv[0])
    cur_lo, cur_hi = ordered[0]
    total = 0.0
    for lo, hi in ordered[1:]:
        if lo <= cur_hi:
            if hi > cur_hi:
                cur_hi = hi
        else:
            total += cur_hi - cur_lo
            cur_lo, cur_hi = lo, hi
    total += cur_hi - cur_lo
    return total


def _pair_eclipse_fraction_and_sep(engine, sun_id, moon_id, r_sun_km, r_occ_km, t, lat_deg, lon_east_deg, elevation_m):
    sep_deg, _alt_sun, dist_sun, dist_occ = world_topocentric_separation_deg(
        engine, sun_id, moon_id, t, lat_deg, lon_east_deg, elevation_m=elevation_m,
    )
    if dist_sun <= 0.0 or dist_occ <= 0.0 or dist_occ >= dist_sun:
        return 0.0, sep_deg
    r_sun_deg = math.asin(min(1.0, r_sun_km / (dist_sun * AU_KM))) / DEG
    r_occ_deg = math.asin(min(1.0, r_occ_km / (dist_occ * AU_KM))) / DEG
    return disc_overlap_fraction(r_sun_deg, r_occ_deg, sep_deg), sep_deg


def _eclipse_peak(engine, sun_id, moon_id, r_sun_km, r_occ_km, e_start, e_end, lat_deg, lon_east_deg, elevation_m):
    """Find (peak_t, max_fraction) inside an eclipse window [e_start, e_end]."""
    n_grid = 16
    span = e_end - e_start
    if span <= 0.0:
        frac, _ = _pair_eclipse_fraction_and_sep(
            engine, sun_id, moon_id, r_sun_km, r_occ_km, e_start, lat_deg, lon_east_deg, elevation_m,
        )
        return e_start, frac

    ts = [e_end if i == n_grid else e_start + (span * i) / n_grid for i in range(n_grid + 1)]
    fracs = []
    seps = []
    best_i = 0
    best_sep = math.inf
    max_frac = 0.0
    for i, ti in enumerate(ts):
        fr, sp = _pair_eclipse_fraction_and_sep(
            engine, sun_id, moon_id, r_sun_km, r_occ_km, ti, lat_deg, lon_east_deg, elevation_m,
        )
        fracs.append(fr)
        seps.append(sp)
        if fr > max_frac:
            max_frac = fr
        if sp < best_sep:
            best_sep = sp
            best_i = i

    if 0 < best_i < n_grid:
        a = ts[best_i - 1]
        b = ts[best_i + 1]
        tol = max(1e-8, min(1e-7, (span / n_grid) * 1e-4))
        peak_t, _min_sep = _brent_minimize(
            lambda u: _pair_eclipse_fraction_and_sep(
                engine, sun_id, moon_id, r_sun_km, r_occ_km, u, lat_deg, lon_east_deg, elevation_m,
            )[1],
            a, b, ts[best_i], seps[best_i], tol,
        )
        peak_frac, _ = _pair_eclipse_fraction_and_sep(
            engine, sun_id, moon_id, r_sun_km, r_occ_km, peak_t, lat_deg, lon_east_deg, elevation_m,
        )
        if peak_frac >= max_frac:
            return peak_t, peak_frac
        # Fallback if a grid sample achieved higher fraction (rare numerical edge)
        best_f_i = max(range(len(fracs)), key=lambda idx: fracs[idx])
        return ts[best_f_i], fracs[best_f_i]

    return ts[best_i], max(max_frac, fracs[best_i])


def world_almanac(
    engine, lat_deg, lon_east_deg, start_t, end_t,
    elevation_m=0.0, include_tides=True, tide_bodies=None,
    tide_step_days=None, include_dip=False,
):
    """Build a deterministic multi-sun, multi-moon almanac for `engine.world`
    over `[start_t, end_t]`."""
    if not (math.isfinite(start_t) and math.isfinite(end_t) and end_t > start_t):
        raise ValueError(
            f"world_almanac: start_t and end_t must be finite with end_t > start_t "
            f"(got {start_t!r}, {end_t!r})"
        )
    if not (math.isfinite(lat_deg) and -90.0 <= lat_deg <= 90.0):
        raise ValueError(f"world_almanac: lat_deg must be finite in [-90, 90], got {lat_deg!r}")
    if not math.isfinite(lon_east_deg):
        raise ValueError(f"world_almanac: lon_east_deg must be finite, got {lon_east_deg!r}")
    if not math.isfinite(elevation_m):
        raise ValueError(f"world_almanac: elevation_m must be finite, got {elevation_m!r}")

    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    ori = w["orientation"]
    is_tl = (
        ori["mode"] == "authored_obliquity"
        and ori.get("rotationPeriodDays") == "tidally_locked"
    )
    emitters = w.get("emitters") or {}
    sun_ids = list(emitters.get("suns") or ())
    moon_ids = list(emitters.get("moons") or ())

    solar_day = world_synodic_day_days(engine)
    if not (solar_day > 0.0):
        solar_day = 1.0

    # Partition [start_t, end_t] into local solar day slices, folding microscopic
    # trailing slivers (< 1e-4 of a solar day, e.g. Earth's 1e-7 synodic rounding)
    # into the final day.
    day_bounds = []
    sliver_tol = 1e-4 * solar_day
    k = 0
    while True:
        d_start = start_t + k * solar_day
        if d_start >= end_t - 1e-12:
            break
        if day_bounds and (end_t - d_start) < sliver_tol:
            day_bounds[-1] = (day_bounds[-1][0], end_t)
            break
        d_end = min(end_t, start_t + (k + 1) * solar_day)
        if d_end <= d_start:
            break
        day_bounds.append((d_start, d_end))
        k += 1

    max_intervals = max(500, len(day_bounds) * 16 + 100)

    # Scan above-horizon intervals once across [start_t, end_t] per sun and moon.
    sun_intervals = {}
    for sid in sun_ids:
        pred = _body_above_horizon_predicate(sid, lat_deg, lon_east_deg, elevation_m, include_dip)
        sun_intervals[sid] = when(engine, pred, start_t, end_t, max_intervals=max_intervals)

    moon_intervals = {}
    for mid in moon_ids:
        pred = _body_above_horizon_predicate(mid, lat_deg, lon_east_deg, elevation_m, include_dip)
        moon_intervals[mid] = when(engine, pred, start_t, end_t, max_intervals=max_intervals)

    days = []
    n_days = len(day_bounds)
    for idx, (d_start, d_end) in enumerate(day_bounds):
        d_span = d_end - d_start
        d_mid = 0.5 * (d_start + d_end)
        is_last = idx == n_days - 1

        all_sun_clipped = []
        day_suns = []
        for sid in sun_ids:
            ivs = sun_intervals[sid]
            clipped = _clip_intervals(ivs, d_start, d_end)
            all_sun_clipped.extend(clipped)
            up_frac = min(1.0, max(0.0, _union_length(clipped) / d_span)) if d_span > 0.0 else 0.0
            rises = []
            sets = []
            for a, b in ivs:
                if a > start_t and a >= d_start and (a <= d_end if is_last else a < d_end):
                    rises.append(a)
                if b < end_t and b >= d_start and (b <= d_end if is_last else b < d_end):
                    sets.append(b)
            if rises or sets:
                regime = "diurnal_cycle"
            elif up_frac >= 0.5:
                regime = "tidally_locked_day" if is_tl else "circumpolar_day"
            else:
                regime = "tidally_locked_night" if is_tl else "circumpolar_night"
            day_suns.append({
                "id": sid,
                "rise": rises[0] if rises else None,
                "set": sets[0] if sets else None,
                "rises": rises,
                "sets": sets,
                "horizonRegime": regime,
                "daylightFraction": up_frac,
            })

        daylight_frac = min(1.0, max(0.0, _union_length(all_sun_clipped) / d_span)) if (d_span > 0.0 and all_sun_clipped) else 0.0

        moon_snaps = (
            {
                m["id"]: m
                for m in world_moon_emitters(
                    engine, d_mid, lat_deg, lon_east_deg,
                    elevation_m=elevation_m, include_dip=include_dip,
                )
            }
            if moon_ids
            else {}
        )
        day_moons = []
        for mid in moon_ids:
            ivs = moon_intervals[mid]
            clipped = _clip_intervals(ivs, d_start, d_end)
            up_frac = min(1.0, max(0.0, _union_length(clipped) / d_span)) if d_span > 0.0 else 0.0
            rises = []
            sets = []
            for a, b in ivs:
                if a > start_t and a >= d_start and (a <= d_end if is_last else a < d_end):
                    rises.append(a)
                if b < end_t and b >= d_start and (b <= d_end if is_last else b < d_end):
                    sets.append(b)
            snap = moon_snaps[mid]
            day_moons.append({
                "id": mid,
                "illumination": snap["illum"],
                "phaseAngleDeg": snap["phaseAngleDeg"],
                "aboveHorizon": snap["aboveHorizon"],
                "aboveHorizonFraction": up_frac,
                "rise": rises[0] if rises else None,
                "set": sets[0] if sets else None,
                "rises": rises,
                "sets": sets,
            })

        days.append({
            "dayIndex": idx,
            "tStart": d_start,
            "tEnd": d_end,
            "tMid": d_mid,
            "daylightFraction": daylight_frac,
            "suns": day_suns,
            "moons": day_moons,
        })

    # Eclipses across all (sun, moon) pairs via when(in_eclipse(...))
    eclipses = []
    for sid in sun_ids:
        r_sun_km = resolve_body_radius_km(engine, sid)
        if r_sun_km is None or not (r_sun_km > 0.0):
            continue
        for mid in moon_ids:
            if mid == sid:
                continue
            r_occ_km = resolve_body_radius_km(engine, mid)
            if r_occ_km is None or not (r_occ_km > 0.0):
                continue
            pred = in_eclipse(sid, mid, lat_deg, lon_east_deg, elevation_m=elevation_m)
            ecl_ivs = when(engine, pred, start_t, end_t, max_intervals=max_intervals)
            for e_start, e_end in ecl_ivs:
                peak_t, max_frac = _eclipse_peak(
                    engine, sid, mid, r_sun_km, r_occ_km,
                    e_start, e_end, lat_deg, lon_east_deg, elevation_m,
                )
                eclipses.append({
                    "sunId": sid,
                    "moonId": mid,
                    "startT": e_start,
                    "endT": e_end,
                    "peakT": peak_t,
                    "durationMinutes": (e_end - e_start) * 1440.0,
                    "maxFraction": max_frac,
                })
    eclipses.sort(key=lambda e: (e["startT"], e["sunId"], e["moonId"]))

    # Optional tide extrema from tide_series when gravitating emitters have GM
    tides = None
    if include_tides:
        active_tides = _resolve_tide_bodies(engine, tide_bodies)
        if active_tides:
            ts = tide_series(
                engine, lat_deg, lon_east_deg, start_t, end_t,
                bodies=tide_bodies, elevation_m=elevation_m, step_days=tide_step_days,
            )
            tides = {
                "bodies": ts["bodies"],
                "extrema": ts["extrema"],
                "minRelative": ts["minRelative"],
                "maxRelative": ts["maxRelative"],
                "rangeRelative": ts["rangeRelative"],
                "rangeM": ts["rangeM"],
            }

    return {
        "worldId": w.get("id"),
        "lat": lat_deg,
        "lonEast": lon_east_deg,
        "elevationM": elevation_m,
        "startT": start_t,
        "endT": end_t,
        "solarDayDays": solar_day,
        "days": days,
        "eclipses": eclipses,
        "tides": tides,
    }
