"""astroengine.derived -- standard chart derivations built on the validated
primitives.

These are constructions on top of apparent positions (already checked against
Swiss Ephemeris), so this layer is time-mapping, arithmetic, and lookup tables,
not new ephemeris.

  Slice 1 (chart derivations): returns, secondary progressions, solar arc,
  composite, Davison.
  Slice 2 (transforms + tables): harmonics, antiscia, declination aspects,
  out-of-bounds, dignities, sect.

Conventions:
- Secondary progressions and solar arc use the mean tropical year for the
  day-for-a-year mapping; solar arc is the true progressed-Sun arc, applied
  forward to every natal point.
- Composite is the midpoint method (shorter-arc midpoint of each pair).
- Davison is a real chart at the midpoint in time and place.
- Out-of-bounds compares declination to the mean obliquity (the tropics).
- A chart is diurnal when the Sun is above the horizon.
"""
from .core import DEG, jd_tt, mean_obliquity
from .events import crossings
from .pheno import az_alt
from .chart import ASPECTS, BODIES, DEFAULT_ORBS, NOT_ASPECTABLE, SIGNS
from .electional import aspect_phase, house_of

TROPICAL_YEAR = 365.24219  # mean tropical year, days


def _wrap360(x):
    return x % 360.0


def _sign_index(sign):
    return sign if isinstance(sign, int) else SIGNS.index(sign)


def midpoint_lon(a, b):
    """Shorter-arc midpoint of two longitudes (degrees)."""
    d = ((b - a + 180.0) % 360.0) - 180.0  # signed shortest a -> b
    return (a + d / 2.0) % 360.0


# ----------------------------------------------------------------- returns
def returns(engine, body, natal_jd, jd_start, jd_end, zodiac="tropical",
            max_hits=60):
    """UT JDs in [jd_start, jd_end] when `body` returns to its natal longitude.
    Outer-planet returns can show three crossings around a retrograde loop."""
    natal_lon = engine.longitude(body, natal_jd, zodiac=zodiac)
    return crossings(engine, body, natal_lon, jd_start, jd_end,
                     zodiac=zodiac, max_hits=max_hits)


def solar_return(engine, natal_jd, jd_start, jd_end, zodiac="tropical"):
    return returns(engine, "sun", natal_jd, jd_start, jd_end, zodiac=zodiac)


def lunar_return(engine, natal_jd, jd_start, jd_end, zodiac="tropical"):
    return returns(engine, "moon", natal_jd, jd_start, jd_end, zodiac=zodiac)


# ------------------------------------------------- secondary progressions
def progressed_jd(natal_jd, target_jd, year_length=TROPICAL_YEAR):
    """The JD whose real positions are the secondary-progressed positions for
    the age (target_jd - natal_jd): one day of motion per year of life."""
    return natal_jd + (target_jd - natal_jd) / year_length


def progressed_longitude(engine, body, natal_jd, target_jd,
                         year_length=TROPICAL_YEAR, zodiac="tropical"):
    return engine.longitude(body, progressed_jd(natal_jd, target_jd, year_length),
                            zodiac=zodiac)


# ----------------------------------------------------------- solar arc
def solar_arc(engine, natal_jd, target_jd, year_length=TROPICAL_YEAR,
              zodiac="tropical"):
    """Solar-arc direction angle (degrees, forward): the secondary-progressed
    Sun's motion from the natal Sun. Add it to any natal point to direct it."""
    pjd = progressed_jd(natal_jd, target_jd, year_length)
    natal_sun = engine.longitude("sun", natal_jd, zodiac=zodiac)
    prog_sun = engine.longitude("sun", pjd, zodiac=zodiac)
    return (prog_sun - natal_sun) % 360.0  # Sun only moves forward


def directed_longitude(engine, body, natal_jd, target_jd,
                       year_length=TROPICAL_YEAR, zodiac="tropical"):
    arc = solar_arc(engine, natal_jd, target_jd, year_length, zodiac)
    return (engine.longitude(body, natal_jd, zodiac=zodiac) + arc) % 360.0


# ----------------------------------------------------------- composite
def composite_longitudes(engine, jd_a, jd_b, bodies, zodiac="tropical"):
    """Midpoint-method composite: shorter-arc midpoint of each body's two
    longitudes. Angles compose the same way via midpoint_lon."""
    out = {}
    for body in bodies:
        la = engine.longitude(body, jd_a, zodiac=zodiac)
        lb = engine.longitude(body, jd_b, zodiac=zodiac)
        out[body] = midpoint_lon(la, lb)
    return out


# ----------------------------------------------------------- davison
def davison_params(jd_a, jd_b, lat_a, lon_east_a, lat_b, lon_east_b):
    """Time and place for a Davison chart: temporal midpoint and geographic
    midpoint (mean latitude, shorter-arc mean longitude). Returns
    (jd, lat, lon_east)."""
    mid_jd = 0.5 * (jd_a + jd_b)
    mid_lat = 0.5 * (lat_a + lat_b)
    mid_lon = midpoint_lon(lon_east_a % 360.0, lon_east_b % 360.0)
    if mid_lon > 180.0:
        mid_lon -= 360.0
    return mid_jd, mid_lat, mid_lon


# ----------------------------------------------------------- harmonics
def harmonic_longitude(lon, n):
    """The nth-harmonic longitude of a point: lon * n, wrapped to 360."""
    return (lon * n) % 360.0


def harmonic_chart(engine, jd, bodies, n, zodiac="tropical"):
    return {b: harmonic_longitude(engine.longitude(b, jd, zodiac=zodiac), n)
            for b in bodies}


# ----------------------------------------------------------- antiscia
def antiscion(lon):
    """Reflection across the solstice (Cancer-Capricorn) axis."""
    return (180.0 - lon) % 360.0


def contra_antiscion(lon):
    """Reflection across the equinox (Aries-Libra) axis."""
    return (-lon) % 360.0


# ------------------------------------------------- declination aspects
def declination_aspect(dec_a, dec_b, orb=1.0):
    """Classify two declinations: 'parallel' (same value), 'contraparallel'
    (equal and opposite), or None."""
    if abs(dec_a - dec_b) <= orb:
        return "parallel"
    if abs(dec_a + dec_b) <= orb:
        return "contraparallel"
    return None


def declination_aspects(engine, bodies, jd, orb=1.0):
    """Parallel / contraparallel pairs among `bodies` at `jd`."""
    decs = {b: engine.position(b, jd)["dec"] for b in bodies}
    bl = list(bodies)
    out = []
    for i in range(len(bl)):
        for j in range(i + 1, len(bl)):
            kind = declination_aspect(decs[bl[i]], decs[bl[j]], orb)
            if kind:
                out.append({"a": bl[i], "b": bl[j], "kind": kind})
    return out


# ----------------------------------------------------------- out of bounds
def out_of_bounds_margin(engine, body, jd):
    """|declination| minus the mean obliquity, in degrees. Positive when the
    body is out of bounds (beyond the tropics)."""
    dec = engine.position(body, jd)["dec"]
    eps = mean_obliquity(jd_tt(jd)) / DEG
    return abs(dec) - eps


def out_of_bounds(engine, body, jd):
    return out_of_bounds_margin(engine, body, jd) > 0.0


# ----------------------------------------------------------- dignities
# Sign indices: 0=Aries .. 11=Pisces.
DOMICILE = {
    "sun": [4], "moon": [3], "mercury": [2, 5], "venus": [1, 6],
    "mars": [0, 7], "jupiter": [8, 11], "saturn": [9, 10],
}
EXALTATION = {
    "sun": 0, "moon": 1, "mercury": 5, "venus": 11,
    "mars": 9, "jupiter": 3, "saturn": 6,
}


def dignities(body, sign):
    """Essential dignities of `body` in `sign` (index or name): any of
    domicile, exaltation, detriment, fall. Detriment and fall are the signs
    opposite domicile and exaltation."""
    idx = _sign_index(sign)
    dom = DOMICILE.get(body, [])
    out = []
    if idx in dom:
        out.append("domicile")
    if EXALTATION.get(body) == idx:
        out.append("exaltation")
    if idx in [(d + 6) % 12 for d in dom]:
        out.append("detriment")
    if body in EXALTATION and (EXALTATION[body] + 6) % 12 == idx:
        out.append("fall")
    return out


def dignity_of(engine, body, jd, zodiac="tropical"):
    """Dignities of `body` at its position at `jd`."""
    lon = engine.longitude(body, jd, zodiac=zodiac)
    return dignities(body, int(lon // 30) % 12)


# ----------------------------------------------------------- sect
DIURNAL = {"sun", "jupiter", "saturn"}
NOCTURNAL = {"moon", "venus", "mars"}


def is_day_chart(engine, jd, lat, lon_east):
    """Diurnal when the Sun is above the horizon at the given place."""
    sun = engine.position("sun", jd)
    _, alt = az_alt(sun["lon"], sun["lat"], jd, lat, lon_east)
    return alt > 0.0


def planetary_sect(body):
    """A planet's sect: 'diurnal', 'nocturnal', or None (Mercury and points
    have no fixed sect)."""
    if body in DIURNAL:
        return "diurnal"
    if body in NOCTURNAL:
        return "nocturnal"
    return None


def in_sect(body, day_chart):
    """True when a diurnal planet is in a day chart, or a nocturnal planet in a
    night chart. None for planets without a fixed sect."""
    s = planetary_sect(body)
    if s is None:
        return None
    return (s == "diurnal") == bool(day_chart)


# ----------------------------------------- return charts & progressions
PROGRESSED_LUNATION_PHASES = (
    "new", "crescent", "first_quarter", "gibbous",
    "full", "disseminating", "last_quarter", "balsamic",
)
PROGRESSED_INNER_BODIES = ("sun", "moon", "mercury", "venus", "mars")
PROGRESSED_NATAL_BODIES = (
    "sun", "moon", "mercury", "venus", "mars",
    "jupiter", "saturn", "uranus", "neptune", "pluto",
)
SOLAR_ARC_PLANETS = PROGRESSED_NATAL_BODIES
SOLAR_ARC_ASPECTS = {"conjunction": 0.0, "square": 90.0, "opposition": 180.0}


def return_chart_points(return_chart, return_kind="solar"):
    """Key points of a Solar or Lunar Return chart matching TS `returnChart`
    projection: Ascendant sign, Sun sign/house (solar return only), and Moon
    sign/house."""
    if return_kind not in ("solar", "lunar"):
        raise ValueError(f"unknown return_kind {return_kind!r}")
    cusps = return_chart["cusps"]
    asc_lon = return_chart["angles"]["asc"] % 360.0
    out = {
        "return_kind": return_kind,
        "asc": {"lon": asc_lon, "sign": SIGNS[int(asc_lon // 30) % 12]},
    }
    bodies = return_chart["bodies"]
    if return_kind == "solar" and "sun" in bodies:
        sun = bodies["sun"]
        sun_lon = sun["lon"] % 360.0
        out["sun"] = {
            "lon": sun_lon,
            "sign": sun["sign"],
            "house": house_of(sun_lon, cusps),
        }
    if "moon" in bodies:
        moon = bodies["moon"]
        moon_lon = moon["lon"] % 360.0
        out["moon"] = {
            "lon": moon_lon,
            "sign": moon["sign"],
            "house": house_of(moon_lon, cusps),
        }
    return out


def progressed_lunation_phase(sun_lon, moon_lon):
    """Eight-phase secondary-progressed lunation cycle (45° bins from the
    progressed Moon's elongation ahead of the progressed Sun)."""
    elongation = (moon_lon - sun_lon) % 360.0
    return PROGRESSED_LUNATION_PHASES[int(elongation // 45.0) % 8]


def progressed_placements(natal, progressed):
    """Progressed Sun/Moon sign and natal house, plus progressed lunation phase
    (mirrors TS `interpretationContext(..., { progressed })`)."""
    cusps = natal["cusps"]
    pb = progressed["bodies"]
    out = {}
    if "sun" in pb:
        s = pb["sun"]
        slon = s["lon"] % 360.0
        out["sun"] = {
            "lon": slon, "sign": s["sign"], "house": house_of(slon, cusps),
        }
    if "moon" in pb:
        m = pb["moon"]
        mlon = m["lon"] % 360.0
        out["moon"] = {
            "lon": mlon, "sign": m["sign"], "house": house_of(mlon, cusps),
        }
    if "sun" in pb and "moon" in pb:
        out["lunation_phase"] = progressed_lunation_phase(
            pb["sun"]["lon"], pb["moon"]["lon"],
        )
    return out


def progressed_aspects(natal, progressed, max_orb=1.0, prog_bodies=None,
                       natal_bodies=None, aspects=None):
    """Secondary-progressed inner-planet aspects to natal planets within
    ``max_orb`` degrees (mirrors TS `interpretationContext(..., { progressed })`)."""
    p_names = PROGRESSED_INNER_BODIES if prog_bodies is None else prog_bodies
    n_names = PROGRESSED_NATAL_BODIES if natal_bodies is None else natal_bodies
    table = ASPECTS if aspects is None else aspects
    out = []
    for p_body in p_names:
        pp = progressed["bodies"].get(p_body)
        if pp is None:
            continue
        for n_body in n_names:
            np = natal["bodies"].get(n_body)
            if np is None:
                continue
            sep = abs(((pp["lon"] - np["lon"] + 180.0) % 360.0) - 180.0)
            for asp, angle in table.items():
                orb_raw = abs(sep - angle)
                if orb_raw > max_orb:
                    continue
                out.append({
                    "body": p_body,
                    "natal": n_body,
                    "aspect": asp,
                    "orb": round(orb_raw, 2),
                })
    return out


def solar_arc_contacts(natal, arc_deg, max_orb=1.0, bodies=None, aspects=None):
    """Solar-arc directed planets on natal angles (ASC/DSC/MC/IC) and in hard
    aspect (conjunction/square/opposition) to natal planets within ``max_orb``.
    Suppresses self-conjunction (`body == natal` and `aspect == "conjunction"`).
    Returns ``{"angles": [...], "aspects": [...]}``."""
    planets = SOLAR_ARC_PLANETS if bodies is None else bodies
    sa_aspects = SOLAR_ARC_ASPECTS if aspects is None else aspects
    angles = natal["angles"]
    angle_points = (
        ("asc", angles["asc"] % 360.0),
        ("dsc", (angles["asc"] + 180.0) % 360.0),
        ("mc", angles["mc"] % 360.0),
        ("ic", (angles["mc"] + 180.0) % 360.0),
    )
    angle_hits = []
    aspect_hits = []
    for body in planets:
        bp = natal["bodies"].get(body)
        if bp is None:
            continue
        dir_lon = (bp["lon"] + arc_deg) % 360.0
        for angle_name, angle_lon in angle_points:
            orb_raw = abs(((dir_lon - angle_lon + 180.0) % 360.0) - 180.0)
            if orb_raw > max_orb:
                continue
            angle_hits.append({
                "body": body,
                "angle": angle_name,
                "orb": round(orb_raw, 2),
            })
        for natal_body in planets:
            np = natal["bodies"].get(natal_body)
            if np is None:
                continue
            sep = abs(((dir_lon - np["lon"] + 180.0) % 360.0) - 180.0)
            for asp, angle in sa_aspects.items():
                if body == natal_body and asp == "conjunction":
                    continue
                orb_raw = abs(sep - angle)
                if orb_raw > max_orb:
                    continue
                aspect_hits.append({
                    "body": body,
                    "natal": natal_body,
                    "aspect": asp,
                    "orb": round(orb_raw, 2),
                })
    return {"angles": angle_hits, "aspects": aspect_hits}


# ----------------------------------------- south node & point natal aspects
def south_node_longitude(north_lon):
    """Derived South Node longitude: 180° opposite the North Node."""
    return (north_lon + 180.0) % 360.0


def south_node_placement(chart):
    """Derived South Node placement 180° opposite `true_node` (or `mean_node`
    fallback), with cusp house when 12 cusps are present. Returns None if
    neither lunar node is present."""
    north = chart["bodies"].get("true_node") or chart["bodies"].get("mean_node")
    if north is None:
        return None
    lon = south_node_longitude(north["lon"])
    cusps = chart.get("cusps")
    house = house_of(lon, cusps) if cusps and len(cusps) == 12 else None
    return {
        "body": "south_node",
        "lon": lon,
        "sign": SIGNS[int(lon // 30) % 12],
        "sign_deg": lon % 30.0,
        "house": house,
        "retrograde": bool(north.get("retrograde", False)),
    }


def _natal_point_aspects(chart, point_name, aspects=None, orbs=None):
    """Aspects from a single non-aspectable point (`true_node`, `mean_node`,
    `mean_lilith`, `true_lilith`) to all aspectable bodies in `chart`."""
    point = chart["bodies"].get(point_name)
    if point is None:
        return []
    table = ASPECTS if aspects is None else aspects
    out = []
    for body, p in chart["bodies"].items():
        if p is None or body in NOT_ASPECTABLE:
            continue
        e = ((point["lon"] - p["lon"] + 180.0) % 360.0) - 180.0
        sep = abs(e)
        for asp, angle in table.items():
            if orbs is not None and asp in orbs:
                limit = float(orbs[asp])
            elif asp in DEFAULT_ORBS:
                limit = float(DEFAULT_ORBS[asp])
            elif aspects is not None:
                limit = 2.0
            else:
                continue
            orb = abs(sep - angle)
            if orb > limit:
                continue
            orb_r = round(orb, 2)
            signed_orb = sep - angle
            if abs(signed_orb) < 1e-9:
                phase = "exact"
            else:
                d = ((1.0 if signed_orb >= 0.0 else -1.0)
                     * (1.0 if e >= 0.0 else -1.0)
                     * (point["speed"] - p["speed"]))
                phase = "applying" if d < 0.0 else "separating"
            strength = max(0.0, 1.0 - orb_r / limit) if limit > 0.0 else 1.0
            out.append({
                "a": point_name,
                "b": body,
                "aspect": asp,
                "orb": orb_r,
                "phase": phase,
                "strength": strength,
            })
    return out


def natal_node_aspects(chart, aspects=None, orbs=None):
    """Natal aspects for one lunar node (`true_node` if present, else
    `mean_node`, never both) against all aspectable chart bodies. Mirrors TS
    `interpretationContext` nodeAspects / nodeOrbs."""
    node = ("true_node" if "true_node" in chart["bodies"]
            else "mean_node" if "mean_node" in chart["bodies"] else None)
    if node is None:
        return []
    return _natal_point_aspects(chart, node, aspects=aspects, orbs=orbs)


def natal_lilith_aspects(chart, aspects=None, orbs=None):
    """Natal aspects for Black Moon Lilith (`mean_lilith` if present, else
    `true_lilith`, never both) against all aspectable chart bodies. Mirrors TS
    `interpretationContext` includeLilithAspects / lilithAspects / lilithOrbs."""
    lilith = ("mean_lilith" if "mean_lilith" in chart["bodies"]
              else "true_lilith" if "true_lilith" in chart["bodies"] else None)
    if lilith is None:
        return []
    return _natal_point_aspects(chart, lilith, aspects=aspects, orbs=orbs)


# ------------------------------------------- relational (transits/synastry/composite)
def _relational_aspect_hits(lon_a, speed_a, label_a, lon_b, speed_b, label_b,
                            max_orb, orbs, aspects):
    sep = abs(((lon_a - lon_b + 180.0) % 360.0) - 180.0)
    out = []
    for name, angle in aspects.items():
        limit = min(max_orb, orbs.get(name, max_orb))
        orb = abs(sep - angle)
        if orb > limit:
            continue
        orb_r = round(orb, 2)
        out.append({
            "a": label_a,
            "b": label_b,
            "aspect": name,
            "orb": orb_r,
            "phase": aspect_phase(lon_a, speed_a, lon_b, speed_b, angle),
            "strength": max(0.0, 1.0 - orb_r / limit) if limit > 0.0 else 1.0,
        })
    return out


def _select_transit_node(natal, bodies):
    has_true = "true_node" in bodies
    has_mean = "mean_node" in bodies
    nb = natal["bodies"]
    if has_true and "true_node" in nb:
        return "true_node"
    if has_mean and "mean_node" in nb:
        return "mean_node"
    if "true_node" in nb:
        return "true_node"
    if "mean_node" in nb:
        return "mean_node"
    if has_true:
        return "true_node"
    if has_mean:
        return "mean_node"
    return "true_node"


def transit_aspects(natal, engine, transit_jd, max_orb=3.0, zodiac=None,
                    orbs=None, bodies=None, aspects=None, include_node=False):
    """Transiting bodies aspecting a natal chart at ``transit_jd``.

    Matches TS ``relational.transitAspects``: custom ``aspects`` table support
    (missing orb entries fall back to ``max_orb``) and opt-in ``include_node``
    (admits ``true_node`` if present else ``mean_node``, never both)."""
    orbs_table = DEFAULT_ORBS if orbs is None else orbs
    aspect_table = ASPECTS if aspects is None else aspects
    zodiac = natal["zodiac"] if zodiac is None else zodiac
    body_list = list(BODIES) if bodies is None else list(bodies)

    natal_bodies = [
        b for b in body_list
        if b in natal["bodies"] and b not in NOT_ASPECTABLE
    ]
    node = ("true_node" if "true_node" in natal["bodies"]
            else "mean_node" if "mean_node" in natal["bodies"] else None)
    if node and (node in body_list or include_node) and node not in natal_bodies:
        natal_bodies.append(node)

    transiting_bodies = [tb for tb in body_list if tb not in NOT_ASPECTABLE]
    if include_node:
        t_node = _select_transit_node(natal, body_list)
        if t_node not in transiting_bodies:
            transiting_bodies.append(t_node)

    out = []
    for tb in transiting_bodies:
        tp = engine.position(tb, transit_jd, zodiac=zodiac)
        natal_house = house_of(tp["lon"], natal["cusps"])
        for nb in natal_bodies:
            n_lon = natal["bodies"][nb]["lon"]
            for hit in _relational_aspect_hits(
                tp["lon"], tp["speed"], tb, n_lon, 0.0, nb,
                max_orb, orbs_table, aspect_table,
            ):
                out.append({
                    "transit": hit["a"],
                    "natal": hit["b"],
                    "aspect": hit["aspect"],
                    "orb": hit["orb"],
                    "phase": hit["phase"],
                    "strength": hit["strength"],
                    "natal_house": natal_house,
                })
    return out


def transit_houses(natal, engine, transit_jd, zodiac=None, bodies=None,
                   include_node=False):
    """Transiting bodies' natal-house placements at ``transit_jd``. Mirrors TS
    ``relational.transitHouses`` (including opt-in ``include_node``)."""
    zodiac = natal["zodiac"] if zodiac is None else zodiac
    body_list = list(BODIES) if bodies is None else list(bodies)
    transiting_bodies = [tb for tb in body_list if tb not in NOT_ASPECTABLE]
    if include_node:
        t_node = _select_transit_node(natal, body_list)
        if t_node not in transiting_bodies:
            transiting_bodies.append(t_node)
    out = []
    for tb in transiting_bodies:
        tp = engine.position(tb, transit_jd, zodiac=zodiac)
        out.append({
            "body": tb,
            "house": house_of(tp["lon"], natal["cusps"]),
            "lon": tp["lon"],
        })
    return out


def synastry_aspects(chart_a, chart_b, max_orb=4.0, orbs=None, aspects=None,
                     include_node=False, bodies=None):
    """Inter-chart aspects between two natal charts (ordered pairs: ``a`` from
    ``chart_a``, ``b`` from ``chart_b``). Mirrors TS ``relational.synastryAspects``
    with custom ``aspects`` and opt-in ``include_node``."""
    orbs_table = DEFAULT_ORBS if orbs is None else orbs
    aspect_table = ASPECTS if aspects is None else aspects
    source_bodies = list(BODIES) if bodies is None else list(bodies)
    base_bodies = [
        b for b in source_bodies
        if b in chart_a["bodies"] and b in chart_b["bodies"]
        and b not in NOT_ASPECTABLE
    ]
    bodies_a = list(base_bodies)
    bodies_b = list(base_bodies)
    if include_node:
        node_a = ("true_node" if "true_node" in chart_a["bodies"]
                  else "mean_node" if "mean_node" in chart_a["bodies"] else None)
        node_b = ("true_node" if "true_node" in chart_b["bodies"]
                  else "mean_node" if "mean_node" in chart_b["bodies"] else None)
        if node_a and node_a not in bodies_a:
            bodies_a.append(node_a)
        if node_b and node_b not in bodies_b:
            bodies_b.append(node_b)
    out = []
    for ba in bodies_a:
        la = chart_a["bodies"][ba]["lon"]
        for bb in bodies_b:
            lb = chart_b["bodies"][bb]["lon"]
            for hit in _relational_aspect_hits(
                la, 0.0, ba, lb, 0.0, bb, max_orb, orbs_table, aspect_table,
            ):
                out.append({
                    "a": hit["a"],
                    "b": hit["b"],
                    "aspect": hit["aspect"],
                    "orb": hit["orb"],
                    "strength": hit["strength"],
                })
    return out


def synastry_overlays(chart_a, chart_b):
    """House overlays both ways between two charts. Mirrors TS
    ``relational.synastryOverlays``."""
    bodies = [b for b in BODIES if b in chart_a["bodies"] and b in chart_b["bodies"]]
    return {
        "a_in_b": {b: house_of(chart_a["bodies"][b]["lon"], chart_b["cusps"]) for b in bodies},
        "b_in_a": {b: house_of(chart_b["bodies"][b]["lon"], chart_a["cusps"]) for b in bodies},
    }


def composite_aspects(engine, jd_a, jd_b, bodies=None, orbs=None,
                      zodiac="tropical", aspects=None):
    """Aspects among the bodies of a midpoint-composite chart. Mirrors TS
    ``relational.compositeAspects``: custom ``aspects`` defaults unmapped minor
    orbs to 2°, and one lunar node (`true_node` else `mean_node`) is admitted."""
    body_list = list(BODIES) if bodies is None else list(bodies)
    aspect_table = ASPECTS if aspects is None else aspects
    orb_table = {**DEFAULT_ORBS, **(orbs or {})}
    lons = composite_longitudes(engine, jd_a, jd_b, body_list, zodiac=zodiac)
    node = ("true_node" if "true_node" in body_list
            else "mean_node" if "mean_node" in body_list else None)
    names = [
        b for b in body_list
        if (b not in NOT_ASPECTABLE or b == node) and b in lons
    ]
    out = []
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            sep = abs(((lons[a] - lons[b] + 180.0) % 360.0) - 180.0)
            for asp, angle in aspect_table.items():
                limit = orb_table.get(asp, 2.0 if aspects is not None else None)
                if limit is None:
                    continue
                orb = abs(sep - angle)
                if orb > limit:
                    continue
                orb_r = round(orb, 2)
                out.append({
                    "a": a,
                    "b": b,
                    "aspect": asp,
                    "orb": orb_r,
                    "strength": max(0.0, 1.0 - orb_r / limit) if limit > 0.0 else 1.0,
                })
    return out
