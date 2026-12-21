"""astroengine.climate -- sky climate: what a world's sky delivers to one
site over a full cycle, as a compact forcing record.

`sky_climate()` samples the bound WorldFrame at a fixed, deterministic set of
instants and reduces them to the numbers a consumer (flora selection,
phenology, survival systems) needs: insolation and its annual swing,
photoperiod range, the spectral mix of the light, eclipse loss, night-time
moonlight, and tidal forcing. It computes forcing only; it is not an ecology
or weather model.

Mirror of packages/caelus/src/climate.ts. Python >= 3.9 stdlib only.
"""
import math

from .core import DEG, J2000
from .synthetic import AU_KM, STANDARD_GM_KM3_S2
from .world import (
    EARTH_WORLD_FRAME,
    collect_hierarchy_periods_days,
    observer_solar_period_days,
    resolve_body_albedo,
    resolve_body_effective_temp_k,
    resolve_body_gm_km3_s2,
    resolve_body_period_days,
    resolve_body_radius_km,
    world_moon_emitters,
    world_sun_emitters,
    world_synodic_day_days,
    world_time_to_jde,
    world_topocentric_separation_deg,
)

#: Mean Earth-Moon distance (km) used as the tidal reference.
EARTH_MOON_DISTANCE_KM = 384_400.0
#: Tidal gradient GM / d^3 of the Moon at Earth (s^-2): the unit of `tide`.
EARTH_MOON_TIDE_S2 = STANDARD_GM_KM3_S2["moon"] / (EARTH_MOON_DISTANCE_KM ** 3)

_DEFAULT_BINS = 36
_DEFAULT_SAMPLES_PER_DAY = 24
_DEFAULT_SPAN_DAYS = 365.25


def disc_overlap_fraction(r_sun_deg, r_occ_deg, sep_deg):
    """Fraction (0..1) of a disc of angular radius `r_sun_deg` covered by a
    disc of radius `r_occ_deg` whose centre is `sep_deg` away (exact lens area,
    uniform surface brightness)."""
    if r_sun_deg <= 0.0 or r_occ_deg <= 0.0:
        return 0.0
    if sep_deg >= r_sun_deg + r_occ_deg:
        return 0.0
    if sep_deg <= abs(r_occ_deg - r_sun_deg):
        if r_occ_deg >= r_sun_deg:
            return 1.0
        return (r_occ_deg * r_occ_deg) / (r_sun_deg * r_sun_deg)
    d = sep_deg
    r1 = r_sun_deg
    r2 = r_occ_deg
    a1 = math.acos(max(-1.0, min(1.0, (d * d + r1 * r1 - r2 * r2) / (2.0 * d * r1))))
    a2 = math.acos(max(-1.0, min(1.0, (d * d + r2 * r2 - r1 * r1) / (2.0 * d * r2))))
    k = (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)
    inter = r1 * r1 * a1 + r2 * r2 * a2 - 0.5 * math.sqrt(max(0.0, k))
    return max(0.0, min(1.0, inter / (math.pi * r1 * r1)))


def sun_eclipse_fraction(engine, sun_id, t, lat_deg, lon_east_deg, elevation_m=0.0):
    """Largest fraction (0..1) of `sun_id`'s disc covered by any moon of
    `engine.world.emitters.moons` or any nearer sibling sun (`other != sun_id`)
    in `engine.world.emitters.suns`, as seen from the site (exact geometric lens
    overlap, uniform surface brightness)."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    r_sun_km = resolve_body_radius_km(engine, sun_id)
    if r_sun_km is None or r_sun_km <= 0.0:
        return 0.0
    emitters = w.get("emitters") or {}
    occulters = [m for m in (emitters.get("moons") or ()) if m != sun_id]
    occulters.extend(s for s in (emitters.get("suns") or ()) if s != sun_id)
    best = 0.0
    for occ_id in occulters:
        r_occ_km = resolve_body_radius_km(engine, occ_id)
        if r_occ_km is None or r_occ_km <= 0.0:
            continue
        sep_deg, _alt_sun, dist_sun, dist_occ = world_topocentric_separation_deg(
            engine, sun_id, occ_id, t, lat_deg, lon_east_deg, elevation_m,
        )
        if dist_sun <= 0.0 or dist_occ <= 0.0 or dist_occ >= dist_sun:
            continue
        r_sun_deg = math.asin(min(1.0, r_sun_km / (dist_sun * AU_KM))) / DEG
        r_occ_deg = math.asin(min(1.0, r_occ_km / (dist_occ * AU_KM))) / DEG
        frac = disc_overlap_fraction(r_sun_deg, r_occ_deg, sep_deg)
        if frac > best:
            best = frac
    return best


def _lambert_phase(phase_angle_deg):
    a = max(0.0, min(math.pi, phase_angle_deg * DEG))
    return (math.sin(a) + (math.pi - a) * math.cos(a)) / math.pi


def sky_climate_window_days(engine, bin_days):
    """Default sampling window (days) inside one bin: a whole number of local
    solar days long enough to cover the longest moon or observer-hierarchy
    period shorter than the bin, so month-scale cycles average out. Worlds
    whose solar day is at least the bin length sample the whole bin."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    solar_day = world_synodic_day_days(engine)
    if not (solar_day > 0.0) or solar_day >= bin_days:
        return bin_days
    periods = list(collect_hierarchy_periods_days(engine, w["observerBodyId"]))
    for mid in (w.get("emitters") or {}).get("moons") or ():
        p = resolve_body_period_days(engine, mid)
        if p is not None:
            periods.append(p)
    longest = 0.0
    for p in periods:
        if p > longest and p < bin_days:
            longest = p
    n_max = int(math.floor(bin_days / solar_day))
    n = int(math.ceil(longest / solar_day - 1e-9))
    if n < 1:
        n = 1
    if n > n_max:
        n = n_max
    return n * solar_day


def sky_climate(
    engine, lat_deg, lon_east_deg, elevation_m=0.0, start_t=None, span_days=None,
    bins=_DEFAULT_BINS, samples_per_day=_DEFAULT_SAMPLES_PER_DAY, window_days=None,
):
    """Summarise the sky's forcing on one site of `engine.world`.

    The span (default: the period that carries the observer round its sun,
    else 365.25 days) is cut into `bins` equal bins. Each bin is sampled over
    a window starting at the bin start (see `sky_climate_window_days`) at
    `samples_per_day` midpoint instants per local solar day.

    Flux unit: 1.0 is the Sun at 1 AU on a surface facing it (L/L_sun / d_AU^2),
    before any atmospheric loss. Insolation is that flux on level ground:
    summed over suns above the horizon, times sin(apparent altitude), times the
    uneclipsed fraction of each disc. Moonlight is in the same unit (Lambert
    phase law, geometric albedo). Tide is GM / d^3 relative to the Moon at
    Earth, centre to centre.
    """
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    emitters = w.get("emitters") or {}
    sun_ids = list(emitters.get("suns") or ())
    moon_ids = list(emitters.get("moons") or ())

    if not (isinstance(bins, int) and bins >= 1):
        raise ValueError("sky_climate: bins must be an integer >= 1")
    if not (isinstance(samples_per_day, int) and samples_per_day >= 1):
        raise ValueError("sky_climate: samples_per_day must be an integer >= 1")
    if span_days is None:
        span_days = observer_solar_period_days(engine)
        if span_days is None or not (span_days > 0.0):
            span_days = _DEFAULT_SPAN_DAYS
    if not (math.isfinite(span_days) and span_days > 0.0):
        raise ValueError("sky_climate: span_days must be finite and > 0")
    if start_t is None:
        start_t = J2000

    solar_day = world_synodic_day_days(engine)
    bin_days = span_days / bins
    if window_days is None:
        window_days = sky_climate_window_days(engine, bin_days)
    if not (math.isfinite(window_days) and window_days > 0.0):
        raise ValueError("sky_climate: window_days must be finite and > 0")
    if window_days > bin_days:
        window_days = bin_days
    n = int(math.ceil(samples_per_day * window_days / solar_day - 1e-9)) if solar_day > 0.0 else samples_per_day
    if n < samples_per_day:
        n = samples_per_day

    obs_body = w["observerBodyId"]
    tide_ids = []
    tide_gm = []
    for bid in sun_ids + moon_ids:
        gm = resolve_body_gm_km3_s2(engine, bid)
        if gm is not None and bid != obs_body and bid not in tide_ids:
            tide_ids.append(bid)
            tide_gm.append(gm)
    tide_sum = [0.0] * len(tide_ids)
    tide_min = [math.inf] * len(tide_ids)
    tide_max = [0.0] * len(tide_ids)

    moon_radius = [resolve_body_radius_km(engine, m) for m in moon_ids]
    moon_albedo = [resolve_body_albedo(engine, m) for m in moon_ids]

    ins_series = []
    photo_series = []
    sun_ground = [0.0] * len(sun_ids)
    total = 0
    ins_sum = 0.0
    ins_uneclipsed_sum = 0.0
    peak_flux = 0.0
    lit_count = 0
    eclipsed_lit_count = 0
    max_eclipse = 0.0
    night_count = 0
    moonlit_count = 0
    moonlight_sum = 0.0
    moonlight_max = 0.0

    for k in range(bins):
        t0 = start_t + k * bin_days
        b_ins = 0.0
        b_lit = 0
        for i in range(n):
            t = t0 + (i + 0.5) / n * window_days
            suns, _deps, weights, _thr, _d_eff, _stage = world_sun_emitters(
                engine, t, lat_deg, lon_east_deg, elevation_m=elevation_m,
            )
            flux_all = 0.0
            flux_up = 0.0
            ground = 0.0
            ground_clear = 0.0
            lit = False
            worst = 0.0
            for j, s in enumerate(suns):
                flux_all += weights[j]
                if not s["aboveHorizon"]:
                    continue
                lit = True
                flux_up += weights[j]
                c = weights[j] * max(0.0, math.sin(s["altitudeApparentDeg"] * DEG))
                ecl = (
                    sun_eclipse_fraction(engine, s["id"], t, lat_deg, lon_east_deg, elevation_m)
                    if (moon_ids or len(sun_ids) > 1)
                    else 0.0
                )
                if ecl > worst:
                    worst = ecl
                g = c * (1.0 - ecl)
                ground_clear += c
                ground += g
                sun_ground[j] += g
            if flux_up > peak_flux:
                peak_flux = flux_up
            total += 1
            b_ins += ground
            ins_sum += ground
            ins_uneclipsed_sum += ground_clear
            if lit:
                b_lit += 1
                lit_count += 1
                if worst > 0.01:
                    eclipsed_lit_count += 1
                if worst > max_eclipse:
                    max_eclipse = worst
            else:
                night_count += 1
                ml = 0.0
                if moon_ids:
                    moons = world_moon_emitters(
                        engine, t, lat_deg, lon_east_deg, elevation_m=elevation_m,
                    )
                    for j, m in enumerate(moons):
                        r_km = moon_radius[j]
                        if not m["aboveHorizon"] or r_km is None or m["distanceAu"] <= 0.0:
                            continue
                        ratio = r_km / (m["distanceAu"] * AU_KM)
                        ml += (
                            moon_albedo[j] * ratio * ratio * _lambert_phase(m["phaseAngleDeg"])
                            * flux_all * max(0.0, math.sin(m["altitudeApparentDeg"] * DEG))
                        )
                if ml > 0.0:
                    moonlit_count += 1
                moonlight_sum += ml
                if ml > moonlight_max:
                    moonlight_max = ml
            if tide_ids:
                jde = world_time_to_jde(w, t)
                so = engine.inertial_state6(obs_body, jde)
                for j, bid in enumerate(tide_ids):
                    sb = engine.inertial_state6(bid, jde)
                    dx = sb[0] - so[0]
                    dy = sb[1] - so[1]
                    dz = sb[2] - so[2]
                    d_km = math.sqrt(dx * dx + dy * dy + dz * dz) * AU_KM
                    if d_km <= 0.0:
                        continue
                    tv = tide_gm[j] / (d_km * d_km * d_km) / EARTH_MOON_TIDE_S2
                    tide_sum[j] += tv
                    if tv < tide_min[j]:
                        tide_min[j] = tv
                    if tv > tide_max[j]:
                        tide_max[j] = tv
        ins_series.append(b_ins / n)
        photo_series.append(b_lit / n)

    ins_mean = ins_sum / total
    ins_min = min(ins_series)
    ins_max = max(ins_series)
    seasonality = (ins_max - ins_min) / (ins_max + ins_min) if (ins_max + ins_min) > 0.0 else 0.0

    spec_suns = []
    t_num = 0.0
    t_den = 0.0
    for j, sid in enumerate(sun_ids):
        share = sun_ground[j] / ins_sum if ins_sum > 0.0 else 0.0
        temp = resolve_body_effective_temp_k(engine, sid)
        spec_suns.append({"id": sid, "share": share, "effectiveTempK": temp})
        if temp is not None:
            t_num += share * temp
            t_den += share

    tide_bodies = []
    tide_total = 0.0
    dominant = None
    dominant_mean = -1.0
    for j, bid in enumerate(tide_ids):
        mean = tide_sum[j] / total
        tide_bodies.append({
            "id": bid,
            "mean": mean,
            "min": tide_min[j] if math.isfinite(tide_min[j]) else 0.0,
            "max": tide_max[j],
        })
        tide_total += mean
        if mean > dominant_mean:
            dominant_mean = mean
            dominant = bid

    return {
        "worldId": w.get("id"),
        "lat": lat_deg,
        "lonEast": lon_east_deg,
        "elevationM": elevation_m,
        "startT": start_t,
        "spanDays": span_days,
        "bins": bins,
        "binDays": bin_days,
        "windowDays": window_days,
        "samplesPerBin": n,
        "solarDayDays": solar_day,
        "insolation": {
            "mean": ins_mean,
            "min": ins_min,
            "max": ins_max,
            "seasonality": seasonality,
            "series": ins_series,
        },
        "photoperiod": {
            "mean": lit_count / total,
            "min": min(photo_series),
            "max": max(photo_series),
            "series": photo_series,
        },
        "peakFlux": peak_flux,
        "spectrum": {
            "meanTempK": (t_num / t_den) if t_den > 0.0 else None,
            "suns": spec_suns,
        },
        "eclipse": {
            "lossFraction": (1.0 - ins_sum / ins_uneclipsed_sum) if ins_uneclipsed_sum > 0.0 else 0.0,
            "litTimeFraction": (eclipsed_lit_count / lit_count) if lit_count > 0 else 0.0,
            "maxFraction": max_eclipse,
        },
        "night": {
            "fraction": night_count / total,
            "moonlitFraction": (moonlit_count / night_count) if night_count > 0 else None,
            "meanMoonlight": (moonlight_sum / night_count) if night_count > 0 else None,
            "maxMoonlight": moonlight_max if night_count > 0 else None,
        },
        "tide": {
            "totalMean": tide_total,
            "dominantId": dominant,
            "bodies": tide_bodies,
        },
    }
