"""astroengine.world -- WorldFrame, dual-mode planetary orientation, exact
spherical-exponential (erfcx) refraction, and planetocentric topocentric
coordinates.

Mirror of packages/caelus/src/world.ts. Python >= 3.9 stdlib only (no
@dataclass(slots=True), no runtime X | Y union annotations).
"""
import math

from .core import ARCSEC, DEG, J2000, equatorial, jd_tt, true_obliquity
from . import houses as H
from .pheno import (
    DIAMETER_KM as _PHENO_DIAMETER_KM,
    az_alt as _earth_az_alt,
    refract_apparent_to_true as _earth_refract_app_to_true,
    refract_true_to_apparent as _earth_refract_true_to_app,
)
from .synthetic import (
    AU_KM,
    LIGHT_SPEED_AU_PER_DAY,
    SOLAR_SYSTEM_BODIES,
    STANDARD_GM_KM3_S2,
    STANDARD_RADIUS_KM,
    _collect_node_registry,
    _is_finite,
    _resolve_node_period,
    diagnose_synthetic_system,
    evaluate_synthetic_system6,
    rotate_equatorial_to_system,
)

TWO_PI = 2.0 * math.pi
EPS0_FRAME_RAD = 84381.448 * ARCSEC
_COS_EPS0 = math.cos(EPS0_FRAME_RAD)
_SIN_EPS0 = math.sin(EPS0_FRAME_RAD)
_SQRT_PI = math.sqrt(math.pi)
_INV_SQRT_PI = 0.56418958354775628694807945156077
# Ray-curvature coefficient c in eta_eff = eta * (1 - c * beta). 2 * (sqrt 2 - 1)
# reproduces the first-order horizon term (sqrt 2 - 1) * beta of a spherical
# exponential atmosphere and matches a Snell ray trace at the horizon.
_CURVATURE_C = 2.0 * (math.sqrt(2.0) - 1.0)

# Below-horizon smooth C1 Hermite taper width (degrees) for exponential_erfcx.
_BELOW_HORIZON_RAMP_DEG = 3.0


# ------------------------------------------------------------------ Cody erfcx
# Cody (1969), "Rational Chebyshev Approximations for the Error Function",
# Math. Comp. 23, 631-637. Pure IEEE-754 double arithmetic with < 1.5e-15
# relative error on [0, inf), zero overflow for large x, and exact parity
# between Python and TypeScript.
_ERFCX_A_P = (
    3.16112374387056560e00,
    1.13864154151050156e02,
    3.77485237685302021e02,
    3.20937758913846947e03,
    1.85777706184603153e-1,
)
_ERFCX_A_Q = (
    2.36012909523441209e01,
    2.44024637934444173e02,
    1.28261652607737228e03,
    2.84423683343917062e03,
)
_ERFCX_C_P = (
    5.64188496988670089e-1,
    8.88314979438837594e0,
    6.61191906371416295e1,
    2.98635138197400131e2,
    8.81952221241769090e2,
    1.71204761263407058e3,
    2.05107837782607147e3,
    1.23033935479799725e3,
    2.15311535474403846e-8,
)
_ERFCX_C_Q = (
    1.57449261107098347e1,
    1.17693950891312499e2,
    5.37181101862009858e2,
    1.62138957456669019e3,
    3.29079923573345963e3,
    4.36261909014324716e3,
    3.43936767414372164e3,
    1.23033935480374942e3,
)
_ERFCX_D_P = (
    3.05326634961232344e-1,
    3.60344899949804439e-1,
    1.25781726111229246e-1,
    1.60837851487422766e-2,
    6.58749161529837803e-4,
    1.63153871373020978e-2,
)
_ERFCX_D_Q = (
    2.56852019228982242e0,
    1.87295284992346047e0,
    5.27905102951428412e-1,
    6.05183413124413191e-2,
    2.33520497626869185e-3,
)


def erfcx(x):
    """Scaled complementary error function exp(x^2) * erfc(x), deterministic
    Cody (1969) rational Chebyshev approximation. Overflow-safe for arbitrarily
    large positive x and bit-parity compatible with TypeScript."""
    if x < 0.0:
        return 2.0 * math.exp(x * x) - erfcx(-x)
    if x < 0.46875:
        z = x * x
        xnum = _ERFCX_A_P[4] * z
        xden = z
        for i in range(3):
            xnum = (xnum + _ERFCX_A_P[i]) * z
            xden = (xden + _ERFCX_A_Q[i]) * z
        erf_val = x * (xnum + _ERFCX_A_P[3]) / (xden + _ERFCX_A_Q[3])
        return math.exp(z) * (1.0 - erf_val)
    if x <= 4.0:
        xnum = _ERFCX_C_P[8] * x
        xden = x
        for i in range(7):
            xnum = (xnum + _ERFCX_C_P[i]) * x
            xden = (xden + _ERFCX_C_Q[i]) * x
        return (xnum + _ERFCX_C_P[7]) / (xden + _ERFCX_C_Q[7])
    z = 1.0 / (x * x)
    xnum = _ERFCX_D_P[5] * z
    xden = z
    for i in range(4):
        xnum = (xnum + _ERFCX_D_P[i]) * z
        xden = (xden + _ERFCX_D_Q[i]) * z
    return (_INV_SQRT_PI - z * (xnum + _ERFCX_D_P[4]) / (xden + _ERFCX_D_Q[4])) / x


# --------------------------------------------------------------- frame helpers
def is_earth_builtin_world(world):
    """True when `world` delegates identically to the v0.26 Earth pipeline."""
    if world is None:
        return True
    ori = world.get("orientation") or {}
    return (
        ori.get("mode") == "earth_builtin"
        and world.get("observerBodyId") == "earth"
        and world.get("timescale", "earth_ut_tt") == "earth_ut_tt"
    )


def world_time_to_jde(world, t):
    """Convert caller time `t` (JD UT or linear days) to dynamical time `jde`."""
    if world.get("timescale", "earth_ut_tt") == "linear_t":
        return float(t)
    return jd_tt(t)


def icrf_to_ecl_j2000(v):
    """Rotate a 3-vector from ICRF equatorial J2000 to Caelus ecliptic J2000
    (obliquity EPS0_FRAME_RAD = 84381.448\")."""
    return (
        v[0],
        v[1] * _COS_EPS0 + v[2] * _SIN_EPS0,
        -v[1] * _SIN_EPS0 + v[2] * _COS_EPS0,
    )


def ecl_j2000_to_icrf(v):
    """Exact inverse of icrf_to_ecl_j2000: ecliptic J2000 -> ICRF equatorial J2000."""
    return (
        v[0],
        v[1] * _COS_EPS0 - v[2] * _SIN_EPS0,
        v[1] * _SIN_EPS0 + v[2] * _COS_EPS0,
    )


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _norm(v):
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def _clamp1(x):
    if x > 1.0:
        return 1.0
    if x < -1.0:
        return -1.0
    return x


# ------------------------------------------------------------------ refraction
def horizon_dip_deg(world, elevation_m=0.0):
    """Geometric horizon depression angle (degrees, <= 0) for an elevated
    observer (`elevation_m > 0`). Returns 0.0 for elevation_m <= 0."""
    if not (elevation_m > 0.0):
        return 0.0
    a_w = world["ellipsoid"]["equatorialRadiusKm"]
    ratio = a_w / (a_w + elevation_m / 1000.0)
    return -math.acos(_clamp1(ratio)) / DEG


def _erfcx_atm_params(world, elevation_m):
    """Compute (kappa, eta, beta, eta_eff, s2, r0_deg, y1p) for exponential_erfcx."""
    atm = world.get("atmosphere")
    a_w = world["ellipsoid"]["equatorialRadiusKm"]
    p0 = atm["datumPressureHpa"]
    t0 = atm["datumTempK"]
    dn_stp = atm["refractivityStp"]
    h_w = atm["scaleHeightKm"]
    p_loc = p0 * math.exp(-elevation_m / (1000.0 * h_w))
    kappa = dn_stp * (p_loc / 1013.25) * (273.15 / t0)
    eta = h_w / a_w
    beta = kappa / eta
    if beta >= 1.0:
        raise ValueError(
            f"super_refractive_trapping: beta={beta:.4f} >= 1.0 "
            f"(rays curve faster than planet surface)"
        )
    eta_eff = eta * (1.0 - _CURVATURE_C * beta)
    s2 = math.sqrt(2.0 * eta_eff)
    r0_rad = kappa * (_SQRT_PI / s2)  # erfcx(0) == 1.0
    r0_deg = r0_rad / DEG
    beta_eff = kappa / eta_eff
    # d(R)/dh_geom at h_geom = -R0+ (dimensionless):
    y1p = -beta_eff / (1.0 + beta_eff)
    return kappa, eta, beta, eta_eff, s2, r0_deg, y1p


def _erfcx_r_app_and_deriv(h_app_rad, kappa, s2):
    """Apparent-to-true refraction R_app(h_app) (rad) and dR_app/dh_app for h_app >= 0."""
    sh = math.sin(h_app_rad)
    ch = math.cos(h_app_rad)
    u = sh / s2
    e_val = erfcx(u)
    pref = kappa * (_SQRT_PI / s2)
    r_rad = pref * ch * e_val
    # Exact derivative using d/du erfcx(u) = 2*u*erfcx(u) - 2/sqrt(pi)
    dr_dh = (kappa / s2) * (
        _SQRT_PI * e_val * ((2.0 * ch * ch) / (s2 * s2) - 1.0) * sh
        - (2.0 * ch * ch) / s2
    )
    return r_rad, dr_dh


def refract_world_apparent_to_true(alt_app_deg, world, elevation_m=0.0):
    """Convert apparent altitude (deg) to true geometric altitude (deg) under
    `world.atmosphere` (null -> identity; earth_saemundsson -> Bennett;
    exponential_erfcx -> closed-form spherical exponential erfcx + C1 below-horizon)."""
    atm = world.get("atmosphere")
    if atm is None:
        return float(alt_app_deg)
    model = atm["model"]
    if model == "earth_saemundsson":
        return _earth_refract_app_to_true(
            alt_app_deg,
            atm.get("pressureHpa", 1013.25),
            atm.get("tempC", 15.0),
        )
    if model != "exponential_erfcx":
        raise ValueError(f"unknown atmosphere model {model!r}")

    kappa, _eta, _beta, _eta_eff, s2, r0_deg, y1p = _erfcx_atm_params(world, elevation_m)
    if alt_app_deg >= 0.0:
        h_rad = alt_app_deg * DEG
        sh = math.sin(h_rad)
        ch = math.cos(h_rad)
        r_rad = kappa * ch * (_SQRT_PI / s2) * erfcx(sh / s2)
        return alt_app_deg - r_rad / DEG

    h_min = -r0_deg - _BELOW_HORIZON_RAMP_DEG
    if alt_app_deg <= h_min:
        return float(alt_app_deg)

    # Invert the C1 cubic Hermite below-horizon ramp on [h_min, -r0_deg]:
    # h_geom + H(u) = alt_app_deg, where u = (h_geom - h_min) / W in [0, 1].
    w = _BELOW_HORIZON_RAMP_DEG
    # Initial guess linear across [h_min, -r0_deg]
    h_g = h_min + ((alt_app_deg - h_min) / (w + r0_deg)) * w
    for _ in range(8):
        u = (h_g - h_min) / w
        if u < 0.0:
            u = 0.0
        elif u > 1.0:
            u = 1.0
        u2 = u * u
        u3 = u2 * u
        dh = (3.0 * u2 - 2.0 * u3) * r0_deg + (u3 - u2) * (w * y1p)
        dh_du = (6.0 * u - 6.0 * u2) * r0_deg + (3.0 * u2 - 2.0 * u) * (w * y1p)
        f = h_g + dh - alt_app_deg
        fp = 1.0 + dh_du / w
        step = f / fp
        h_g -= step
        if abs(step) <= 1e-13:
            break
    return h_g


def refract_world_true_to_apparent(alt_geom_deg, world, elevation_m=0.0):
    """Convert true geometric altitude (deg) to apparent altitude (deg) under
    `world.atmosphere` (null -> exact 0.0 refraction; earth_saemundsson ->
    Saemundsson identity; exponential_erfcx -> exact Newton inversion of
    R_app(h_app) above -R0 and C1 cubic Hermite ramp over [-R0 - 3 deg, -R0])."""
    atm = world.get("atmosphere")
    if atm is None:
        return float(alt_geom_deg)
    model = atm["model"]
    if model == "earth_saemundsson":
        return _earth_refract_true_to_app(
            alt_geom_deg,
            atm.get("pressureHpa", 1013.25),
            atm.get("tempC", 15.0),
        )
    if model != "exponential_erfcx":
        raise ValueError(f"unknown atmosphere model {model!r}")

    kappa, _eta, _beta, _eta_eff, s2, r0_deg, y1p = _erfcx_atm_params(world, elevation_m)
    if alt_geom_deg >= -r0_deg:
        h_geom_rad = alt_geom_deg * DEG
        # Initial guess from single evaluation at max(0, h_geom)
        h_seed = h_geom_rad if h_geom_rad > 0.0 else 0.0
        r_seed, _ = _erfcx_r_app_and_deriv(h_seed, kappa, s2)
        h_app = h_geom_rad + r_seed
        if h_app < 0.0:
            h_app = 0.0
        # Exact Newton inversion of h_app - R_app(h_app) = h_geom (converges
        # to < 1e-15 rad in <= 5 iterations for all beta < 0.99).
        for _ in range(6):
            r_val, dr_dh = _erfcx_r_app_and_deriv(h_app, kappa, s2)
            f = h_app - r_val - h_geom_rad
            fp = 1.0 - dr_dh
            step = f / fp
            h_app -= step
            if h_app < 0.0:
                h_app = 0.0
            if abs(step) <= 1e-15:
                break
        return h_app / DEG

    h_min = -r0_deg - _BELOW_HORIZON_RAMP_DEG
    if alt_geom_deg <= h_min:
        return float(alt_geom_deg)

    # Smooth C1 cubic Hermite ramp over [-R0 - 3 deg, -R0]:
    # H(0)=0, H'(0)=0, H(1)=R0, H'(1)=3*y1p (guaranteed >= 0 and monotone).
    w = _BELOW_HORIZON_RAMP_DEG
    u = (alt_geom_deg - h_min) / w
    u2 = u * u
    u3 = u2 * u
    dh = (3.0 * u2 - 2.0 * u3) * r0_deg + (u3 - u2) * (w * y1p)
    return alt_geom_deg + dh


def world_horizon_altitude_deg(world, elevation_m=0.0, include_dip=False):
    """True geometric altitude threshold (deg) of the visible horizon
    (refraction at apparent horizon + optional geometric dip)."""
    dip = horizon_dip_deg(world, elevation_m) if include_dip else 0.0
    atm = world.get("atmosphere")
    if atm is None:
        return dip
    model = atm["model"]
    if model == "earth_saemundsson":
        # Matches events.py R0_ARCMIN = 34.076 scaled by pressure/temperature
        p = atm.get("pressureHpa", 1013.25)
        tc = atm.get("tempC", 15.0)
        scale = (p / 1010.0) * (283.0 / (273.0 + tc))
        return -(34.076 / 60.0) * scale + dip
    if model == "exponential_erfcx":
        _k, _e, _b, _ee, _s2, r0_deg, _y1p = _erfcx_atm_params(world, elevation_m)
        return -r0_deg + dip
    raise ValueError(f"unknown atmosphere model {model!r}")


# ----------------------------------------------------------- orientation & ENU
def _resolve_tidal_orbit(world, system):
    """Extract (node_deg, peri_deg, m0_deg, period_days, epoch_jd, phase_shift_rad)
    for a tidally locked observer body."""
    ori = world["orientation"]
    explicit = ori.get("tidalOrbit")
    if explicit is not None:
        return (
            float(explicit.get("nodeDeg", 0.0)),
            float(explicit.get("periDeg", 0.0)),
            float(explicit.get("m0Deg", 0.0)),
            float(explicit["periodDays"]),
            float(explicit.get("epochJd", ori.get("epochJd", J2000))),
            math.pi,
        )
    if system is None:
        raise ValueError(
            f"world '{world['id']}': rotationPeriodDays='tidally_locked' requires "
            "either orientation.tidalOrbit or a bound SyntheticSystem containing observerBodyId"
        )
    obs_id = world["observerBodyId"]
    reg, _ordered, _dups = _collect_node_registry(system)
    entry = reg.get(obs_id)
    if entry is None:
        raise ValueError(
            f"world '{world['id']}': tidally locked observerBodyId '{obs_id}' "
            "not found in bound SyntheticSystem"
        )
    node, role = entry
    mode = node["mode"]
    if mode == "kepler":
        period = _resolve_node_period(
            node, node.get("parentId"), node.get("physical"), reg, is_binary=False
        )
        return (
            float(node["node"]),
            float(node["peri"]),
            float(node["M0"]),
            period,
            float(node.get("epoch", 0.0)),
            math.pi,
        )
    if mode == "periodic":
        return (
            0.0,
            0.0,
            float(node["phaseDeg"]),
            float(node["periodDays"]),
            float(node.get("epoch", 0.0)),
            math.pi,
        )
    if mode == "binary_pair" and role in ("binary_primary", "binary_secondary"):
        period = _resolve_node_period(node, node.get("parentId"), None, reg, is_binary=True)
        # Primary is at -q*rel (facing secondary along +rel -> +0),
        # Secondary is at +(1-q)*rel (facing primary along -rel -> +pi).
        shift = 0.0 if role == "binary_primary" else math.pi
        return (
            float(node["node"]),
            float(node["peri"]),
            float(node["M0"]),
            period,
            float(node.get("epoch", 0.0)),
            shift,
        )
    raise ValueError(
        f"world '{world['id']}': cannot derive tidal-lock spin from observer node mode {mode!r}"
    )


def _geodetic_radii_au(world, phi_rad, elevation_m):
    """Planetocentric cylindrical coordinates (rho_par_au, rho_perp_au) in AU."""
    ell = world["ellipsoid"]
    a_w = float(ell["equatorialRadiusKm"])
    f_w = float(ell.get("flattening", 0.0))
    e2 = f_w * (2.0 - f_w)
    s_phi = math.sin(phi_rad)
    c_phi = math.cos(phi_rad)
    n_km = a_w / math.sqrt(1.0 - e2 * s_phi * s_phi)
    h_km = elevation_m / 1000.0
    rho_par = ((n_km + h_km) * c_phi) / AU_KM
    rho_perp = ((n_km * (1.0 - e2) + h_km) * s_phi) / AU_KM
    return rho_par, rho_perp


def evaluate_iau_pole_and_w(orientation, jde):
    """Evaluate IAU ICRF (alpha_rad, delta_rad, w_rad, alpha_dot_rad_d,
    delta_dot_rad_d, w_dot_rad_d) at dynamical time `jde`."""
    epoch_jd = float(orientation.get("epochJd", J2000))
    d = jde - epoch_jd
    t_cy = d / 36525.0
    inv_cy = 1.0 / 36525.0

    alpha_deg = float(orientation["alpha0Deg"]) + float(orientation.get("alphaDotDegPerCy", 0.0)) * t_cy
    alpha_dot_deg_d = float(orientation.get("alphaDotDegPerCy", 0.0)) * inv_cy
    for term in orientation.get("alphaTerms") or ():
        ang = (term["phaseDeg"] + term["rateDeg"] * t_cy) * DEG
        alpha_deg += term["ampDeg"] * math.sin(ang)
        alpha_dot_deg_d += term["ampDeg"] * math.cos(ang) * (term["rateDeg"] * inv_cy * DEG)

    delta_deg = float(orientation["delta0Deg"]) + float(orientation.get("deltaDotDegPerCy", 0.0)) * t_cy
    delta_dot_deg_d = float(orientation.get("deltaDotDegPerCy", 0.0)) * inv_cy
    for term in orientation.get("deltaTerms") or ():
        ang = (term["phaseDeg"] + term["rateDeg"] * t_cy) * DEG
        delta_deg += term["ampDeg"] * math.cos(ang)
        delta_dot_deg_d -= term["ampDeg"] * math.sin(ang) * (term["rateDeg"] * inv_cy * DEG)

    w2 = float(orientation.get("w2DegPerDay2", 0.0))
    w_dot_base = float(orientation["wDotDegPerDay"])
    w_deg = float(orientation["w0Deg"]) + w_dot_base * d + w2 * d * d
    w_dot_deg_d = w_dot_base + 2.0 * w2 * d
    for term in orientation.get("wTerms") or ():
        ang = (term["phaseDeg"] + term["rateDeg"] * d) * DEG
        w_deg += term["ampDeg"] * math.sin(ang)
        w_dot_deg_d += term["ampDeg"] * math.cos(ang) * (term["rateDeg"] * DEG)

    return (
        alpha_deg * DEG,
        delta_deg * DEG,
        w_deg * DEG,
        alpha_dot_deg_d * DEG,
        delta_dot_deg_d * DEG,
        w_dot_deg_d * DEG,
    )


def world_surface_frame_ecl(world, jde, lat_deg, lon_east_deg, elevation_m=0.0, system=None):
    """Compute observer surface offset, velocity, local ENU basis, and body
    equatorial basis in system ecliptic J2000 coordinates (AU, AU/day).

    Returns dict with keys:
      r_surf_ecl, v_surf_ecl, east_ecl, north_ecl, up_ecl,
      eq_x_ecl, eq_y_ecl, eq_z_ecl, w_rad, w_dot_rad_d
    """
    ori = world["orientation"]
    mode = ori["mode"]
    phi = lat_deg * DEG
    lam = lon_east_deg * DEG
    s_phi = math.sin(phi)
    c_phi = math.cos(phi)
    rho_par, rho_perp = _geodetic_radii_au(world, phi, elevation_m)

    if mode == "authored_obliquity":
        eps_deg = float(ori["obliquityDeg"])
        lam0_deg = float(ori.get("equinoxLonDeg", 0.0))
        prec_as_yr = float(ori.get("precessionArcsecPerYr", 0.0))
        epoch_jd = float(ori.get("epochJd", J2000))
        w0_deg = float(ori.get("primeMeridianDeg", 0.0))

        lam_eq_deg = lam0_deg + (prec_as_yr / 3600.0) * ((jde - epoch_jd) / 365.25)
        lam_dot_rad_d = (prec_as_yr * ARCSEC) / 365.25

        rot_p = ori["rotationPeriodDays"]
        if rot_p == "tidally_locked":
            node_d, peri_d, m0_d, p_orb, ep_orb, shift = _resolve_tidal_orbit(world, system)
            # The orbit angles are measured from the system x-axis; W is measured
            # from the equatorial x-axis at ecliptic longitude lam_eq, so subtract
            # it (and its precession rate) to keep the prime meridian on the parent.
            w_inertial = TWO_PI / p_orb
            w_dot = w_inertial - lam_dot_rad_d
            w_rad = (
                w0_deg * DEG
                + (node_d + peri_d + m0_d) * DEG
                + w_inertial * (jde - ep_orb)
                + shift
                - lam_eq_deg * DEG
            )
        else:
            p_rot = float(rot_p)
            if p_rot == 0.0:
                raise ValueError("rotationPeriodDays cannot be 0")
            w_dot = TWO_PI / p_rot
            w_rad = w0_deg * DEG + w_dot * (jde - epoch_jd)

        theta = w_rad + lam
        c_th = math.cos(theta)
        s_th = math.sin(theta)

        e_eq = (-s_th, c_th, 0.0)
        n_eq = (-s_phi * c_th, -s_phi * s_th, c_phi)
        u_eq = (c_phi * c_th, c_phi * s_th, s_phi)
        r_eq = (rho_par * c_th, rho_par * s_th, rho_perp)
        v_eq = (-w_dot * rho_par * s_th, w_dot * rho_par * c_th, 0.0)

        r_ecl = rotate_equatorial_to_system(r_eq, eps_deg, lam_eq_deg)
        v_rot = rotate_equatorial_to_system(v_eq, eps_deg, lam_eq_deg)
        v_ecl = (
            v_rot[0] - lam_dot_rad_d * r_ecl[1],
            v_rot[1] + lam_dot_rad_d * r_ecl[0],
            v_rot[2],
        )
        east_ecl = rotate_equatorial_to_system(e_eq, eps_deg, lam_eq_deg)
        north_ecl = rotate_equatorial_to_system(n_eq, eps_deg, lam_eq_deg)
        up_ecl = rotate_equatorial_to_system(u_eq, eps_deg, lam_eq_deg)
        eq_x_ecl = rotate_equatorial_to_system((1.0, 0.0, 0.0), eps_deg, lam_eq_deg)
        eq_y_ecl = rotate_equatorial_to_system((0.0, 1.0, 0.0), eps_deg, lam_eq_deg)
        eq_z_ecl = rotate_equatorial_to_system((0.0, 0.0, 1.0), eps_deg, lam_eq_deg)
        return {
            "r_surf_ecl": r_ecl,
            "v_surf_ecl": v_ecl,
            "east_ecl": east_ecl,
            "north_ecl": north_ecl,
            "up_ecl": up_ecl,
            "eq_x_ecl": eq_x_ecl,
            "eq_y_ecl": eq_y_ecl,
            "eq_z_ecl": eq_z_ecl,
            "w_rad": w_rad,
            "w_dot_rad_d": w_dot,
        }

    if mode == "iau_icrf":
        alpha, delta, w_rad, alpha_dot, delta_dot, w_dot = evaluate_iau_pole_and_w(ori, jde)
        sa, ca = math.sin(alpha), math.cos(alpha)
        sd, cd = math.sin(delta), math.cos(delta)

        x_q = (-sa, ca, 0.0)
        z_p = (cd * ca, cd * sa, sd)
        y_q = (-sd * ca, -sd * sa, cd)

        theta = w_rad + lam
        c_th, s_th = math.cos(theta), math.sin(theta)

        u_mer = (
            c_th * x_q[0] + s_th * y_q[0],
            c_th * x_q[1] + s_th * y_q[1],
            c_th * x_q[2] + s_th * y_q[2],
        )
        e_icrf = (
            -s_th * x_q[0] + c_th * y_q[0],
            -s_th * x_q[1] + c_th * y_q[1],
            -s_th * x_q[2] + c_th * y_q[2],
        )
        n_icrf = (
            -s_phi * u_mer[0] + c_phi * z_p[0],
            -s_phi * u_mer[1] + c_phi * z_p[1],
            -s_phi * u_mer[2] + c_phi * z_p[2],
        )
        u_icrf = (
            c_phi * u_mer[0] + s_phi * z_p[0],
            c_phi * u_mer[1] + s_phi * z_p[1],
            c_phi * u_mer[2] + s_phi * z_p[2],
        )
        r_icrf = (
            rho_par * u_mer[0] + rho_perp * z_p[0],
            rho_par * u_mer[1] + rho_perp * z_p[1],
            rho_par * u_mer[2] + rho_perp * z_p[2],
        )

        # Analytic surface velocity: spin + pole precession/nutation
        dx_q = (-ca * alpha_dot, -sa * alpha_dot, 0.0)
        dz_p = (
            -cd * sa * alpha_dot - sd * ca * delta_dot,
            cd * ca * alpha_dot - sd * sa * delta_dot,
            cd * delta_dot,
        )
        dy_q = (
            sd * sa * alpha_dot - cd * ca * delta_dot,
            -sd * ca * alpha_dot - cd * sa * delta_dot,
            -sd * delta_dot,
        )
        v_icrf = (
            rho_par * (w_dot * e_icrf[0] + c_th * dx_q[0] + s_th * dy_q[0]) + rho_perp * dz_p[0],
            rho_par * (w_dot * e_icrf[1] + c_th * dx_q[1] + s_th * dy_q[1]) + rho_perp * dz_p[1],
            rho_par * (w_dot * e_icrf[2] + c_th * dx_q[2] + s_th * dy_q[2]) + rho_perp * dz_p[2],
        )

        return {
            "r_surf_ecl": icrf_to_ecl_j2000(r_icrf),
            "v_surf_ecl": icrf_to_ecl_j2000(v_icrf),
            "east_ecl": icrf_to_ecl_j2000(e_icrf),
            "north_ecl": icrf_to_ecl_j2000(n_icrf),
            "up_ecl": icrf_to_ecl_j2000(u_icrf),
            "eq_x_ecl": icrf_to_ecl_j2000(x_q),
            "eq_y_ecl": icrf_to_ecl_j2000(y_q),
            "eq_z_ecl": icrf_to_ecl_j2000(z_p),
            "w_rad": w_rad,
            "w_dot_rad_d": w_dot,
        }

    raise ValueError(f"world_surface_frame_ecl does not handle orientation mode {mode!r}")


def _world_equatorial_basis_ecl(world, jde):
    """Inertial body-equatorial basis (ex, ey, ez) in ecliptic J2000 for
    planetocentric RA/Dec reporting on authored_obliquity worlds."""
    ori = world["orientation"]
    eps_deg = float(ori["obliquityDeg"])
    lam0_deg = float(ori.get("equinoxLonDeg", 0.0))
    prec_as_yr = float(ori.get("precessionArcsecPerYr", 0.0))
    epoch_jd = float(ori.get("epochJd", J2000))
    lam_eq_deg = lam0_deg + (prec_as_yr / 3600.0) * ((jde - epoch_jd) / 365.25)
    return (
        rotate_equatorial_to_system((1.0, 0.0, 0.0), eps_deg, lam_eq_deg),
        rotate_equatorial_to_system((0.0, 1.0, 0.0), eps_deg, lam_eq_deg),
        rotate_equatorial_to_system((0.0, 0.0, 1.0), eps_deg, lam_eq_deg),
    )


def _is_descendant_of(sys, body_id, ancestor_id):
    """True when `body_id` is a non-placement node in `sys` with `ancestor_id`
    in its parentId chain (allowing cancellation-free local relative evaluation)."""
    if sys is None:
        return False
    reg, _ordered, _dups = _collect_node_registry(sys)
    cur = body_id
    seen = set()
    while cur is not None and cur not in seen:
        seen.add(cur)
        entry = reg.get(cur)
        if entry is None:
            return False
        node, _role = entry
        if node.get("mode") == "placement":
            return False
        pid = node.get("parentId")
        if pid == ancestor_id:
            return True
        cur = pid
    return False


def _relative_state6_in_system(sys, body_id, ancestor_id, t_days, fallback_ext_fn):
    """Evaluate `body_id` relative to `ancestor_id` with `ancestor_id` pinned
    to ZERO_STATE6 while preserving full node metadata (spin orientations, GM)
    so local satellites suffer zero heliocentric cancellation."""
    return evaluate_synthetic_system6(
        sys, t_days, external_state_fn=fallback_ext_fn, origin_id=ancestor_id,
    )[body_id]


def world_apparent_direction(engine, body, t, world=None, observer=None, system=None):
    """Apparent light-time + relativistic-aberration unit vector, distance (AU),
    ecliptic J2000 (lon_rad, lat_rad), equatorial (ra_rad, dec_rad), and
    optional topocentric frame dict for a non-Earth WorldFrame.

    `observer`: None for planetocentric, or (lat_deg, lon_east_deg, elev_m).
    """
    w = world if world is not None else getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = system if system is not None else getattr(engine, "_world_system", None)
    obs_body = w["observerBodyId"]
    if body == obs_body:
        raise ValueError(
            f"cannot observe body '{body}' from observerBodyId '{obs_body}'"
        )

    jde = world_time_to_jde(w, t)
    s_obs_body = engine.inertial_state6(obs_body, jde)

    frame = None
    if observer is not None:
        lat_deg, lon_east_deg, elev_m = observer[0], observer[1], observer[2]
        frame = world_surface_frame_ecl(w, jde, lat_deg, lon_east_deg, elev_m, system=sys_bound)
        rs = frame["r_surf_ecl"]
        vs = frame["v_surf_ecl"]
        r_obs = (s_obs_body[0] + rs[0], s_obs_body[1] + rs[1], s_obs_body[2] + rs[2])
        v_obs = (s_obs_body[3] + vs[0], s_obs_body[4] + vs[1], s_obs_body[5] + vs[2])
    else:
        rs = (0.0, 0.0, 0.0)
        r_obs = (s_obs_body[0], s_obs_body[1], s_obs_body[2])
        v_obs = (s_obs_body[3], s_obs_body[4], s_obs_body[5])

    # Two retarded light-time iterations (spec Section 3.3).
    # For local satellites descending from obs_body in a bound SyntheticSystem,
    # evaluate relative to obs_body directly + trapezoidal -0.5*(V(t)+V(t-tau))*tau
    # to eliminate heliocentric R_planet - R_planet catastrophic cancellation.
    if _is_descendant_of(sys_bound, body, obs_body):
        rel = _relative_state6_in_system(sys_bound, body, obs_body, jde, engine.inertial_state6)
        dx = rel[0] - rs[0]
        dy = rel[1] - rs[1]
        dz = rel[2] - rs[2]
        tau = math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY
        for _ in range(2):
            t_ret = jde - tau
            rel = _relative_state6_in_system(sys_bound, body, obs_body, t_ret, engine.inertial_state6)
            s_ret = engine.inertial_state6(obs_body, t_ret)
            vx_m = 0.5 * (s_obs_body[3] + s_ret[3])
            vy_m = 0.5 * (s_obs_body[4] + s_ret[4])
            vz_m = 0.5 * (s_obs_body[5] + s_ret[5])
            dx = rel[0] - vx_m * tau - rs[0]
            dy = rel[1] - vy_m * tau - rs[1]
            dz = rel[2] - vz_m * tau - rs[2]
            tau = math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
    else:
        s_tgt = engine.inertial_state6(body, jde)
        dx = s_tgt[0] - r_obs[0]
        dy = s_tgt[1] - r_obs[1]
        dz = s_tgt[2] - r_obs[2]
        tau = math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY

        s_tgt = engine.inertial_state6(body, jde - tau)
        dx = s_tgt[0] - r_obs[0]
        dy = s_tgt[1] - r_obs[1]
        dz = s_tgt[2] - r_obs[2]
        tau = math.sqrt(dx * dx + dy * dy + dz * dz) / LIGHT_SPEED_AU_PER_DAY

        s_tgt = engine.inertial_state6(body, jde - tau)
        dx = s_tgt[0] - r_obs[0]
        dy = s_tgt[1] - r_obs[1]
        dz = s_tgt[2] - r_obs[2]
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
    if dist == 0.0:
        raise ValueError(f"zero observer-target distance for body '{body}'")

    inv_d = 1.0 / dist
    ux = dx * inv_d + v_obs[0] / LIGHT_SPEED_AU_PER_DAY
    uy = dy * inv_d + v_obs[1] / LIGHT_SPEED_AU_PER_DAY
    uz = dz * inv_d + v_obs[2] / LIGHT_SPEED_AU_PER_DAY
    un = math.sqrt(ux * ux + uy * uy + uz * uz)
    u_app = (ux / un, uy / un, uz / un)

    lon_r = math.atan2(u_app[1], u_app[0]) % TWO_PI
    lat_r = math.asin(_clamp1(u_app[2]))

    ori_mode = w["orientation"]["mode"]
    if ori_mode == "iau_icrf":
        q = ecl_j2000_to_icrf(u_app)
        ra_r = math.atan2(q[1], q[0]) % TWO_PI
        dec_r = math.asin(_clamp1(q[2]))
    elif ori_mode == "authored_obliquity":
        if frame is not None:
            ex, ey, ez = frame["eq_x_ecl"], frame["eq_y_ecl"], frame["eq_z_ecl"]
        else:
            ex, ey, ez = _world_equatorial_basis_ecl(w, jde)
        qx = _dot(u_app, ex)
        qy = _dot(u_app, ey)
        qz = _dot(u_app, ez)
        ra_r = math.atan2(qy, qx) % TWO_PI
        dec_r = math.asin(_clamp1(qz))
    else:
        ra_r, dec_r = equatorial(lon_r, lat_r, true_obliquity(jde))

    return {
        "u_app": u_app,
        "dist": dist,
        "lon_rad": lon_r,
        "lat_rad": lat_r,
        "ra_rad": ra_r,
        "dec_rad": dec_r,
        "frame": frame,
    }


def topocentric_world_az_alt(
    engine, body, t, lat_deg, lon_east_deg,
    elevation_m=0.0, include_dip=False, world=None, system=None,
):
    """Topocentric azimuth, geometric altitude, apparent (refracted) altitude,
    horizon dip, distance, and sky coordinates for `body` as seen from
    `(lat_deg, lon_east_deg, elevation_m)` on `world` (defaults to `engine.world`)."""
    w = world if world is not None else getattr(engine, "world", EARTH_WORLD_FRAME)
    dip = horizon_dip_deg(w, elevation_m) if include_dip else 0.0

    if is_earth_builtin_world(w):
        # Honour a `world` override on an engine bound to another world.
        if not is_earth_builtin_world(getattr(engine, "world", EARTH_WORLD_FRAME)):
            engine = engine.with_world(w)
        pos = engine.position(
            body, t, topocentric=True, observer=(lat_deg, lon_east_deg, elevation_m)
        )
        az_deg, alt_true = _earth_az_alt(pos["lon"], pos["lat"], t, lat_deg, lon_east_deg)
        alt_app = refract_world_true_to_apparent(alt_true, w, elevation_m=elevation_m)
        return {
            "azimuthDeg": az_deg,
            "altitudeTrueDeg": alt_true,
            "altitudeApparentDeg": alt_app,
            "refractionDeg": alt_app - alt_true,
            "horizonDipDeg": dip,
            "distanceAu": pos["dist"],
            "raDeg": pos["ra"],
            "decDeg": pos["dec"],
            "lonDeg": pos["lon"],
            "latDeg": pos["lat"],
        }

    res = world_apparent_direction(
        engine, body, t, world=w, observer=(lat_deg, lon_east_deg, elevation_m), system=system
    )
    u_app = res["u_app"]
    frame = res["frame"]
    u_e = _dot(u_app, frame["east_ecl"])
    u_n = _dot(u_app, frame["north_ecl"])
    u_u = _dot(u_app, frame["up_ecl"])
    az_deg = (math.atan2(u_e, u_n) / DEG) % 360.0
    alt_true = math.asin(_clamp1(u_u)) / DEG
    alt_app = refract_world_true_to_apparent(alt_true, w, elevation_m=elevation_m)
    return {
        "azimuthDeg": az_deg,
        "altitudeTrueDeg": alt_true,
        "altitudeApparentDeg": alt_app,
        "refractionDeg": alt_app - alt_true,
        "horizonDipDeg": dip,
        "distanceAu": res["dist"],
        "raDeg": res["ra_rad"] / DEG,
        "decDeg": res["dec_rad"] / DEG,
        "lonDeg": res["lon_rad"] / DEG,
        "latDeg": res["lat_rad"] / DEG,
    }


# ----------------------------------------- body metadata & multi-sun twilight
STANDARD_ALBEDO = {
    "mercury": 0.142,
    "venus": 0.689,
    "earth": 0.367,
    "moon": 0.136,
    "mars": 0.170,
    "jupiter": 0.538,
    "saturn": 0.499,
    "uranus": 0.488,
    "neptune": 0.442,
    "pluto": 0.520,
}

STANDARD_PERIOD_DAYS = {
    "moon": 27.321661,
    "mercury": 87.9691,
    "venus": 224.701,
    "earth": 365.25636,
    "sun": 365.25636,
    "mars": 686.980,
    "jupiter": 4332.589,
    "saturn": 10759.22,
    "uranus": 30688.5,
    "neptune": 60195.0,
    "pluto": 90560.0,
}

_EARTH_SIDEREAL_DAY = 0.9972695663
_LN100 = math.log(100.0)


def _iter_engine_systems(engine):
    """Yield synthetic systems attached to `engine` (most recent first)."""
    seen = set()
    ws = getattr(engine, "_world_system", None)
    if ws is not None:
        seen.add(id(ws))
        yield ws
    synth_list = getattr(engine, "_synthetic_systems", None) or ()
    for sys in reversed(synth_list):
        if sys is not None and id(sys) not in seen:
            seen.add(id(sys))
            yield sys


def _find_synthetic_body_entry(engine, body_id):
    """Find (system, reg, node, role) for `body_id` across bound synthetic systems."""
    for sys in _iter_engine_systems(engine):
        reg, _ordered, _dups = _collect_node_registry(sys)
        entry = reg.get(body_id)
        if entry is not None:
            return sys, reg, entry[0], entry[1]
    return None


def _physical_of_entry(node, role):
    if role == "binary_primary":
        return node["primary"].get("physical")
    if role == "binary_secondary":
        return node["secondary"].get("physical")
    return node.get("physical")


def resolve_body_radius_km(engine, body_id):
    """Body equatorial radius (km) from bound SyntheticSystem physical props,
    built-in STANDARD_RADIUS_KM, or pheno DIAMETER_KM; returns None if unknown."""
    found = _find_synthetic_body_entry(engine, body_id)
    if found is not None:
        _sys, _reg, node, role = found
        phys = _physical_of_entry(node, role)
        if phys is not None and _is_finite(phys.get("radiusKm")) and phys["radiusKm"] > 0.0:
            return float(phys["radiusKm"])
    if body_id in STANDARD_RADIUS_KM:
        return float(STANDARD_RADIUS_KM[body_id])
    diam = _PHENO_DIAMETER_KM.get(body_id)
    if diam is not None:
        return 0.5 * float(diam)
    return None


def resolve_body_luminosity_solar(engine, body_id):
    """Stellar luminosity L / L_sun (defaults to 1.0 when unspecified)."""
    found = _find_synthetic_body_entry(engine, body_id)
    if found is not None:
        _sys, _reg, node, role = found
        phys = _physical_of_entry(node, role)
        if phys is not None and _is_finite(phys.get("luminositySolar")) and phys["luminositySolar"] > 0.0:
            return float(phys["luminositySolar"])
    return 1.0


def resolve_body_albedo(engine, body_id):
    """Visual geometric albedo p_V in (0, 1] (defaults to 0.2 when unspecified)."""
    found = _find_synthetic_body_entry(engine, body_id)
    if found is not None:
        _sys, _reg, node, role = found
        phys = _physical_of_entry(node, role)
        if phys is not None and _is_finite(phys.get("albedo")) and phys["albedo"] > 0.0:
            return float(phys["albedo"])
    if body_id in STANDARD_ALBEDO:
        return float(STANDARD_ALBEDO[body_id])
    return 0.2


def resolve_body_effective_temp_k(engine, body_id):
    """Stellar effective temperature (K) from bound SyntheticSystem physical
    props; the built-in Sun reports 5772 K; returns None when unknown."""
    found = _find_synthetic_body_entry(engine, body_id)
    if found is not None:
        _sys, _reg, node, role = found
        phys = _physical_of_entry(node, role)
        if phys is not None and _is_finite(phys.get("effectiveTempK")) and phys["effectiveTempK"] > 0.0:
            return float(phys["effectiveTempK"])
        return None
    if body_id == "sun":
        return 5772.0
    return None


def resolve_body_gm_km3_s2(engine, body_id):
    """Gravitational parameter GM (km^3/s^2) from bound SyntheticSystem
    physical props or STANDARD_GM_KM3_S2; returns None when unknown."""
    found = _find_synthetic_body_entry(engine, body_id)
    if found is not None:
        _sys, _reg, node, role = found
        phys = _physical_of_entry(node, role)
        if phys is not None and _is_finite(phys.get("gmKm3S2")) and phys["gmKm3S2"] > 0.0:
            return float(phys["gmKm3S2"])
    if body_id in STANDARD_GM_KM3_S2:
        return float(STANDARD_GM_KM3_S2[body_id])
    return None


def resolve_body_period_days(engine, body_id):
    """Orbital period (days, > 0) for `body_id` from bound synthetic systems
    or STANDARD_PERIOD_DAYS; returns None when unknown or static."""
    found = _find_synthetic_body_entry(engine, body_id)
    if found is not None:
        _sys, reg, node, role = found
        mode = node.get("mode")
        if mode == "kepler":
            try:
                p = _resolve_node_period(
                    node, node.get("parentId"), node.get("physical"), reg, is_binary=False
                )
                if _is_finite(p) and p != 0.0:
                    return abs(float(p))
            except ValueError:
                pass
        elif mode == "periodic":
            p = node.get("periodDays")
            if _is_finite(p) and p != 0.0:
                return abs(float(p))
        elif mode == "binary_pair":
            try:
                p = _resolve_node_period(node, node.get("parentId"), None, reg, is_binary=True)
                if _is_finite(p) and p != 0.0:
                    return abs(float(p))
            except ValueError:
                pass
        elif mode == "barycenter" and node.get("orbit") is not None:
            orb = node["orbit"]
            try:
                p = _resolve_node_period(
                    orb, node.get("parentId"), node.get("physical"), reg, is_binary=False
                )
                if _is_finite(p) and p != 0.0:
                    return abs(float(p))
            except ValueError:
                pass
        return None
    if body_id in STANDARD_PERIOD_DAYS:
        return float(STANDARD_PERIOD_DAYS[body_id])
    return None


def collect_hierarchy_periods_days(engine, body_id):
    """Collect orbital periods (days, > 0) for `body_id` and its ancestor chain."""
    out = []
    seen = set()
    cur = body_id
    while cur is not None and cur not in seen:
        seen.add(cur)
        p = resolve_body_period_days(engine, cur)
        if p is not None and p > 0.0:
            out.append(p)
        found = _find_synthetic_body_entry(engine, cur)
        if found is None:
            break
        _sys, _reg, node, _role = found
        cur = node.get("parentId")
    return out


def world_rotation_period_days(world, system=None):
    """Sidereal rotation period magnitude (days, > 0) for `world`."""
    ori = world["orientation"]
    mode = ori["mode"]
    if mode == "earth_builtin":
        return _EARTH_SIDEREAL_DAY
    if mode == "iau_icrf":
        w_dot = abs(float(ori["wDotDegPerDay"]))
        return (360.0 / w_dot) if w_dot > 0.0 else None
    if mode == "authored_obliquity":
        rot_p = ori["rotationPeriodDays"]
        if rot_p == "tidally_locked":
            try:
                return abs(float(_resolve_tidal_orbit(world, system)[3]))
            except ValueError:
                return None
        p = abs(float(rot_p))
        return p if p > 0.0 else None
    return None


def world_twilight_thresholds(world, elevation_m=0.0):
    """Return twilight depression thresholds dict
    `{civilDeg, nauticalDeg, astronomicalDeg}` (negative degrees), or None
    for vacuum worlds (`atmosphere: None`)."""
    atm = world.get("atmosphere")
    if atm is None:
        return None
    explicit = atm.get("twilight")
    if explicit is not None:
        return {
            "civilDeg": float(explicit["civilDeg"]),
            "nauticalDeg": float(explicit["nauticalDeg"]),
            "astronomicalDeg": float(explicit["astronomicalDeg"]),
        }
    model = atm["model"]
    if model == "earth_saemundsson":
        return {
            "civilDeg": -6.0,
            "nauticalDeg": -12.0,
            "astronomicalDeg": -18.0,
        }
    if model == "exponential_erfcx":
        a_w = float(world["ellipsoid"]["equatorialRadiusKm"])
        h_w = float(atm["scaleHeightKm"])
        p0 = float(atm["datumPressureHpa"])
        p_loc = p0 * math.exp(-elevation_m / (1000.0 * h_w))
        s_geom = math.sqrt((h_w / a_w) / (8.5 / 6378.137))
        p_ratio = max(p_loc, 1e-3) / 1013.25
        f_p = 1.0 + 0.15 * math.log10(p_ratio)
        if f_p < 0.35:
            f_p = 0.35
        elif f_p > 1.5:
            f_p = 1.5
        scale = s_geom * f_p
        if scale < 0.2:
            scale = 0.2
        elif scale > 4.0:
            scale = 4.0
        return {
            "civilDeg": -6.0 * scale,
            "nauticalDeg": -12.0 * scale,
            "astronomicalDeg": -18.0 * scale,
        }
    raise ValueError(f"unknown atmosphere model {model!r}")


def stage_from_depression(d_eff_deg, thresholds):
    """Classify TwilightStage from effective depression `d_eff_deg` (positive
    below horizon, negative above horizon) and `thresholds` (None = vacuum)."""
    if thresholds is None:
        return "day" if d_eff_deg < 0.0 else "night"
    if d_eff_deg < 0.0:
        return "day"
    if d_eff_deg < -thresholds["civilDeg"]:
        return "civil"
    if d_eff_deg < -thresholds["nauticalDeg"]:
        return "nautical"
    if d_eff_deg < -thresholds["astronomicalDeg"]:
        return "astronomical"
    return "night"


def composite_twilight_depression(depressions, flux_weights, thresholds):
    """Continuous, monotone, flux-weighted effective depression D_eff (deg,
    positive below horizon) across one or more suns.

    Guarantees:
    - Single sun: exact identity D_eff == depressions[0].
    - Daytime: D_eff < 0 iff at least one sun is above horizon (d_s < 0).
    - Night: D_eff >= D_astro iff ALL suns lie below astronomical depression.
    - Exact C0 continuity across 0 and D_astro boundaries.
    """
    n = len(depressions)
    if n == 0:
        return 90.0
    if n == 1:
        return float(depressions[0])

    d_min = min(depressions)
    w_tot = 0.0
    for w in flux_weights:
        w_tot += w
    if w_tot <= 0.0:
        weights = [1.0 / n] * n
        w_tot = 1.0
    else:
        weights = flux_weights

    if d_min < 0.0:
        pos_sum = 0.0
        for d, w in zip(depressions, weights):
            if d < 0.0:
                pos_sum += w * (-d)
        return -(pos_sum / w_tot)

    if thresholds is None:
        return float(d_min)

    d_a = -float(thresholds["astronomicalDeg"])
    if d_min >= d_a:
        return float(d_min)
    if d_min == 0.0:
        return 0.0

    d_c = -float(thresholds["civilDeg"])
    k = min(_LN100 / max(d_c, 0.5), 20.0 / max(d_a, 1.0))
    e_a = math.exp(-k * d_a)
    delta = 1.0 - e_a
    log_prod = 0.0
    for d, w in zip(depressions, weights):
        if d < d_a:
            u = (math.exp(-k * d) - e_a) / delta
            if u >= 1.0:
                return 0.0
            if u > 0.0:
                log_prod += (w / w_tot) * math.log1p(-u)
    u_tot = -math.expm1(log_prod)
    if u_tot <= 0.0:
        return d_a
    val = -math.log(u_tot * delta + e_a) / k
    if val < 0.0:
        return 0.0
    if val > d_a:
        return d_a
    return val


def world_body_magnitude(radius_km, albedo, dist_obs_au, dist_sun_au, phase_angle_deg, lum_solar=1.0):
    """Lambertian-sphere visual magnitude V for a reflecting body on any world."""
    if not (radius_km and radius_km > 0.0 and dist_obs_au > 0.0 and dist_sun_au > 0.0):
        return 6.0
    a_rad = max(0.0, min(math.pi, phase_angle_deg * DEG))
    q_phase = (math.sin(a_rad) + (math.pi - a_rad) * math.cos(a_rad)) / math.pi
    if q_phase < 1e-6:
        q_phase = 1e-6
    r_au = radius_km / AU_KM
    flux_term = albedo * (r_au * r_au) * q_phase / (dist_sun_au * dist_sun_au * dist_obs_au * dist_obs_au)
    if flux_term <= 0.0:
        return 30.0
    return -26.74 - 2.5 * math.log10(max(lum_solar, 1e-12)) - 2.5 * math.log10(flux_term)


def world_sun_emitters(engine, t, lat_deg, lon_east_deg, elevation_m=0.0, include_dip=False):
    """Evaluate all suns in `engine.world.emitters.suns` topocentrically.
    Returns (suns_list, deps_list, flux_weights_list, thresholds, d_eff, stage)."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    thresholds = world_twilight_thresholds(w, elevation_m)
    is_vacuum = (w.get("atmosphere") is None)
    sun_ids = (w.get("emitters") or {}).get("suns") or ()

    suns = []
    deps = []
    weights = []
    for sid in sun_ids:
        res = topocentric_world_az_alt(
            engine, sid, t, lat_deg, lon_east_deg,
            elevation_m=elevation_m, include_dip=include_dip,
        )
        r_km = resolve_body_radius_km(engine, sid)
        dist = res["distanceAu"]
        sd_deg = (
            math.asin(min(1.0, r_km / (dist * AU_KM))) / DEG
            if (r_km is not None and r_km > 0.0 and dist > 0.0)
            else 0.0
        )
        lum = resolve_body_luminosity_solar(engine, sid)
        flux_w = lum / (dist * dist) if dist > 0.0 else 0.0
        if is_vacuum:
            h_eff = res["altitudeTrueDeg"] + sd_deg - res["horizonDipDeg"]
            dep = -h_eff
            above = h_eff > 0.0
            st = "day" if above else "night"
        else:
            h_rel = res["altitudeApparentDeg"] - res["horizonDipDeg"]
            dep = -h_rel
            above = h_rel > 0.0
            st = stage_from_depression(dep, thresholds)
        suns.append({
            "id": sid,
            "azimuthDeg": res["azimuthDeg"],
            "altitudeTrueDeg": res["altitudeTrueDeg"],
            "altitudeApparentDeg": res["altitudeApparentDeg"],
            "distanceAu": dist,
            "angularDiameterDeg": 2.0 * sd_deg,
            "fluxWeight": flux_w,
            "aboveHorizon": above,
            "twilightStage": st,
        })
        deps.append(dep)
        weights.append(flux_w)

    d_eff = composite_twilight_depression(deps, weights, thresholds)
    stage = stage_from_depression(d_eff, thresholds)
    return suns, deps, weights, thresholds, d_eff, stage


def world_effective_depression_deg(engine, t, lat_deg, lon_east_deg, elevation_m=0.0, include_dip=False):
    """Composite flux-weighted effective solar depression (deg, positive below
    horizon) for `engine.world` at `(t, lat_deg, lon_east_deg, elevation_m)`."""
    _suns, _deps, _weights, _thresholds, d_eff, _stage = world_sun_emitters(
        engine, t, lat_deg, lon_east_deg,
        elevation_m=elevation_m, include_dip=include_dip,
    )
    return d_eff


def world_moon_emitters(engine, t, lat_deg, lon_east_deg, elevation_m=0.0, include_dip=False):
    """Evaluate all moons in `engine.world.emitters.moons` topocentrically with
    3D multi-sun phase angle and illuminated fraction."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    is_vacuum = (w.get("atmosphere") is None)
    emitters = w.get("emitters") or {}
    moon_ids = emitters.get("moons") or ()
    sun_ids = emitters.get("suns") or ()
    if not moon_ids:
        return []

    jde = world_time_to_jde(w, t)
    obs_body = w["observerBodyId"]
    s_obs_body = engine.inertial_state6(obs_body, jde)
    if is_earth_builtin_world(w):
        r_obs = (s_obs_body[0], s_obs_body[1], s_obs_body[2])
    else:
        frame = world_surface_frame_ecl(w, jde, lat_deg, lon_east_deg, elevation_m, system=sys_bound)
        rs = frame["r_surf_ecl"]
        r_obs = (s_obs_body[0] + rs[0], s_obs_body[1] + rs[1], s_obs_body[2] + rs[2])

    sun_states = []
    for sid in sun_ids:
        ss = engine.inertial_state6(sid, jde)
        sun_states.append((ss[0], ss[1], ss[2], resolve_body_luminosity_solar(engine, sid)))

    moons = []
    for mid in moon_ids:
        res = topocentric_world_az_alt(
            engine, mid, t, lat_deg, lon_east_deg,
            elevation_m=elevation_m, include_dip=include_dip,
        )
        r_km = resolve_body_radius_km(engine, mid)
        dist = res["distanceAu"]
        sd_deg = (
            math.asin(min(1.0, r_km / (dist * AU_KM))) / DEG
            if (r_km is not None and r_km > 0.0 and dist > 0.0)
            else 0.0
        )
        above = (
            (res["altitudeTrueDeg"] + sd_deg - res["horizonDipDeg"] > 0.0)
            if is_vacuum
            else (res["altitudeApparentDeg"] - res["horizonDipDeg"] > 0.0)
        )

        s_moon = engine.inertial_state6(mid, jde)
        vx_o = r_obs[0] - s_moon[0]
        vy_o = r_obs[1] - s_moon[1]
        vz_o = r_obs[2] - s_moon[2]
        d_mo = math.sqrt(vx_o * vx_o + vy_o * vy_o + vz_o * vz_o)

        phase_angle_deg = 180.0
        illum = 0.0
        if sun_states and d_mo > 0.0:
            best_w = -1.0
            illum_num = 0.0
            illum_den = 0.0
            for sx, sy, sz, lum in sun_states:
                vx_s = sx - s_moon[0]
                vy_s = sy - s_moon[1]
                vz_s = sz - s_moon[2]
                d_ms = math.sqrt(vx_s * vx_s + vy_s * vy_s + vz_s * vz_s)
                if d_ms <= 0.0:
                    continue
                cos_a = _clamp1((vx_s * vx_o + vy_s * vy_o + vz_s * vz_o) / (d_ms * d_mo))
                a_deg = math.acos(cos_a) / DEG
                il = 0.5 * (1.0 + cos_a)
                w_sm = lum / (d_ms * d_ms)
                illum_num += w_sm * il
                illum_den += w_sm
                if w_sm > best_w:
                    best_w = w_sm
                    phase_angle_deg = a_deg
            if illum_den > 0.0:
                illum = illum_num / illum_den

        moons.append({
            "id": mid,
            "azimuthDeg": res["azimuthDeg"],
            "altitudeTrueDeg": res["altitudeTrueDeg"],
            "altitudeApparentDeg": res["altitudeApparentDeg"],
            "distanceAu": dist,
            "angularDiameterDeg": 2.0 * sd_deg,
            "illum": illum,
            "phaseAngleDeg": phase_angle_deg,
            "aboveHorizon": above,
        })
    return moons


def observer_solar_period_days(engine):
    """Orbital period (days) that carries the observer body around its sun:
    the period of the first body in the observer's parent chain whose parent
    is a sun emitter (or a binary pair holding one), else the outermost known
    period. A moon therefore reports its planet's year, not its own month."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    suns = set((w.get("emitters") or {}).get("suns") or ())
    cur = w["observerBodyId"]
    seen = set()
    last = None
    while cur is not None and cur not in seen:
        seen.add(cur)
        p = resolve_body_period_days(engine, cur)
        found = _find_synthetic_body_entry(engine, cur)
        if found is None:
            if cur == "moon":
                return STANDARD_PERIOD_DAYS["earth"]
            return p if (p is not None and p > 0.0) else last
        if p is not None and p > 0.0:
            last = p
        pid = found[2].get("parentId")
        if pid is None:
            break
        if pid in suns:
            break
        found_p = _find_synthetic_body_entry(engine, pid)
        if found_p is not None and found_p[2].get("mode") == "binary_pair":
            pn = found_p[2]
            if pn["primary"]["id"] in suns or pn["secondary"]["id"] in suns:
                break
        cur = pid
    return last


def world_synodic_day_days(engine):
    """Approximate local solar day (days) for `engine.world`."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    ori = w["orientation"]
    p_rot = world_rotation_period_days(w, sys_bound)
    if p_rot is None:
        return 1.0
    if ori["mode"] == "authored_obliquity" and ori.get("rotationPeriodDays") == "tidally_locked":
        return p_rot
    p_orb = observer_solar_period_days(engine)
    if p_orb is not None and p_orb > 1.2 * p_rot:
        # Prograde rotation: synodic day = 1 / |1/P_rot - 1/P_orb|; retrograde: 1 / (1/P_rot + 1/P_orb)
        is_retro = (
            (ori["mode"] == "authored_obliquity" and float(ori["rotationPeriodDays"]) < 0.0)
            or (ori["mode"] == "iau_icrf" and float(ori["wDotDegPerDay"]) < 0.0)
        )
        rate = (1.0 / p_rot + 1.0 / p_orb) if is_retro else abs(1.0 / p_rot - 1.0 / p_orb)
        if rate > 1e-9:
            return 1.0 / rate
    return p_rot


def world_multi_body_diurnal(
    engine, t, lat_deg, lon_east_deg, elevation_m=0.0, include_dip=False,
    suns_pre=None, moons_pre=None,
):
    """Compute MultiBodyDiurnalSummary with typed-null horizonRegime,
    multi-sun composite twilight stage, and next twilight stage transition."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    ori = w["orientation"]
    is_tl = (
        ori["mode"] == "authored_obliquity"
        and ori.get("rotationPeriodDays") == "tidally_locked"
    )
    thresholds = world_twilight_thresholds(w, elevation_m)

    if suns_pre is not None:
        suns, d_eff, stage = suns_pre
    else:
        suns, _deps, _weights, _thr, d_eff, stage = world_sun_emitters(
            engine, t, lat_deg, lon_east_deg,
            elevation_m=elevation_m, include_dip=include_dip,
        )
    moons = (
        moons_pre
        if moons_pre is not None
        else world_moon_emitters(
            engine, t, lat_deg, lon_east_deg,
            elevation_m=elevation_m, include_dip=include_dip,
        )
    )

    if not suns:
        regime = "tidally_locked_night" if is_tl else "circumpolar_night"
        return {
            "horizonRegime": regime,
            "stage": "night",
            "nextStage": None,
            "minutesToNextTwilight": None,
            "effectiveDepressionDeg": 90.0,
            "suns": suns,
            "moons": moons,
        }

    p_rot = world_rotation_period_days(w, sys_bound) or 1.0
    p_syn = world_synodic_day_days(engine)
    scan_span = 1.05 * p_rot if is_tl else max(1.05 * p_syn, 1.15 * p_rot)

    if thresholds is None:
        bounds = ((0.0, "day", "night"),)
    else:
        bounds = (
            (0.0, "day", "civil"),
            (-thresholds["civilDeg"], "civil", "nautical"),
            (-thresholds["nauticalDeg"], "nautical", "astronomical"),
            (-thresholds["astronomicalDeg"], "astronomical", "night"),
        )

    n_steps = 96
    for sun_item in suns:
        ps = resolve_body_period_days(engine, sun_item["id"])
        if ps is not None and ps > 0.0:
            need = int(math.ceil(scan_span / (ps / 16.0)))
            if need > n_steps:
                n_steps = min(384, need)

    def eval_d(tj):
        return world_effective_depression_deg(
            engine, tj, lat_deg, lon_east_deg,
            elevation_m=elevation_m, include_dip=include_dip,
        )

    t_prev = t
    d_prev = d_eff
    best_t = None
    best_stage = None

    for i in range(1, n_steps + 1):
        t_cur = t + (scan_span * i) / n_steps
        d_cur = eval_d(t_cur)
        for thr, brighter, darker in bounds:
            f0 = d_prev - thr
            f1 = d_cur - thr
            if (f0 >= 0.0 and f1 < 0.0) or (f0 < 0.0 and f1 >= 0.0):
                lo, hi = t_prev, t_cur
                flo = f0
                for _ in range(36):
                    mid = 0.5 * (lo + hi)
                    if mid <= lo or mid >= hi or (hi - lo) <= 1e-9:
                        break
                    fm = eval_d(mid) - thr
                    if (flo < 0.0) == (fm < 0.0):
                        lo, flo = mid, fm
                    else:
                        hi = mid
                tc = 0.5 * (lo + hi)
                if tc > t and (best_t is None or tc < best_t):
                    best_t = tc
                    best_stage = brighter if f1 < f0 else darker
        if best_t is not None:
            break
        t_prev = t_cur
        d_prev = d_cur

    if best_t is not None:
        return {
            "horizonRegime": "diurnal_cycle",
            "stage": stage,
            "nextStage": best_stage,
            "minutesToNextTwilight": (best_t - t) * 1440.0,
            "effectiveDepressionDeg": d_eff,
            "suns": suns,
            "moons": moons,
        }

    is_day_regime = (stage == "day")
    if is_tl:
        regime = "tidally_locked_day" if is_day_regime else "tidally_locked_night"
    else:
        regime = "circumpolar_day" if is_day_regime else "circumpolar_night"
    return {
        "horizonRegime": regime,
        "stage": stage,
        "nextStage": None,
        "minutesToNextTwilight": None,
        "effectiveDepressionDeg": d_eff,
        "suns": suns,
        "moons": moons,
    }


def world_topocentric_separation_deg(
    engine, body_a, body_b, t, lat_deg, lon_east_deg, elevation_m=0.0,
):
    """Exact topocentric angular separation (deg) between `body_a` and `body_b`
    via chord formula (full IEEE precision down to < 1e-14 rad), plus
    `(alt_app_a, dist_a, dist_b)`."""
    w = getattr(engine, "world", EARTH_WORLD_FRAME)
    sys_bound = getattr(engine, "_world_system", None)
    if is_earth_builtin_world(w):
        ra = topocentric_world_az_alt(
            engine, body_a, t, lat_deg, lon_east_deg, elevation_m=elevation_m,
        )
        rb = topocentric_world_az_alt(
            engine, body_b, t, lat_deg, lon_east_deg, elevation_m=elevation_m,
        )
        ha, aa = ra["altitudeTrueDeg"] * DEG, ra["azimuthDeg"] * DEG
        hb, ab = rb["altitudeTrueDeg"] * DEG, rb["azimuthDeg"] * DEG
        ua = (math.cos(ha) * math.sin(aa), math.cos(ha) * math.cos(aa), math.sin(ha))
        ub = (math.cos(hb) * math.sin(ab), math.cos(hb) * math.cos(ab), math.sin(hb))
        dx, dy, dz = ua[0] - ub[0], ua[1] - ub[1], ua[2] - ub[2]
        chord = math.sqrt(dx * dx + dy * dy + dz * dz)
        sep_deg = (2.0 * math.asin(min(1.0, 0.5 * chord))) / DEG
        return sep_deg, ra["altitudeApparentDeg"], ra["distanceAu"], rb["distanceAu"]

    obs = (lat_deg, lon_east_deg, elevation_m)
    da = world_apparent_direction(engine, body_a, t, world=w, observer=obs, system=sys_bound)
    db = world_apparent_direction(engine, body_b, t, world=w, observer=obs, system=sys_bound)
    ua = da["u_app"]
    ub = db["u_app"]
    dx, dy, dz = ua[0] - ub[0], ua[1] - ub[1], ua[2] - ub[2]
    chord = math.sqrt(dx * dx + dy * dy + dz * dz)
    sep_deg = (2.0 * math.asin(min(1.0, 0.5 * chord))) / DEG
    alt_true_a = math.asin(_clamp1(_dot(ua, da["frame"]["up_ecl"]))) / DEG
    alt_app_a = refract_world_true_to_apparent(alt_true_a, w, elevation_m=elevation_m)
    return sep_deg, alt_app_a, da["dist"], db["dist"]


# ------------------------------------------------------------------ validation
def validate_world_frame(
    world, system=None, known_external_bodies=None,
    allow_solar_system_parents=True, elevation_m=0.0,
):
    """Structured WorldDiagnosis for a WorldFrame (and optional SyntheticSystem).
    Validates ellipsoid, orientation, observer/emitter existence, optional
    system topology/physics, and atmospheric super-refractive trapping (beta)."""
    issues = []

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

    wid = world.get("id", "<world>")
    obs_id = world.get("observerBodyId")
    emitters = world.get("emitters") or {}
    emitter_ids = (
        list(emitters.get("suns") or ())
        + list(emitters.get("moons") or ())
        + list(emitters.get("planets") or ())
    )

    if system is not None:
        sys_diag = diagnose_synthetic_system(
            system,
            known_external_bodies=known_external_bodies,
            allow_solar_system_parents=allow_solar_system_parents,
            observer_body_id=obs_id,
            emitter_ids=emitter_ids,
        )
        issues.extend(sys_diag["issues"])
    else:
        external = set(known_external_bodies) if known_external_bodies is not None else set()
        if allow_solar_system_parents:
            external |= SOLAR_SYSTEM_BODIES
        if not obs_id or obs_id not in external:
            add(
                "unknown_observer_body", "fatal", obs_id or wid,
                f"world '{wid}': observerBodyId '{obs_id}' is not defined in system or external bodies",
            )
        for eid in emitter_ids:
            if eid not in external:
                add(
                    "unknown_emitter_body", "fatal", eid,
                    f"world '{wid}': emitter '{eid}' is not defined in system or external bodies",
                )

    ell = world.get("ellipsoid") or {}
    a_w = ell.get("equatorialRadiusKm")
    f_w = ell.get("flattening", 0.0)
    if not (_is_finite(a_w) and a_w > 0.0):
        add(
            "invalid_orbit_scale", "fatal", wid,
            f"world '{wid}': ellipsoid.equatorialRadiusKm must be > 0 (got {a_w})",
        )
    if not (_is_finite(f_w) and 0.0 <= f_w < 1.0):
        add(
            "invalid_orbit_scale", "fatal", wid,
            f"world '{wid}': ellipsoid.flattening must be in [0, 1) (got {f_w})",
        )

    ori = world.get("orientation") or {}
    ori_mode = ori.get("mode")
    if ori_mode not in ("earth_builtin", "authored_obliquity", "iau_icrf"):
        add(
            "invalid_orbit_scale", "fatal", wid,
            f"world '{wid}': orientation.mode must be earth_builtin, authored_obliquity, or iau_icrf (got {ori_mode!r})",
        )
    if ori_mode == "authored_obliquity" and not _is_finite(ori.get("obliquityDeg")):
        add(
            "invalid_orbit_scale", "fatal", wid,
            f"world '{wid}': orientation.obliquityDeg must be finite (got {ori.get('obliquityDeg')})",
        )
    if obs_id and obs_id in emitter_ids:
        add(
            "unknown_emitter_body", "fatal", obs_id,
            f"world '{wid}': observerBodyId '{obs_id}' cannot also be an emitter",
        )
    tw = (world.get("atmosphere") or {}).get("twilight")
    if tw is not None:
        tc, tn, ta = tw.get("civilDeg"), tw.get("nauticalDeg"), tw.get("astronomicalDeg")
        if not (_is_finite(tc) and _is_finite(tn) and _is_finite(ta) and 0.0 > tc > tn > ta):
            add(
                "invalid_orbit_scale", "fatal", wid,
                f"world '{wid}': atmosphere.twilight thresholds must be negative and ordered "
                f"civil > nautical > astronomical (got {tc}, {tn}, {ta})",
            )
    if ori_mode == "earth_builtin":
        if obs_id != "earth" or world.get("timescale", "earth_ut_tt") != "earth_ut_tt":
            add(
                "invalid_orbit_scale", "fatal", wid,
                f"world '{wid}': orientation.mode='earth_builtin' requires observerBodyId='earth' and timescale='earth_ut_tt'",
            )
    elif ori_mode == "authored_obliquity":
        rot_p = ori.get("rotationPeriodDays")
        if rot_p == "tidally_locked":
            tidal_orb = ori.get("tidalOrbit")
            if tidal_orb is not None:
                tp = tidal_orb.get("periodDays")
                if not (_is_finite(tp) and tp > 0.0):
                    add(
                        "invalid_orbit_scale", "fatal", obs_id or wid,
                        f"world '{wid}': orientation.tidalOrbit.periodDays must be > 0 (got {tp})",
                    )
            else:
                try:
                    _resolve_tidal_orbit(world, system)
                except ValueError as exc:
                    add("invalid_orbit_scale", "fatal", obs_id or wid, str(exc))
        elif not (_is_finite(rot_p) and rot_p != 0.0):
            add(
                "invalid_orbit_scale", "fatal", wid,
                f"world '{wid}': rotationPeriodDays must be a non-zero finite number or 'tidally_locked' (got {rot_p})",
            )
    elif ori_mode == "iau_icrf":
        for k in ("alpha0Deg", "delta0Deg", "w0Deg", "wDotDegPerDay"):
            if not _is_finite(ori.get(k)):
                add(
                    "invalid_orbit_scale", "fatal", wid,
                    f"world '{wid}': orientation.{k} must be finite (got {ori.get(k)})",
                )
    else:
        add(
            "invalid_orbit_scale", "fatal", wid,
            f"world '{wid}': unknown orientation.mode {ori_mode!r}",
        )

    atm = world.get("atmosphere")
    if atm is not None and atm.get("model") == "exponential_erfcx":
        p0 = atm.get("datumPressureHpa")
        t0 = atm.get("datumTempK")
        dn_stp = atm.get("refractivityStp")
        h_w = atm.get("scaleHeightKm")
        if not (_is_finite(p0) and p0 > 0.0 and _is_finite(t0) and t0 > 0.0
                and _is_finite(dn_stp) and dn_stp >= 0.0 and _is_finite(h_w) and h_w > 0.0):
            add(
                "invalid_orbit_scale", "fatal", wid,
                f"world '{wid}': exponential_erfcx atmosphere requires positive pressure/temp/scaleHeight and non-negative refractivityStp",
            )
        elif _is_finite(a_w) and a_w > 0.0:
            p_loc = p0 * math.exp(-elevation_m / (1000.0 * h_w))
            kappa = dn_stp * (p_loc / 1013.25) * (273.15 / t0)
            eta = h_w / a_w
            beta = kappa / eta
            if beta >= 1.0:
                add(
                    "super_refractive_trapping", "fatal", wid,
                    f"world '{wid}': atmospheric refraction parameter beta={beta:.4f} >= 1.0 "
                    "(critical super-refractive ray trapping; weak-refraction solver invalid)",
                    residual=beta,
                )
            elif beta >= 0.5:
                add(
                    "super_refractive_trapping", "warning", wid,
                    f"world '{wid}': atmospheric refraction parameter beta={beta:.4f} >= 0.5 "
                    "(strong ray curvature near critical trapping)",
                    residual=beta,
                )

    valid = not any(i["severity"] == "fatal" for i in issues)
    return {"valid": valid, "issues": issues}


# ------------------------------------------------------------ built-in presets
def _t(amp_deg, phase_deg, rate_deg):
    return {"ampDeg": amp_deg, "phaseDeg": phase_deg, "rateDeg": rate_deg}


EARTH_WORLD_FRAME = {
    "id": "earth",
    "observerBodyId": "earth",
    "ellipsoid": {
        "equatorialRadiusKm": 6378.137,
        "flattening": 1.0 / 298.257223563,
    },
    "orientation": {
        "mode": "earth_builtin",
    },
    "timescale": "earth_ut_tt",
    "atmosphere": {
        "model": "earth_saemundsson",
        "pressureHpa": 1013.25,
        "tempC": 15.0,
        "scaleHeightKm": 8.4345,
        "zenithExtinctionMag": 0.2,
    },
    "emitters": {
        "suns": ["sun"],
        "moons": ["moon"],
        "planets": ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"],
    },
}


# Mars: exact IAU 2015 / Archinal et al. (2018) WGCCRE pole & prime meridian
# (NAIF pck00011.tpc, Kuchynka et al. 2014 / Konopliv et al. 2016) including
# all periodic nutation/precession terms. Verified < 0.02" vs JPL Horizons
# Jezero Crater (18.38 N, 77.58 E, -2500 m).
MARS_WORLD_FRAME = {
    "id": "mars",
    "observerBodyId": "mars",
    "ellipsoid": {
        "equatorialRadiusKm": 3396.19,
        "flattening": (3396.19 - 3376.2) / 3396.19,
    },
    "orientation": {
        "mode": "iau_icrf",
        "epochJd": J2000,
        "alpha0Deg": 317.269202,
        "alphaDotDegPerCy": -0.10927547,
        "delta0Deg": 54.432516,
        "deltaDotDegPerCy": -0.05827105,
        "w0Deg": 176.049863,
        "wDotDegPerDay": 350.891982443297,
        "alphaTerms": [
            _t(0.000068, 198.991226, 19139.4819985),
            _t(0.000238, 226.292679, 38280.8511281),
            _t(0.000052, 249.663391, 57420.7251593),
            _t(0.000009, 266.183510, 76560.6367950),
            _t(0.419057, 79.398797, 0.5042615),
        ],
        "deltaTerms": [
            _t(0.000051, 122.433576, 19139.9407476),
            _t(0.000141, 43.058401, 38280.8753272),
            _t(0.000031, 57.663379, 57420.7517205),
            _t(0.000005, 79.476401, 76560.6495004),
            _t(1.591274, 166.325722, 0.5042615),
        ],
        "wTerms": [
            _t(0.000145, 129.071773, 19140.0328244 / 36525.0),
            _t(0.000157, 36.352167, 38281.0473591 / 36525.0),
            _t(0.000040, 56.668646, 57420.9295360 / 36525.0),
            _t(0.000001, 67.364003, 76560.2552215 / 36525.0),
            _t(0.000001, 104.792680, 95700.4387578 / 36525.0),
            _t(0.584542, 95.391654, 0.5042615 / 36525.0),
        ],
    },
    "timescale": "earth_ut_tt",
    "atmosphere": {
        "model": "exponential_erfcx",
        "datumPressureHpa": 6.1,
        "datumTempK": 210.0,
        "refractivityStp": 4.49e-4,
        "scaleHeightKm": 11.1,
        "zenithExtinctionMag": 0.35,
    },
    "emitters": {
        "suns": ["sun"],
        "moons": [],
        "planets": ["mercury", "venus", "earth", "jupiter", "saturn", "uranus", "neptune"],
    },
}


# Luna: airless vacuum frame in Mean Earth / Polar Axis (MEAN_ME) orientation.
# Extends the 13-term IAU 2009/2015 lunar formula (which truncates at ~150 m / ~15")
# with the Rambaux & Williams (2011) physical-libration Delaunay harmonics and
# 74.63-yr / 2.89-yr free modes aligned to DE441 MEAN_ME (verified < 4" across
# 1969-2045 and 2020-2030 vs JPL Horizons Tranquility Base).
LUNA_VACUUM_FRAME = {
    "id": "luna",
    "observerBodyId": "moon",
    "ellipsoid": {
        "equatorialRadiusKm": 1737.4,
        "flattening": 0.0,
    },
    "orientation": {
        "mode": "iau_icrf",
        "epochJd": J2000,
        "alpha0Deg": 269.9947213,
        "alphaDotDegPerCy": 0.0029059,
        "delta0Deg": 66.5392708,
        "deltaDotDegPerCy": 0.0130376,
        "w0Deg": 38.3213921,
        "wDotDegPerDay": 13.1763581588,
        "w2DegPerDay2": -1.4e-12,
        "alphaTerms": [
            _t(3.8783315, 305.048375, -1935.5326649),
            _t(0.1204040, 70.090296, -3871.0653297),
            _t(0.0051909, 194.866977, -5806.5979946),
            _t(0.0700628, 260.031156, 475263.3348668),
            _t(0.0043928, 24.945667, 473327.8022019),
            _t(0.0008000, 9.999668, 479134.4001965),
            _t(0.0170912, 356.726703, 487269.6349816),
            _t(0.0010055, 123.682414, 485334.1023168),
            _t(0.0001217, 260.123302, 489205.1676465),
            _t(0.0001998, 356.882302, 34063.5176754),
            _t(0.0001345, 223.339183, 37934.5830051),
            _t(0.0077988, 312.130688, 964468.5025132),
            _t(0.0005023, 80.136957, 962532.9698484),
            _t(0.0002087, 351.212629, 63863.5120299),
            _t(0.0001893, 321.057024, 6003.1500574),
            _t(0.0005984, 15.546245, 4067.6173926),
            _t(0.0040272, 199.827808, 481748.8848389),
            _t(0.0002394, 329.943664, 479813.3521741),
            _t(0.0016757, 236.729657, 480784.0780186),
            _t(0.0015747, 222.899663, 411399.8228369),
            _t(0.0002429, 312.628634, 415270.8881666),
            _t(0.0022065, 74.239924, 73934.2794799),
            _t(0.0001085, 277.981672, 75869.8121447),
            _t(0.0001267, 205.533830, 447202.6441815),
            _t(0.0001770, 96.734723, 441199.8171914),
            _t(0.0003863, 75.033640, 1441667.3700449),
        ],
        "deltaTerms": [
            _t(1.5416539, 125.047439, -1935.5326649),
            _t(0.0239265, 250.175553, -3871.0653297),
            _t(0.0008177, 15.617362, -5806.5979946),
            _t(0.0278221, 79.991282, 475263.3348668),
            _t(0.0008724, 204.145492, 473327.8022019),
            _t(0.0008749, 133.832985, 477198.8675316),
            _t(0.0003419, 10.789560, 479134.4001965),
            _t(0.0067914, 176.734207, 487269.6349816),
            _t(0.0002081, 305.988241, 485334.1023168),
            _t(0.0002253, 235.128744, 489205.1676465),
            _t(0.0030786, 131.997464, 964468.5025132),
            _t(0.0001030, 263.173368, 962532.9698484),
            _t(0.0001078, 204.365786, 966404.0351781),
            _t(0.0002155, 215.989714, 4067.6173926),
            _t(0.0016026, 19.736785, 481748.8848389),
            _t(0.0006812, 56.619957, 480784.0780186),
            _t(0.0006220, 42.816376, 411399.8228369),
            _t(0.0008802, 255.465007, 73934.2794799),
            _t(0.0001570, 264.396524, 1441667.3700449),
        ],
        "wTerms": [
            _t(3.5605118, 125.045841, -0.0529920),
            _t(0.1208722, 250.082885, -0.1059840),
            _t(0.0051567, 14.656538, -0.1589760),
            _t(0.0642772, 80.023880, 13.0120010),
            _t(0.0044512, 204.357684, 12.9590090),
            _t(0.0046368, 315.518890, 13.0649930),
            _t(0.0008461, 190.912096, 13.1179849),
            _t(0.0156755, 176.794675, 13.3407155),
            _t(0.0010243, 302.040278, 13.2877235),
            _t(0.0003662, 77.099362, 13.3937075),
            _t(0.0251778, 357.559463, 0.9856003),
            _t(0.0002193, 190.792866, 0.9326083),
            _t(0.0001292, 44.406891, 1.0385923),
            _t(0.0071643, 131.841133, 26.4057085),
            _t(0.0004945, 260.954962, 26.3527165),
            _t(0.0046580, 95.968792, 0.3287146),
            _t(0.0025856, 37.204970, 1.7484877),
            _t(0.0018928, 233.278058, 0.1643573),
            _t(0.0008067, 178.086688, 0.1113653),
            _t(0.0037146, 19.903008, 13.1895656),
            _t(0.0002244, 145.700638, 13.1365736),
            _t(0.0015230, 57.022922, 13.1631507),
            _t(0.0005783, 226.976544, 0.3408671),
            _t(0.0011135, 282.007373, 11.3165053),
            _t(0.0014595, 44.524599, 11.2635133),
            _t(0.0002155, 139.309359, 11.3694973),
            _t(0.0020728, 254.044107, 2.0242103),
            _t(0.0003821, 328.527187, 2.0772022),
            _t(0.0009555, 18.186531, 0.8742438),
            _t(0.0001577, 59.143739, 24.3814982),
            _t(0.0002403, 284.968866, 12.0793927),
            _t(0.0003677, 251.865362, 39.4707014),
            _t(0.0040000, 119.743000, 0.0036096),
        ],
    },
    "timescale": "earth_ut_tt",
    "atmosphere": None,
    "emitters": {
        "suns": ["sun"],
        "moons": ["earth"],
        "planets": ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"],
    },
}


# Optional synthetic Mars-moons hierarchical preset (Phobos & Deimos around real
# Mars in Mars's equatorial plane) for testing and worldbuilding.
MARS_SYNTHETIC_MOONS = {
    "id": "mars-synthetic-moons",
    "bodies": [
        {
            "id": "phobos",
            "mode": "kepler",
            "parentId": "mars",
            "referencePlane": "parent_equator",
            "aKm": 9376.0,
            "e": 0.0151,
            "i": 1.075,
            "node": 164.9,
            "peri": 150.1,
            "M0": 92.47,
            "periodDays": 0.31891023,
            "epoch": J2000,
            "physical": {
                "radiusKm": 11.27,
                "gmKm3S2": 0.0007112,
                "albedo": 0.071,
            },
        },
        {
            "id": "deimos",
            "mode": "kepler",
            "parentId": "mars",
            "referencePlane": "parent_equator",
            "aKm": 23458.0,
            "e": 0.0002,
            "i": 1.793,
            "node": 24.5,
            "peri": 260.7,
            "M0": 327.0,
            "periodDays": 1.2624407,
            "epoch": J2000,
            "physical": {
                "radiusKm": 6.2,
                "gmKm3S2": 0.0000985,
                "albedo": 0.068,
            },
        },
    ],
    "render": {
        "phobos": {"sizeDeg": 0.21, "magnitude": -9.0, "color": "#a89888"},
        "deimos": {"sizeDeg": 0.035, "magnitude": -5.0, "color": "#c8bba8"},
    },
}
