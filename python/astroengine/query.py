"""astroengine.query -- declarative time queries ("when is ...?").

The engine answers "where is the body?"; this answers "when is the
configuration true?" over a time range. A *predicate* is a continuous
"margin" function m(engine, t) that is true exactly where m >= 0 (e.g.
aspect-within-orb -> orb minus angular distance from exact). A boolean
combination is then itself a margin function -- AND is the min of the
parts, OR the max, NOT the negation -- so any query reduces to a single
continuous function, and `when()` returns the time intervals where it is
true using a Nyquist-bounded coarse scan, bracketed Brent/golden-section
extremum rescue for grazing peaks and dips (`not_()` dropouts), and Illinois
regula-falsi + bisection root polishing (`_polish_root`).

    from astroengine.query import when, all_, not_, aspect, in_sign, retrograde
    when(engine, all_(aspect("saturn", "square", natal_moon_lon),
                      not_(retrograde("mercury")),
                      in_sign("venus", "Taurus")),
         jd_start, jd_end)
"""
import math

from .chart import SIGNS
from .core import DEG
from .synthetic import AU_KM
from .world import (
    EARTH_WORLD_FRAME,
    collect_hierarchy_periods_days,
    is_earth_builtin_world,
    resolve_body_radius_km,
    topocentric_world_az_alt,
    world_effective_depression_deg,
    world_rotation_period_days,
    world_topocentric_separation_deg,
    world_twilight_thresholds,
)

ASPECTS = {
    "conjunction": 0.0, "semisextile": 30.0, "sextile": 60.0, "square": 90.0,
    "trine": 120.0, "quincunx": 150.0, "opposition": 180.0,
}

TWILIGHT_STAGES = ("day", "civil", "nautical", "astronomical", "night")

# Bodies whose longitude can change fast enough to enter and leave a
# condition within a day; they force a finer scan step.
_FAST = {"moon", "mean_node", "true_node", "mean_lilith", "true_lilith"}
_CGOLD = 0.3819660112501051  # (3 - sqrt(5)) / 2


def _wrap180(d):
    return (d + 180.0) % 360.0 - 180.0


# --------------------------------------------------------------- predicates
def aspect(body, kind, target, orb=1.0, zodiac="tropical"):
    """True while `body` is within `orb` degrees of an exact `kind` aspect to
    `target` -- a fixed ecliptic longitude (degrees) or another body name."""
    ang = ASPECTS[kind]
    is_lon = isinstance(target, (int, float))

    def margin(engine, t):
        lon = engine.longitude(body, t, zodiac=zodiac)
        tl = target if is_lon else engine.longitude(target, t, zodiac=zodiac)
        sep = lon - tl
        # aspects are symmetric about 0: the body may be ahead or behind
        return orb - min(abs(_wrap180(sep - ang)), abs(_wrap180(sep + ang)))

    margin._bodies = {body} if is_lon else {body, target}
    margin._uses_world_spin = False
    margin._uses_world_suns = False
    return margin


def in_sign(body, sign, zodiac="tropical"):
    """True while `body` is in `sign` (index 0=Aries..11=Pisces, or name)."""
    idx = sign if isinstance(sign, int) else SIGNS.index(sign)
    lo = idx * 30.0

    def margin(engine, t):
        d = (engine.longitude(body, t, zodiac=zodiac) - lo) % 360.0
        # signed distance to the nearest 30-deg band edge, positive inside
        return min(d, 30.0 - d) if d <= 30.0 else -min(d - 30.0, 360.0 - d)

    margin._bodies = {body}
    margin._uses_world_spin = False
    margin._uses_world_suns = False
    return margin


def retrograde(body, zodiac="tropical"):
    """True while `body` is in apparent retrograde motion (longitude
    decreasing). Sun and Moon never satisfy it."""
    h = 0.25

    def margin(engine, t):
        l0 = engine.longitude(body, t - h, zodiac=zodiac)
        l1 = engine.longitude(body, t + h, zodiac=zodiac)
        return -_wrap180(l1 - l0) / (2.0 * h)  # >= 0 when moving backwards

    margin._bodies = {body}
    margin._uses_world_spin = False
    margin._uses_world_suns = False
    return margin


def not_retrograde(body, zodiac="tropical"):
    """True while `body` is direct or stationary."""
    return not_(retrograde(body, zodiac=zodiac))


def above_horizon(body, lat, lon, alt_deg=0.0, elevation_m=0.0):
    """True while `body` stands at or above apparent altitude `alt_deg` (deg)
    as seen from `(lat, lon, elevation_m)` on `engine.world`."""
    def margin(engine, t):
        res = topocentric_world_az_alt(
            engine, body, t, lat, lon, elevation_m=elevation_m,
        )
        return res["altitudeApparentDeg"] - alt_deg

    margin._bodies = {body}
    margin._uses_world_spin = True
    margin._uses_world_suns = False
    return margin


def in_twilight(stage, lat, lon, elevation_m=0.0):
    """True while the composite twilight stage on `engine.world` at
    `(lat, lon, elevation_m)` equals `stage` (`day`, `civil`, `nautical`,
    `astronomical`, or `night`). On airless worlds (`atmosphere: None`),
    `civil`/`nautical`/`astronomical` are always false."""
    if stage not in TWILIGHT_STAGES:
        raise ValueError(
            f"unknown twilight stage {stage!r} (expected one of {', '.join(TWILIGHT_STAGES)})"
        )

    def margin(engine, t):
        w = getattr(engine, "world", EARTH_WORLD_FRAME)
        thresholds = world_twilight_thresholds(w, elevation_m)
        if thresholds is None:
            if stage in ("civil", "nautical", "astronomical"):
                return -1.0
            d_eff = world_effective_depression_deg(
                engine, t, lat, lon, elevation_m=elevation_m,
            )
            return -d_eff if stage == "day" else d_eff

        d_eff = world_effective_depression_deg(
            engine, t, lat, lon, elevation_m=elevation_m,
        )
        d_c = -thresholds["civilDeg"]
        d_n = -thresholds["nauticalDeg"]
        d_a = -thresholds["astronomicalDeg"]
        if stage == "day":
            return -d_eff
        if stage == "civil":
            return min(d_eff, d_c - d_eff)
        if stage == "nautical":
            return min(d_eff - d_c, d_n - d_eff)
        if stage == "astronomical":
            return min(d_eff - d_n, d_a - d_eff)
        return d_eff - d_a

    margin._bodies = set()
    margin._uses_world_spin = True
    margin._uses_world_suns = True
    return margin


def in_eclipse(sun_id, occulter_id, lat, lon, elevation_m=0.0):
    """True while `occulter_id` overlaps the apparent disc of `sun_id` in
    front of it while `sun_id` is above the horizon at `(lat, lon, elevation_m)`
    on `engine.world`."""
    def margin(engine, t):
        sep_deg, alt_app_sun, dist_sun, dist_occ = world_topocentric_separation_deg(
            engine, sun_id, occulter_id, t, lat, lon, elevation_m=elevation_m,
        )
        r_sun_km = resolve_body_radius_km(engine, sun_id)
        r_occ_km = resolve_body_radius_km(engine, occulter_id)
        r_sun_deg = (
            math.asin(min(1.0, r_sun_km / (dist_sun * AU_KM))) / DEG
            if (r_sun_km is not None and r_sun_km > 0.0 and dist_sun > 0.0)
            else 0.0
        )
        r_occ_deg = (
            math.asin(min(1.0, r_occ_km / (dist_occ * AU_KM))) / DEG
            if (r_occ_km is not None and r_occ_km > 0.0 and dist_occ > 0.0)
            else 0.0
        )
        overlap_deg = (r_sun_deg + r_occ_deg) - sep_deg
        sun_above_deg = alt_app_sun + r_sun_deg
        depth_deg = ((dist_sun - dist_occ) / dist_sun) * 180.0 if dist_sun > 0.0 else -180.0
        return min(overlap_deg, sun_above_deg, depth_deg)

    margin._bodies = {sun_id, occulter_id}
    margin._uses_world_spin = True
    margin._uses_world_suns = False
    return margin


# --------------------------------------------------------------- combinators
def _combine(op, preds):
    bodies = set()
    # None = unknown (a caller-built predicate with only `_bodies`): it must
    # scan exactly as it would alone, so unknown propagates instead of
    # becoming True.
    uses_spin = False
    uses_suns = False
    for p in preds:
        bodies |= getattr(p, "_bodies", set())
        ps = getattr(p, "_uses_world_spin", None)
        if ps:
            uses_spin = True
        elif ps is None and uses_spin is False:
            uses_spin = None
        if getattr(p, "_uses_world_suns", False):
            uses_suns = True

    def margin(engine, t):
        return op(p(engine, t) for p in preds)

    margin._bodies = bodies
    margin._uses_world_spin = uses_spin
    margin._uses_world_suns = uses_suns
    return margin


def all_(*preds):
    """True where every predicate is true (interval intersection)."""
    return _combine(min, preds)


def any_(*preds):
    """True where any predicate is true (interval union)."""
    return _combine(max, preds)


def not_(pred):
    """True where `pred` is false (interval complement)."""
    def margin(engine, t):
        return -pred(engine, t)

    margin._bodies = set(getattr(pred, "_bodies", set()))
    ps = getattr(pred, "_uses_world_spin", None)
    if ps is not None:
        margin._uses_world_spin = ps
    margin._uses_world_suns = getattr(pred, "_uses_world_suns", False)
    deriv = getattr(pred, "_deriv", None)
    if deriv is not None:
        margin._deriv = lambda engine, t: -deriv(engine, t)
    return margin


# --------------------------------------------------------------- solver
def _polish_root(f, lo_in, hi_in, flo_in, fhi_in, tol=1e-9):
    """Illinois regula-falsi with periodic bisection fallback on an
    opposite-sign bracket `[lo_in, hi_in]`."""
    lo, hi = lo_in, hi_in
    flo, fhi = flo_in, fhi_in
    if flo == 0.0:
        return lo
    if fhi == 0.0:
        return hi
    flo_s = flo
    fhi_s = fhi
    side = 0
    for it in range(60):
        if hi - lo <= tol:
            break
        if it > 0 and (it % 8 == 0):
            mid = 0.5 * (lo + hi)
        else:
            denom = fhi_s - flo_s
            mid = lo - (flo_s * (hi - lo)) / denom if denom != 0.0 else 0.5 * (lo + hi)
            if not (lo < mid < hi):
                mid = 0.5 * (lo + hi)
        if mid <= lo or mid >= hi:
            break
        fm = f(mid)
        if fm == 0.0:
            return mid
        if (flo < 0.0) == (fm < 0.0):
            lo, flo, flo_s = mid, fm, fm
            if side == -1:
                fhi_s *= 0.5
            side = -1
        else:
            hi, fhi, fhi_s = mid, fm, fm
            if side == 1:
                flo_s *= 0.5
            side = 1
    return 0.5 * (lo + hi)


def _brent_crossing(f, a, ya, b, yb, x_seed, y_seed, is_peak, tol):
    """Bounded Brent / golden-section extremum search on `[a, b]` seeking a
    sign crossing:
    - `is_peak=True`: `ya < 0, yb < 0`, stops early as soon as `f(u) >= 0.0`.
    - `is_peak=False`: `ya >= 0, yb >= 0`, stops early as soon as `f(u) < 0.0`.

    Minimizes `h(t) = -f(t)` (peak) or `h(t) = f(t)` (dip) via textbook Brent
    parabolic interpolation with golden-section fallback. Returns `(t_star, f(t_star))`
    on sign crossing, or None if the extremum does not cross zero.
    """
    lo = a
    hi = b
    h_lo = -ya if is_peak else ya
    h_hi = -yb if is_peak else yb

    if x_seed is not None and lo < x_seed < hi:
        x = x_seed
        fx = -y_seed if is_peak else y_seed
    else:
        # Seed closer to the better (smaller h) endpoint
        x = lo + _CGOLD * (hi - lo) if h_lo <= h_hi else hi - _CGOLD * (hi - lo)
        yx = f(x)
        if (is_peak and yx >= 0.0) or ((not is_peak) and yx < 0.0):
            return x, yx
        fx = -yx if is_peak else yx

    w = x
    v = x
    fw = fx
    fv = fx
    d = 0.0
    e = 0.0

    for _ in range(48):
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
                e = (lo - x) if (x > xm or (x == xm and h_lo < h_hi)) else (hi - x)
                d = _CGOLD * e
            else:
                d = p / q
                u = x + d
                if u - lo < tol2 or hi - u < tol2:
                    d = tol1 if xm >= x else -tol1
        else:
            e = (lo - x) if (x > xm or (x == xm and h_lo < h_hi)) else (hi - x)
            d = _CGOLD * e

        if abs(d) >= tol1:
            u = x + d
        else:
            u = x + (tol1 if d >= 0.0 else -tol1)
        if not (lo < u < hi):
            u = xm
            if not (lo < u < hi):
                break

        yu = f(u)
        if (is_peak and yu >= 0.0) or ((not is_peak) and yu < 0.0):
            return u, yu
        fu = -yu if is_peak else yu

        if fu <= fx:
            if u >= x:
                lo = x
                h_lo = fx
            else:
                hi = x
                h_hi = fx
            v, fv = w, fw
            w, fw = x, fx
            x, fx = u, fu
        else:
            if u < x:
                lo = u
                h_lo = fu
            else:
                hi = u
                h_hi = fu
            if fu <= fw or w == x:
                v, fv = w, fw
                w, fw = u, fu
            elif fu <= fv or v == x or v == w:
                v, fv = u, fu

    return None


def _nyquist_default_step(engine, predicate):
    """Compute Nyquist-bounded default scan step:
    min(legacy_step, (1/16) * min(|P_rot|, min_i |P_orb,i|))."""
    bodies = set(getattr(predicate, "_bodies", set()))
    legacy = 0.125 if (bodies & _FAST) else 1.0

    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    uses_spin = getattr(predicate, "_uses_world_spin", None)
    uses_suns = getattr(predicate, "_uses_world_suns", False)
    earth_builtin = is_earth_builtin_world(w)

    periods = []
    if uses_spin is True or (uses_spin is None and not earth_builtin):
        p_rot = world_rotation_period_days(w, sys_bound)
        if p_rot is not None and p_rot > 0.0:
            periods.append(p_rot)

    check_bodies = set(bodies)
    if uses_suns:
        for sid in (w.get("emitters") or {}).get("suns") or ():
            check_bodies.add(sid)
    if not earth_builtin:
        check_bodies.add(w["observerBodyId"])

    for bid in check_bodies:
        periods.extend(collect_hierarchy_periods_days(engine, bid))

    if periods:
        nyquist = min(periods) / 16.0
        if nyquist < legacy:
            return nyquist
    return legacy


def when(engine, predicate, jd_start, jd_end, step=None, max_intervals=500):
    """Time intervals (jd_start_ut, jd_end_ut) in [jd_start, jd_end] where
    `predicate` is true. Endpoints touching the range bounds are clamped.

    Uses a Nyquist-bounded coarse scan step from active body/world periods
    (overridable via `step`), bracketed Brent/golden-section extremum rescue
    for both negative-bracket grazing peaks and positive-bracket grazing dips
    (`not_()` dropouts), and Illinois regula-falsi + bisection root polishing.
    """
    if jd_end < jd_start:
        return []
    if step is None:
        step = _nyquist_default_step(engine, predicate)
    if not (math.isfinite(step) and step > 0.0):
        raise ValueError(f"step must be positive and finite, got {step!r}")

    def f(t):
        return predicate(engine, t)

    deriv_fn = getattr(predicate, "_deriv", None)
    has_deriv = deriv_fn is not None

    intervals = []
    t0 = jd_start
    y0 = f(t0)
    open_start = t0 if y0 >= 0.0 else None

    if jd_end == jd_start:
        return [(jd_start, jd_end)] if (open_start is not None and max_intervals > 0) else []

    span = jd_end - jd_start
    n_steps = max(1, int(math.ceil(span / step)))
    brent_tol = max(1e-9, min(5e-6, (span / n_steps) * 1e-4))

    def emit_crossing(t_edge, entering_true):
        nonlocal open_start
        if entering_true:
            if open_start is None:
                open_start = t_edge
        else:
            if open_start is not None and len(intervals) < max_intervals:
                intervals.append((open_start, t_edge))
                open_start = None

    def rescue_bracket(a, ya, b, yb, x_seed, y_seed, is_peak):
        if len(intervals) >= max_intervals:
            return False
        hit = _brent_crossing(f, a, ya, b, yb, x_seed, y_seed, is_peak, brent_tol)
        if hit is None:
            return False
        t_star, y_star = hit
        if x_seed is not None and a < x_seed < b:
            if t_star < x_seed:
                lo_a, lo_ya, hi_b, hi_yb = a, ya, x_seed, y_seed
            else:
                lo_a, lo_ya, hi_b, hi_yb = x_seed, y_seed, b, yb
        else:
            lo_a, lo_ya, hi_b, hi_yb = a, ya, b, yb
        r1 = _polish_root(f, lo_a, t_star, lo_ya, y_star)
        r2 = _polish_root(f, t_star, hi_b, y_star, hi_yb)
        if is_peak:
            emit_crossing(r1, True)
            emit_crossing(r2, False)
        else:
            emit_crossing(r1, False)
            emit_crossing(r2, True)
        return True

    t_prev2 = None
    y_prev2 = None
    t_prev1 = t0
    y_prev1 = y0
    d_prev1 = deriv_fn(engine, t0) if has_deriv else None
    rescued_right_of = -math.inf

    for i in range(1, n_steps + 1):
        if len(intervals) >= max_intervals:
            break
        t_cur = jd_end if i == n_steps else jd_start + (span * i) / n_steps
        y_cur = f(t_cur)
        d_cur = deriv_fn(engine, t_cur) if has_deriv else None

        if (y_prev1 < 0.0) != (y_cur < 0.0):
            edge = _polish_root(f, t_prev1, t_cur, y_prev1, y_cur)
            emit_crossing(edge, y_cur >= 0.0)
        elif has_deriv:
            if y_prev1 < 0.0 and y_cur < 0.0 and d_prev1 > 0.0 and d_cur < 0.0:
                rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, None, None, True)
            elif y_prev1 >= 0.0 and y_cur >= 0.0 and d_prev1 < 0.0 and d_cur > 0.0:
                rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, None, None, False)
        else:
            # Left boundary bracket [t_0, t_1]
            if i == 1:
                if y_prev1 < 0.0 and y_cur < 0.0:
                    if y_prev1 > y_cur:
                        if rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, None, None, True):
                            rescued_right_of = t_cur
                    elif y_prev1 == y_cur:
                        tm = 0.5 * (t_prev1 + t_cur)
                        ym = f(tm)
                        if ym >= 0.0:
                            r1 = _polish_root(f, t_prev1, tm, y_prev1, ym)
                            r2 = _polish_root(f, tm, t_cur, ym, y_cur)
                            emit_crossing(r1, True)
                            emit_crossing(r2, False)
                            rescued_right_of = t_cur
                        elif ym > y_prev1:
                            if rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, tm, ym, True):
                                rescued_right_of = t_cur
                elif y_prev1 >= 0.0 and y_cur >= 0.0:
                    if y_prev1 < y_cur:
                        if rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, None, None, False):
                            rescued_right_of = t_cur
                    elif y_prev1 == y_cur:
                        tm = 0.5 * (t_prev1 + t_cur)
                        ym = f(tm)
                        if ym < 0.0:
                            r1 = _polish_root(f, t_prev1, tm, y_prev1, ym)
                            r2 = _polish_root(f, tm, t_cur, ym, y_cur)
                            emit_crossing(r1, False)
                            emit_crossing(r2, True)
                            rescued_right_of = t_cur
                        elif ym < y_prev1:
                            if rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, tm, ym, False):
                                rescued_right_of = t_cur

            # Interior 3-point bracket [t_{i-2}, t_{i-1}, t_i]
            if i >= 2 and t_prev1 > rescued_right_of:
                if (y_prev2 < 0.0 and y_prev1 < 0.0 and y_cur < 0.0
                        and y_prev1 > y_prev2 and y_prev1 >= y_cur):
                    if rescue_bracket(t_prev2, y_prev2, t_cur, y_cur, t_prev1, y_prev1, True):
                        rescued_right_of = t_cur
                elif (y_prev2 >= 0.0 and y_prev1 >= 0.0 and y_cur >= 0.0
                        and y_prev1 < y_prev2 and y_prev1 <= y_cur):
                    if rescue_bracket(t_prev2, y_prev2, t_cur, y_cur, t_prev1, y_prev1, False):
                        rescued_right_of = t_cur

            # Right boundary bracket [t_{N-1}, t_N]
            if i == n_steps and t_cur > rescued_right_of:
                if y_prev1 < 0.0 and y_cur < 0.0:
                    if y_cur > y_prev1:
                        rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, None, None, True)
                    elif y_cur == y_prev1 and i > 1:
                        tm = 0.5 * (t_prev1 + t_cur)
                        ym = f(tm)
                        if ym >= 0.0:
                            r1 = _polish_root(f, t_prev1, tm, y_prev1, ym)
                            r2 = _polish_root(f, tm, t_cur, ym, y_cur)
                            emit_crossing(r1, True)
                            emit_crossing(r2, False)
                        elif ym > y_prev1:
                            rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, tm, ym, True)
                elif y_prev1 >= 0.0 and y_cur >= 0.0:
                    if y_cur < y_prev1:
                        rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, None, None, False)
                    elif y_cur == y_prev1 and i > 1:
                        tm = 0.5 * (t_prev1 + t_cur)
                        ym = f(tm)
                        if ym < 0.0:
                            r1 = _polish_root(f, t_prev1, tm, y_prev1, ym)
                            r2 = _polish_root(f, tm, t_cur, ym, y_cur)
                            emit_crossing(r1, False)
                            emit_crossing(r2, True)
                        elif ym < y_prev1:
                            rescue_bracket(t_prev1, y_prev1, t_cur, y_cur, tm, ym, False)

        t_prev2, y_prev2 = t_prev1, y_prev1
        t_prev1, y_prev1 = t_cur, y_cur
        d_prev1 = d_cur

    if open_start is not None and len(intervals) < max_intervals:
        intervals.append((open_start, jd_end))
    return intervals
