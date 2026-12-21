# Circumbinary Science Reproduction Report (Caelus v0.27)

- **Experiment ID**: `exp-circumbinary-seasons`
- **Engine**: Caelus `v0.27.0` (`packages/caelus/dist/src/index.js` + `data-embedded.js`, git SHA `4a61031`)
- **Script**: `lab/experiments/exp-circumbinary-seasons/repro.mjs` (zero dependencies, zero network I/O, ~5.9 s runtime)
- **Receipt**: `lab/experiments/exp-circumbinary-seasons/results.json`
- **Overall Verdict**: **PASS** on both published scientific reproductions; three concrete v0.27 API nuances and exact sun-by-sun occultation loss budgets documented below.

---

## 1. Model Setup and Validation

We construct Earth-analog terrestrial observer worlds (`R_eq = 6378.137 km`, Earth flattening `1/298.257223563`, `obliquity = 23.44 deg`, sidereal `rotationPeriodDays = 1.0`, sea-level Earth-like `exponential_erfcx` atmosphere at `1013.25 hPa`, `288.15 K`, `refractivityStp = 2.88e-4`, `scaleHeightKm = 8.5 km`, `timescale = "linear_t"`) placed on the published orbits of **Kepler-16b** (Doyle et al. 2011, *Science* 333, 1602, Table 1), **Kepler-47c** (habitable-zone outer planet), and **Kepler-47b** (inner planet, for instellation comparison; Orosz et al. 2012, *Science* 337, 1511 and Orosz et al. 2019, *AJ* 157, 174).

Each circumbinary world (`mode: "binary_pair"` + `mode: "kepler"`) is paired with a matched **single-star barycenter control world** (`mode: "barycenter"`) carrying the exact total mass `M_A + M_B`, total Stefan-Boltzmann luminosity `L_A + L_B`, primary stellar radius `R_A` (matching the dominant star's angular semidiameter so upper-limb horizon offsets remain identical), and identical planetary orbit, spin, and atmosphere.

### 1.1 Published Parameters Used

| System | Star A (`M / R / T_eff / L`) | Star B (`M / R / T_eff / L`) | Binary (`a / e / P_bin / q`) | Planet (`a / e / P_p / i_obs`) |
| --- | --- | --- | --- | --- |
| **Kepler-16b** (Doyle 2011) | `0.6897 M_sun`, `0.6489 R_sun`, `4450 K`, `0.14876 L_sun` | `0.20255 M_sun`, `0.22623 R_sun`, `3311 K`, `0.00554 L_sun` | `0.22431 AU`, `0.15944`, `41.07922 d`, `q = 0.22701` | `0.7048 AU`, `0.0069`, `228.776 d`, `0.308 deg` |
| **Kepler-47c** (Orosz 2019) | `0.957 M_sun`, `0.936 R_sun`, `5636 K`, `0.79640 L_sun` | `0.342 M_sun`, `0.338 R_sun`, `3357 K`, `0.01307 L_sun` | `0.08145 AU`, `0.0288`, `7.448365 d`, `q = 0.26328` | `0.9638 AU`, `0.044`, `303.227 d`, `1.16 deg` |
| **Kepler-47b** (Orosz 2019) | `0.957 M_sun`, `0.936 R_sun`, `5636 K`, `0.79640 L_sun` | `0.342 M_sun`, `0.338 R_sun`, `3357 K`, `0.01307 L_sun` | `0.08145 AU`, `0.0288`, `7.448365 d`, `q = 0.26328` | `0.2877 AU`, `0.021`, `49.514 d`, `0.27 deg` |

Luminosities follow Stefan-Boltzmann `L / L_sun = (R / R_sun)^2 * (T_eff / 5772 K)^4`, with Caelus `1.0` flux unit mapped to `1361.0 W/m^2` (IAU 2015 nominal TSI).

### 1.2 Structural and Physical Validation Assertions

| World | `diagnoseSyntheticSystem()` | `validateWorldFrame()` | Issues / Warnings |
| --- | --- | --- | --- |
| `kepler_16b_binary` | `valid: true` | `valid: true` | `0` |
| `kepler_16b_control` | `valid: true` | `valid: true` | `0` |
| `kepler_47c_binary` | `valid: true` | `valid: true` | `0` |
| `kepler_47c_control` | `valid: true` | `valid: true` | `0` |
| `kepler_47b_binary` | `valid: true` | `valid: true` | `0` |
| `kepler_47b_control` | `valid: true` | `valid: true` | `0` |

All six worlds satisfy Kepler's third law within Caelus's 2% diagnostic tolerance (actual residuals `< 0.13%`), Roche/Hill/surface collision checks, and `exponential_erfcx` atmospheric stability (`beta << 0.5`). Cross-checking inertial `L / d^2` against `worldSunEmitters().fluxWeights` agrees to `<= 0.05%` across all orbits (the tiny residual is physical light-time plus topocentric planetary radius offset).

---

## 2. Result 1: Circumbinary TOA Instellation Variability (Haqq-Misra et al. 2019, arXiv:1911.05577)

Haqq-Misra et al. (2019) report that short-term TOA instellation semi-amplitudes `(S_max - S_min) / (S_max + S_min)` on habitable-zone circumbinary orbits such as Kepler-16b and Kepler-47c stay bounded below `20%` (with Kepler-16b near `~15-17%` over a few orbits before secular precession alters eccentricity over decades to centuries).

### 2.1 Measured TOA Instellation (1 Orbit and 10-Orbit Beat Envelope)

| Planet | Span | Mean TOA (`W/m^2`) | Min / Max (`W/m^2`) | Binary Semi-Amp `(max-min)/(max+min)` | Control Semi-Amp | Peak / Trough | Analytic `P_syn` (d) | Dominant Period (10-orbit) | Dominant Mode |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Kepler-16b** | 1 orbit (`228.8 d`) | `426.89` | `372.45 / 502.10` | **14.825%** | `1.380%` | `1.348x` | `50.070` | `50.069 d` | `binary_synodic` |
| **Kepler-16b** | 10 orbits (`2287.8 d`) | `426.24` | `371.79 / 502.14` | **14.916%** | `1.380%` | `1.351x` | `50.070` | `50.069 d` | `binary_synodic` |
| **Kepler-47c** | 1 orbit (`303.2 d`) | `1188.06` | `1045.14 / 1358.46` | **13.035%** | `8.783%` | `1.300x` | `7.636` | `302.802 d` | `planetary_orbital` |
| **Kepler-47c** | 10 orbits (`3032.3 d`) | `1187.84` | `1045.08 / 1358.53` | **13.041%** | `8.783%` | `1.300x` | `7.636` | `302.802 d` | `planetary_orbital` |
| **Kepler-47b** | 1 orbit (`49.5 d`) | `13444.29` | `11207.13 / 16222.80` | **18.285%** | `4.198%` | `1.448x` | `8.767` | `8.767 d` | `binary_synodic` |
| **Kepler-47b** | 10 orbits (`495.1 d`) | `13395.87` | `11198.66 / 16234.12` | **18.356%** | `4.198%` | `1.450x` | `8.767` | `8.767 d` | `binary_synodic` |

### 2.2 Fourier Mode Decomposition (10-Orbit Series)

| Planet | Rel. Amp at `P_syn` | Rel. Amp at `P_orb` | Rel. Amp at `P_syn / 2` | Rel. Amp at `P_bin` | Physical Driver |
| --- | ---: | ---: | ---: | ---: | --- |
| **Kepler-16b** | **11.919%** | `4.349%` | `1.403%` | `0.320%` | Binary excursion (`r_A / a_p = 7.2%`, `e_bin = 0.159`) dominates over tiny `e_p = 0.0069`. |
| **Kepler-47c** | `4.171%` | **8.981%** | `0.105%` | `0.092%` | Planetary eccentricity (`e_p = 0.044`) is 2.15x stronger than the tight binary (`r_A / a_c = 2.2%`). |
| **Kepler-47b** | **13.941%** | `4.814%` | `1.210%` | `0.177%` | Close inner orbit (`a_b = 0.288 AU`) amplifies binary excursion (`r_A / a_b = 7.5%`). |

### 2.3 Verdict on Result 1: **PASS**

- Both habitable-zone/outer benchmark orbits remain strictly below Haqq-Misra et al. (2019)'s `20%` bound: `14.825%` (`14.916%` over 10 orbits) for **Kepler-16b** and `13.035%` (`13.041%` over 10 orbits) for **Kepler-47c**; even close-in **Kepler-47b** stays at `18.285%` (`18.356%` over 10 orbits).
- Mean binary TOA flux slightly exceeds the single-star barycenter control (`426.24` vs `422.78 W/m^2`, `+0.82%` on Kepler-16b; `13395.87` vs `13312.97 W/m^2`, `+0.62%` on Kepler-47b) as required by Jensen's inequality on `1 / |r_p - r_star|^2`.
- **Important caveat for site science claims**: Caelus's `kepler` + `binary_pair` model uses fixed osculating Keplerian elements (no 3-body secular apsidal precession or eccentricity pumping). Therefore Caelus accurately reproduces short-term (multi-orbit) instellation swings (`14.9%` on Kepler-16b), but does **not** model multi-decade secular eccentricity evolution (`17%` to `28%` reported by Haqq-Misra et al. 2019 under N-body integration). Any public claim must scope Caelus's result to fixed-element orbital timescales.

---

## 3. Result 2: High-Latitude Seasonal Sunrise Shift (Forgan et al. 2015, arXiv:1408.5277)

Forgan et al. (2015) demonstrate that beyond a circumbinary planet's polar circles, binary orbital motion shifts the first sunrise of spring and the last sunset of autumn compared to a single-star equivalent at the barycenter, modifying polar-night duration depending on binary phase.

In Caelus's `authored_obliquity` frame (`equinoxLonDeg = 0`, `obliquity = 23.44 deg`, planet `M0 = 0`), Northern Autumnal Equinox occurs at `day 0`, Northern Winter Solstice (`dec = -23.44 deg`) occurs at `day 56.696` (Kepler-16b) and `day 71.567` (Kepler-47c), and Northern Vernal Equinox occurs near half-orbit. We measure exact upper-limb `riseSet()` timestamps across latitudes `70N`, `75N`, `80N`, `85N` for starting binary mean anomalies `M0 = 0, 90, 180, 270 deg` plus a 12-phase sweep (`30 deg` step).

### 3.1 Kepler-16b High-Latitude First Spring Sunrise Shifts (Days vs Control)

| Lat | Control Polar Night (d) | Control 1st Rise (d) | `M0=0` Star A / Any (d) | `M0=90` Star A / Any (d) | `M0=180` Star A / Any (d) | `M0=270` Star A / Any (d) | 12-Phase Star A Shift Range (d) | Max Star A Polar-Night Ext. (d) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **70N** | `34.14` | `73.82` | `-2.00 / -2.00` | **+2.99** / `-4.00` | `-0.01 / -0.01` | `-2.01 / -2.01` | `[-3.00, +2.99]` | **+3.99** |
| **75N** | `60.22` | `86.86` | **+2.01** / `-4.02` | `-0.01 / -0.01` | `-2.01 / -2.01` | `-1.99 / -1.99` | `[-3.00, +2.01]` | **+4.01** |
| **80N** | `79.30` | `96.89` | `+0.02 / -8.00` | `-2.00 / -2.00` | `-2.98 / -2.98` | **+2.02** / `-3.99` | `[-2.99, +2.02]` | **+4.97** |
| **85N** | `96.34` | `104.94` | `-1.01 / -1.01` | `-2.04 / -2.04` | **+2.96** / `-1.99` | `+1.96 / -7.04` | `[-2.04, +2.97]` | `+0.99` |

*(Positive shift = delayed spring sunrise relative to single-star control; negative shift = earlier sunrise. Shifts quantize near integer multiples of the 1.0044 d local solar day because polar sunrise occurs near local noon.)*

### 3.2 Kepler-47c High-Latitude First Spring Sunrise Shifts (Days vs Control)

| Lat | Control Polar Night (d) | Control 1st Rise (d) | `M0=0` Star A / Any (d) | `M0=90` Star A / Any (d) | `M0=180` Star A / Any (d) | `M0=270` Star A / Any (d) | 12-Phase Star A Shift Range (d) | Max Star A Polar-Night Ext. (d) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **70N** | `45.14` | `94.81` | `-1.00 / -1.00` | **+1.00** / `-0.01` | `+0.99 / -1.01` | `-0.01 / -0.01` | `[-1.00, +1.00]` | `+0.99` |
| **75N** | `79.24` | `112.86` | `+0.99 / -1.01` | `-0.00 / -2.01` | `-1.00 / -1.00` | `-1.00 / -1.00` | `[-1.00, +1.00]` | **+2.00** |
| **80N** | `104.32` | `125.91` | `-1.00 / -1.00` | `+0.99 / -1.01` | `+0.01 / -2.02` | `-0.03 / -0.03` | `[-1.01, +1.01]` | **+1.96** |
| **85N** | `128.30` | `138.90` | `-0.98 / -2.99` | `-1.00 / -1.00` | **+1.00** / `-0.99` | `+0.01 / -2.01` | `[-1.96, +1.00]` | `+0.98` |

### 3.3 Key Physical Mechanism Uncovered: Dominant Star A vs Any-Sun ("Binary Anti-Symmetry")

A subtle, physically important distinction emerges from comparing **Primary Star A** (`96.2%` of flux on Kepler-16b; `98.4%` on Kepler-47c) against the **Any-Sun** composite (`min(riseA, riseB)`):

1. **Primary Star A experiences genuine multi-day delays and polar-night extensions**: On Kepler-16b, Star A orbits up to `r_A / a_p = 4.80 deg` off the barycenter, shifting its spring sunrise by `-3.00` to `+2.99 days` and extending polar night by up to `+4.97 days` (`80N`). On Kepler-47c (`r_A / a_c = 1.31 deg`), Star A shifts by `-1.96` to `+1.01 days` and extends polar night by up to `+2.00 days` (`75N`).
2. **Any-Sun composite darkness is systematically shorter than the single-star control**: Because Star A and Star B sit `180 deg` opposite across the barycenter, whenever Star A is displaced southward (delaying Star A's sunrise), Star B (`3.4x` further from the barycenter on Kepler-16b, up to `16.6 deg` off-axis) is displaced strongly northward and peeks above the horizon **4 to 8 days earlier** (`-8.00 d` at `80N, M0=0` on Kepler-16b; `-2.99 d` at `85N, M0=0` on Kepler-47c). However, Star B delivers only `3.8%` (Kepler-16b) or `1.6%` (Kepler-47c) of total flux at `3311-3357 K`, so photosynthetically meaningful daylight (Forgan et al. 2015's PAR focus) tracks Star A rather than faint M-dwarf glimpses.
3. **"False spring" polar re-immersion on Kepler-47c**: Because Star B's angular rate around the binary (`3.02 deg/d`) exceeds Kepler-47c's orbital angular rate (`1.19 deg/d`), Star B moves **retrograde** in ecliptic longitude once every `7.64 d` synodic cycle. At `70N (M0=180)`, `75N (M0=90)`, `80N (M0=180)`, and `85N (M0=0)`, Star B rises for a brief "false spring" and then plunges back into **2 to 3 continuous days of polar darkness** before rising again.
4. **Equatorial photoperiod expansion in `skyClimate()`**: Because the two stars separate in right ascension by up to `~18 deg` on Kepler-16b and `~4.8 deg` on Kepler-47c, `skyClimate()` at `0N` measures mean photoperiod `0.5359` vs `0.5023` control (`+48.3 min/day` on Kepler-16b) and `0.5143` vs `0.5035` (`+15.6 min/day` on Kepler-47c), alongside equatorial seasonality jumping `3.32x` on Kepler-16b (`0.1735` vs `0.0522`).

### 3.4 Cross-API Verification (`riseSet`, `when`, `sceneGeometry`)

Cross-checking `riseSet()`, `when(inTwilight("day"))`, `when(aboveHorizon())`, and `sceneGeometry()` at `80N` and `85N` (`M0 = 0`) revealed **exact mathematical agreement** plus two subtle API behaviors worth documenting:

- **Zero-minute solver parity**: `when(inTwilight("day", 80, 0))` matches `min(riseSet(A, discCenter: true), riseSet(B, discCenter: true))` to **`0.0000 minutes`** on both Kepler-16b and Kepler-47c, and `when(aboveHorizon(starA, 80, 0))` matches `riseSet(starA, discCenter: true)` to **`0.0000 minutes`**.
- **Nuance 1 (Upper-limb vs disc-center polar gap)**: `riseSet()` defaults to upper limb (`-R0 - sd`), whereas `worldSunEmitters()`, `sceneGeometry()`, `inTwilight("day")`, `aboveHorizon()`, and `skyClimate()` all test disc center (`altitudeApparentDeg > 0`) on atmospheric worlds. At polar latitudes where solar declination rises slowly, a `~0.25 deg` stellar semidiameter creates a **0.96 to 2.99 day gap** between `riseSet()` first sunrise and `sceneGeometry()` reporting `aboveHorizon: true` (`0.97 d` on Kepler-16b 80N, `2.99 d` on Kepler-47c 80N).
- **Nuance 2 (`horizonRegime` reflects twilight, not daylight alone)**: At `85N` on Winter Solstice, Kepler-47c reports `horizonRegime: "circumpolar_night"` and `stage: "night"`. On Kepler-16b at `85N` on Winter Solstice (`control dec = -23.44 deg`, noon altitude `-18.44 deg`), Star B's `16.6 deg` orbital swing lifts Star B above `-18 deg` at noon (`dec_B > -22.5 deg`), so `sceneGeometry()` accurately reports `stage: "astronomical"` and `horizonRegime: "diurnal_cycle"` even though `solsticeSunCountAbove === 0`!

### 3.5 Verdict on Result 2: **PASS**

Caelus v0.27 reproduces Forgan et al. (2015)'s high-latitude seasonal sunrise shifts, polar-night extensions (up to `+4.97 d` on Kepler-16b and `+2.00 d` on Kepler-47c for the primary star), and retrograde secondary-star false-spring re-immersion cleanly across `riseSet`, `when`, `sceneGeometry`, and `skyClimate`.

---

## 4. Missing Sun-by-Sun Mutual Stellar Eclipse Loss (`climate.ts`)

`packages/caelus/src/climate.ts` explicitly skips sun-on-sun occultations in `sunEclipseFraction()` (only `emitters.moons` are tested), so `skyClimate()` reports `eclipse.lossFraction === 0.0` on all moonless circumbinary worlds. Meanwhile, `packages/caelus/src/query.ts`'s `inEclipse(sunId, occulterId, ...)` **already** detects sun-by-sun occultations (confirmed by `when(inEclipse(starA, starB, 0, 0))` finding both primary and secondary eclipses cleanly).

Using exact 3D inertial states, `discOverlapFraction()` (uniform disc brightness, identical to `climate.ts`), bisected ingress/egress boundaries (`< 1e-7 d`), and 64-panel composite Simpson quadrature across every eclipse in one full planetary orbit, we measure the exact omitted TOA insolation loss:

| System & Inclination | Eclipses / Orbit (`Prim / Sec`) | Total Eclipse Time (h, % orbit) | Mean Dur. `Prim / Sec` (h) | Peak Primary Overlap / TOA Drop | Peak Secondary Overlap / TOA Drop | Omitted TOA Loss (Total) | Breakdown (`Prim / Sec`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Kepler-16b** (`i = 0 deg`, coplanar) | `10` (`5 / 5`) | `67.72 h` (`1.233%`) | `5.25 / 8.30` | `27.37%` / **25.255%** | `100.0%` / `2.209%` | **0.07672%** | `0.0631% / 0.0136%` |
| **Kepler-16b** (`i = 0.308 deg`, obs.) | `10` (`5 / 5`) | `66.31 h` (`1.208%`) | `5.08 / 8.18` | `27.37%` / **25.253%** | `100.0%` / `2.209%` | **0.07079%** | `0.0575% / 0.0133%` |
| **Kepler-47c** (`i = 0 deg`, coplanar) | `80` (`40 / 40`) | `337.92 h` (`4.643%`) | `4.03 / 4.41` | `15.54%` / **15.242%** | `100.0%` / `1.387%` | **0.25259%** | `0.2269% / 0.0257%` |
| **Kepler-47c** (`i = 1.16 deg`, obs.) | `80` (`40 / 40`) | `331.32 h` (`4.553%`) | `3.95 / 4.34` | `15.54%` / **15.242%** | `100.0%` / `1.387%` | **0.24119%** | `0.2164% / 0.0248%` |
| **Kepler-47b** (`i = 0 deg`, coplanar) | `12` (`6 / 6`) | `56.55 h` (`4.759%`) | `3.88 / 5.54` | `24.16%` / **23.445%** | `100.0%` / `0.976%` | **0.28164%** | `0.2578% / 0.0238%` |

### Two Non-Obvious Physical Findings

1. **Finite-distance parallax doubles the primary eclipse depth**: Viewed from Earth at infinity, Kepler-16B (`0.226 R_sun`) covers `(R_B / R_A)^2 = 12.15%` of Kepler-16A (`0.649 R_sun`). Viewed from Kepler-16b (`0.705 AU`), Star B is `~0.22 AU` closer to the planet than Star A during primary eclipse, enlarging its apparent angular radius so it covers **`27.37%`** of Star A's disc (`25.255%` instantaneous drop in total TOA flux, over `2x` the distant-observer transit depth). Similarly, on Kepler-47b (`0.288 AU`), primary eclipse disc overlap reaches **`24.16%`** vs `(R_B / R_A)^2 = 13.04%` at infinity.
2. **Real observed mutual inclinations do NOT eliminate eclipses**: Even at Kepler-47c's observed `1.16 deg` mutual inclination, the differential vertical angular separation between the two stars scales by the lever arm `a_bin / a_c = 0.085`, giving only `~0.10 deg < r_A + r_B = 0.365 deg`. As a result, Kepler-47c still experiences **all 80 mutual eclipses per orbit** (`0.241%` loss vs `0.253%` coplanar), and Kepler-16b at `0.308 deg` still experiences **all 10 eclipses per orbit** (`0.071%` vs `0.077%`).

---

## 5. Recommendation: Should Sun-by-Sun Occultation Be Added to `climate.ts` in v0.28?

**Recommendation: Yes, add it in v0.28 as a small, low-cost, high-consistency upgrade (not an emergency bugfix, but clearly worthwhile).**

Here is the honest trade-off from the measured numbers:

- **Why it is NOT a climate-budget emergency**: In orbit-averaged TOA insolation, skipping mutual stellar eclipses introduces only **`0.077%`** error on Kepler-16b and **`0.253%`** on Kepler-47c (well below typical `1-5%` observational uncertainty on stellar luminosities and `~1%` bin-sampling noise in `skyClimate`). For annual-mean energy balance alone, v0.27's `skyClimate.insolation.mean` is already accurate to `< 0.3%`.
- **Why it IS worth adding in v0.28**:
  1. **Large instantaneous dimming events (`15%` to `25%` flux drops for `4-5 h`)**: On Kepler-47c, a primary or secondary stellar eclipse occurs every `3.8 days` (`4.64%` of all time!). Reporting `eclipse: { lossFraction: 0, litTimeFraction: 0, maxFraction: 0 }` on a coplanar eclipsing binary planet contradicts both physical reality and `when(inEclipse(starA, starB))` in `query.ts` (which already finds those exact eclipses!).
  2. **Trivial implementation cost (~3 lines in both `climate.ts` and `climate.py`)**: `sunEclipseFraction()` already computes `worldTopocentricSeparationDeg` and `discOverlapFraction` with a strict nearer-body check (`distOcc < distSun`). Including other `sunIds` (`occId !== sunId`) alongside `moons` in the loop (and running the eclipse check when `moonIds.length > 0 || sunIds.length > 1`) fixes the `query.ts` vs `climate.ts` inconsistency cleanly with negligible CPU overhead (1 extra body check only when `sunIds.length > 1`), zero API breakage, and exact cross-runtime parity.
  3. **Sampling note for v0.28**: On `kepler_47c`, `skyClimateWindowDays()` already expands `windowDays` to `8.03 d` (`192` hourly samples per bin, `> P_bin = 7.45 d`), so default `skyClimate()` will capture mutual eclipses cleanly without aliasing. On `kepler_16b` (`P_bin = 41.08 d > binDays = 6.35 d`), `windowDays = 1.004 d` samples 36 single-day windows across the year (`~36/229 = 15.7%` of days), so default `skyClimate()` will see stochastic bin-phase variance on `eclipse.lossFraction` unless `bins` or `windowDays` covers more of the orbit (matching how rare solar eclipses by moons already behave in `skyClimate()`).
