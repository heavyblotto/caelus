# Changelog

The four packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`)
version together on feature releases; metadata-only patches can ship per
package. The companion **`caelus-delineations-pd`** corpus ships on its own
semver (currently 0.1.x). Numbers quoted here are as measured at release time;
current figures live in `packages/caelus/accuracy.json` and on
[ephemengine.com/validation](https://www.ephemengine.com/validation).

## v0.29.0 - Timing and locational projections, custom minor aspects, and Python/MCP parity

*2026-12-29*

### Engine (`caelus`)

- **Timing and locational projections in `interpretationContext`.** Added
  `returnChart` (Solar and Lunar Return charts), `locational` (relocated
  angles and astrocartography line contacts), `progression` (Secondary
  Progressions including lunation phases and progressed-to-natal aspects),
  and `solarArc` (Solar Arc Directions to natal bodies and angles), together
  with matching selectors (`hasReturnChart`, `hasLocational`, `hasProgression`,
  `hasSolarArc`).
- **Custom aspects and expanded relational bodies.** `transitAspects`,
  `synastryAspects`, and `compositeAspects` now accept custom `aspects`
  (`QUERY_ASPECTS` including Tier A `semisextile`/`quincunx` and Tier B
  `semisquare`/`quintile`/`sesquiquadrate`/`biquintile`), plus opt-in
  `includeNode`, `includeSouthNode`, `nodeAspects`/`nodeOrbs`, and
  `includeLilithAspects`/`lilithAspects`/`lilithOrbs`.
- **Vedic yoga enrichment.** Extended `interpretation-enrich` with Raja and
  Dhana yoga support.

### Python reference (`caelus-engine`)

- **Waves 4-10 parity and golden conformance.** Added matching Python
  implementations across `astroengine.aspect_sets`, `astroengine.derived`,
  `astroengine.astrocartography`, and `astroengine.rajayoga`, pinned to the
  TypeScript engine by `wave10-parity-golden.json` (234 checks, worst diff
  5.68e-14).

### MCP server (`caelus-mcp`)

- **Expanded interpretation and relational options.** Exposed `returnChart`,
  `locational`, `progression`, `solarArc`, custom minor `aspects`,
  `includeNode`, `includeSouthNode`, and `includeLilithAspects` across the
  existing MCP tool surface while maintaining backwards compatibility with the
  golden MCP fixtures.

### Interpretation corpora (`caelus-delineations-pd`, `caelus-corpus`)

- `caelus-delineations-pd` 0.1.10 accepts `caelus` 0.29. Its content is
  unchanged.
- `caelus-corpus` 0.2.0 expands from 3,656 to 8,191 essays (45 families, 498
  sets, 9,086 live compiled rules, ~2.56M words): full 11-aspect symmetry
  (5 majors plus Tier A and Tier B minors) across natal, transit, composite,
  and synastry, extra body placements and aspects, Chiron and North Node
  transits and synastry, Solar/Lunar Return charts, Secondary Progressions,
  Solar Arc Directions, declination contraparallels, Raja/Dhana yogas, and
  locational readings.

## v0.28.0 - Aspect search, tides, and a world almanac

*2026-12-28*

### Engine (`caelus`)

- **Aspect sets.** `natalAspectSet`, `transitAspectSet`, and
  `synastryAspectSet` (or `aspectSet` for any named charts) put the aspects
  within and between charts in one form, so the same functions work on all of
  them. `filterAspects` selects aspects, `matchAspects` and `searchAspectSets`
  find patterns joined by variables such as `?x`, and `aspectPattern` turns the
  same pattern into a `when()` predicate.
- **Aspect similarity and statistics.** `aspectSimilarity`, `rankAspectSets`,
  and `searchSimilarAspects` compare charts and dates by the aspects they form,
  with optional weighting by rarity. `aspectStats` and `aspectCooccurrence`
  summarise a collection. The Python reference is `astroengine.aspect_sets`,
  pinned by `aspect-sets-golden`.

- **`equilibriumTide` and `tideSeries`.** The equilibrium tide at a site,
  summed over every sun and moon of the world, at one instant or as a series
  with refined high and low tides. This is a gravitational equilibrium height,
  not a prediction of coastal water levels.
- **`worldAlmanac`.** Lists each day at a site on any world: sun rises and
  sets, moon phases with their rises and sets, solar eclipse windows, and
  optional tide extremes.
- **`skyClimate` counts eclipses between suns.** A nearer sun that crosses
  another now dims it, where only moons did before. This lowers insolation and
  raises the eclipse shares for binary systems whose suns occult each other.

### Chart wheel (`caelus-wheel`)

- **Text control.** The theme option `labelScale` applies to every chart
  component, and `labelScaleFor` returns the scale that keeps small text
  legible at a given width. `ChartWheel` and `MultiWheel` take `labels`
  (`full`, `active`, or `none`), and `AstroMap` takes `lineLabels`.
- **Theme options.** `signGlyphs` replaces the twelve sign glyphs, and
  `aspectDashes` now applies to `MultiWheel` and `ChartSphere` as well.

### Interpretation corpus (`caelus-delineations-pd`)

- 0.1.9 accepts `caelus` 0.28. Its content is unchanged.

### MCP server (`caelus-mcp`)

- **Five aspect tools.** `search_aspects`, `aspect_pattern_dates`,
  `similar_charts`, `similar_aspect_dates`, and `aspect_statistics` expose the
  aspect sets above for natal, natal + transit, and synastry charts. A
  birthplace is needed only for the chart angles. The server now has
  48 tools.

## v0.27.0 - World frames, hierarchical systems, and sky climate

*2026-12-21*

### Engine (`caelus`)

- **`WorldFrame` and `Engine.withWorld`.** A world frame puts the observer on
  any body: its ellipsoid, its orientation (a fixed spin axis or a tidal
  lock), and its atmosphere or vacuum. `Engine.withWorld` returns an engine
  whose horizon, rise and set, and twilight belong to that world.
  `EARTH_WORLD_FRAME` and `MARS_WORLD_FRAME` ship built in. Refraction uses
  an exponential atmosphere evaluated with `erfcx`; an omitted atmosphere is
  a vacuum with a hard horizon. The spec is `docs/v0.27-world-frame-spec.md`.
- **Hierarchical `SyntheticSystem`.** Bodies form a tree: moons of planets,
  planets of stars, and closed-form binary pairs. A 6D state bridge places a
  synthetic system in the real solar system. `diagnoseSyntheticSystem`
  returns a `WorldDiagnosis` that flags broken hierarchies, Roche limit
  breaches, Hill sphere escapes, and orbits that break Kepler's third law,
  and `validateWorldFrame` checks the frame itself.
- **World-aware `riseSet` and `sceneGeometry`.** Both accept a world. A scene
  on a multi-sun world lists every sun and moon as an emitter, holds twilight
  until every sun is below its threshold, and reports a typed-null
  `horizonRegime` (`tidally_locked_day`, `circumpolar_night`, and so on)
  where a rise or set does not exist, with no `NaN` or `Infinity`.
  `planetaryHour` is `null` off Earth.
- **`when()` no longer misses short events.** The search step is bounded by
  the fastest motion in the predicate, and a bracketed peak and dip search
  recovers events that begin and end between two samples. On the grazing
  eclipse suite it finds 546 of 546. World predicates `aboveHorizon`,
  `inTwilight`, and `inEclipse` take a world. This changes results for
  searches that previously skipped a short event.
- **`skyClimate`.** `skyClimate(engine, latDeg, lonEastDeg, options)`
  summarises what a world's sky delivers to one site over a cycle, by default
  one orbit of the observer's world: mean, minimum, and maximum insolation
  with a per-bin series, the lit share of the day, peak flux, each sun's
  share and the mean star temperature, the light lost to eclipses, how much
  of the cycle is night and how bright its moonlight is, and the tide raised
  by each body relative to the Moon's on Earth. Flux is in units of the Sun
  at 1 AU on a facing surface. It is a summary of sky geometry, with no
  atmosphere, weather, or ecology model, and its limits are listed in the
  Synthetic Ephemeris guide. `sunEclipseFraction`, `discOverlapFraction`,
  `resolveBodyEffectiveTempK`, and `resolveBodyGmKm3S2` are exported with it.
- **Earth-only guards.** `verifyObservation`, `chronolocate`, `geolocate`,
  `heliacal`, the eclipse functions, `pheno`, `equationOfTime`,
  `gauquelinSector`, `lunarPhases`, `fixedStar`, and `Engine.ecliptic` now
  refuse a non-Earth world instead of returning Earth numbers for it.
- **Fixes to the first v0.27 cut.** A tidal lock keeps the prime meridian on
  the parent for any equinox longitude. The solar day of a moon is the period
  that carries it around its sun, where it had been its own month. The Mars
  equinox longitude is corrected from 82.908 to 262.908 degrees. Retrograde
  rotation is honoured in `nightCrossed`. The refraction curvature
  coefficient is `2(sqrt 2 - 1)`, matching a ray trace at the horizon.
- **Parity.** `world-golden.json` pins 400 world fixtures (13,517 checks)
  against the Python reference with a worst difference of 0.41
  nano-arcseconds, and `sky-climate-golden.json` pins 13 sky climate cases
  (1,224 checks) to a relative difference of 3.4e-16.

### Site

- **Worlds, on the new `/games` page.** A live scene pairing the v0.27 world frame with
  [AstrobotanyJS](https://github.com/AdamJSturrock/AstrobotanyJS), the
  MIT-licensed procedural alien flora engine by Adam Sturrock, copied
  unmodified into `third_party/astrobotanyjs`. Four worlds (a red dwarf with a fast
  eclipsing moon, a twin-sun ice moon, a 65 degree obliquity world, and a
  tidally locked terminator) drive the suns, twilight, eclipses, and season
  clock from Caelus, with a downloadable `caelus-sky.mjs` adapter.
- **Flora selected by the sky.** The stage computes `skyClimate` for the
  active site and selects its seven species to fit, scoring each
  AstrobotanyJS genome half on that project's own planet fitness and half on
  a sky fitness added by the page. The sky fitness has no hand-set weights:
  each pressure acts on a declared set of genes, every term is standardised
  against the planet's own species, and tests pin the balance, direction,
  stability and Earth reference values. A site latitude control moves the site and regrows the
  field.
- **New home page and one page per audience.** The home page is now an
  overview for game developers, application developers, and astrologers, and
  the navigation is Home, Games, Developers, Ephemeris Engine, Docs. `/games`
  holds the Worlds stage and what Caelus does for a game. `/developers` holds the install commands, the
  cross-runtime example, and the packages. `/ephemeris-engine` combines the
  previous home page, the Playground, and the Instruments index.
  `/playground` and `/instruments` redirect to it, `/worlds` redirects to
  `/games`, and each instrument keeps its own page.

## v0.26.0 - Deep time, binary packs, sky dating, heliacal visibility, and observation

*2026-11-22*

### Engine (`caelus`)

- **FK5 frame fix applies only to VSOP87D, not Horizons `earthPack` (#20).**
  `sunApparent`/`sun_apparent` and mixed-tier `planetApparent`/`planet_apparent`
  now apply `fk5Correction` (Meeus eq. 32.3, `-0.09033"` equinox shift) only
  when Earth or a planet comes from VSOP87D, skipping it when Earth uses a
  Horizons DE441 `earthPack` or `earthEraPacks` slab (already in ICRF / ecliptic
  J2000). Browser `embeddedData` (no `earthPack`) is unchanged; on `loadNodeData`
  and Python `"full"` tiers, Sun accuracy against Horizons improves across every
  band (`0.246"` to `0.227"` over 1900-2099, `0.420"` to `0.346"` over
  1850-2150) and mean longitude difference vs. Swiss Ephemeris over 1900-2099
  drops from `0.0975"` to `0.0249"`. Affected Sun-dependent golden fixtures and
  MCP goldens are regenerated.
- **Physical observation, verification, time search, and geolocation.**
  `sceneGeometry`, `verifyObservation`, `chronolocate`, and `geolocate`
  (`packages/caelus/src/observe.ts`, ported from `python/astroengine/observe.py`)
  compute solar and lunar horizontal coordinates with barometric refraction,
  flat and sloped-ground 3D shadow geometry and sweep rates, optional
  camera-relative glare risk, lens-independent zenith-frame lunar bright-limb
  orientation, naked-eye planet visibility, local diurnal transitions, and
  compact `chronosense` headers. `verifyObservation` supports both
  unconstrained ground-truth queries and constrained verification with
  uncertainty widening, near-zenith and full/new Moon indeterminate handling,
  and counterfactual forensics for clock/timezone offsets (including half-hour
  zones), hemisphere flips, and seasonal date shifts. `chronolocate` prunes
  impossible days analytically and bisects matching windows to sub-second
  edges; `geolocate` uses a closed-form spherical navigation fix on flat solar
  observations and a global antimeridian-wrapping spherical grid otherwise.
  `observe-golden.test.ts` pins 28 cases (1,927 checks) against the Python
  reference with a worst difference of `6.71e-7`, and `observe.test.ts` checks
  a 120-scenario authentic/spoof benchmark (precision `1.000`, recall `1.000`,
  `0` false-impossible verdicts on authentic scenes, `40/40` counterfactual
  recoveries, sub-millisecond forward latency).
- **Binary packs.** The planet, Earth, and Moon Chebyshev packs ship in a
  binary form, CPK1 (`docs/binary-packs.md`), in place of JSON. Each
  coefficient is stored as an integer multiple of a power-of-two quantum set
  below the pack's fit residual. The seventeen packs go from 137 MB to 27 MB,
  and the npm tarball from about 55 MB packed and 130 MB unpacked to 28 MB
  and 37 MB. `loadNodeData` prefers a `.cpk` over its `.json`, and
  `decodePack` reads one in a browser.
- **Uranus, Neptune, and Pluto reach 3000 BCE.** Each has a classical era
  pack (JPL Horizons, DE441) adjoining its modern pack at
  1000 CE, fitted to 8.2e-7 AU, the modern packs' own level, and 0.13 MB as
  binary. A chart cast with `loadNodeData` for a date before 1000 CE now
  carries them; `chart.unavailable` lists only Chiron and the asteroids,
  which Horizons serves from about 1600. At 76 CE the new Uranus and Neptune
  agree with the embedded VSOP87 series, an independent source, to 0.01°.
- **What the quantization moves.** The rounding adds at most 1.0% of a
  planet pack's own fit residual and 0.07% of a Moon pack's. Against 0.25 on
  the golden grid the planets move by at most 0.0007″, the Moon by 0.002″,
  and the true node by 0.14″. Those shifts are enough to change a canonical
  digest computed from the Node data tier on the fine grids. The browser's embedded tier does
  not use these packs and is unchanged.
- **The precise Moon for 1000 to 3000 now ships.** The full Moon tier was
  16 MB of JSON and stayed in the repository; at 3.9 MB it is in the
  tarball, so `loadNodeData` gives npm users the precise Moon across the
  whole headline range, where they previously fell back to the analytic
  series outside 1920 to 2080.
- **First and last visibility.** `heliacal(engine, target, jdStart, lat, lon)`
  finds the day a planet, a catalog star, or the Moon is first or last seen
  from one place: the heliacal rising and setting, the evening and morning
  apparitions of Mercury and Venus, and the new and old lunar crescent. The
  default method is a physical model implemented from Schaefer's published
  equations (sky brightness from twilight, moonlight, and the night sky;
  extinction by Rayleigh scattering, ozone, and aerosol; the eye's threshold
  against the background). The Moon uses Yallop's q test. `method: "arcus"`
  applies the classical rule with a stated arcus visionis and adds the
  acronychal rising and cosmical setting. This reverses a non-goal recorded
  in `docs/gap-analysis.md`.
- **The atmosphere is an input and the answer is a window.** Extinction is
  one stated number, default 0.25 magnitudes per air mass, echoed in every
  result. Each event is computed at that value and at 0.05 less and more, and
  the result carries `earliest` and `latest` beside the nominal instant.
  `visibility` reports the limiting magnitude and margin for one body at one
  instant, and `lunarCrescent` scores one evening or morning.
- **Compared with Swiss Ephemeris.** `python/validate_heliacal.py` runs 374
  events at five sites and four epochs from 600 BCE to 2020 against
  `swe_heliacal_ut` at the same extinction. Stars: 183 of 198 within a day,
  all within three. Venus: 40 of 40 within a day. Mercury: 36 of 38 within a
  day. The Moon: 39 of 40 on the same evening. Mars, Jupiter, and Saturn: 55
  of 58 within three days, the largest difference six. In 372 of the 374 the
  other answer lies inside the `earliest` to `latest` window. For Sirius at
  Memphis in 139 CE the model gives 19 July, Julian calendar, against the 20
  or 21 July read from Censorinus.
- **Minted bodies.** `python/mint_body.py` makes a pack for any numbered
  asteroid on request: it fits the body to JPL Horizons, writes the pack in
  the binary form, and measures the published bytes against Horizons at 300
  instants the fit never sampled. The result is published with a
  certificate that states the span, the orbit solution, the measured error,
  and the pack's SHA-256. `loadMintedBody` and `registerMintedBody` check a
  pack against its certificate before decoding it and register the body on
  an engine, where `engineCapabilities` reports it with the source
  `"minted"`. 433 Eros for 1990 to 2030 is a 10.5 KB pack with an error of
  12.6 km, at most 0.10 arcseconds seen from the Earth. A workflow,
  `mint-body.yml`, runs the mint when dispatched and publishes to a `minted`
  branch; it has not been run on GitHub yet.
- **A first or last visibility as a sky-dating constraint.** `dateSky` takes
  `{ visibility: { target, kind, lat, lonEast }, within }` beside its
  position constraints. The constraint holds on the local days from the
  event's earliest date to its latest, and it is taken after every position,
  so the events are searched only inside the windows the positions leave.
  "Venus first seen in the evening with Jupiter in Leo" at Babylon has four
  dates between 651 and 601 BCE, found in half a second.
  `heliacalKindsFor` lists the events a target has, and `heliacal` takes a
  `span` that stops its search a given number of days past the start.
- **Fixed: `heliocentric` and `pheno` before 1000 CE.** `heliocentric` read a
  planet's modern pack only, so it threw for any date the classical slab
  serves, and `pheno` threw with it. Both now use the slab that covers the
  instant.
- **Fixed: positions in the first hours after a slab boundary.** An apparent
  place is built from the body's position a light-time earlier. Just after
  1000 CE that earlier instant lies in the classical slab, and the engine
  asked the modern pack for it and threw. Each instant is now served by the
  slab that covers it. The gap was 6 minutes wide for Mars and over 4 hours
  for Neptune.
- **Chart stability.** `chartStability(engine, jdUt, opts)` takes a window of
  time around a chart's stated instant and reports which of its facts hold
  across the window: the sign on each angle, the sect, and each body's sign,
  house, direction, and aspects. Each fact carries its value at the stated
  instant, the share of the window in which it holds, and the instants at
  which it changes, bisected to about a second. With no window given, the
  half-width is the one-sigma uncertainty of ΔT at the epoch. For a birth
  known to fifteen minutes either way, 60 of 61 facts are stable in the
  worked example; for the same date with no time, 42 of 64 are. The
  TypeScript port matches the reference fact for fact in
  `stability-golden.test.ts` (8 cases).
- **Position uncertainty.** `positionUncertainty(engine, body, jdUt)` returns
  the two limits on a body's longitude and keeps them apart: the accuracy
  table's bound on the model, which is `null` outside the span it was
  measured over, and the one-sigma effect of the ΔT uncertainty, which is the
  body's speed times the clock error. For the Moon in 1500 the bound is 3″
  and the clock term 7.5″; in 1000 BCE the clock term is 711″ for the Moon
  and 1.8″ for Saturn.
- **Sky dating.** `dateSky(engine, constraints, jdStart, jdEnd)` goes from a
  description of a sky to the dates it occurred. A constraint puts a body in
  a sign, within an orb of a longitude, or in a `from`/`to` arc, or puts the
  elongation between two bodies in an arc (a waning Moon is the Moon minus
  the Sun between 180° and 360°). The function returns every window in the
  range in which all constraints hold, and a `funnel` listing how many
  windows and days survived each constraint. It scans the slowest body across
  the whole range and each faster body only inside the surviving windows. A
  seven-body description searched across 5,980 years takes 1.2 s in Node.
  `pad` widens arcs for a source whose sign boundaries are not the engine's,
  and `zodiac` selects a sidereal zodiac.
- **`keepStages`.** With this option each funnel stage also carries `spans`,
  the windows left after that constraint, so a caller can draw where each
  constraint cut (`keep_stages` in the reference).
- **Checked four ways.** `python/test_datesky.py` compares `date_sky` with
  `when()` on short ranges, which is an independent search at one fine step;
  builds arcs that a body touches only around a retrograde station, which a
  fixed-step scan misses in two of six cases; recovers random instants from
  their seven signs; and dates two historical horoscopes. From the signs
  usually quoted for it, the horoscope of Hadrian resolves to four windows in
  5,980 years, one of them 24 to 26 January 76 CE, the date Neugebauer and
  Van Hoesen give. The TypeScript port reproduces the Python windows exactly
  in `datesky-golden.test.ts` (16 cases).
- **Julian calendar.** `julianDay` takes a seventh argument, `"julian"`, and
  the new `calendarDate(jd, calendar)` converts a Julian Day back to a date.
  Historical dates before 15 October 1582 can now be entered and read in the
  calendar they were recorded in.
- **ΔT before 1948 follows the Morrison, Stephenson, Hohenkerk and Zawilski
  spline.** `deltaT` used the Espenak–Meeus polynomials back to 1800 and a
  single parabola, `-20 + 32u²`, for every earlier year. The two branches
  disagreed by 32.4 s at 1800, and at 1000 CE the parabola sat 481 s from the
  published reconstruction, which is 4.4′ of lunar longitude for an instant
  given in UT. `deltaT` now evaluates Table S15 (v. 2020) of the authors' 2021
  addendum ([doi:10.1098/rspa.2020.0776](https://doi.org/10.1098/rspa.2020.0776))
  from −720 to 1948. The Espenak–Meeus polynomial covers 1948 to 1955, and
  the IERS observations after 1955 are unchanged. The join sits at 1948
  because the two sources agree there to 3 ms; through the 1800s they differ
  by 1 to 5 s, so an earlier join would have kept a step.
- **Before −720** the engine uses the same authors' long-term parabola,
  `-320 + 32.5 ((Y − 1825) / 100)²`. That parabola is 358 s above the spline
  at the first knot, so a cubic Hermite bridge from −1520 to −720 carries
  value and slope between them. The bridge is this engine's construction and
  is not part of the published table.
- **What moves.** Positions computed from TT do not change. An instant given
  in UT before 1948 now maps to a different TT, so UT-tagged charts shift by
  the Moon's rate of 0.55″ per second of ΔT:

  | Years | Largest ΔT change | Moon |
  |---|---|---|
  | 1948 and later | 0 s | 0″ |
  | 1900 to 1948 | 1.1 s | 0.6″ |
  | 1800 to 1900 | 4.7 s | 2.6″ |
  | 1000 to 1800 | 481 s (at 1000) | 4.4′ |
  | 3000 BCE | 1018 s | 9.3′ |

  Canonical digests of UT-tagged charts before 1948 change with the
  positions. The canonical format version stays at 1. The ΔT change itself
  leaves charts from 1948 on untouched; the binary packs below move Node-tier
  positions by under 0.001″ for the planets.
- **Validation.** `validate_swiss.py` and `validate_horizons.py` convert UT to
  TT with the engine's own `jd_tt` before they compare, so both sides of each
  comparison share one ΔT and the published accuracy figures, which are TT
  comparisons, are unaffected. The new `python/test_delta_t.py` checks ΔT
  itself: each spline row must meet the next within the table's rounding
  (worst case 0.001 s), `deltaT` must return the published value at every
  knot, and the model must be continuous where its branches meet. It runs in
  the Python CI job and needs no network. The golden suite gains 19 ΔT rows
  between 3000 BCE and 1954.
- **`deltaTSigma` re-derived.** The uncertainty table followed Morrison &
  Stephenson (2004). Before 1700 each knot is now the larger of the standard
  error published with the 2016 values and the amount by which the 2020
  revision moved ΔT at that epoch. At 1000 CE sigma goes from 55 s to 180 s,
  because the revision moved the value by 180 s where the 2016 table states
  15. In antiquity it falls (260 s to 129 s at year 0). Before −1000 it was
  flat at 640 s; it is now 1440 s there and 3600 s at 3000 BCE, which is 15°
  on the angles. Chart warnings and the canonical `epochSigma` block carry the
  new values, so digests of charts before 1700 change.

### Site

- **Sky Dating instrument** at `/instruments/sky-dating`. The form takes a
  sign for each of the seven classical bodies, a lunar phase, a pad, a zodiac,
  and a span of years, and the page draws the search as stacked tracks, one
  per constraint, with the matching windows in a table and the call that
  produced them beside it. It runs in the browser on the embedded tier, which
  finds the same windows as the full packs for both historical presets with
  edges within 12 minutes. The logic is `caelus-widgets/sky-dating` and the
  component is `caelus-widgets/sky-dating-widget`.
- **Workbench, scoped.** `app/workbench.css` carries the Workbench grammar
  chosen in `apps/web/DESIGN.md` under a `.wb` root class, and the instrument
  page is the first to use it. The rest of the site keeps its current look
  until the site-wide restyle.

### MCP (`caelus-mcp`)

- **`verify_observation`, `chronolocate`, and `geolocate`** expose physical
  observation verification, ground-truth scene geometry and `chronosense`,
  multi-day time search (up to 370 days), and analytical or spherical-grid
  geolocation, bringing the server to 41 tools. All three tools live in
  `caelus-mcp/core` with no Node dependency, are registered on the hosted
  `/api/mcp` endpoint, are pinned against the in-process engine in
  `verify_tools`, and add six frozen payloads to `golden-mcp.json` plus six
  eval fixtures in `eval/prompts.jsonl`.
- **`heliacal`** exposes first and last visibility, which brings the server
  to 38 tools. It takes a target, a place, and a start year, and returns
  every event the target has in date order, each with its calendar date, its
  earliest and latest date, and the conditions at the moment of best
  visibility. `verify_tools` pins it to the engine, and four frozen payloads
  hold the format.
- **`date_sky` takes a visibility constraint**, with the fields of the
  `heliacal` tool and `within_days`. `verify_tools` pins its windows to the
  engine's, and one more frozen payload holds the format.
- **`chart_stability`** exposes chart stability, which brings the server to
  37 tools. It takes a stated time, an uncertainty in minutes (at most 720),
  and an optional place, and it returns the stable facts as a list and each
  unstable fact with the times it changes. `verify_tools` pins it to the
  engine, and two frozen payloads hold the format.
- **`date_sky`** exposes sky dating, which brings the server to 36 tools. It
  takes the constraints and a span of astronomical years, and it returns each
  window with its calendar date (Julian before 15 October 1582), an era label
  such as `410 BCE`, and the search funnel. It refuses a span outside the
  validated range of the bodies named and states the years the server's data
  covers. `verify_tools` pins it to the engine, and two frozen payloads hold
  the format.

## v0.25.0 - Era packs to 3000 BCE, 27 fact kinds, MultiWheel

*2026-09-26*

### Engine (`caelus`)

- **Era packs.** `loadNodeData` loads Chebyshev slabs
  `{body}_cheb.classical.json` (JPL Horizons / DE441) covering 3000 BCE to
  1000 CE for the Sun (via Earth's slab), the Moon, Mercury, Venus, Mars,
  Jupiter, and Saturn. Each slab ends at its modern pack's first instant.
  `engineCapabilities` reports the chained span, −2998 to 3000. Bodies
  without a classical pack are omitted and listed in `chart.unavailable`.
  The seven slabs ship in the npm tarball (`check-tarball` gates them), so
  the tarball grows to about 130 MB unpacked, 55 MB packed.
- **`interpretationContext` grows to 27 fact kinds.** New atoms:
  `angleContact`, `transitHouse`, `station`, `return`, `lunation`,
  `solarPhase`, `compositeAspect`, `degree`, with matching selectors
  (`hasDegree` included). Node aspects and the node as a transit target
  now project; peregrine is marked on placement atoms. `enrichContextOptions`
  projects transit houses, stations, returns, and lunations by default.
- **Draconic.** `draconicLongitude` / `draconicChart` re-zero the zodiac at
  the Moon's ascending node (true node by default).
- **`VERSION`.** Runtime string constant, asserted equal to `package.json`.
- **Vector-mode sky projection.** `skyCamera`, `radialScale`, and
  `skyProjector` (plus `dirFromAzAlt`) for consumers that draw rather than
  place pixels. Python mirrors (`sky_camera`, `radial_scale`, `sky_project`);
  the skyview golden pins the pair.
- **`sceneNote`.** Optional extra SCENE line on `skyView` (place, weather,
  foreground). It lands in `prompt` and `renderPlan.background.prompt`;
  placements do not change.

### Corpus (`caelus-corpus`, unpublished)

Original essays written against the engine's fact atoms, lazy-loaded in the
Playground Reading tab (`natal` / `conditions` / `degrees` / `transits` /
`timing` / `relationship` subpaths). **`caelus-delineations-pd`** remains the
published npm corpus.

### Delineations (`caelus-delineations-pd` 0.1.6)

The `caelus` peer range widens to `>=0.24.0 <0.26` so the corpus installs
beside 0.25.0. Extractors now repair OCR damage and section bleed instead
of quoting into the next chapter, and validation fails when an OCR token
survives into a passage. Alan Leo's *Key* is quarantined and Heindel is re-sourced from the
Rosicrucian Fellowship HTML. 372 passages ship.

### Wheel (`caelus-wheel`)

- **`MultiWheel`**: a rings API, up to four charts. Kundli and the
  Playground `BiWheel` stay.
- **EphemerisGraph** accepts `band` / `marks` / `cursor` / `accent`.
  Gridline, band, mark, and cursor coordinates round to 0.1, as the
  polylines already did, so the SVG is byte-identical on arm64 and x86-64.
- **`PLATE_TOKENS`**, **`PLATE_THEME`**, **`PLATE_BODY_INKS`**: an optional
  ink palette for widget figures.

### Playground widgets (`caelus-widgets`)

Interactive figures mounted in the Workspace playground (no Encyclopedia
chrome): house comparator, sky→wheel derivation, sect flip, retrograde
scrub, and aspect dial. Figures accept an optional `theme` so the
playground can pass `WHEEL_THEME`. `DerivationFigure` accepts `openingAim`
for a scenic VIEW pre-roll before SKY, and `overlays` to name bodies from
t = 0 then light the great cross (ecliptic × horizon), then figures,
signs, and houses. With overlays the camera keeps tilting from SPHERE
through the fold, then flattens slowly onto the page as each mark lerps
onto the natal wheel. `PlateConsole`
accepts `snapOnRelease={false}` for a free-stop scrub; a drag that
leaves the rule keeps the pointer and does not start a text selection.
More than six stations stack on two rows so the labels do not collide.
Overlay glyphs take a hairline halo (and follow `theme` when one is
passed) so counters stay open in dark mode.

### Site (`apps/web`)

- Playground Reading tab (the natal report, and the compare reading when a
  partner is present) lazy-loads the B5 conditions and B6 degree batches
  via `caelus-corpus/conditions` and `caelus-corpus/degrees`, alongside
  natal, transits, and timing.
- Home page: below the proof cards, a live New York event sky (read-only
  stamp), a pre-generated plate composited with `skyProjector`, a derivation
  morph that folds into a large chart: named bodies at VIEW, then the
  ecliptic and horizon as the great cross on the still photograph, then
  constellation, zodiac, and house overlays, a continuous tilt through
  SPHERE, a slow flatten that carries each mark onto the natal wheel.
  The plate stays under the figure through WHEEL. The natal wheel under
  the stage stays put after the fold. Transport (previous, play, pause,
  next) sits at the left of the scrub, on the rule. Then the ecliptic
  strip and a Compute-a-chart sample synced to the same instant.

## v0.24.1 - Ship the complete tarball (wide planet packs restored)

*2026-08-15*

The 0.24.0 npm tarball omitted four advertised data packs (`mercury_cheb`,
`venus_cheb`, `jupiter_cheb`, `earth_cheb`); installs silently fell back to
VSOP87D and the 1000–3000 accuracy did not apply from the package. This
release ships all 25 advertised packs. No API changes. Use 0.24.1; 0.24.0 is
deprecated on npm.

## v0.24.0 - Canonical output and the 1000–3000 tier

*2026-08-15*

Two headline changes. **Canonical mode** gives the engine integer, hashable,
precision-honest output: content-addressable charts that are bit-identical
across machines, browsers, and languages. And the **validated range widens
from 1850–2150 to 1000–3000**, with every solar-system body now carrying a
Chebyshev pack fit to JPL Horizons (DE441) across the span.

### Canonical mode (`caelus`)

Floating point is deterministic run-to-run but not across platforms (IEEE 754
pins arithmetic, not the transcendentals), not in serialized form, and not at
rounding boundaries. Canonical mode closes all three:

- **`canonicalChart(chart, { grid })`** quantizes every continuous quantity to
  integers on a declared grid: `arcsec` (default), `milliarcsec`, `centideg`,
  `dms` triples, or `accuracy` (each body snapped to its measured validated
  accuracy). One rounding rule (round half toward +infinity), identical in
  TypeScript and Python. Sign, house, dignities, retrograde and the aspect
  list are then *re-derived from the quantized integers*, so displayed numbers
  and derived facts cannot disagree.
- **`chartDigest(chart)`**: a dependency-free SHA-256 over the canonical
  encoding gives content-addressable charts for caching, dedupe, and
  provenance receipts. The encoding throws on any non-integer, so a digest
  proves full quantization. TS and Python digests match byte for byte
  (pinned by the tolerance-free canonical-golden suite).
- **Remainder sets** (`canonicalChartWithRemainders`, `composeRemainders`,
  `nearBoundary`): the canonical payload is the base layer, an optional
  sidecar keeps the discarded sub-quantum residue as integers: composable
  back to the finer grid exactly, and `nearBoundary` reports the leaves that
  sit within a stated margin of a rounding boundary (the places cross-platform
  drift could flip a sign, house, or aspect).
- **MCP**: `natal_chart`, `current_sky`, `returns`, and `parans` accept
  `output: "canonical"` (+ `grid`, + `remainders`), returning the all-integer
  payload and its digest.

### The 1000–3000 tier (`caelus`)

The validated range widens from **1850–2150** to **1000–3000**. Every
solar-system body: the eight planets, Earth, Pluto, the Moon, Chiron, and the
five asteroids: now carries a Chebyshev pack fit to JPL Horizons (DE441)
across the span, and measures sub-arcsecond against JPL on the frame-free
basis (sun 0.03″, the majors 0.02–0.12″, Pluto 0.015″, the small bodies
0.04–0.16″). See `docs/range-expansion.md` for the measured tables.

### Engine (`caelus`)

- **Wide packs for everything.** `fit_planet.py` mints Mercury, Venus, Earth,
  Mars, Jupiter, Saturn, Uranus and Neptune; `fit_smallbody.py` the asteroids
  and Chiron; `fit_pluto.py` Pluto; `fit_moon.py` the Moon. Packs supersede
  the VSOP87D / analytic series wherever they load. Earth is packed too: it
  is the observer, and its own VSOP error was the floor under every geocentric
  body (Mars read 6.75″ until Earth was packed; 0.088″ after).
- **Fitted vs validated.** `engineCapabilities` reports each pack's real
  fitted span separately from the validated span. The majors, Pluto and the
  Moon validate 1000–3000; the small bodies 1600–2484 (the widest window
  Horizons serves them). A body outside its pack lands in `Chart.unavailable`;
  the unvalidated fallback is not served.
- **Aberration latitude term.** Annual aberration now corrects ecliptic
  latitude as well as longitude (Meeus eq. 23.3), fixing a large error for
  high-inclination bodies: Pallas read 13.3″ off against JPL in latitude
  alone, Pluto ~4.6″. Every packed body now measures under 1″ in the core
  band.
- **Delta-T warnings for ancient dates.** `Chart.warnings` states the delta-T split per
  chart: at 1000 CE sigma is ~76 s, smearing the angles ~0.32° and the Moon
  ~0.7′ while the slow bodies hold. "Validated to 1000–3000" is a TT position
  claim; the input clock is fuzzier than the engine for ancient dates.

### Also in this release

- **`engineCapabilities`** (`caelus`): runtime introspection: each body's
  source, fitted span and validated span, the headline band, and the delta-T
  uncertainty per epoch. `Chart.warnings` reports per-chart validity and
  delta-T uncertainty.
- **`intp_apog`**: the interpolated ("natural") lunar apogee as a first-class
  point.
- **SkyView photometry**: brightness, obstruction and prompt-style controls.
- **Latitude-aware constraints** and **spatial (3D) aspect separation**: the
  constraint compiler leaves the circle; aspects can separate in 3D.
- **Parallels of declination and out-of-bounds** as first-class fact kinds;
  the selector layer now covers every fact kind, with context-fed selector
  kinds and a Brihat Jataka nakshatra corpus.
- **MCP**: a `natal_reading` prompt, the `parans` tool, exotic-provenance
  anchors, and the scripted MCP Registry push.

### Notes for consumers

- **Canonical digests change.** Latitude/declination for Pluto and the small
  bodies moved with the aberration fix, and every geocentric body moved with
  the packs, so previously issued `accuracy`-grid and canonical digests for
  those bodies will differ; the new figures are the corrected ones.
- The hosted edge API keeps a narrower window (its embedded Moon tier,
  1920–2080); its out-of-range error now names that tier and points at the
  engine's full 1000–3000 validation.
- The full Moon pack (1000–3000) is repo-only, like the existing full tier;
  the npm tarball still ships the embedded 1920–2080 Moon plus every wide
  planet/Pluto/asteroid pack.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.24.0**. **`caelus-delineations-pd`** ships at **0.1.3** (peer range `>=0.20.1 <0.24`).


## v0.23.0 - Synthetic ephemeris

*2026-06-21*

Imaginary bodies that move over time: placement, periodic, and Kepler tiers;
register on `Engine` for transits, returns, and SkyView with authored render
attributes (size, magnitude, colour).

### Engine (`caelus`)

- **`syntheticPositions` / `syntheticEphemeris`**: world-frame position over
  time, with optional `observer` for geocentric apparent motion and retrograde.
- **`registerSyntheticSystem`**: drop authored bodies into a real `Engine` via
  `registerSource`; `returns`, `skyView`, and the rest work unchanged.
- **`Engine.registerSource` / `registerRender`**: runtime body registration
  and SkyView appearance attributes.
- **SkyView**: `render` opts and engine-registered attributes flow into body pixels
  and the image prompt.

### MCP (`caelus-mcp`)

- **`synthetic_validate`, `synthetic_positions`, `synthetic_sky_view`** (tool
  count 31 → 34).

### Web

- **Docs**: [Synthetic Ephemeris](/docs/synthetic) guide.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.23.0**. **`caelus-delineations-pd`** remains at **0.1.2** (dependency range `^0.23.0`).

## v0.22.0 - Sky View

*2026-06-21*

Sky View: frame the visible sky from a place and moment as a pixel-precise
prompt for AI image generation. Caelus computes the truth (positions, sizes,
brightness, phase); it does not render images.

### Engine (`caelus`)

- **`skyView()`**: project the visible sky into image pixels for a given
  observer, aim (azimuth + altitude), lens preset, and image size. Returns each
  in-frame body's pixel position, apparent size, magnitude with a brightness
  cue, the Moon's phase orientation (which way the crescent points), twilight
  stage and limiting magnitude, the horizon row, bright bodies just outside the
  frame, the celestial pole, and a ready-to-use image prompt.
- **Dark sky and stars**: a `bortle` dark-sky class, the **Milky Way band**
  (galactic plane projected through precession), and a **deep star field** of
  8,920 naked-eye stars to magnitude 6.5 (`data/fixed_stars_deep.json`, opt-in,
  node-loaded). The complete field is pinned at exact pixels for dark scenes.
- **Overlays**: project the ecliptic, the zodiac signs, the house cusps and
  angles, and the constellation figures (`data/constellations.json`) as
  exact-pixel annotation layers.
- **`skyViewSequence()`**: step the same frame through time for animation, with
  the sidereal rotation per frame about the celestial pole. Each frame is a
  complete, physically exact spec. New SkyView golden checks pin the geometry.
- **`renderPlan`**: a machine-readable hybrid-render contract on every result. A
  body-free background-plate prompt (for an image model) plus the computed
  layers (bodies, stars, Milky Way, overlays) to composite locally, an animation
  strategy, and grading notes. The model supplies atmosphere; Caelus supplies
  the physically correct objects.

### MCP (`caelus-mcp`)

- **`sky_view` and `sky_view_sequence` tools** (tool count 29 → 31): frame the
  sky and plan animation timelines over stdio and the hosted endpoint. `sky_view`
  takes `bortle`, `deep_field`, and `overlays`.

### Web

- **Playground "Sky View" tab**: a live frame builder with aim, lens, and image
  controls, a play/scrub time control, Bortle and overlay toggles, an SVG
  preview, and a copy-to-clipboard prompt. The cited reading now sits at the
  foot of the chart panel rather than leading it.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.22.0**. **`caelus-delineations-pd`** remains at **0.1.2** (dependency range `^0.22.0`).

## v0.21.0 - per-body planet colors on ChartWheel

*2026-06-20*

Feature release across the four core packages: `caelus-wheel` gains optional
`planetColors` on `WheelTheme` for per-body glyph and position-tick tints; the
Playground wires them through CSS tokens aligned with AstroMap/EphemerisGraph.

### Wheel (`caelus-wheel`)

- **`WheelTheme.planetColors`**: optional `Record<string, string>` keyed by
  body name; glyph fill and position tick stroke use it, falling back to
  `planetText` when omitted.
- Render test coverage for partial overrides.

### Web

- **`WHEEL_THEME`**: `--wheel-planet-*` CSS tokens; Moon and Saturn reuse
  mode-aware line colors for light/dark legibility.
- Playground Facts tab stays inside page margins on wide viewports.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.21.0**. **`caelus-delineations-pd`** remains at **0.1.2** (dependency range `^0.21.0`).

## corpus v0.1.2 - fix packaging so external installs resolve

*2026-06-17*

`tsc` (with `rootDir: "."` + `resolveJsonModule`) copies the corpus JSON to
`dist/data/` and `dist/sources/`, and the compiled `dist/src/*.js` import it from
there (`../data`, `../sources`). The published `files` shipped only `dist/src`
plus the root `data`/`sources`, so those `dist/`-level JSON files were missing
from the tarball and any external consumer hit `ERR_MODULE_NOT_FOUND` on import.
The monorepo Playground was unaffected because the local build leaves the files
in place. Surfaced wiring the corpus into a downstream app.

- **`caelus-delineations-pd` → 0.1.2**: add `dist/data` and `dist/sources` to
  `files`. No corpus, API, or dependency changes. Verified by installing the
  packed tarball into a clean consumer and resolving a 24-entry reading.

## corpus v0.1.1 - track caelus 0.20.1

*2026-06-17*

Corpus-only republish of `caelus-delineations-pd` so a single `caelus` resolves
for consumers. The `0.1.0` on npm pins `caelus ^0.19.0`, which excludes 0.20.x;
the range was corrected to `^0.20.1` in the tree at v0.20.0/v0.20.1 but never
shipped, because the version stayed at `0.1.0` and `publish-if-missing` skips a
version already on the registry. Bumping to `0.1.1` ships the corrected range.

- **`caelus-delineations-pd` → 0.1.1**: `caelus` dependency `^0.19.0` → `^0.20.1`.
  No corpus or API changes: the `star`/`lot`/`dignity` selectors and the
  334-passage set are unchanged. Validation green against caelus 0.20.1.
- Core packages unchanged (still **0.20.1**); this is a single-package patch.

## v0.20.1 - fixed stars in embedded data

*2026-06-17*

Patch release across the four core packages: the HYG fixed-star catalog now
ships in `caelus/data-embedded`, so `starNames()`, `starConjunctions()`, and
Robson `star:*` interpretation atoms work in the browser and on edge without
`loadNodeData()`.

### Engine (`caelus`)

- **`data-embedded`**: bundles `data/fixed_stars.json` (~13 KB gzipped; embedded
  pack ~97 KB gzipped total).
- npm `files` includes `data/fixed_stars.json`.

### Web

- Removed duplicate `apps/web/lib/fixed-stars.json`; Playground and hosted MCP
  use the catalog from `embeddedData`.
- Data-tiers and corpus docs updated; embedded bundle size figures revised.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.20.1**. **`caelus-delineations-pd`** remains at **0.1.0** (dependency range `^0.20.1`).

## v0.20.0 - diachronic/relational interpretation atoms

*2026-06-17*

A feature release across the four core packages: the interpretation layer now
projects transits, synastry/composite geometry, time-lords, finer dignities,
and Vedic structure as citable fact atoms; MCP and the Playground surface them
with enriched briefs.

### Engine (`caelus`)

- **Relational projection**: `interpretationContext()` now emits transit,
  synastry, composite, time-lord, finer-dignity, nakshatra, varga, and yoga
  atoms with stable ids for `auditCitations`.
- **`relational.ts`**: `transitAspects`, `synastryAspects`, `synastryOverlays`,
  `compositePlacements`.
- **`interpretation-enrich.ts`**: `enrichContextOptions` (transits,
  time-lords, Vedic at a target instant) and `enrichSynastryOptions`.
- New selectors: `hasTransit`, `hasSynastry`, `hasComposite`, `hasTimelord`,
  `hasDignityFine`, `hasNakshatra`, `hasVarga`, `hasYoga`.

### MCP (`caelus-mcp`)

- **`chart_facts`**: optional `target_date` and `include_vedic` enrich the brief
  with transits, time-lords, and sidereal structure.
- **`synastry`**: returns ranked `facts` and a citable `brief` alongside the
  inter-chart geometry.

### Web

- Playground **Reading** and **Facts** tabs project enriched, citable atoms
  (transits and time-lords); the synastry compare panel adds synastry/composite
  atoms.
- Public docs, features copy, and `llms.txt` updated for the enriched atom kinds.

### CI

- `verify_tools`: synastry oracle uses `synastryAspects` (matches non-aspectable
  body policy).

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.20.0**. **`caelus-delineations-pd`** remains at **0.1.0** (dependency range updated to `^0.20.0`).

## v0.19.0 - interpretation corpus, star/lot atoms, and cited Playground readings

*2026-06-16*

A feature release across the four core packages plus the first npm publish of
**`caelus-delineations-pd`**: a public-domain interpretation corpus, star and
Hermetic-lot fact atoms, MCP `chart_facts` enrichment, canonical site facts
sync, and a Playground tab that runs the corpus in-browser with clickable
citations.

### Engine (`caelus`)

- **Star and lot atoms**: `interpretationContext()` accepts `stars` (from
  `Engine.starConjunctions()`) and `lots` (from `Engine.lots()`); new
  `hasStar` / `hasLot` selectors and salience weights for fixed-star
  conjunctions and the Part of Fortune and its companions.
- Golden suite extended for lot projection wiring.

### MCP (`caelus-mcp`)

- **`chart_facts`** auto-enriches ephemeris charts with Fortune/Spirit lots and
  tight fixed-star conjunctions before building the brief.

### Corpus (`caelus-delineations-pd` @ 0.1.0, first npm publish)

- **334 passages** from seven sources: planet-in-sign/house, aspects, rising
  sign, curated Robson fixed stars; compiled to `InterpretationSource`s with a
  validation harness (`npm test` in the package).
- **`publicDomainSources`** drops the segregated Llewellyn George
  `gratis-not-pd` cells; **`sources`** includes them.
- Liber 777 correspondences table; manifest-driven fetch/extract pipeline in-repo.

### Web

- New guide: [Building a corpus](/docs/corpus); Interpretation and Provenance
  added to the docs sidebar.
- **Canonical facts**: `scripts/sync-facts.mjs` derives `accuracy.json` counts
  and claims anchors; web pages import `apps/web/lib/facts.ts` formatters.
- **Playground**: in-browser cited reading from `caelus-delineations-pd` with
  curated clickable examples.

### CI

- `caelus-delineations-pd` build + validation harness gated in conformance.
- `facts:sync` runs before `lint:claims`.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at **0.19.0**. **`caelus-delineations-pd`** publishes at **0.1.0**.

## v0.18.0 - interpretation, provenance, and the wider sky (27→29 MCP tools)

*2026-06-15*

A feature release across all four packages. The engine gains an interpretation
layer (ranked, citable chart atoms), a provenance contract (realm, time certainty,
and honest routing between ephemeris and compiler), eclipse geography, a Pluto
barycenter Chebyshev pack that extends the validated range to **1850–2150**, and
counterfactual charts with legible diffs. The MCP server grows from twenty-seven
to twenty-nine tools.

### Engine (`caelus`)

- **Interpretation layer**: `interpretationContext()` normalizes a chart into
  ranked, addressable **atoms** (placements, aspects with phase and strength,
  receptions, configurations, sect, dignities). `interpret()` runs a rule corpus
  with conflict detection; `chartBrief()` and `auditCitations()` ground LLM prose
  in those facts.
- **Provenance layer**: `realize()` routes an **anchored chart** (realm, `when`,
  `where`) to ephemeris (`chartAt`), the geometric compiler (`compileForm`), or
  an honest refusal. Time **certainty** (`exact`, `approximate`, `representative`)
  damps Moon/angle salience in briefs; `realmFraming()` sets the interpretive tone.
- **Counterfactuals**: `counterfactual()` perturbs a resolved chart (shift time,
  move place, or splice body longitudes); `chartDiff()` reports sign/house/aspect
  and angle changes without burying the edit in two full charts.
- **Eclipse geography**: `solarEclipseWhere`, `solarEclipseLocal`,
  `solarEclipseLimits`, and `lunarEclipseLocal` report sub-solar points, path
  width, and local circumstances from the validated eclipse search.
- **Chart aspects** now carry **phase** (applying/separating) and normalized
  **strength** on `Chart.aspects`.
- **Range expansion**: Pluto fitted to JPL Horizons **barycenter** (body 9), not
  Charon-wobble body 999; validated **1850–2150** with Pluto ≤3.4″, mean Lilith
  ≤1.6″. `HorizonsCache.ensure()` now guards on cached body label, not just JD span.

### MCP (`caelus-mcp`)

- **`chart_facts`**: ranked facts plus a ready `brief`; structured **`when`**
  anchors, in-request **`anchors`** registry, **`realm`**, and **`constraints`**
  for archetypal or uncertain charts.
- **`counterfactual_chart`**: birth chart perturbed with a legible diff
  (bodies, aspects gained/lost, angles).
- **`natal_chart`** aspects include strength; **`sky_events`** reports eclipse
  geography.

### Web

- New guides: [Interpretation](/docs/interpretation), [Provenance](/docs/provenance).
- Docs, features, FAQ, and claims synced to twenty-nine MCP tools and the new
  surface.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at 0.18.0.

## v0.17.0 - fixed-star parans (Brady)

*2026-06-15*

A feature release across all four packages. The engine gains the fixed-star
parans (the star-to-body half of the paranatellonta) extending the
moving-body `parans()` that shipped in 0.16.0. Reads off the validated
positions; no new ephemeris fits.

### Engine (`caelus`)

- **`starParans(engine, jd, lat, stars)`** finds the classic fixed-star parans
  of Brady's tradition: a catalog star and a moving body simultaneously on one
  of the four angles (rising, setting, or either meridian) within a stated
  tolerance, on a given day and latitude. A star's four angle crossings come
  analytically from its apparent RA/Dec and the sidereal-time condition (H=0 at
  the meridian, H=±H₀ at rise/set), inverted to UT through `gast`; body times
  reuse the existing rise/set path. `starAngleTimes()` exposes the per-star
  crossings. Standard 34′ refraction at rise/set, matching the engine's
  rise/set. Reference-first (`astroengine.parans.star_parans`), the TS port
  pinned by `parans-golden` (400 checks), with an oracle that a star's upper
  transit is when sidereal time equals its right ascension.

### Web

- The playground stars tab surfaces the tightest fixed-star parans (a bright
  star and a body on the angles at once, this day and latitude) alongside the
  longitude conjunctions.
- The docs guides (charts, houses-and-zodiacs, hellenistic, vedic, derived,
  electional) are illustrated with server-rendered, build-time figures computed
  from one canonical sample natal, so the prose, code samples, and rendered
  output agree and the pages stay deterministic.
- The home and features pages are refreshed: a linked proof strip of the
  validation numbers above the fold, the worked example promoted ahead of the
  package list, and a comparison against the other engines on `/features`.

All four npm packages (`caelus`, `caelus-mcp`, `caelus-birth`, `caelus-wheel`) and the `caelus-engine` PyPI package ship at 0.17.0.

## v0.16.0 - chart synthesis: patterns, dignities, parans + search (22→27 MCP tools)

*2026-06-15*

A feature release across all four packages: the analytic synthesis layer
(Roadmap Phase 4) and the mundane and search tools (Phase 4b). Everything reads
off the validated positions and is pinned to the Python reference; no new
ephemeris fits. The MCP server grows from twenty-two to twenty-seven tools.

- `detectPatterns()` names the classical configurations as structured objects:
  T-squares, grand trines, grand crosses, yods, kites, mystic rectangles, and
  stelliums (by sign and by house). Reported patterns are maximal, so a grand
  cross hides the T-squares inside it and a kite its grand trine. Surfaced over
  MCP as `aspect_patterns`.
- `chartSignature()` reduces a chart to plain counts: the element, modality,
  quadrant, and hemisphere distributions, the dominant element, modality, and
  sign, and the classical chart ruler. Surfaced over MCP as `chart_signature`.
- `dignityScore()` and `almuten()` add the traditional five-fold essential
  dignities with William Lilly's weights (rulership +5, exaltation +4,
  triplicity +3, term +2, face +1; detriment -5, fall -4), reporting the
  breakdown, the running `total`, and a `peregrine` flag. The triplicity (Dorothean),
  term (Egyptian bounds), and face (Chaldean) tables are each pinned to a named
  authority. The MCP `dignities` payload now carries this weighted score.
- `parans()` computes paranatellonta (co-angular bodies): pairs whose rise,
  set, or meridian crossings fall within a stated tolerance on a given day and
  latitude, the relationship behind Brady's fixed-star parans, computed here for
  the moving bodies. Longitude-independent; pinned by `parans-golden`.
- Three search and mundane MCP tools over the existing math: `similar_skies`
  (when the sky most resembled a reference moment, by cosine similarity over a
  window), `electional_search` (rank moments in a window for a set of wanted
  aspects, optionally avoiding a void-of-course Moon), and `cosmic_weather` (a
  date's active configurations, stationing planets, and void-of-course Moon,
  with no birth chart or location needed).

### Web

- A hand-drawn Caelus sky-god mark (`CaelusMark`) after the Carnuntum altar,
  with a "Why the name Caelus?" note on `/how-it-was-built`, an off-the-chart
  `404` page, a faint watermark on the OpenGraph image, and an ASCII banner on
  `caelus-mcp` startup.
- A homepage FAQ with `FAQPage` structured data, and an "MCP tools" call to
  action linking the tool catalog.

## v0.15.0 - enriched chart bodies + API polish

*2026-06-14*

API-feedback polish across all four packages, prompted by an external review of
the chart contract. No new techniques; this tightens what a chart returns and
how its bodies are typed.

- `chart()`/`chartAt()` now return enriched bodies (`ChartBody`): each carries
  its 1-based `house` (by the chart's cusps) and the `dignities` it holds in its
  sign, so library callers no longer recompute placement from `cusps`.
- A body outside its fitted range (Chiron, opt-in asteroids before ~1850 or
  after ~2150) is now omitted from `bodies` and listed in the new
  `Chart.unavailable[]` rather than failing the whole chart; the analytic
  Sun–Pluto and nodes still compute. An absurd instant (a Julian Day passed
  where a calendar year belongs) still throws `RangeError`.
- `Chart.bodies` is typed to match what a chart actually holds: the analytic
  core (`AlwaysBody`, Sun–Pluto and the nodes) is guaranteed and autocompleted,
  while Chiron and any opt-in extras read as `ChartBody | undefined` so the
  omission case must be handled.
  `caelus-wheel`'s `WheelChart`/`SphereChart` accept the same optional bodies
  (they already filter absent ones before rendering).
- New pure sign helpers: `element(sign)`, `modality(sign)`, `quadrant(house)`.
  The `dignities(body, sign)` primitive moved to the chart module (same export
  from the package root).
- Forgiving house-system input: `normalizeHouseSystem()` accepts any case,
  spaces or hyphens, and common aliases (`"whole sign"`, `"Placidus"`, `"whole"`
  all resolve), and the unknown-system error lists the valid ids. `caelus-mcp`'s
  `house_system` accepts the same lenient strings.
- `caelus-mcp` chart payloads surface per-body `dignity` (omitted when peregrine,
  to stay token-frugal).
- `fmtLon()` (and the MCP formatter) normalize their argument, so an exact 360
  or a small negative no longer renders an out-of-range sign.

## v0.14.0 - Vedic completion + chat MCP App (18→22 MCP tools)

*2026-06-14*

A feature release across all four packages. The engine resolves the deferred
Phase 2 techniques (the full Parashari varga set (adding hora D2 and the
unequal trimsamsa D30), the Ashtottari dasha, the Kemadruma yoga, a lordship and
graha-drishti layer with raja/dhana yogas and yogakarakas, and inter-planetary
(mundane) primary directions) each pinned by the new `validate_jyotish`
reference tier. The MCP server grows from eighteen to twenty-two tools,
surfacing the whole Vedic layer over MCP: `nakshatras`, `dasha`
(Vimshottari/Yogini/Ashtottari), `vargas`, and `yogas`; the `directions` tool
gains an optional inter-planetary (mundane) block.

### Web / chat MCP App (Roadmap Phase 3)

- In-host chart renderer for the chat MCP App: `apps/web/app/embed/chart`, a
  chrome-free route that renders `caelus-wheel`'s `ChartWheel` from a
  `natal_chart`/`current_sky` payload (read from the Apps-SDK host's
  `window.openai.toolOutput`, with a `?c=<base64 chart JSON>` fallback for
  standalone use). Interpretation-free; the MCP payload feeds the wheel as-is.
  The server-side UI-resource wiring lands with the MCP layer. See
  `docs/mcp-app.md`.

### Engine (`caelus`)

- Trimsamsa (D30) divisional chart: the BPHS unequal five-band rule (odd signs
  Mars 5 / Saturn 5 / Jupiter 8 / Mercury 7 / Venus 5 -> their odd signs; even
  signs reversed -> their even signs). `varga(lon, 30)` and `vargaChart(..., 30)`;
  `vargas-golden` pin plus a band oracle and a cited entry in the new Jyotish
  reference.
- Hora (D2) divisional chart: the BPHS Parashari convention (odd sign first half
  -> Leo / Sun's hora, second half -> Cancer / Moon's hora; even sign reversed).
  `varga(lon, 2)`; `vargas-golden` oracle + cited entries. Completes the deferred
  varga set; alternate hora schemes remain a possible later `variant`.
- Kemadruma yoga: the Moon isolated -- no graha in the 2nd or 12th from, or with,
  the Moon. `kemadruma` (pure) and `kemadrumaAt` (from a chart), with the planet
  set parameterized (`includeSun`/`includeNodes`; default the five tara grahas)
  since the texts vary. `yogas-golden` pin + a present/absent and toggle oracle,
  cited in `validate_jyotish`. Completes the deferred-plan Bucket A.
- Ashtottari dasha (deferred-plan Bucket B): the 108-year eight-lord conditional
  dasha (Sun 6 .. Venus 21), with the irregular nakshatra-to-lord groups and the
  across-span balance reproduced from the JHora/PVR Narasimha Rao convention --
  the one the texts vary around, now pinned to that named source rather than
  guessed. `ashtottariDashas`/`ashtottariActive`/`ashtottariAt`/`ashtottariLord`.
  Python reference + `ashtottari-golden` pin (108-year-total, tiling, and mapping
  invariants) + cited `validate_jyotish` checks.
- Lordship + graha-drishti layer and the raja/dhana yogas (deferred-plan Bucket
  B, the large build): house lordship (`houseLord`/`signLord`/`houseSign`),
  Vedic aspects (`aspectsSign`: every planet the 7th, Mars 4/8, Jupiter 5/9,
  Saturn 3/10), and association primitives (`associationType`/`parivartana`:
  conjunction / mutual aspect / exchange). On top: `rajaYogas` (kendra lord
  associated with a trikona lord), `dhanaYogas` (two wealth-house 2/5/9/11
  lords), and `yogakarakas` (a planet ruling both a pure kendra and trikona),
  with `rajaYogasAt`/`dhanaYogasAt`. The foundation unlocks a class of future
  yogas. `rajayoga-golden` pin + drishti/yogakaraka/raja oracles, cited in
  `validate_jyotish` (BPHS).
- Inter-planetary primary directions (deferred-plan, the last item): the
  Placidus semi-arc mundane direction of one planet to another,
  `arc = MD_p - (MD_s / SA_s) * SA_p` (meridian distance over semi-arc, with the
  diurnal/nocturnal branch). `mundaneDirectionArc` and `mundaneDirections` (all
  promissor->significator pairs within a span, by time key). Extends
  `directions-golden`; validated by tying it to the already-validated angle
  directions -- it reduces to 0 for a self-direction and to the to-MC arc for an
  above-horizon promissor directed to a significator on the meridian.

### Validation

- `validate_jyotish` tier (`python/validate_jyotish.py` + `jyotish-reference.json`):
  pins the Vedic technique *conventions* to named authorities (BPHS;
  PyJHora/PVR Rao for variant cases) by replaying a committed, per-check-cited
  reference set, the way positions are pinned to Swiss Ephemeris and JPL
  Horizons. Runs no external tool (stays swisseph-free); grows as deferred
  techniques land. Documented in ARCHITECTURE.md.

### MCP server (`caelus-mcp`)

- Phase 2 Vedic harvest: four new tools take the surface from eighteen to
  twenty-two, all defaulting to the sidereal Lahiri zodiac:
  - `nakshatras`: the nakshatra (lunar mansion), pada, and ruling planet of
    each classical planet and the Ascendant (lagna).
  - `dasha`: Vedic dasha periods from the Moon's nakshatra, with a `system`
    selector for Vimshottari (120-year), Yogini (36-year), or Ashtottari
    (108-year): the maha → antar timeline and the lords active at a target date
    (Vimshottari also gives the pratyantardasha).
  - `vargas`: the Parashari divisional charts (D1/D2/D3/D9/D10/D12/D30): the
    divisional sign of each planet and the Ascendant.
  - `yogas`: Vedic yogas on the rasi chart: the five Pancha Mahapurusha yogas,
    Gajakesari, Budha-Aditya, Chandra-Mangala, Kemadruma, plus the raja/dhana
    yogas and the chart's yogakarakas.
- `directions` gains an `include_mundane` option that adds the inter-planetary
  (promissor → significator) directions alongside the directions to the angles.
- Each new tool gains `verify_tools` engine-oracle checks and a frozen
  `golden-mcp` payload; self-check eval fixtures cover tool selection and
  argument shape for all of them.
- Chart widget (MCP Apps / Apps SDK): `natal_chart` and `current_sky` now bind
  to a `ui://widget/chart.html` resource so hosts that support the standard
  (ChatGPT and others) render the chart wheel in-host. The resource loads a
  self-contained bundle (`apps/web/widget` to `/embed/chart-widget.js`) directly
  in the host sandbox (no nested frame) and renders `caelus-wheel` from the
  tool's `structuredContent`; the `text` content is unchanged, so non-UI clients
  are unaffected. Uses the current MCP Apps metadata keys (loading the script
  needs only `resourceDomains`) with the legacy `openai/*` aliases for
  compatibility. See `docs/mcp-app-wiring.md`.

## v0.13.0 - hellenistic time-lords + Vedic layer (9→18 MCP tools)

*2026-06-14*

A feature release across all four packages. The engine completes Phase 1 (the
hellenistic time-lords (lots, profections, firdaria, zodiacal releasing) and
primary directions to the angles) and lays the Phase 2 Vedic layer (nakshatras,
the Vimshottari and Yogini dashas, the Parashari vargas, and the placement-based
yogas), each pinned by a cross-language golden. The MCP server grows from nine to
eighteen tools, surfacing returns, progressions, composite, dignities, and the
five Phase 1 time-lord and direction tools.

### Engine (`caelus`)

- hellenistic lots (Arabic parts), sect-aware (Roadmap Phase 1): the seven
  Hermetic lots (Fortune, Spirit, Eros, Necessity, Courage, Victory, Nemesis)
  via `lots(engine, jdUt, lat, lonEast, zodiac)` plus the pure formula helpers
  `hermeticLots`, `lotFortune`, `lotSpirit`. Arithmetic on the validated
  longitudes; landed in the Python reference first and pinned by a new
  cross-language golden (`lots-golden`), which also checks that Fortune and
  Spirit are symmetric about the Ascendant: an invariant any correct port must
  satisfy, so a shared formula bug cannot pass through both.
- Annual and monthly profections (Roadmap Phase 1): `profection(ascSign,
  natalJd, targetJd)` and `profectionAt(engine, natalJd, targetJd, lat,
  lonEast, zodiac)`, plus `profectedSign`/`signRuler`. The Ascendant advances
  one whole sign per year; the profected sign's traditional ruler is the lord
  of the year. Python reference + `profections-golden` cross-language pin, with
  a textbook-fact oracle in the test.
- Firdaria (Roadmap Phase 1): the Persian/medieval planetary time-lord periods
  nine periods totalling 75 years (seven planets in the firdaria order, then
  the two nodes), each planetary period split into seven sub-periods; day vs
  night start. `firdaria`, `firdariaSequence`, `firdariaActive`, `firdariaAt`.
  Python reference + `firdaria-golden` cross-language pin, with 75-year-total
  and sub-period-tiling invariants in the test.
- Zodiacal releasing / aphesis (Roadmap Phase 1, completing it): the hellenistic
  time-lord technique from Valens, released from a Lot. `zrRelease` (the L1..Ln
  timeline), `zrActive` (the L1..L4 lords at a moment), and `zrAt` (releasing
  from the chart's Lot of Spirit or Fortune). Standard Valens/Schmidt
  convention: 360-day years, each level a twelfth of the one above, loosing of
  the bond jumping to the opposite sign. Algorithm pinned to a reference port
  and the published literature; `releasing-golden`
  cross-language pin plus invariants in the test (L1/L2 tiling, the +6 jump, and
  the ~17.58-year loosing-of-the-bond threshold across all twelve Lot signs).
- Vedic / Jyotish layer (Roadmap Phase 2): nakshatras and the Vimshottari dasha
  on the validated sidereal longitudes. `nakshatra`/`nakshatraAt` (the 27 lunar
  mansions, padas, and lords) and `vimshottariDashas`/`vimshottariActive`/
  `vimshottariAt` (the 120-year dasha sequence, mahadasha/antardasha/
  pratyantardasha, started from the Moon's nakshatra). Lahiri ayanamsa and a
  365.25-day dasha year by default. Python reference + `vedic-golden` pin, with
  120-year-total and antardasha-tiling invariants. Floor division uses
  `math.floor` in the reference so sign/nakshatra boundaries match JavaScript
  bit for bit (Python `//` buckets exact boundaries differently).
- Vargas / divisional charts (Roadmap Phase 2): the textbook Parashari set:
  D1 (rasi), D3 (drekkana), D9 (navamsa), D10 (dasamsa), D12 (dwadasamsa). The
  contested hora (D2) and unequal trimsamsa (D30) are deferred until their
  conventions are pinned. `varga` (placement of a longitude), `vargaAt` (of a
  body), and `vargaChart` (the full divisional chart). Computed from
  rasi + division (exact at the sign boundaries) over the validated sidereal longitudes;
  `vargas-golden` pin plus a textbook-placement oracle (navamsa
  Aries->Aries / Taurus->Capricorn, drekkana +4/+8, dasamsa odd/even).
- Yogini dasha (Roadmap Phase 2): the 36-year nakshatra-based cycle of eight
  yoginis (Mangala..Sankata, periods 1..8), started from the Moon's nakshatra by
  the add-3 rule, with proportional sub-periods. `yoginiDashas`/`yoginiActive`/
  `yoginiAt`. Python reference + `yogini-golden` pin, with 36-year-total,
  sub-period-tiling, and starting-yogini (Ashwini -> Bhramari) invariants.
- Vedic yogas / placement combinations (Roadmap Phase 2): the well-defined,
  placement-based combinations on the sidereal rasi chart: the five Pancha
  Mahapurusha yogas (Ruchaka, Bhadra, Hamsa, Malavya, Shasha: a non-luminary in
  its own sign or exaltation and in a kendra), Gajakesari (Jupiter in a kendra
  from the Moon), Budha-Aditya (Sun + Mercury in one sign), and Chandra-Mangala
  (Moon + Mars in one sign). `detectYogas` (pure, from a sign map) and `yogasAt`
  (from a chart), reusing the engine's `dignities` for own-sign/exaltation. The
  variant-laden yogas (Kemadruma, lordship-based raja/dhana) are deferred.
  `yogas-golden` pin plus a defining-rule oracle (in vs. off kendra,
  kendra-from-Moon, same-sign).
- Primary directions to the angles (Roadmap Phase 1, completing it):
  `directionArcs` (direct arcs of a body to MC/IC/Asc/Desc by the Placidus
  semi-arc, via the ascensional difference) and `primaryDirections` (the bodies'
  directions to the angles within a span, by the Ptolemy or Naibod time key).
  Computed on the validated equatorial coordinates and RAMC. `directions-golden`
  pin plus geometric invariants (IC = MC + 180, the ascensional-difference
  relationships, circumpolar Asc/Desc, the Naibod key ratio).

### MCP server (`caelus-mcp`)

- Four new tools surfacing engine capabilities that were already suite-pinned
  in `caelus` but not yet exposed over MCP (Roadmap Phase 0):
  - `returns`: solar/lunar return instants in a window plus the full return
    chart for the first, cast at a return location (defaults to the birthplace).
  - `progressions`: secondary progressions (day-for-a-year) and solar-arc
    directions to a target date; longitudes only, no birthplace needed.
  - `composite`: midpoint composite (bodies and angles) and the Davison chart.
  - `dignities`: essential dignity (domicile/exaltation/detriment/fall) and
    sect for the seven traditional planets at a moment and place.
- `lots` (Roadmap Phase 1): the seven Hermetic lots (Arabic parts): Fortune,
  Spirit, Eros, Necessity, Courage, Victory, Nemesis (cast from the Ascendant
  and sect-aware, surfacing the engine's `lots()`.
- `profections` (Roadmap Phase 1): annual and monthly profections to a target
  date) age, the profected signs and their whole-sign houses, and the lord of
  the year (surfacing `profectionAt()`.
- `firdaria` (Roadmap Phase 1): the firdaria planetary time-lord periods) the
  full 75-year timeline (nine periods, seven sub-periods each) and the lords
  active at a target date (surfacing `firdaria()`/`firdariaActive()`.
- `releasing` (Roadmap Phase 1): zodiacal releasing (aphesis) from the Lot of
  Spirit or Fortune) the L1–L4 period timeline (with loosing of the bond) and
  the lords active at a target date (surfacing `zrRelease()`/`zrActive()`.
- `directions` (Roadmap Phase 1): primary directions of the seven traditional
  planets to the four angles by the Naibod or Ptolemy time key, sorted by age)
  surfacing `primaryDirections()`. Completes the Phase 1 surface over MCP.
- No engine change in this layer. Each tool gains engine-oracle checks in
  `verify_tools.mjs` (the `lots` checks include the Fortune/Spirit symmetry
  invariant; `firdaria` the 75-year-total and sub-period-tiling invariants;
  `releasing` the +6 loosing-of-the-bond and L2-tiling invariants; `directions`
  the IC = MC + 180 and time-key invariants) and frozen payloads in
  `golden-mcp.json`; the tool surface is now eighteen.

## v0.12.1 - caelus-mcp on the official MCP Registry

*2026-06-14*

A `caelus-mcp` metadata patch: registry listing only, no functional change.
The other three packages stay at 0.12.0.

### MCP server (`caelus-mcp`)

- Listed on the official MCP Registry as `io.github.heavyblotto/caelus-mcp`.
  Adds an `mcpName` field to `package.json` and a `server.json` describing the
  npm package (stdio) and the hosted Streamable HTTP endpoint, so the server is
  discoverable from the Registry and the directories that sync from it. The
  README gains a one-line `claude mcp add` install.

## v0.12.0 - chartAt + filled-out API reference

*2026-06-14*

A JD-first chart entry point. No breaking changes; the position conformance
suite is unchanged at 3,218 checks.

### Engine (`caelus`)

- `Engine.chartAt(jdUt, lat, lonEast, opts)`: build a full chart directly from
  a Julian Day (UT), with no calendar round-trip. `engine.chart()` now converts
  its calendar fields to a JD and delegates to `chartAt`, so the two share one
  code path and return identical results. The natural entry point for callers
  that already hold a JD (transit/event scans, `rankMoments` winners, and
  `position`/`longitude` workflows) and it sidesteps the common
  `chart(jd, …)` misuse that throws `RangeError: jd … outside fitted range`.
  Mirrored in the Python reference (`chart_at`) and guarded by a
  `chartAt == chart` equivalence assertion in the golden suite.

### Docs & reference

- `/docs/charts` presents `chartAt` as the first-class path for charting from a
  Julian Day and clarifies that `chart()` takes calendar fields, not a JD; the
  electional mini-app builds the winner's chart with `chartAt(best.jd, …)`
  instead of a manual JD-to-calendar conversion.
- API reference filled out: every recommended- and advanced-tier symbol now
  carries full doc comments (parameter descriptions, return shapes, thrown
  errors, runnable examples, and cross-references) and the `Chart`,
  `ChartOptions`, `Position`, and related interfaces document every field
  (units, ranges, null cases). The same text surfaces on editor hover.
- Easier to find: Engine methods (`chart`, `chartAt`, `position`,
  `longitude`, and the rest) are now individually searchable and deep-linkable
  (`/docs/api/Class.Engine#chartat`), the `/docs/api` index surfaces the Engine
  method set directly, and every generated heading is anchored.

## v0.11.0 - chart feature space + geometric compiler

*2026-06-14*

Two engine layers that treat a chart as something to match and to synthesize.
No breaking changes to the 0.10.x surface; the position conformance suite is
unchanged at 3,218 checks, and two new cross-language goldens pin the additions
to the Python reference.

### Engine (`caelus`)

- Chart feature space: `chartFeatures` maps the sky at an instant to a vector
  (each body's longitude as a weighted unit-circle point), `cosineSimilarity`
  and `configurationFit` measure how alike two configurations are, and
  `searchConfigurations` ranks a time range by resemblance to a target form.
  The deterministic substrate for matching, retrieving, and searching chart
  configurations. Reference-first, pinned by `test/features-golden.json`.
- Geometric compiler: `compileForm` inverts (time, place) -> chart. Given
  weighted geometric constraints (`aspect`, `sign`, `degree`), it finds the
  body longitudes that best satisfy them via deterministic coordinate descent,
  reports the residual and worst constraint, and flags a form as `impossible`
  when even the best fit is poor. `constraintLoss` and `formLoss` are the pure
  loss functions. Reference-first, pinned by `test/compiler-golden.json`.

## v0.10.0 - 3D sphere, astrocartography, graphic ephemeris

*2026-06-14*

A visualization tranche: 3D chart spheres, astrocartography, and a graphic
ephemeris, each landing engine math plus an SSR-safe render. No breaking changes
to the 0.9.x surface; the position conformance suite is unchanged at 3,218
checks, and three new cross-language goldens pin the additions.

### Engine (`caelus`)

- Spherical geometry: `angularSeparation3d` and `unitVector`, the true
  great-circle angle between two bodies from their ecliptic longitude and
  latitude. This is the 3D aspect, wider or narrower than the 2D longitude
  difference by the bodies' latitude. Reference-first, pinned by
  `test/spherical-golden.json`.
- Astrocartography: `astrocartography` and `planetLines` give where each body
  sits on the four angles across the globe, the MC/IC meridians and the curved
  ASC/DSC rising and setting tracks, from RA/Dec and sidereal time.
  Reference-first, pinned by `test/astrocartography-golden.json`.
- `ephemeris`: a time series of one value per body (longitude, latitude,
  declination, right ascension, or speed) over a range, the data behind a
  graphic ephemeris. A collector over the already-pinned positions.

### Chart wheel (`caelus-wheel`)

- `ChartSphere`: the chart as a tilted celestial sphere, planets at their true
  ecliptic latitude with the ecliptic and equator drawn as great-circle rings.
- `AstroMap`: the astrocartography angle lines on an equirectangular world map,
  with a graticule basemap and room for your own coastlines as children.
- `EphemerisGraph`: the ephemeris series as line graphs, with longitude wraps
  split. All SSR-safe SVG with no runtime dependencies.

## v0.9.0 - electional primitives + hosted MCP

*2026-06-14*

Electional building blocks and long-scan ergonomics on the engine, the hosted
MCP transport, and a self-contained build. No breaking changes to the 0.8.x
surface; the position conformance suite is unchanged at 3,218 checks, and two
new cross-language goldens pin the additions to the Python reference.

### Engine (`caelus`)

- Electional primitives: applying and separating aspects, solar phase (cazimi,
  combust, under the beams), planetary hours, void-of-course Moon, and house
  placement with angularity. Reference-first, pinned bit-for-bit by
  `test/electional-golden.json` (21 specs, 53 checks).
- `scan`, `rankMoments`, and `rankMomentsAsync`: a batched scan with progress
  and a top-N moment ranker over a user-supplied score, synchronous or
  non-blocking. A TS-side layer over the validated primitives, with a
  deterministic unit suite (14 checks).

### MCP server (`caelus-mcp`)

- Hosted over MCP Streamable HTTP at `https://www.ephemengine.com/api/mcp`,
  stateless, alongside the stdio transport. `buildServer(engine?)` takes an
  injectable engine so the same tool surface backs both.
- Two electional tools (seven to nine): `planetary_hours` (the hour in effect,
  its ruler and day/night span, the day ruler, and the 24-hour Chaldean
  sequence) and `void_of_course` (the Moon's sign, sign-exit time, and next
  perfecting aspect to Sun..Saturn).
- `natal_chart` and `current_sky` now tag each body with its solar phase
  (cazimi, combust, under the beams) and each aspect as applying or separating.
  Additive and optional, so a payload still feeds `<ChartWheel>` unchanged.
- `caelus://glossary` gains an `electional` block (solar-phase thresholds,
  Chaldean and day rulers, the void-of-course and aspect-phase definitions).

### Tooling and docs

- `npm run build` now generates the API reference and the search index, so a
  clean build produces a fully crawlable site.
- A cross-package integration test covers the local time to chart to wheel
  journey end to end.
- `npm run bundle-sizes` reports per-entrypoint sizes with esbuild; the
  data-tiers page gains a bundle-tradeoffs section.
- New site pages: methods, features, and how this was built.
- Corrected the sidereal ayanamsa count in stray docs (seven, not eight).

## v0.8.0 - turbo tier + MCP resources/prompts

*2026-06-13*

A turbo evaluation tier and the phase-2 MCP surface. No breaking changes to the
0.7.x surface; the position conformance suite is unchanged at 3,218 checks.

### Engine (`caelus`)

- Turbo tier (`Turbo`): a segmented Chebyshev representation of the engine's
  apparent longitude, fit to the engine itself, so a longitude costs a couple of
  dozen multiply-adds. About 580x faster than the full engine, reproducing it to
  under 0.01" for the planets and ~0.03" for the Moon. The pack is a
  mint-it-for-your-range artifact; `fit_turbo.py` mints one with a pure-Python
  fit (no numpy). The TS evaluator is bit-identical to the Python reference,
  pinned by `test/turbo-golden.json` (110 cases, worst diff 0).

### MCP server (`caelus-mcp`)

- Resources: `caelus://glossary` (aspect angles and default orbs, signs, bodies,
  the twelve house systems, essential dignities) and `caelus://accuracy` (the
  validation table vs Swiss Ephemeris and JPL Horizons).
- Prompt: `rectification_session`, a multi-turn script around
  `rectification_grid` and `find_aspect_dates`.

## v0.7.0 - derived-charts layer

*2026-06-13*

A derived-charts layer: standard astrological derivations computed on the
validated primitives. No breaking changes to the 0.6.x surface; the position
conformance suite is unchanged at 3,218 checks, and a new cross-language golden
(52 checks) pins the TypeScript port to the Python reference, bit-identical.

### Engine (`caelus`)

- Returns (`returns`, `solarReturn`, `lunarReturn`): the crossing search
  against a natal longitude.
- Secondary progressions (`progressedJd`, `progressedLongitude`): the
  day-for-a-year mapping. Solar arc (`solarArc`, `directedLongitude`): the true
  progressed-Sun arc, applied forward.
- Composite (`compositeLongitudes`): shorter-arc midpoints. Davison
  (`davisonParams`): the midpoint in time and place.
- Harmonics (`harmonicLongitude`, `harmonicChart`); antiscia (`antiscion`,
  `contraAntiscion`); declination aspects (`declinationAspect`,
  `declinationAspects`); out-of-bounds (`outOfBounds`, `outOfBoundsMargin`).
- Dignities (`dignities`, `dignityOf`): domicile, exaltation, detriment, fall.
  Sect (`isDayChart`, `planetarySect`, `inSect`): day-night by Sun altitude.
- All exported from the package root and mirrored between the TS engine and the
  Python reference (`astroengine/derived.py`), pinned by `test/derived-golden.json`.

### Docs and tooling

- Community-health files: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`.
- The `caelus-starter` template moved to its own repository.

## v0.6.0 - the when() query language

*2026-06-13*

A declarative query language: the engine answers "where is the body?", and
`when()` answers "when is the configuration true?" over a time range. No
breaking changes to the 0.5.x surface; the position conformance suite is
unchanged at 3,218 checks, and a new cross-language golden (38 boundary
checks) pins the TypeScript port to the Python reference, boundary diff 0 s.

### Engine (`caelus`)

- Query language (`when()`): a predicate is a continuous margin function,
  true exactly where margin >= 0. Logical combinations reduce to the same form (`allOf`
  = min, `anyOf` = max, `notOf` = negation), so any query is one continuous
  function solved with the same coarse-scan-then-bisect root finder as
  `events.crossings`. Predicates ship for `aspect` (orb around any of seven
  exact angles, to a body or a fixed longitude), `inSign`, and `retrograde`
  / `notRetrograde`; all accept a `zodiac` mode. `when()` returns the
  intervals where the predicate holds, auto-selecting a 0.125 d scan step
  when a fast body (Moon, nodes, Lilith) is involved and 1 d otherwise.
  Exported from the package root.
- The TypeScript port mirrors the Python reference (`astroengine/query.py`);
  the two are pinned by `test/query-golden.json` (interval boundaries agree
  to 0 s).

### Docs and tooling

- `ARCHITECTURE.md` rewritten as an actual architecture document.
- `ROADMAP.md` added: durable, public-safe project plan.
- `templates/starter` README rewritten in the project's voice.
- Removed unused DE441 Moon refit tooling (`fit_moon.py`, `horizons.py`).

## v0.5.0 - fixed stars, eclipses, Gauquelin sectors

*2026-06-13*

Swiss Ephemeris gap analysis Tiers 2 and 3 close (see
`docs/gap-analysis.md`): every line item from the original plan is now
shipped or explicitly documented as out of scope. No breaking changes to
the 0.4.x surface; the conformance suite grew from 3,177 to 3,218 checks.

### Engine (`caelus`)

- Fixed stars: 318-star HYG-derived catalog (ICRS J2000 + proper
  motions, full 3D space motion; CC BY-SA 4.0, attributed in the pack).
  `engine.fixedStar(name, jd, opts?)` and `starNames()`; ≤0.6″ vs
  `swe_fixstar` fed the same catalog rows.
- Star-anchored ayanamsas `galcent_0sag` and `true_citra` (the v0.3
  deferral closes): the Galactic Center / Spica sits at the fixed
  sidereal longitude by definition; sidereal Sun ≤0.19″ vs Swiss
  Ephemeris. Eight zodiac modes total.
- Gauquelin sectors (`gauquelinSector`): rise/set of disc center with
  refraction (SE method 3), exact to the rise/set bound. `riseSet`
  gains a `discCenter` option.
- Solar and lunar eclipse search (`solarEclipses`/`lunarEclipses`),
  global circumstances: type, gamma, magnitudes, contacts. Types match
  Swiss Ephemeris exactly over 1990–2030 (92 lunar + 89 solar, none
  missed, none phantom); maxima ≤9 s; lunar magnitudes ≤0.0013 via
  Danjon's parallax enlargement (86/85 on the flattened Earth:
  recovered empirically). Ground paths / local circumstances are the one
  documented remainder.

### MCP server (`caelus-mcp`)

- `sky_events` gains `solar_eclipse` and `lunar_eclipse` kinds: the
  reserved Tier 3 extension.
- The zodiac parameter grows to eight modes (star-anchored ayanamsas).

## v0.4.0 - event search + new bodies

*2026-06-13*

Swiss Ephemeris gap analysis Tier 2, minus fixed stars (see
`docs/gap-analysis.md`), plus deployment-boundary fixes from an external
review. No breaking changes to the 0.3.x surface; the conformance suite
grew from 3,087 to 3,177 checks; the engine computes 28 bodies.

### Engine (`caelus`)

- Event search (`events` module): rise/set/meridian transits (≤0.5 s vs
  `swe_rise_trans`, polar no-event cases agree), zodiac degree crossings
  (≤4 s), lunar phases (≤4 s), retrograde stations (~1 minute:
  ill-conditioned by nature).
- New bodies, on request via `ChartOptions.bodies` or `position()`:
  `true_lilith` (osculating apogee; hypersensitive to the lunar theory:
  see `accuracy.json` for the SE-oracle caveat), the big-four asteroids +
  Pholus (`ceres`, `pallas`, `juno`, `vesta`, `pholus`; JPL Horizons
  Chebyshev fits 1850–2150, ≤1″ geocentric, Node/lazy data tier), and the
  eight Hamburg-school Uranian bodies (`cupido`…`poseidon`; constant-
  element Kepler pack calibrated to Swiss Ephemeris 2.10, ≤2.3″).
- `loadNodeData` falls back per planet to the embedded VSOP tier against
  the published tarball instead of throwing.

### MCP server (`caelus-mcp`)

- `sky_events`: the seventh outcome-level tool: event search in a date
  range (≤370 days) for rise/set/meridian transits, lunar phases,
  stations, and zodiac crossings. Eclipses will extend it, not add a tool.

### Corrections and deployment

- True-node accuracy claim corrected on every surface: ≤1′ vs SE's
  built-in ephemeris (≤1″ only vs full JPL DE431); now pinned by the
  claims linter.
- Live-deploy smoke test (`live-smoke` workflow) guards the production
  API on every push to main, daily, and on dispatch.

## v0.3.0 - sidereal zodiac, eight house systems, topocentric

*2026-06-12*

Swiss Ephemeris gap analysis Tier 1 (see `docs/gap-analysis.md`). No
breaking changes to the 0.2.x surface; the conformance suite grew from
1,438 to 3,087 checks, and every new feature is measured against Swiss
Ephemeris 2.10 by the new `python/validate_swiss.py` harness.

### Engine (`caelus`)

- Sidereal zodiac: `zodiac: "sidereal:<ayanamsa>"` with five fixed-epoch
  ayanamsas (`lahiri`, `fagan_bradley`, `krishnamurti`, `raman`,
  `yukteshwar`). Sidereal longitudes agree with Swiss Ephemeris to 0.08″
  (≤0.30″ at the range edges, from the precession-model difference).
- Eight new house systems, all exact against `swe_houses_armc` over 200
  polar-inclusive cases each: Koch, Regiomontanus, Campanus, Alcabitius,
  Morinus, Meridian, Polich-Page, Vehlow. Twelve systems total.
- `Position` gains `lat` (ecliptic latitude), `dist` (AU for every body,
  Moon included), `ra`, `dec` (true equinox of date).
- Topocentric positions (`topocentric: true` + `observer`), geometric
  `heliocentric()` query, mean Lilith available on request (≤1.3″),
  vertex and east point on `Chart.angles`.
- `pheno()`: phase angle, illuminated fraction, elongation, apparent
  diameter, and apparent magnitude (Mallama & Hilton 2018, with the
  Saturn ring term and Neptune's secular ramp; Moon via Allen's phase
  law, valid to phase angle ~140°). Plus `equationOfTime()`, `azAlt()`,
  and Saemundsson/Bennett refraction.
- Options-object API per `docs/api-v0.3.md`: `position(body, jdUt, opts)`
  and `chart(…, opts)`; `chart()`'s ninth argument still accepts the
  0.2.x house-system string. `BodyId` accepts any string id;
  `engine.bodies()` reports what the loaded data can compute.
- Bug fix: the ascendant at polar latitudes (|lat| > ~66°) could be the
  setting intersection, 180° off. The ASC now always lies in
  (MC, MC+180°), matching Swiss Ephemeris. This changes whole-sign
  fallback charts above the polar circles.

### MCP server (`caelus-mcp`)

- `zodiac` parameter on `natal_chart`, `current_sky`, `transits`,
  `synastry`, and `find_aspect_dates`; `house_system` widened to the
  twelve systems. Defaults leave existing payloads byte-identical.
- Payloads carry a `zodiac` key only when sidereal.

## v0.2.1 - README-only npm patch

*2026-06-12*

- README-only patch so the npm package pages render the docs.

## v0.2.0 - structured aspect objects across MCP

*2026-06-12*

- Structured aspect objects across the MCP surface
  (`{"a","b","aspect","orb"}`, transits add `t`/`n` and `applying`);
  chart payloads feed `caelus-wheel`'s `<ChartWheel>` with no adapter.
- The MCP handshake reports the real package version.

## v0.1.1 - fix caelus-mcp npx exit

*2026-06-12*

- Fix `caelus-mcp` silently exiting when launched via `npx`.

## v0.1.0 - first release of all four packages

*2026-06-12*

First release of all four packages, published with npm provenance.

- `caelus`: MIT, written from published sources (VSOP87D, Meeus, IAU 1980,
  JPL DE423/Horizons fits): no Swiss Ephemeris code, no AGPL, no
  ephemeris files. Sun–Pluto, Chiron, both lunar nodes; speeds and
  retrogrades; ASC/MC; Placidus/Porphyry/Equal/Whole Sign houses with an
  explicit polar fallback; major aspects. Apparent geocentric positions,
  1800–2149. Per-body accuracy vs Swiss Ephemeris 2.10 (1900–2099):
  Sun–Saturn ≤1″, Uranus ≤1.9″, Neptune ≤4.6″, Moon ≤2.5″ (precise tier),
  Pluto ≤2.5″, Chiron ≤1″, mean node ≤1″; true node ≤ 1′ vs SE's
  built-in ephemeris (corrected 2026-06-12: originally misstated as
  ≤1″; the ≤1″ figure holds only vs full JPL DE431). TypeScript port pinned to the
  Python reference by 1,438 golden checks (worst deviation 0.82
  nano-arcseconds at release).
- `caelus-mcp`: six outcome-level tools over stdio (`natal_chart`,
  `current_sky`, `transits`, `synastry`, `find_aspect_dates`,
  `rectification_grid`); ~2 KB natal payloads.
- `caelus-birth`: local birth time + place → UT, with DST edge cases
  reported (`ambiguous`/`nonexistent`).
- `caelus-wheel`: React SVG chart wheel, zero runtime dependencies.
