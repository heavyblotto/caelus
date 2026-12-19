"""astroengine.chart -- public API: natal charts, aspects, retrogrades."""
import math
from . import core
from .core import (Vsop, jd_tt, julian_day, planet_apparent, sun_apparent,
                   moon_apparent, pluto_apparent, mean_node, true_node,
                   equatorial, ayanamsa, mean_lilith, topocentric_ecl,
                   true_obliquity, nutation, DEG)
from . import houses as H
from .ranges import chart_warnings as _chart_warnings
from .world import (
    EARTH_WORLD_FRAME,
    is_earth_builtin_world,
    world_apparent_direction,
)

BODIES = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn",
          "uranus", "neptune", "pluto", "chiron", "mean_node", "true_node"]

# Computable on request (not in the default chart set). Asteroids load
# lazily from their Chebyshev packs (Horizons fits, 1850-2150).
ASTEROIDS = ["ceres", "pallas", "juno", "vesta", "pholus"]
URANIANS = ["cupido", "hades", "zeus", "kronos", "apollon", "admetos",
            "vulkanus", "poseidon"]
# Planets whose VSOP87D series a Horizons-fit Chebyshev pack may supersede
# when `{body}_cheb.json` is on disk (fit_planet.py; the Pluto pattern).
PLANET_PACK_BODIES = {"mercury", "venus", "mars", "jupiter", "saturn",
                      "uranus", "neptune"}
EXTRA_BODIES = (["mean_lilith", "true_lilith", "intp_apog"]
                + ASTEROIDS + URANIANS)

# Points: excluded from aspect search by default.
NOT_ASPECTABLE = {"mean_node", "true_node", "mean_lilith", "true_lilith",
                  "intp_apog"}

SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra",
         "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]

ASPECTS = {"conjunction": 0, "sextile": 60, "square": 90, "trine": 120, "opposition": 180}
DEFAULT_ORBS = {"conjunction": 8, "sextile": 4, "square": 7, "trine": 7, "opposition": 8}

KM_PER_AU = 149597870.7

HOUSE_FNS = {
    "porphyry": None, "equal": None, "whole_sign": None, "placidus": None,  # legacy paths
    "koch": H.houses_koch,
    "regiomontanus": H.houses_regiomontanus,
    "campanus": H.houses_campanus,
    "alcabitius": H.houses_alcabitius,
    "morinus": H.houses_morinus,
    "meridian": H.houses_meridian,
    "polich_page": H.houses_polich_page,
    "vehlow": H.houses_vehlow,
}
HOUSE_SYSTEMS = list(HOUSE_FNS.keys())


# Star-anchored ayanamsas: the named star sits at the fixed sidereal
# longitude by definition (Galactic Center at 0 Sagittarius; Spica at
# 0 Libra "citra").
STAR_AYANAMSAS = {"galcent_0sag": ("Galactic Center", 240.0),
                  "true_citra": ("Spica", 180.0)}


def _parse_zodiac(zodiac):
    """'tropical' or 'sidereal:<ayanamsa>' -> ayanamsa mode or None."""
    if zodiac == "tropical":
        return None
    if zodiac.startswith("sidereal:"):
        mode = zodiac[len("sidereal:"):]
        if mode in core.AYANAMSA_J2000 or mode in STAR_AYANAMSAS:
            return mode
    raise ValueError(f"unknown zodiac {zodiac!r}")


class _SlabSet:
    """Several Chebyshev slabs of one body served as one: each instant goes
    to the slab that covers it, the default pack first."""

    def __init__(self, packs):
        self.packs = packs

    def xyz(self, jd):
        for p in self.packs:
            if p.jd0 <= jd <= p.jd1:
                return p.xyz(jd)
        return self.packs[0].xyz(jd)  # the canonical ValueError

    def xyz_vel(self, jd):
        for p in self.packs:
            if p.jd0 <= jd <= p.jd1:
                return p.xyz_vel(jd)
        return self.packs[0].xyz_vel(jd)  # the canonical ValueError


_KEEP = object()


class Engine:
    def __init__(self, level="full"):
        self.vsop = Vsop(level)
        self._packs = {}
        self._era_packs = {}
        self._slab_sets = {}
        self._runtime = set()
        # certificates of bodies registered by astroengine.minted, by id
        self.minted = {}
        self.world = EARTH_WORLD_FRAME
        self._world_system = None
        self._synthetic_systems = []

    def with_world(self, world, system=_KEEP):
        """Return a lightweight, non-mutating Engine view bound to `world`
        (and optional hierarchical `SyntheticSystem`). Shares VSOP data and
        loaded Chebyshev/era packs with the parent Engine without mutating it.
        Omitting `system` inherits any `SyntheticSystem` bound on the parent
        view; passing `system=None` clears it."""
        view = Engine.__new__(Engine)
        view.vsop = self.vsop
        view._packs = dict(self._packs)
        view._era_packs = self._era_packs
        view._slab_sets = self._slab_sets
        view._runtime = set(self._runtime)
        view.minted = dict(self.minted)
        view.world = world
        view._synthetic_systems = list(self._synthetic_systems)
        if system is _KEEP:
            view._world_system = self._world_system
        else:
            view._world_system = system
            if system is not None:
                from .synthetic import register_synthetic_system
                register_synthetic_system(view, system)
        return view

    def _has_pluto_pack(self):
        """True when a wide-range Pluto Chebyshev pack is available on disk."""
        return self._has_pack("pluto")

    def _has_pack(self, body):
        """True when a `{body}_cheb` Chebyshev pack is on disk, binary or
        JSON."""
        return core.pack_path(f"{body}_cheb") is not None

    def _era_slabs(self, body):
        """Lazy-load a body's era slabs (deep-time R1): `{body}_cheb.{era}.json`
        beside the default pack."""
        if body not in self._era_packs:
            import os
            from .chebyshev import ChebSeries
            out = []
            for era in core.ERA_SLABS:
                path = core.pack_path(f"{body}_cheb.{era}")
                if path:
                    out.append(ChebSeries.load(path))
            self._era_packs[body] = out
        return self._era_packs[body]

    def _pack_at(self, body, jde):
        """The slab covering jde: the default pack first, then the era slabs
        (deep-time R1 -- the boundary instant belongs to the default slab, and
        the slabs agree there by the pack build's boundary guarantee). Kepler
        bodies have no span and serve every epoch as before. Raises ValueError
        when no slab covers the instant, as the single-pack path always did."""
        has_default = self._has_pack(body)
        slabs = self._era_slabs(body)
        if has_default or slabs:
            if has_default:
                pack = self._pack(body)
                if pack.jd0 <= jde <= pack.jd1:
                    return self._slab_set(body) if slabs else pack
                for slab in slabs:
                    if slab.jd0 <= jde <= slab.jd1:
                        return self._slab_set(body)
                pack.xyz(jde)  # the canonical ValueError naming the fitted range
            for slab in slabs:
                if slab.jd0 <= jde <= slab.jd1:
                    return self._slab_set(body)
            raise ValueError(
                f"jd {jde} outside fitted range (no era slab covers it)")
        return self._pack(body)

    def register_source(self, body, source):
        """Register a heliocentric ecliptic-J2000 xyz source (anything with
        xyz(jde) in AU, such as a ChebSeries) under a body id. The body then
        goes through the same apparent-place pipeline as the shipped
        asteroids. Mirrors Engine.registerSource in the TypeScript engine."""
        self._packs[body] = source
        self._runtime.add(body)
        return self

    def _slab_set(self, body):
        """A body's default pack and era slabs as one source. The apparent
        place of an instant is assembled from the body's position a light-time
        earlier, and within a light-time of a slab boundary that earlier
        instant lies in the neighbouring slab; a single slab chosen for the
        instant itself cannot serve it."""
        if body not in self._slab_sets:
            packs = ([self._pack(body)] if self._has_pack(body) else []) + self._era_slabs(body)
            self._slab_sets[body] = _SlabSet(packs)
        return self._slab_sets[body]

    def _pack(self, body):
        if body not in self._packs:
            import json
            import os
            if body in URANIANS:
                with open(os.path.join(core.DATA, "uranian_kepler.json")) as f:
                    pack = json.load(f)
                for name, els in pack["bodies"].items():
                    self._packs[name] = core.KeplerOrbit(els, pack["epoch"])
            else:
                from .chebyshev import ChebSeries
                path = core.pack_path(f"{body}_cheb")
                if not path:
                    raise ValueError(f"no data pack for {body!r}")
                self._packs[body] = ChebSeries.load(path)
        return self._packs[body]

    def _ecliptic(self, body, jde):
        """Apparent geocentric (lon rad, lat rad, dist AU or None)."""
        if not is_earth_builtin_world(self.world):
            raise ValueError(
                "ecliptic is Earth-only in v0.27; use position() or longitude() on a non-Earth WorldFrame")
        if body == "sun":
            return sun_apparent(self.vsop, jde)
        if body == "moon":
            if core.moon_in_precise_range(jde):
                lon, lat, km = core.moon_apparent_precise(jde)
            else:
                lon, lat, km = moon_apparent(jde)
            return lon, lat, km / KM_PER_AU
        if body == "pluto":
            # A wide-range Chebyshev pack when one is present (same heliocentric
            # pipeline as the small bodies), else the Meeus ch.37 series (valid
            # 1885-2099, accuracy degrades outside).
            if self._has_pluto_pack() or self._era_slabs("pluto"):
                return core.smallbody_apparent(self.vsop, self._pack_at("pluto", jde), jde)
            return pluto_apparent(self.vsop, jde)
        if body == "chiron":
            return core.chiron_apparent(self.vsop, jde)
        if body == "mean_node":
            return mean_node(jde), 0.0, None
        if body == "true_node":
            if core.moon_in_precise_range(jde):
                return core.true_node_precise(jde), 0.0, None
            return true_node(jde), 0.0, None
        if body == "mean_lilith":
            lon, lat = mean_lilith(jde)
            return lon, lat, None
        if body == "true_lilith":
            if core.moon_in_precise_range(jde):
                lon, lat, km = core.osc_apogee_precise(jde)
            else:
                lon, lat, km = core.osc_apogee_series(jde)
            return lon, lat, km / KM_PER_AU
        if body == "intp_apog":
            # Interpolated ("natural") lunar apogee: a spline through the
            # Moon's real apogee passages, refit as a Chebyshev pack (concept:
            # Swiss Ephemeris General Documentation, Dieter Koch; construction:
            # fit_intp_apog.py, from the engine's own DE-derived precise Moon).
            # The pack stores true-ecliptic-of-date unit vectors, so no
            # precession/light-time/aberration applies -- like the Lilith
            # points. Raises ValueError outside the fitted range.
            x, y, z = self._pack("intp_apog").xyz(jde)
            r = math.sqrt(x * x + y * y + z * z)
            lon = math.atan2(y, x) % (2 * math.pi)
            return lon, math.asin(z / r), None
        if body in ASTEROIDS or body in URANIANS or body in self._runtime:
            return core.smallbody_apparent(self.vsop, self._pack(body), jde)
        if body in PLANET_PACK_BODIES and (self._has_pack(body) or self._era_slabs(body)):
            # A wide-range Chebyshev pack (fit to the Horizons/DE441 system
            # barycenter -- fit_planet.py) supersedes the VSOP87D series when
            # present, exactly the Pluto pattern: VSOP87 represents DE200 and
            # drifts to 3-17" against the modern ephemeris at the 1000/3000
            # edges (range-expansion.md); the pack pins the source itself.
            # Inert until a pack is minted: no pack, no behaviour change. The
            # covering era slab is chosen per instant (deep-time R1).
            return core.smallbody_apparent(self.vsop, self._pack_at(body, jde), jde)
        return planet_apparent(self.vsop, body, jde)

    def _ayan_shift(self, jde, mode):
        """Degrees to subtract from a true-equinox tropical longitude."""
        if mode in STAR_AYANAMSAS:
            name, anchor = STAR_AYANAMSAS[mode]
            from . import stars as ST
            lon, _ = ST.star_apparent(self.vsop, ST.catalog()["stars"][name], jde)
            return (lon / DEG - anchor) % 360
        return (nutation(jde)[0] / DEG + ayanamsa(jde, mode)) % 360

    def fixed_star(self, name, jd_ut, zodiac="tropical"):
        """Apparent place of a catalog star: lon/lat/ra/dec (deg), sign, mag."""
        if not is_earth_builtin_world(self.world):
            raise ValueError("fixed_star is Earth-only in v0.27")
        from . import stars as ST
        s = ST.catalog()["stars"][name]
        mode = _parse_zodiac(zodiac)
        jde = jd_tt(jd_ut)
        lon_r, lat_r = ST.star_apparent(self.vsop, s, jde)
        ra, dec = equatorial(lon_r, lat_r, true_obliquity(jde))
        lon = lon_r / DEG
        if mode is not None:
            lon = (lon - self._ayan_shift(jde, mode)) % 360
        return {"lon": lon, "lat": lat_r / DEG, "ra": ra / DEG, "dec": dec / DEG,
                "mag": s["mag"], "sign": SIGNS[int(lon // 30)], "sign_deg": lon % 30}

    def stars(self):
        from . import stars as ST
        return sorted(ST.catalog()["stars"])

    @staticmethod
    def _norm_observer(obs):
        if obs is None:
            return None
        if isinstance(obs, dict):
            return (
                float(obs["lat"]),
                float(obs.get("lonEast", obs.get("lon_east", 0.0))),
                float(obs.get("altM", obs.get("alt_m", obs.get("elevationM", 0.0)))),
            )
        if len(obs) == 2:
            return (float(obs[0]), float(obs[1]), 0.0)
        return (float(obs[0]), float(obs[1]), float(obs[2]))

    def _lon_lat_only(self, body, jd_ut, mode, topo):
        if not is_earth_builtin_world(self.world):
            if mode is not None:
                raise ValueError("sidereal ayanamsa is only defined on Earth world frames")
            res = world_apparent_direction(
                self, body, jd_ut, world=self.world,
                observer=self._norm_observer(topo), system=self._world_system,
            )
            return res["lon_rad"] / DEG, res["lat_rad"] / DEG
        jde = jd_tt(jd_ut)
        lon, lat, dist = self._ecliptic(body, jde)
        if topo is not None and dist is not None:
            lst = (H.gast(jd_ut) + topo[1] * DEG) % (2 * math.pi)
            lon, lat, dist = topocentric_ecl(lon, lat, dist, lst,
                                             topo[0] * DEG, topo[2],
                                             true_obliquity(jde))
        lon_deg = lon / DEG
        if mode is not None:
            lon_deg = (lon_deg - self._ayan_shift(jde, mode)) % 360
        return lon_deg, lat / DEG

    def _lon_only(self, body, jd_ut, mode, topo):
        return self._lon_lat_only(body, jd_ut, mode, topo)[0]

    def longitude(self, body, jd_ut, zodiac="tropical", topocentric=False, observer=None):
        """Apparent geocentric ecliptic longitude (deg). Tropical: true
        equinox of date. Sidereal: mean equinox minus ayanamsa."""
        mode = _parse_zodiac(zodiac)
        topo = observer if topocentric else None
        return self._lon_only(body, jd_ut, mode, topo)

    def heliocentric(self, body, jd_ut):
        """Geometric heliocentric ecliptic of date (deg, deg, AU)."""
        jde = jd_tt(jd_ut)
        if body == "pluto" and not self._has_pluto_pack():
            l, b, r = core.pluto_heliocentric(jde)
            l, b = core._precess_ecliptic(l, b, core.J2000, jde)
        elif body == "chiron":
            if core._CHIRON is None:
                core.chiron_apparent(self.vsop, jde)  # loads the fit
            x, y, z = core._CHIRON.xyz(jde)
            r = math.sqrt(x * x + y * y + z * z)
            l = math.atan2(y, x) % (2 * math.pi)
            b = math.atan2(z, math.hypot(x, y))
            l, b = core._precess_ecliptic(l, b, core.J2000, jde)
        elif body in self._runtime:
            x, y, z = self._packs[body].xyz(jde)
            r = math.sqrt(x * x + y * y + z * z)
            l = math.atan2(y, x) % (2 * math.pi)
            b = math.atan2(z, math.hypot(x, y))
            l, b = core._precess_ecliptic(l, b, core.J2000, jde)
        elif body in ASTEROIDS or body in URANIANS or body == "pluto":
            x, y, z = self._pack_at(body, jde).xyz(jde)
            r = math.sqrt(x * x + y * y + z * z)
            l = math.atan2(y, x) % (2 * math.pi)
            b = math.atan2(z, math.hypot(x, y))
            l, b = core._precess_ecliptic(l, b, core.J2000, jde)
        elif body in PLANET_PACK_BODIES and self._has_pack(body):
            # the slab covering the instant, as _ecliptic chooses it
            x, y, z = self._pack_at(body, jde).xyz(jde)
            r = math.sqrt(x * x + y * y + z * z)
            l = math.atan2(y, x) % (2 * math.pi)
            b = math.atan2(z, math.hypot(x, y))
            l, b = core._precess_ecliptic(l, b, core.J2000, jde)
        elif body in core.PLANET_NAMES or body == "earth":
            l, b, r = self.vsop.heliocentric(body, jde)
        else:
            raise ValueError(f"no heliocentric position for {body!r}")
        return {"lon": l / DEG, "lat": b / DEG, "dist": r}

    def inertial_state6(self, body, jde):
        """Heliocentric ecliptic-J2000 6D state (x, y, z, vx, vy, vz) in AU and
        AU/day at TT Julian Day `jde`. Unifies built-in Solar System bodies
        (sun, earth, moon, Chebyshev packs, VSOP planets, Pluto, Chiron,
        asteroids, Uranians) and registered runtime/synthetic sources."""
        if body in self._runtime:
            src = self._packs[body]
            if hasattr(src, "xyz_vel"):
                pos, vel = src.xyz_vel(jde)
                return (pos[0], pos[1], pos[2], vel[0], vel[1], vel[2])
            h = 1e-3
            tm = jde - h
            tp = jde + h
            p = src.xyz(jde)
            pm = src.xyz(tm)
            pp = src.xyz(tp)
            inv = 1.0 / (tp - tm)
            return (
                p[0], p[1], p[2],
                (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
            )

        if body == "sun":
            return (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
        if body == "earth":
            return core.earth_state6_j2000(self.vsop, jde)
        if body == "moon":
            e = core.earth_state6_j2000(self.vsop, jde)
            mp = core.moon_pack_at(jde)
            if mp is not None:
                (mx, my, mz), (mvx, mvy, mvz) = mp.xyz_vel(jde)
                inv_au = 1.0 / KM_PER_AU
                return (
                    e[0] + mx * inv_au, e[1] + my * inv_au, e[2] + mz * inv_au,
                    e[3] + mvx * inv_au, e[4] + mvy * inv_au, e[5] + mvz * inv_au,
                )

            def _moon_j2000(t):
                lon, lat, km = core.moon_geometric(t)
                r_au = km / KM_PER_AU
                cb = math.cos(lat)
                v = (r_au * cb * math.cos(lon), r_au * cb * math.sin(lon), r_au * math.sin(lat))
                return core.ecl_date_to_ecl_j2000(v, t)

            h = 1e-3
            tm = jde - h
            tp = jde + h
            p = _moon_j2000(jde)
            pm = _moon_j2000(tm)
            pp = _moon_j2000(tp)
            inv = 1.0 / (tp - tm)
            return (
                e[0] + p[0], e[1] + p[1], e[2] + p[2],
                e[3] + (pp[0] - pm[0]) * inv,
                e[4] + (pp[1] - pm[1]) * inv,
                e[5] + (pp[2] - pm[2]) * inv,
            )

        if body == "chiron":
            if core._CHIRON is None:
                core.chiron_apparent(self.vsop, jde)
            pos, vel = core._CHIRON.xyz_vel(jde)
            return (pos[0], pos[1], pos[2], vel[0], vel[1], vel[2])

        if body == "pluto":
            if self._has_pluto_pack() or self._era_slabs("pluto"):
                pos, vel = self._pack_at("pluto", jde).xyz_vel(jde)
                return (pos[0], pos[1], pos[2], vel[0], vel[1], vel[2])

            def _pluto_j2000(t):
                l, b, r = core.pluto_heliocentric(t)
                cb = math.cos(b)
                return (r * cb * math.cos(l), r * cb * math.sin(l), r * math.sin(b))

            h = 1e-3
            tm = jde - h
            tp = jde + h
            p = _pluto_j2000(jde)
            pm = _pluto_j2000(tm)
            pp = _pluto_j2000(tp)
            inv = 1.0 / (tp - tm)
            return (
                p[0], p[1], p[2],
                (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
            )

        if body in ASTEROIDS or body in URANIANS:
            pos, vel = self._pack_at(body, jde).xyz_vel(jde)
            return (pos[0], pos[1], pos[2], vel[0], vel[1], vel[2])

        if body in PLANET_PACK_BODIES and (self._has_pack(body) or self._era_slabs(body)):
            # Prefer covering Chebyshev slab; fall back to VSOP outside pack span
            try:
                pos, vel = self._pack_at(body, jde).xyz_vel(jde)
                return (pos[0], pos[1], pos[2], vel[0], vel[1], vel[2])
            except ValueError:
                pass

        if body in core.PLANET_NAMES:
            def _vsop_j2000(t):
                L, B, R = self.vsop.heliocentric(body, t)
                L, B = core._fk5_correction(L, B, t)
                cb = math.cos(B)
                v = (R * cb * math.cos(L), R * cb * math.sin(L), R * math.sin(B))
                return core.ecl_date_to_ecl_j2000(v, t)

            h = 1e-3
            tm = jde - h
            tp = jde + h
            p = _vsop_j2000(jde)
            pm = _vsop_j2000(tm)
            pp = _vsop_j2000(tp)
            inv = 1.0 / (tp - tm)
            return (
                p[0], p[1], p[2],
                (pp[0] - pm[0]) * inv, (pp[1] - pm[1]) * inv, (pp[2] - pm[2]) * inv,
            )

        raise ValueError(f"no inertial state for {body!r}")

    def position(self, body, jd_ut, zodiac="tropical", topocentric=False, observer=None):
        """Full position: lon/speed/retrograde/sign + lat, dist (AU), ra, dec."""
        mode = _parse_zodiac(zodiac)
        topo = observer if topocentric else None
        if not is_earth_builtin_world(self.world):
            if mode is not None:
                raise ValueError("sidereal ayanamsa is only defined on Earth world frames")
            obs_norm = self._norm_observer(topo)
            res = world_apparent_direction(
                self, body, jd_ut, world=self.world,
                observer=obs_norm, system=self._world_system,
            )
            lon = res["lon_rad"] / DEG
            lat = res["lat_rad"] / DEG
            h = 1e-3  # days; safe for rapid local satellites (e.g. Phobos P=0.319 d)
            r0 = world_apparent_direction(
                self, body, jd_ut - h, world=self.world,
                observer=obs_norm, system=self._world_system,
            )
            r1 = world_apparent_direction(
                self, body, jd_ut + h, world=self.world,
                observer=obs_norm, system=self._world_system,
            )
            l0, b0 = r0["lon_rad"] / DEG, r0["lat_rad"] / DEG
            l1, b1 = r1["lon_rad"] / DEG, r1["lat_rad"] / DEG
            speed = ((l1 - l0 + 540.0) % 360.0 - 180.0) / (2.0 * h)
            lat_speed = (b1 - b0) / (2.0 * h)
            return {
                "lon": lon, "speed": speed, "retrograde": speed < 0,
                "sign": SIGNS[int(lon // 30)], "sign_deg": lon % 30,
                "lat": lat, "lat_speed": lat_speed, "dist": res["dist"],
                "ra": res["ra_rad"] / DEG, "dec": res["dec_rad"] / DEG,
            }
        jde = jd_tt(jd_ut)
        lon_r, lat_r, dist = self._ecliptic(body, jde)
        if topo is not None and dist is not None:
            lst = (H.gast(jd_ut) + topo[1] * DEG) % (2 * math.pi)
            lon_r, lat_r, dist = topocentric_ecl(lon_r, lat_r, dist, lst,
                                                 topo[0] * DEG, topo[2],
                                                 true_obliquity(jde))
        ra, dec = equatorial(lon_r, lat_r, true_obliquity(jde))
        lon = lon_r / DEG
        if mode is not None:
            lon = (lon - self._ayan_shift(jde, mode)) % 360
        h = 0.25  # days; central difference
        l0, b0 = self._lon_lat_only(body, jd_ut - h, mode, topo)
        l1, b1 = self._lon_lat_only(body, jd_ut + h, mode, topo)
        speed = ((l1 - l0 + 540) % 360 - 180) / (2 * h)
        lat_speed = (b1 - b0) / (2 * h)
        return {"lon": lon, "speed": speed, "retrograde": speed < 0,
                "sign": SIGNS[int(lon // 30)], "sign_deg": lon % 30,
                "lat": lat_r / DEG, "lat_speed": lat_speed, "dist": dist,
                "ra": ra / DEG, "dec": dec / DEG}

    def chart(self, y, mo, d, h, mi, s, lat, lon_east, house_system="placidus",
              zodiac="tropical", topocentric=False, extra_bodies=None, orbs=None,
              separation="longitude", aspects=None):
        """Full natal chart from calendar fields. Time is UT. East longitude
        positive. For a chart directly from a Julian Day, use ``chart_at``."""
        return self.chart_at(
            julian_day(y, mo, d, h, mi, s), lat, lon_east,
            house_system=house_system, zodiac=zodiac, topocentric=topocentric,
            extra_bodies=extra_bodies, orbs=orbs,
            separation=separation, aspects=aspects,
        )

    def chart_at(self, jd_ut, lat, lon_east, house_system="placidus",
                 zodiac="tropical", topocentric=False, extra_bodies=None,
                 orbs=None, separation="longitude", aspects=None):
        """Full natal chart from a Julian Day (UT). Identical to ``chart`` but
        skips the calendar round-trip. East longitude positive."""
        if not is_earth_builtin_world(self.world):
            raise ValueError(
                "chart/houses are Earth-only in v0.27 (deferred for non-Earth WorldFrame)"
            )
        mode = _parse_zodiac(zodiac)
        observer = (lat, lon_east, 0.0) if topocentric else None
        names = BODIES + [b for b in (extra_bodies or []) if b not in BODIES]
        # A body outside its fitted span is reported, not crashed on (the TS
        # engine's RangeError -> Chart.unavailable, mirrored): the chart
        # computes with what covers the instant.
        bodies = {}
        unavailable = []
        for b in names:
            try:
                bodies[b] = self.position(b, jd_ut, zodiac=zodiac,
                                          topocentric=topocentric,
                                          observer=observer)
            except ValueError:
                unavailable.append(b)
        asc, mc, armc, eps = H.angles(jd_ut, lat, lon_east)
        vtx, east = H.vertex_east_point(armc, lat * DEG, eps)
        phi = lat * DEG
        used = house_system
        try:
            if house_system == "placidus":
                if abs(lat) < 66.0:
                    cusps = H.houses_placidus(armc, phi, eps)
                else:
                    raise ValueError("placidus undefined above polar circles")
            elif house_system == "porphyry":
                cusps = H.houses_porphyry(asc, mc)
            elif house_system == "equal":
                cusps = H.houses_equal(asc)
            elif house_system == "whole_sign":
                cusps = H.houses_whole_sign(asc)
            elif house_system in HOUSE_FNS and HOUSE_FNS[house_system]:
                cusps = HOUSE_FNS[house_system](armc, phi, eps)
            else:
                raise KeyError(house_system)
        except ValueError:
            used = "whole_sign"
            cusps = H.houses_whole_sign(asc)
        jde = jd_tt(jd_ut)
        shift = 0.0
        if mode is not None:
            shift = self._ayan_shift(jde, mode)

        def out_deg(rad):
            return (rad / DEG - shift) % 360

        if mode is not None and used == "whole_sign":
            # whole-sign cusps must stay sign-aligned in the sidereal zodiac
            sid_asc = out_deg(asc)
            first = (int(sid_asc // 30)) * 30.0
            cusps_deg = [(first + i * 30.0) % 360 for i in range(12)]
        else:
            cusps_deg = [out_deg(c) for c in cusps]
        return {
            "jd_ut": jd_ut,
            "zodiac": zodiac,
            "house_system": used,
            "house_system_requested": house_system,
            "bodies": bodies,
            "unavailable": unavailable,
            "angles": {"asc": out_deg(asc), "mc": out_deg(mc),
                       "vertex": out_deg(vtx), "east_point": out_deg(east)},
            "cusps": cusps_deg,
            "aspects": find_aspects(bodies, orbs, separation=separation,
                                    aspects=aspects),
            # Validity statements, mirrored from chart.ts chartWarnings text
            # for text -- the canonical digest pins the two engines equal.
            "warnings": _chart_warnings(jd_ut, list(bodies.keys()), self),
        }


def find_aspects(bodies, orbs=None, separation="longitude", aspects=None):
    """Aspects between bodies (mirrors TS findAspects).

    ``separation``: "longitude" (zodiacal, the default) or "spatial" (true
    great-circle separation via spherical.angular_separation_3d, accounting
    for ecliptic latitude). A partial ``orbs`` dict merges over DEFAULT_ORBS;
    a custom ``aspects`` table replaces ASPECTS and reads ``orbs`` for its
    own names only (a name with no orb entry is skipped).
    """
    from .spherical import angular_separation_3d
    table = aspects if aspects is not None else ASPECTS
    if aspects is not None:
        orb_table = orbs or {}
    else:
        orb_table = {**DEFAULT_ORBS, **(orbs or {})}
    spatial = separation == "spatial"
    h = 0.25  # days; central difference for the spatial-phase rate
    out = []
    names = [b for b in bodies if b not in NOT_ASPECTABLE]
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            e = (bodies[a]["lon"] - bodies[b]["lon"] + 180) % 360 - 180  # signed
            if spatial:
                sep = angular_separation_3d(bodies[a]["lon"], bodies[a]["lat"],
                                            bodies[b]["lon"], bodies[b]["lat"])
            else:
                sep = abs(e)
            for asp, angle in table.items():
                limit = orb_table.get(asp)
                if limit is None:
                    continue
                orb = abs(sep - angle)
                if orb <= limit:
                    orb_r = round(orb, 2)
                    # applying/separating from the closing of the signed orb;
                    # strength from the same rounded orb (mirrors TS findAspects).
                    signed_orb = sep - angle
                    if abs(signed_orb) < 1e-9:
                        phase = "exact"
                    elif spatial:
                        # No closed-form rate from longitude speeds alone:
                        # differentiate the 3D separation along each body's
                        # lon/lat rates (lat_speed absent -> 0).
                        def sep_at(dt):
                            return angular_separation_3d(
                                bodies[a]["lon"] + bodies[a]["speed"] * dt,
                                bodies[a]["lat"] + bodies[a].get("lat_speed", 0.0) * dt,
                                bodies[b]["lon"] + bodies[b]["speed"] * dt,
                                bodies[b]["lat"] + bodies[b].get("lat_speed", 0.0) * dt)
                        d_sep = (sep_at(h) - sep_at(-h)) / (2 * h)
                        d = (1 if signed_orb >= 0 else -1) * d_sep
                        phase = "applying" if d < 0 else "separating"
                    else:
                        d = ((1 if signed_orb >= 0 else -1) * (1 if e >= 0 else -1)
                             * (bodies[a]["speed"] - bodies[b]["speed"]))
                        phase = "applying" if d < 0 else "separating"
                    out.append({"a": a, "b": b, "aspect": asp, "orb": orb_r,
                                "phase": phase,
                                "strength": max(0.0, 1 - orb_r / limit)})
    return out


def fmt_lon(deg):
    sign = SIGNS[int(deg // 30)]
    d = deg % 30
    m = (d % 1) * 60
    return f"{int(d):2d}°{int(m):02d}' {sign}"
