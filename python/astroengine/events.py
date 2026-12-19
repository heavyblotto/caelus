"""astroengine.events -- rise/set/meridian transits, zodiac crossings,
lunar phases, stations.

Rise/set condition (matches Swiss Ephemeris defaults, calibrated against
swe_rise_trans at standard pressure/temperature): the topocentric true
altitude of the disc center equals -(R0 + topocentric semidiameter), with
R0 = 34.076 arcmin scaled by (pressure/1010)(283/(273+temp)). All searches
are bracketed sign changes refined by bisection; speeds come from the same
apparent-position pipeline as the chart API, so retrograde loops and
multiple crossings are found, not assumed away.
"""
import math
from .core import (DEG, jd_tt, equatorial, true_obliquity, topocentric_ecl)
from .houses import gast
from .pheno import DIAMETER_KM
from .world import (
    EARTH_WORLD_FRAME,
    is_earth_builtin_world,
    resolve_body_period_days,
    resolve_body_radius_km,
    world_apparent_direction,
    world_horizon_altitude_deg,
    world_rotation_period_days,
    world_synodic_day_days,
)

TWO_PI = 2 * math.pi
KM_PER_AU = 149597870.7
R0_ARCMIN = 34.076  # horizon refraction at 1010 hPa / 10 C (empirical vs SE)


def _clamp1(x):
    return -1.0 if x < -1.0 else (1.0 if x > 1.0 else x)


def _dot3(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _topo_alt_ha(engine, body, jd_ut, lat_deg, lon_deg, alt_m):
    """Topocentric true altitude (rad), hour angle (rad), distance (AU)."""
    jde = jd_tt(jd_ut)
    lon, lat, dist = engine._ecliptic(body, jde)
    eps = true_obliquity(jde)
    lst = (gast(jd_ut) + lon_deg * DEG) % TWO_PI
    if dist is not None:
        lon, lat, dist = topocentric_ecl(lon, lat, dist, lst,
                                         lat_deg * DEG, alt_m, eps)
    ra, dec = equatorial(lon, lat, eps)
    ha = (lst - ra + math.pi) % TWO_PI - math.pi
    phi = lat_deg * DEG
    alt = math.asin(math.sin(phi) * math.sin(dec)
                    + math.cos(phi) * math.cos(dec) * math.cos(ha))
    return alt, ha, dist


def _world_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m):
    """Topocentric true altitude (rad), local hour angle (rad in (-pi, pi]),
    and distance (AU) for a non-Earth WorldFrame."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    res = world_apparent_direction(
        engine, body, t, world=w, observer=(lat_deg, lon_deg, alt_m), system=sys_bound,
    )
    u = res["u_app"]
    frame = res["frame"]
    up = frame["up_ecl"]
    north = frame["north_ecl"]
    east = frame["east_ecl"]
    alt = math.asin(_clamp1(_dot3(u, up)))
    phi = lat_deg * DEG
    c_phi = math.cos(phi)
    s_phi = math.sin(phi)
    u_mer = (
        c_phi * up[0] - s_phi * north[0],
        c_phi * up[1] - s_phi * north[1],
        c_phi * up[2] - s_phi * north[2],
    )
    ha = math.atan2(-_dot3(u, east), _dot3(u, u_mer))
    return alt, ha, res["dist"]


def _bisect(f, a, b, iters=45):
    fa = f(a)
    for _ in range(iters):
        m = (a + b) / 2
        if fa * f(m) <= 0:
            b = m
        else:
            a = m
            fa = f(a)
    return (a + b) / 2


def rise_set(engine, body, jd_start, lat_deg, lon_deg, kind="rise",
             alt_m=0.0, pressure=1013.25, temp_c=15.0, search_days=None,
             disc_center=False, include_dip=False):
    """Next rise/set/meridian transit (UT JD or linear world days) after
    jd_start, or None when the event does not occur in the window (polar or
    tidally locked day/night). kind: rise | set | mtransit | itransit."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    atm = w.get("atmosphere")
    earth_fast = (
        is_earth_builtin_world(w)
        and atm is not None
        and atm.get("model") == "earth_saemundsson"
        and not include_dip
    )

    if earth_fast:
        span = 2.0 if search_days is None else search_days
        scale = (pressure / 1010.0) * (283.0 / (273.0 + temp_c))
        step = 1.0 / 48
        if body not in DIAMETER_KM:
            p_body = resolve_body_period_days(engine, body)
            if p_body is not None and p_body < 0.5:
                step = min(step, p_body / 24.0)

        if kind in ("mtransit", "itransit"):
            target = 0.0 if kind == "mtransit" else math.pi

            def g(t):
                _, ha, _ = _topo_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m)
                return (ha - target + math.pi) % TWO_PI - math.pi

            prev = g(jd_start)
            t = jd_start + step
            while t <= jd_start + span:
                cur = g(t)
                if prev * cur < 0 and abs(cur - prev) < math.pi:
                    return _bisect(g, t - step, t)
                prev = cur
                t += step
            return None

        r_synth = None if body in DIAMETER_KM else resolve_body_radius_km(engine, body)

        def f(t):
            alt, _, dist = _topo_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m)
            sd = 0.0
            diam = DIAMETER_KM.get(body)
            if not disc_center and dist is not None:
                if diam is not None:
                    sd = math.asin(diam / (2 * dist * KM_PER_AU))
                elif r_synth is not None and r_synth > 0.0:
                    sd = math.asin(min(1.0, r_synth / (dist * KM_PER_AU)))
            h0 = -(R0_ARCMIN / 60.0 * scale * DEG + sd)
            return alt - h0

        prev = f(jd_start)
        t = jd_start + step
        while t <= jd_start + span:
            cur = f(t)
            if (kind == "rise" and prev < 0 <= cur) or (kind == "set" and prev > 0 >= cur):
                return _bisect(f, t - step, t)
            prev = cur
            t += step
        return None

    # General WorldFrame path (Mars, Luna vacuum, authored obliquity, custom dip/atmosphere)
    sys_bound = getattr(engine, "_world_system", None)
    p_rot = world_rotation_period_days(w, sys_bound) or 1.0
    p_syn = world_synodic_day_days(engine)
    span = max(2.0, min(400.0, 1.5 * p_syn)) if search_days is None else float(search_days)
    if span <= 0.0:
        return None
    p_body = resolve_body_period_days(engine, body)
    rate = (1.0 / p_rot) + (1.0 / p_body if (p_body is not None and p_body > 0.0) else 0.0)
    p_char = (1.0 / rate) if rate > 0.0 else p_rot
    step = min(p_char / 48.0, span / 8.0)
    if step < 1e-6:
        step = 1e-6
    n_steps = max(1, int(math.ceil(span / step)))
    use_earth_topo = is_earth_builtin_world(w)

    if kind in ("mtransit", "itransit"):
        target = 0.0 if kind == "mtransit" else math.pi

        def g_world(t):
            if use_earth_topo:
                _, ha, _ = _topo_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m)
            else:
                _, ha, _ = _world_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m)
            return (ha - target + math.pi) % TWO_PI - math.pi

        t_prev = jd_start
        prev = g_world(t_prev)
        for i in range(1, n_steps + 1):
            t_cur = jd_start + (span * i) / n_steps
            cur = g_world(t_cur)
            if ((prev < 0.0 and cur >= 0.0) or (prev > 0.0 and cur <= 0.0)) and abs(cur - prev) < math.pi:
                return _bisect(g_world, t_prev, t_cur)
            t_prev = t_cur
            prev = cur
        return None

    if atm is not None and atm.get("model") == "earth_saemundsson":
        scale = (pressure / 1010.0) * (283.0 / (273.0 + temp_c))
        dip_rad = (world_horizon_altitude_deg(w, elevation_m=alt_m, include_dip=include_dip)
                   - world_horizon_altitude_deg(w, elevation_m=alt_m, include_dip=False)) * DEG
        h_hor_rad = -(R0_ARCMIN / 60.0 * scale * DEG) + dip_rad
    else:
        h_hor_rad = world_horizon_altitude_deg(w, elevation_m=alt_m, include_dip=include_dip) * DEG
    r_km = resolve_body_radius_km(engine, body)

    def f_world(t):
        if use_earth_topo:
            alt, _, dist = _topo_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m)
        else:
            alt, _, dist = _world_alt_ha(engine, body, t, lat_deg, lon_deg, alt_m)
        sd = 0.0
        if not disc_center and r_km is not None and r_km > 0.0 and dist is not None and dist > 0.0:
            sd = math.asin(min(1.0, r_km / (dist * KM_PER_AU)))
        return alt - (h_hor_rad - sd)

    t_prev = jd_start
    prev = f_world(t_prev)
    for i in range(1, n_steps + 1):
        t_cur = jd_start + (span * i) / n_steps
        cur = f_world(t_cur)
        if (kind == "rise" and prev < 0.0 <= cur) or (kind == "set" and prev > 0.0 >= cur):
            return _bisect(f_world, t_prev, t_cur)
        t_prev = t_cur
        prev = cur
    return None


def crossings(engine, body, target_lon, jd_start, jd_end, zodiac="tropical",
              max_hits=60):
    """UT JDs where the body's apparent longitude crosses target_lon
    (degrees) in [jd_start, jd_end]. Retrograde bodies can cross a degree
    three times; every crossing is returned in time order."""
    def f(t):
        return (engine.longitude(body, t, zodiac=zodiac) - target_lon + 180) % 360 - 180

    fast = body in ("moon", "mean_node", "true_node", "mean_lilith")
    step = 0.25 if fast else 1.0
    out = []
    prev = f(jd_start)
    t = jd_start + step
    while t <= jd_end and len(out) < max_hits:
        cur = f(t)
        if prev * cur < 0 and abs(cur - prev) < 180:
            out.append(_bisect(f, t - step, t))
        prev = cur
        t += step
    return out


def lunar_phases(engine, jd_start, jd_end, max_hits=60):
    """New/first-quarter/full/last-quarter times in [jd_start, jd_end]:
    list of (jd_ut, phase) with phase in {new, first_quarter, full,
    last_quarter} (sun-moon elongation = 0/90/180/270)."""
    if not is_earth_builtin_world(getattr(engine, "world", EARTH_WORLD_FRAME)):
        raise ValueError("lunar_phases is Earth-only in v0.27")
    def elong(t):
        return (engine.longitude("moon", t) - engine.longitude("sun", t)) % 360

    names = {0: "new", 90: "first_quarter", 180: "full", 270: "last_quarter"}
    out = []
    step = 0.25
    for angle, name in names.items():
        def f(t, a=angle):
            return (elong(t) - a + 180) % 360 - 180
        prev = f(jd_start)
        t = jd_start + step
        while t <= jd_end and len(out) < max_hits:
            cur = f(t)
            if prev * cur < 0 and abs(cur - prev) < 180:
                out.append((_bisect(f, t - step, t), name))
            prev = cur
            t += step
    out.sort()
    return out


def stations(engine, body, jd_start, jd_end, max_hits=30):
    """Times the body stations (speed crosses zero): list of
    (jd_ut, "retrograde"|"direct"). Sun and Moon never station."""
    h = 0.25

    def speed(t):
        l0 = engine.longitude(body, t - h)
        l1 = engine.longitude(body, t + h)
        return ((l1 - l0 + 540) % 360 - 180) / (2 * h)

    step = 2.0
    out = []
    prev = speed(jd_start)
    t = jd_start + step
    while t <= jd_end and len(out) < max_hits:
        cur = speed(t)
        if prev * cur < 0:
            tj = _bisect(speed, t - step, t)
            out.append((tj, "retrograde" if prev > 0 else "direct"))
        prev = cur
        t += step
    return out


def gauquelin_sector(engine, body, jd_ut, lat_deg, lon_deg):
    """Gauquelin sector (1..36, float) from rise/set times of the disc
    center with refraction (Swiss Ephemeris method 3). Sectors run from
    rise: 1-18 above the horizon, 19-36 below. None in polar
    no-rise/no-set conditions."""
    if not is_earth_builtin_world(getattr(engine, "world", EARTH_WORLD_FRAME)):
        raise ValueError("gauquelin_sector is Earth-only in v0.27")
    def surrounding(kind):
        t = rise_set(engine, body, jd_ut - 1.3, lat_deg, lon_deg, kind=kind,
                     disc_center=True)
        prev = None
        while t is not None and t <= jd_ut:
            prev = t
            t = rise_set(engine, body, t + 1e-4, lat_deg, lon_deg, kind=kind,
                         disc_center=True)
        return prev, t
    prev_rise, next_rise = surrounding("rise")
    prev_set, next_set = surrounding("set")
    if prev_rise is None or prev_set is None:
        return None
    if prev_rise > prev_set:
        if next_set is None:
            return None
        return 1 + 18 * (jd_ut - prev_rise) / (next_set - prev_rise)
    if next_rise is None:
        return None
    return 19 + 18 * (jd_ut - prev_set) / (next_rise - prev_set)
