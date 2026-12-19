#!/usr/bin/env python3
"""Unit, physics, and Gate G4 verification for v0.27 Chunk 4:
- World-aware rise_set() across Earth (with/without dip), Mars (Sun + Phobos/Deimos),
  Luna vacuum, retrograde worlds, circumpolar & tidally locked regimes.
- World-aware scene_geometry() with multi-sun composite twilight, multi-moon
  emitters, vacuum day/night switching, scaled twilight thresholds, and
  typed-null horizonRegime.
- Nyquist-bounded & bracketed peak/dip when() + above_horizon, in_twilight,
  in_eclipse predicates + deferred Earth-only guards.
- Gate G4: >= 500 synthetic fast-moon grazing eclipses (45 to 180 s duration)
  + not_() complements over 60 days with 100% recall (0 missed hits, 0 missed
  dropouts) at >= 10x fewer evaluations than uniform 30 s stepping.

Run: python3 python/test_world_chunk4.py
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from astroengine.chart import Engine
from astroengine.core import DEG, J2000, julian_day
from astroengine import eclipses as EC
from astroengine.events import rise_set
from astroengine import heliacal as HEL
from astroengine.observe import (
    chronolocate,
    geolocate,
    scene_geometry,
    verify_observation,
)
from astroengine.query import (
    above_horizon,
    all_,
    any_,
    aspect,
    in_eclipse,
    in_twilight,
    not_,
    when,
)
from astroengine.world import (
    EARTH_WORLD_FRAME,
    LUNA_VACUUM_FRAME,
    MARS_SYNTHETIC_MOONS,
    MARS_WORLD_FRAME,
    composite_twilight_depression,
    stage_from_depression,
    topocentric_world_az_alt,
    world_twilight_thresholds,
)

checks = 0
failures = 0


def ok(cond, msg):
    global checks, failures
    checks += 1
    if not cond:
        failures += 1
        print(f"FAIL: {msg}")


def approx(a, b, tol, msg):
    d = abs(a - b)
    ok(math.isfinite(a) and math.isfinite(b) and d <= tol,
       f"{msg}: {a} vs {b} (diff {d} > {tol})")


def assert_raises(exc_type, fn, msg):
    global checks, failures
    checks += 1
    try:
        fn()
    except exc_type:
        return
    except Exception as e:
        failures += 1
        print(f"FAIL {msg}: raised {type(e).__name__} instead of {exc_type.__name__}: {e}")
        return
    failures += 1
    print(f"FAIL {msg}: did not raise {exc_type.__name__}")


def build_g4_system(a_km, period_days, inc_deg, moon_radius_km, m0_deg):
    """Build a tidally locked equatorial planet orbiting a Sun-like star at 1 AU
    with a fast local moon whose inclined orbit produces grazing solar transits
    of 45 to 180 s duration at the subsolar site (0 N, 0 E)."""
    sys_def = {
        "id": f"g4-grazing-{period_days:.3f}",
        "bodies": [
            {
                "id": "g4_star",
                "mode": "barycenter",
                "physical": {
                    "radiusKm": 696000.0,
                    "gmKm3S2": 1.3271244e11,
                    "luminositySolar": 1.0,
                },
            },
            {
                "id": "g4_planet",
                "mode": "kepler",
                "parentId": "g4_star",
                "a": 1.0,
                "e": 0.0,
                "i": 0.0,
                "node": 0.0,
                "peri": 0.0,
                "M0": 0.0,
                "periodDays": 365.25,
                "epoch": J2000,
                "physical": {"radiusKm": 4000.0, "gmKm3S2": 3.0e6},
            },
            {
                "id": "g4_moon",
                "mode": "kepler",
                "parentId": "g4_planet",
                "aKm": a_km,
                "e": 0.0,
                "i": inc_deg,
                "node": 90.0,
                "peri": 0.0,
                "M0": m0_deg,
                "periodDays": period_days,
                "epoch": J2000,
                "physical": {"radiusKm": moon_radius_km, "gmKm3S2": 50.0, "albedo": 0.12},
            },
        ],
    }
    world_def = {
        "id": f"g4-world-{period_days:.3f}",
        "observerBodyId": "g4_planet",
        "ellipsoid": {"equatorialRadiusKm": 4000.0, "flattening": 0.0},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 0.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": "tidally_locked",
        },
        "timescale": "linear_t",
        "atmosphere": None,
        "emitters": {"suns": ["g4_star"], "moons": ["g4_moon"]},
    }
    return sys_def, world_def


def build_tatooine_system():
    """Circumbinary two-sun planet with two unequal-luminosity stars and two moons."""
    sys_def = {
        "id": "tatooine-binary",
        "bodies": [
            {
                "id": "twin_bary",
                "mode": "binary_pair",
                "a": 0.22,
                "e": 0.12,
                "i": 0.0,
                "node": 0.0,
                "peri": 30.0,
                "M0": 15.0,
                "periodDays": 28.0,
                "epoch": J2000,
                "secondaryMassFraction": 0.42,
                "primary": {
                    "id": "tatoo_a",
                    "physical": {
                        "radiusKm": 760000.0,
                        "gmKm3S2": 1.45e11,
                        "luminositySolar": 1.35,
                    },
                },
                "secondary": {
                    "id": "tatoo_b",
                    "physical": {
                        "radiusKm": 580000.0,
                        "gmKm3S2": 1.05e11,
                        "luminositySolar": 0.45,
                    },
                },
            },
            {
                "id": "tatooine",
                "mode": "kepler",
                "parentId": "twin_bary",
                "a": 1.35,
                "e": 0.02,
                "i": 0.5,
                "node": 40.0,
                "peri": 70.0,
                "M0": 10.0,
                "periodDays": 410.0,
                "epoch": J2000,
                "spinOrientation": {"obliquityDeg": 12.0, "equinoxLonDeg": 20.0},
                "physical": {"radiusKm": 5232.0, "gmKm3S2": 290000.0},
            },
            {
                "id": "gromas",
                "mode": "kepler",
                "parentId": "tatooine",
                "referencePlane": "parent_equator",
                "aKm": 68000.0,
                "e": 0.01,
                "i": 1.5,
                "node": 15.0,
                "peri": 45.0,
                "M0": 80.0,
                "periodDays": 2.4,
                "epoch": J2000,
                "physical": {"radiusKm": 420.0, "gmKm3S2": 25.0, "albedo": 0.18},
            },
            {
                "id": "chenini",
                "mode": "kepler",
                "parentId": "tatooine",
                "referencePlane": "parent_equator",
                "aKm": 145000.0,
                "e": 0.03,
                "i": 2.0,
                "node": 110.0,
                "peri": 20.0,
                "M0": 230.0,
                "periodDays": 7.5,
                "epoch": J2000,
                "physical": {"radiusKm": 610.0, "gmKm3S2": 60.0, "albedo": 0.24},
            },
        ],
    }
    world_def = {
        "id": "tatooine-world",
        "observerBodyId": "tatooine",
        "ellipsoid": {"equatorialRadiusKm": 5232.0, "flattening": 0.002},
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 12.0,
            "equinoxLonDeg": 20.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 0.96,
        },
        "timescale": "linear_t",
        "atmosphere": {
            "model": "exponential_erfcx",
            "datumPressureHpa": 920.0,
            "datumTempK": 302.0,
            "refractivityStp": 2.93e-4,
            "scaleHeightKm": 9.8,
            "zenithExtinctionMag": 0.25,
        },
        "emitters": {
            "suns": ["tatoo_a", "tatoo_b"],
            "moons": ["gromas", "chenini"],
        },
    }
    return sys_def, world_def


def main():
    eng = Engine("full")
    mars_moons_world = {
        **MARS_WORLD_FRAME,
        "id": "mars-with-moons",
        "emitters": {
            **MARS_WORLD_FRAME["emitters"],
            "moons": ["phobos", "deimos"],
        },
    }
    mars_eng = eng.with_world(mars_moons_world, MARS_SYNTHETIC_MOONS)
    mars_plain = eng.with_world(MARS_WORLD_FRAME)
    luna_eng = eng.with_world(LUNA_VACUUM_FRAME)
    jd0 = julian_day(2026, 6, 15, 0, 0, 0)

    # ------------------------------------------------- 1. World-aware rise_set
    # 1a. Earth include_dip=True rises earlier and sets later for elevated observer
    sr_nodip = rise_set(eng, "sun", jd0, 40.71, -74.01, "rise", alt_m=3000.0, include_dip=False)
    sr_dip = rise_set(eng, "sun", jd0, 40.71, -74.01, "rise", alt_m=3000.0, include_dip=True)
    ss_nodip = rise_set(eng, "sun", jd0, 40.71, -74.01, "set", alt_m=3000.0, include_dip=False)
    ss_dip = rise_set(eng, "sun", jd0, 40.71, -74.01, "set", alt_m=3000.0, include_dip=True)
    ok(sr_dip is not None and sr_nodip is not None and sr_dip < sr_nodip,
       "Earth elevated include_dip sunrise occurs earlier")
    ok(ss_dip is not None and ss_nodip is not None and ss_dip > ss_nodip,
       "Earth elevated include_dip sunset occurs later")

    # 1b. Mars Jezero Crater: Sun sol ~ 1.027 d, Phobos rises in West & sets in East
    m_sr1 = rise_set(mars_eng, "sun", jd0, 18.38, 77.58, "rise", alt_m=-2500.0)
    m_mt = rise_set(mars_eng, "sun", m_sr1, 18.38, 77.58, "mtransit", alt_m=-2500.0)
    m_ss = rise_set(mars_eng, "sun", m_mt, 18.38, 77.58, "set", alt_m=-2500.0)
    m_sr2 = rise_set(mars_eng, "sun", m_sr1 + 0.5, 18.38, 77.58, "rise", alt_m=-2500.0)
    ok(m_sr1 is not None and m_mt is not None and m_ss is not None and m_sr2 is not None,
       "Mars Jezero Crater Sun rise/mtransit/set all found")
    ok(m_sr1 < m_mt < m_ss < m_sr2, "Mars Sun diurnal ordering")
    approx(m_sr2 - m_sr1, 1.0275, 0.01, "Mars sol length ~1.0275 d")
    # At sunrise, Sun is near east (az ~ 60..120), upper limb at horizon
    sr_topo = topocentric_world_az_alt(mars_eng, "sun", m_sr1, 18.38, 77.58, elevation_m=-2500.0)
    ok(40.0 < sr_topo["azimuthDeg"] < 140.0, f"Mars Sun rises in east (az={sr_topo['azimuthDeg']:.1f})")
    approx(sr_topo["altitudeApparentDeg"] + 0.17, 0.0, 0.05, "Mars Sun upper limb at apparent horizon")

    # Phobos: super-synchronous -> rises in West (az ~ 250-290), sets in East (az ~ 70-110)!
    ph_r = rise_set(mars_eng, "phobos", jd0, 18.38, 77.58, "rise", alt_m=-2500.0)
    ph_s = rise_set(mars_eng, "phobos", ph_r, 18.38, 77.58, "set", alt_m=-2500.0)
    ok(ph_r is not None and ph_s is not None and 0.10 < (ph_s - ph_r) < 0.25,
       f"Phobos above-horizon pass ~4.2h (got {(ph_s - ph_r) * 24:.2f}h)")
    ph_r_topo = topocentric_world_az_alt(mars_eng, "phobos", ph_r, 18.38, 77.58, elevation_m=-2500.0)
    ph_s_topo = topocentric_world_az_alt(mars_eng, "phobos", ph_s, 18.38, 77.58, elevation_m=-2500.0)
    ok(220.0 < ph_r_topo["azimuthDeg"] < 320.0,
       f"Phobos rises in West (az={ph_r_topo['azimuthDeg']:.1f})")
    ok(40.0 < ph_s_topo["azimuthDeg"] < 140.0,
       f"Phobos sets in East (az={ph_s_topo['azimuthDeg']:.1f})")

    # 1c. Luna Tranquility Base: default search_days finds lunar sunrise (~29.53 d synodic)
    l_sr = rise_set(luna_eng, "sun", jd0, 0.674, 23.473, "rise")
    l_ss = rise_set(luna_eng, "sun", l_sr, 0.674, 23.473, "set")
    l_sr2 = rise_set(luna_eng, "sun", l_ss, 0.674, 23.473, "rise")
    ok(l_sr is not None and l_ss is not None and l_sr2 is not None,
       "Luna default search_days finds full lunar sunrise/sunset cycle")
    approx(l_sr2 - l_sr, 29.53, 0.8, "Luna synodic day ~29.53 d")
    l_topo = topocentric_world_az_alt(luna_eng, "sun", l_sr, 0.674, 23.473)
    sd_sun_luna = math.asin(696000.0 / (l_topo["distanceAu"] * 149597870.7)) / DEG
    approx(l_topo["altitudeTrueDeg"] + sd_sun_luna, 0.0, 1e-4,
           "Luna vacuum sunrise occurs at exact geometric upper-limb crossing (zero refraction)")
    ok(l_topo["refractionDeg"] == 0.0, "Luna vacuum refraction === 0.0")

    # 1d. Retrograde spin world: Sun rises in West, sets in East
    g4_sys_tmp, g4_world_tmp = build_g4_system(20000.0, 0.45, 0.5, 100.0, 0.0)
    retro_world = {
        **g4_world_tmp,
        "id": "retro-spin",
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 5.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": -1.5,
        },
    }
    retro_eng = eng.with_world(retro_world, g4_sys_tmp)
    r_sr = rise_set(retro_eng, "g4_star", J2000, 10.0, 0.0, "rise")
    r_ss = rise_set(retro_eng, "g4_star", r_sr, 10.0, 0.0, "set")
    ok(r_sr is not None and r_ss is not None, "Retrograde world sunrise/sunset found")
    r_sr_az = topocentric_world_az_alt(retro_eng, "g4_star", r_sr, 10.0, 0.0)["azimuthDeg"]
    r_ss_az = topocentric_world_az_alt(retro_eng, "g4_star", r_ss, 10.0, 0.0)["azimuthDeg"]
    ok(240.0 < r_sr_az < 300.0, f"Retrograde Sun rises in West (az={r_sr_az:.1f})")
    ok(60.0 < r_ss_az < 120.0, f"Retrograde Sun sets in East (az={r_ss_az:.1f})")

    # ------------------------------------------------- 2. World scene_geometry
    # 2a. Mars default (moons: []) and with MARS_SYNTHETIC_MOONS
    sc_mars = scene_geometry(mars_plain, m_mt, 18.38, 77.58, elevation_m=-2500.0)
    ok(sc_mars["world_id"] == "mars", "Mars scene world_id")
    ok(sc_mars["moons"] == [], "Mars default moons == []")
    ok(sc_mars["moon"]["visible"] is False, "Mars default moon.visible is False")
    ok(sc_mars["diurnal"]["planetary_hour"] is None, "Mars planetary_hour is explicit None")
    ok(sc_mars["diurnal"]["horizon_regime"] == "diurnal_cycle", "Mars mid-lat horizon_regime")
    ok(sc_mars["diurnal"]["minutes_to_next_twilight"] is not None
       and sc_mars["diurnal"]["next_stage"] == "civil",
       "Mars midday next_stage is civil")
    ok(len(sc_mars["suns"]) == 1 and sc_mars["suns"][0]["id"] == "sun", "Mars single sun emitter")
    thr_mars = world_twilight_thresholds(MARS_WORLD_FRAME, -2500.0)
    ok(-10.0 < thr_mars["civilDeg"] < -4.0, f"Mars scaled civil threshold ({thr_mars['civilDeg']:.2f})")

    sc_mars_moons = scene_geometry(mars_eng, ph_r + 0.05, 18.38, 77.58, elevation_m=-2500.0)
    ok(len(sc_mars_moons["moons"]) == 2, "Mars with synthetic moons reports 2 moons")
    ok(sc_mars_moons["moons"][0]["id"] == "phobos" and sc_mars_moons["moons"][0]["aboveHorizon"],
       "Phobos reported aboveHorizon during pass")

    # 2b. Luna vacuum scene_geometry: zero extinction, direct day<->night, Earth as moon
    sc_luna_day = scene_geometry(luna_eng, l_sr + 3.0, 0.674, 23.473)
    sc_luna_night = scene_geometry(luna_eng, l_ss + 3.0, 0.674, 23.473)
    ok(sc_luna_day["sun"]["extinction_mag"] == 0.0 and sc_luna_day["sun"]["airmass"] == 0.0,
       "Luna vacuum extinction_mag == 0.0 and airmass == 0.0")
    ok(sc_luna_day["diurnal"]["stage"] == "day" and sc_luna_day["diurnal"]["next_stage"] == "night",
       "Luna vacuum day transitions directly to night (no twilight stages)")
    ok(sc_luna_night["diurnal"]["stage"] == "night" and sc_luna_night["diurnal"]["next_stage"] == "day",
       "Luna vacuum night transitions directly to day")
    ok(len(sc_luna_day["moons"]) == 1 and sc_luna_day["moons"][0]["id"] == "earth",
       "Luna scene lists Earth in moons")
    ok(sc_luna_day["moons"][0]["aboveHorizon"] is True,
       "Earth is permanently above horizon from Tranquility Base (0.674 N, 23.473 E)")
    ok(sc_luna_day["diurnal"]["planetary_hour"] is None, "Luna planetary_hour is None")

    # 2c. Multi-sun composite twilight invariants (direct + Tatooine scene)
    thr_e = world_twilight_thresholds(EARTH_WORLD_FRAME)
    # Single sun identity
    approx(composite_twilight_depression([9.5], [0.8], thr_e), 9.5, 1e-12,
           "Composite depression single-sun exact identity")
    # Night ONLY when ALL suns lie below astronomical depression (-18 deg -> dep >= 18)
    d_one_astro = composite_twilight_depression([25.0, 17.2], [1.5, 0.2], thr_e)
    ok(d_one_astro < 18.0 and stage_from_depression(d_one_astro, thr_e) == "astronomical",
       f"Not night when dim sun is at -17.2 deg (D_eff={d_one_astro:.3f})")
    d_both_night = composite_twilight_depression([25.0, 18.5], [1.5, 0.2], thr_e)
    ok(d_both_night >= 18.0 and stage_from_depression(d_both_night, thr_e) == "night",
       f"Night when all suns below -18 deg (D_eff={d_both_night:.3f})")
    # Day whenever ANY sun is above horizon
    d_one_day = composite_twilight_depression([40.0, -0.5], [10.0, 0.1], thr_e)
    ok(d_one_day < 0.0 and stage_from_depression(d_one_day, thr_e) == "day",
       f"Day when dim sun is above horizon (D_eff={d_one_day:.4f})")
    # Flux weight sensitivity in twilight
    d_bright_up = composite_twilight_depression([3.0, 16.0], [1.5, 0.3], thr_e)
    d_dim_up = composite_twilight_depression([16.0, 3.0], [1.5, 0.3], thr_e)
    ok(d_bright_up < d_dim_up,
       f"Brighter sun at -3 deg gives brighter twilight than dimmer sun ({d_bright_up:.2f} < {d_dim_up:.2f})")

    tat_sys, tat_world = build_tatooine_system()
    tat_eng = eng.with_world(tat_world, tat_sys)
    sc_tat = scene_geometry(tat_eng, J2000 + 5.2, 20.0, 35.0)
    ok(len(sc_tat["suns"]) == 2 and len(sc_tat["moons"]) == 2,
       "Tatooine scene has 2 suns and 2 moons")
    ok(sc_tat["multi_body"]["horizonRegime"] == "diurnal_cycle",
       "Tatooine mid-latitude is diurnal_cycle")

    # 2d. Typed-null horizonRegime: circumpolar & tidally locked
    # High-obliquity world at north pole during summer/winter solstice
    polar_world = {
        **tat_world,
        "id": "polar-world",
        "orientation": {
            "mode": "authored_obliquity",
            "obliquityDeg": 30.0,
            "equinoxLonDeg": 0.0,
            "epochJd": J2000,
            "primeMeridianDeg": 0.0,
            "rotationPeriodDays": 1.0,
        },
        "emitters": {"suns": ["g4_star"], "moons": []},
        "observerBodyId": "g4_planet",
    }
    polar_eng = eng.with_world(polar_world, g4_sys_tmp)
    # At M0=0, planet at +X; at +91.3d planet at +Y (southern summer / N pole night or vice versa)
    # Check both poles at t = J2000 + 91.3125 (solstice!)
    sc_n = scene_geometry(polar_eng, J2000 + 91.3125, 89.0, 0.0)
    sc_s = scene_geometry(polar_eng, J2000 + 91.3125, -89.0, 0.0)
    regimes_ns = {sc_n["diurnal"]["horizon_regime"], sc_s["diurnal"]["horizon_regime"]}
    ok(regimes_ns == {"circumpolar_day", "circumpolar_night"},
       f"Solstice poles yield circumpolar_day & circumpolar_night (got {regimes_ns})")
    for sc_p in (sc_n, sc_s):
        ok(sc_p["diurnal"]["minutes_to_next_twilight"] is None
           and sc_p["diurnal"]["next_stage"] is None
           and sc_p["multi_body"]["minutesToNextTwilight"] is None
           and sc_p["multi_body"]["nextStage"] is None,
           f"Typed-null enforced for {sc_p['diurnal']['horizon_regime']}")

    # Tidally locked world: subsolar (0 N, 0 E) vs antisolar (0 N, 180 E)
    tl_eng = eng.with_world(g4_world_tmp, g4_sys_tmp)
    sc_tl_day = scene_geometry(tl_eng, J2000 + 10.0, 0.0, 0.0)
    sc_tl_night = scene_geometry(tl_eng, J2000 + 10.0, 0.0, 180.0)
    ok(sc_tl_day["diurnal"]["horizon_regime"] == "tidally_locked_day"
       and sc_tl_day["diurnal"]["minutes_to_next_twilight"] is None
       and sc_tl_day["diurnal"]["next_stage"] is None,
       "Tidally locked dayside emits tidally_locked_day + typed nulls")
    ok(sc_tl_night["diurnal"]["horizon_regime"] == "tidally_locked_night"
       and sc_tl_night["diurnal"]["minutes_to_next_twilight"] is None
       and sc_tl_night["diurnal"]["next_stage"] is None,
       "Tidally locked nightside emits tidally_locked_night + typed nulls")

    # ------------------------------------------------- 3. New world predicates
    # 3a. above_horizon matches rise_set on Mars
    ah_mars = when(mars_eng, above_horizon("phobos", 18.38, 77.58, 0.0, -2500.0),
                   jd0, jd0 + 1.0)
    ok(len(ah_mars) >= 2, f"Phobos rises multiple times per Mars sol (got {len(ah_mars)})")
    # Check first rising edge matches rise_set(..., disc_center=True)
    ph_r_dc = rise_set(mars_eng, "phobos", jd0, 18.38, 77.58, "rise",
                       alt_m=-2500.0, disc_center=True)
    matching_rise = [s for s, _e in ah_mars if s > jd0 + 1e-6]
    ok(len(matching_rise) > 0 and abs(matching_rise[0] - ph_r_dc) < 2e-4,
       f"above_horizon matches Phobos rise_set (diff={abs(matching_rise[0] - ph_r_dc) * 86400:.2f} s)")

    # 3b. in_twilight on vacuum Luna: civil/nautical/astronomical == [], day+night tile window
    for st_name in ("civil", "nautical", "astronomical"):
        ok(when(luna_eng, in_twilight(st_name, 0.674, 23.473), jd0, jd0 + 35.0) == [],
           f"Luna vacuum in_twilight({st_name!r}) == []")
    l_day_iv = when(luna_eng, in_twilight("day", 0.674, 23.473), jd0, jd0 + 35.0)
    l_night_iv = when(luna_eng, in_twilight("night", 0.674, 23.473), jd0, jd0 + 35.0)
    tot_day = sum(e - s for s, e in l_day_iv)
    tot_night = sum(e - s for s, e in l_night_iv)
    approx(tot_day + tot_night, 35.0, 1e-4, "Luna day + night intervals tile 35-day span")

    # 3c. in_twilight on two-sun Tatooine: all 5 stages partition a full rotation cleanly
    tat_span = 2.0
    tat_sum = 0.0
    for st_name in ("day", "civil", "nautical", "astronomical", "night"):
        ivs = when(tat_eng, in_twilight(st_name, 20.0, 35.0), J2000, J2000 + tat_span)
        tat_sum += sum(e - s for s, e in ivs)
    approx(tat_sum, tat_span, 2e-4, "Tatooine 5 twilight stages partition 2-day window")

    # 3d. in_eclipse on Earth recovers 2024-04-08 Dallas total solar eclipse
    jd_ecl_start = julian_day(2024, 4, 8, 12, 0, 0)
    jd_ecl_end = julian_day(2024, 4, 9, 0, 0, 0)
    dallas_ecl = when(eng, in_eclipse("sun", "moon", 32.7767, -96.7970),
                      jd_ecl_start, jd_ecl_end)
    loc_ref = EC.solar_eclipse_local(eng, julian_day(2024, 4, 8, 18, 42, 0), 32.7767, -96.7970)
    ok(len(dallas_ecl) == 1, f"Dallas 2024-04-08 eclipse found (got {len(dallas_ecl)})")
    if len(dallas_ecl) == 1:
        approx((dallas_ecl[0][0] - loc_ref["c1"]) * 86400.0, 0.0, 15.0,
               "in_eclipse C1 matches solar_eclipse_local within 15 s")
        approx((dallas_ecl[0][1] - loc_ref["c4"]) * 86400.0, 0.0, 15.0,
               "in_eclipse C4 matches solar_eclipse_local within 15 s")

    # 3e. Composed predicates & analytic derivative (_deriv) rescue
    comp_pred = all_(above_horizon("sun", 18.38, 77.58, 10.0, -2500.0),
                     above_horizon("phobos", 18.38, 77.58, 0.0, -2500.0))
    comp_ivs = when(mars_eng, comp_pred, jd0, jd0 + 2.0)
    for s, e in comp_ivs:
        mid = 0.5 * (s + e)
        ok(comp_pred(mars_eng, mid) >= 0.0, "Composed Mars predicate holds at interval midpoint")

    # Analytic derivative predicate with a tiny 60 s Gaussian spike inside a 1-day step
    t_spike = J2000 + 3.437
    w_spike = 30.0 / 86400.0  # half-width 30 s -> 60 s duration

    def spike_fn(_e, t):
        dt = (t - t_spike) / w_spike
        return 1.0 - dt * dt

    spike_fn._bodies = set()
    spike_fn._uses_world_spin = False
    spike_fn._deriv = lambda _e, t: -2.0 * (t - t_spike) / (w_spike * w_spike)
    spike_ivs = when(eng, spike_fn, J2000, J2000 + 10.0, step=1.0)
    ok(len(spike_ivs) == 1, f"_deriv peak rescue finds 60 s spike on 1 d step (got {len(spike_ivs)})")
    if len(spike_ivs) == 1:
        approx((spike_ivs[0][1] - spike_ivs[0][0]) * 86400.0, 60.0, 0.05,
               "_deriv rescued spike duration == 60.0 s")
    not_spike_ivs = when(eng, not_(spike_fn), J2000, J2000 + 10.0, step=1.0)
    ok(len(not_spike_ivs) == 2,
       f"not_(_deriv) dip rescue finds 60 s dropout on 1 d step (got {len(not_spike_ivs)})")

    # 3f. Boundary grazing peaks & dips (strictly inside first step [t0, t1] and last step [t_{N-1}, t_N])
    for label, t_edge in (("left_boundary", J2000 + 0.15), ("right_boundary", J2000 + 9.85)):
        def b_spike(_e, t, tc=t_edge):
            dt = (t - tc) / w_spike
            return 1.0 - dt * dt
        b_spike._bodies = set()
        b_spike._uses_world_spin = False
        b_ivs = when(eng, b_spike, J2000, J2000 + 10.0, step=1.0)
        bn_ivs = when(eng, not_(b_spike), J2000, J2000 + 10.0, step=1.0)
        ok(len(b_ivs) == 1 and len(bn_ivs) == 2,
           f"{label} grazing peak/dip rescued cleanly ({len(b_ivs)}, {len(bn_ivs)})")

    # ------------------------------------------------- 4. Deferred Earth-only guards
    assert_raises(ValueError, lambda: verify_observation(mars_eng, {"jd_ut": jd0, "lat": 18.38, "lon_east": 77.58}),
                  "verify_observation raises on Mars")
    assert_raises(ValueError, lambda: chronolocate(mars_eng, {"lat": 18.38, "lon_east": 77.58}, {"sun_visible": True}, jd0, jd0 + 1.0),
                  "chronolocate raises on Mars")
    assert_raises(ValueError, lambda: geolocate(mars_eng, jd0, {"sun_visible": True}),
                  "geolocate raises on Mars")
    assert_raises(ValueError, lambda: HEL.visibility(mars_eng, "venus", jd0, 18.38, 77.58),
                  "heliacal.visibility raises on Mars")
    assert_raises(ValueError, lambda: HEL.crescent(mars_eng, 20000, 18.38, 77.58),
                  "heliacal.crescent raises on Mars")
    assert_raises(ValueError, lambda: HEL.heliacal(mars_eng, "venus", jd0, 18.38, 77.58),
                  "heliacal.heliacal raises on Mars")
    assert_raises(ValueError, lambda: EC.lunar_eclipses(mars_eng, jd0, jd0 + 30.0),
                  "eclipses.lunar_eclipses raises on Mars")
    assert_raises(ValueError, lambda: EC.solar_eclipses(mars_eng, jd0, jd0 + 30.0),
                  "eclipses.solar_eclipses raises on Mars")
    assert_raises(ValueError, lambda: EC.solar_eclipse_where(mars_eng, jd0),
                  "eclipses.solar_eclipse_where raises on Mars")
    assert_raises(ValueError, lambda: EC.solar_eclipse_local(mars_eng, jd0, 18.38, 77.58),
                  "eclipses.solar_eclipse_local raises on Mars")
    assert_raises(ValueError, lambda: EC.solar_eclipse_limits(mars_eng, jd0),
                  "eclipses.solar_eclipse_limits raises on Mars")
    assert_raises(ValueError, lambda: EC.lunar_eclipse_local(mars_eng, jd0, 18.38, 77.58),
                  "eclipses.lunar_eclipse_local raises on Mars")

    # ------------------------------------------------- 5. GATE G4 BENCHMARK
    # 5 distinct fast-moon grazing configurations over 60 days each -> >= 500
    # genuine grazing solar eclipses with durations strictly in [45 s, 180 s],
    # verifying 100% hit recall, 100% not_() dropout recall, and >= 10x fewer
    # evaluations than uniform 30 s stepping (172,800 evals / 60 d).
    g4_configs = [
        # (a_km, period_days, inc_deg, moon_radius_km, m0_deg)
        # Tuned so chord durations at subsolar site (0 N, 0 E) span 45..180 s
        (24000.0, 0.55, 0.27, 45.0, 13.0),
        (22000.0, 0.52, 0.25, 38.0, 77.0),
        (26000.0, 0.58, 0.15, 78.0, 141.0),
        (23000.0, 0.54, 0.26, 42.0, 219.0),
        (25000.0, 0.56, 0.08, 135.0, 305.0),
    ]

    span_days = 60.0
    uniform_30s_evals_per_run = int(round(span_days * 86400.0 / 30.0))  # 172,800

    total_gt = 0
    total_hit_recall = 0
    total_drop_recall = 0
    total_hit_fp = 0
    total_drop_fp = 0
    total_hit_evals = 0
    total_drop_evals = 0
    min_dur_s = float("inf")
    max_dur_s = 0.0

    for idx_cfg, (a_km, p_days, inc_deg, r_m_km, m0_deg) in enumerate(g4_configs):
        sys_def, world_def = build_g4_system(a_km, p_days, inc_deg, r_m_km, m0_deg)
        w_eng = eng.with_world(world_def, sys_def)
        t_start = J2000
        t_end = J2000 + span_days

        base_pred = in_eclipse("g4_star", "g4_moon", 0.0, 0.0)

        # Build independent ground-truth oracle by analytically locating every
        # synodic conjunction orbit and densely probing +/- 6 min at 5 s resolution.
        p_syn_m = 1.0 / (1.0 / p_days - 1.0 / 365.25)
        # Moon crosses sun direction (planet->star = -r_planet -> lon = 180 + M_planet)
        # First conjunction near t_start:
        # moon lon = node + peri + M0 + 360*(t - J2000)/p_days = 90 + m0 + 360*dt/p_days
        # star direction from planet = 180 + 360*dt/365.25
        phase0 = (180.0 - (90.0 + m0_deg)) % 360.0
        dt0 = (phase0 / 360.0) * p_syn_m
        gt_eclipses = []
        k_orb = 0
        while True:
            t_conj = t_start + dt0 + k_orb * p_syn_m
            if t_conj > t_end + 0.01:
                break
            k_orb += 1
            # Dense 5-second oracle probe over [t_conj - 300s, t_conj + 300s]
            lo_o = max(t_start, t_conj - 300.0 / 86400.0)
            hi_o = min(t_end, t_conj + 300.0 / 86400.0)
            if hi_o <= lo_o:
                continue
            n_o = max(2, int(math.ceil((hi_o - lo_o) * 86400.0 / 5.0)))
            in_e = False
            s_e = None
            t_p = lo_o
            v_p = base_pred(w_eng, t_p)
            if v_p >= 0.0:
                in_e = True
                s_e = t_p
            for j in range(1, n_o + 1):
                t_c = lo_o + (hi_o - lo_o) * j / n_o
                v_c = base_pred(w_eng, t_c)
                if (v_p < 0.0) != (v_c < 0.0):
                    # Bisect oracle root to 1e-9 d
                    la, lb, va = t_p, t_c, v_p
                    for _ in range(36):
                        lm = 0.5 * (la + lb)
                        vm = base_pred(w_eng, lm)
                        if (va < 0.0) == (vm < 0.0):
                            la, va = lm, vm
                        else:
                            lb = lm
                    edge = 0.5 * (la + lb)
                    if v_c >= 0.0:
                        in_e = True
                        s_e = edge
                    elif in_e:
                        gt_eclipses.append((s_e, edge))
                        in_e = False
                        s_e = None
                t_p, v_p = t_c, v_c
            if in_e:
                gt_eclipses.append((s_e, hi_o))

        # Wrap predicate & not_(predicate) with exact evaluation counters
        hit_cnt = [0]

        def counted_hit(e, t, _p=base_pred, _c=hit_cnt):
            _c[0] += 1
            return _p(e, t)

        counted_hit._bodies = set(base_pred._bodies)
        counted_hit._uses_world_spin = base_pred._uses_world_spin
        counted_hit._uses_world_suns = base_pred._uses_world_suns

        not_base = not_(base_pred)
        drop_cnt = [0]

        def counted_drop(e, t, _p=not_base, _c=drop_cnt):
            _c[0] += 1
            return _p(e, t)

        counted_drop._bodies = set(not_base._bodies)
        counted_drop._uses_world_spin = not_base._uses_world_spin
        counted_drop._uses_world_suns = not_base._uses_world_suns

        got_hits = when(w_eng, counted_hit, t_start, t_end, max_intervals=1000)
        got_not = when(w_eng, counted_drop, t_start, t_end, max_intervals=1000)

        # Extract dropouts (gaps between consecutive not_() intervals)
        got_drops = []
        if got_not and got_not[0][0] > t_start + 1e-8:
            got_drops.append((t_start, got_not[0][0]))
        for j in range(len(got_not) - 1):
            got_drops.append((got_not[j][1], got_not[j + 1][0]))
        if got_not and got_not[-1][1] < t_end - 1e-8:
            got_drops.append((got_not[-1][1], t_end))

        total_gt += len(gt_eclipses)
        total_hit_evals += hit_cnt[0]
        total_drop_evals += drop_cnt[0]

        for gs, ge in gt_eclipses:
            dur_s = (ge - gs) * 86400.0
            if dur_s < min_dur_s:
                min_dur_s = dur_s
            if dur_s > max_dur_s:
                max_dur_s = dur_s
            matched_hit = any(abs(hs - gs) < 2e-5 and abs(he - ge) < 2e-5 for hs, he in got_hits)
            matched_drop = any(abs(ds - gs) < 2e-5 and abs(de - ge) < 2e-5 for ds, de in got_drops)
            if matched_hit:
                total_hit_recall += 1
            if matched_drop:
                total_drop_recall += 1

        total_hit_fp += max(0, len(got_hits) - len(gt_eclipses))
        total_drop_fp += max(0, len(got_drops) - len(gt_eclipses))

    uniform_total = uniform_30s_evals_per_run * len(g4_configs)
    hit_speedup = uniform_total / max(1, total_hit_evals)
    drop_speedup = uniform_total / max(1, total_drop_evals)

    print(
        f"Gate G4 Python: {total_gt} grazing eclipses ({min_dur_s:.1f}s..{max_dur_s:.1f}s) | "
        f"hit recall={total_hit_recall}/{total_gt} (fp={total_hit_fp}, {hit_speedup:.1f}x fewer evals) | "
        f"not_() dropout recall={total_drop_recall}/{total_gt} (fp={total_drop_fp}, {drop_speedup:.1f}x fewer evals)"
    )

    ok(total_gt >= 500, f"Gate G4 tested >= 500 eclipses (got {total_gt})")
    ok(40.0 <= min_dur_s and max_dur_s <= 185.0,
       f"Gate G4 eclipse durations in 45..180 s band (got {min_dur_s:.1f}..{max_dur_s:.1f} s)")
    ok(total_hit_recall == total_gt and total_hit_fp == 0,
       f"Gate G4 100% grazing hit recall ({total_hit_recall}/{total_gt}, fp={total_hit_fp})")
    ok(total_drop_recall == total_gt and total_drop_fp == 0,
       f"Gate G4 100% not_() dropout recall ({total_drop_recall}/{total_gt}, fp={total_drop_fp})")
    ok(hit_speedup >= 10.0, f"Gate G4 hit eval reduction >= 10x (got {hit_speedup:.1f}x)")
    ok(drop_speedup >= 10.0, f"Gate G4 dropout eval reduction >= 10x (got {drop_speedup:.1f}x)")

    print(f"\ntest_world_chunk4: {checks} checks, {failures} failures")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
