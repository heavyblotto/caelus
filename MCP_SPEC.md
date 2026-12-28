# caelus-mcp — MCP Specification v0.9

Chart computation only. The server returns positions and aspects; the model
interprets. No interpretive text — smaller payloads, tradition-neutral,
composable with a separate KG/corpus server (see ARCHITECTURE.md).

## Design principles

1. **Outcome-level tools, not API wrappers.** `transits` returns natal +
   transiting aspects in one call.
2. **Token frugality.** Full natal chart ~3 KB: terse keys, 0.01° positions,
   compact aspect objects (`{"a":"moon","b":"venus","aspect":"trine","orb":2.09,"phase":"separating"}`;
   transits add `t`/`n` and an `applying` flag).
3. **Render-ready output.** Chart aspects pass the engine's `Aspect` objects
   through unchanged, so a `natal_chart` / `current_sky` response feeds
   caelus-wheel's `<ChartWheel chart={payload} />` with no adapter.
4. **Determinism + provenance.** Same input → same output. Tool descriptions
   state per-body accuracy vs Swiss Ephemeris — never a blanket figure
   (1850–2150: Sun–Saturn ≤1″, Uranus ≤1.9″, Neptune ≤4.6″, Moon ≤2.5″,
   Pluto ≤3.4″ with Chebyshev pack, Chiron ≤1″, mean node ≤1″,
   true node ≤ 1′ vs SE's built-in ephemeris).

## Tools

### natal_chart(date, lat, lon, house_system?)
13 bodies (sun..pluto, chiron, both nodes): sign, degree, house, retrograde,
speed; ASC/MC; 12 cusps; major aspects with orbs.

### current_sky(date?, lat?, lon?, house_system?)
Same shape as natal_chart. Defaults to now.

### sky_view(date?, lat, lon, azimuth, altitude?, lens?, width?, height?, elevation_m?, include_stars?, max_star_mag?)
Where the visible bodies land in a framed photo of the sky, for an image
prompt. Aim is a compass direction (azimuth, "W" or degrees) and altitude;
lens is a preset (ultrawide is fisheye, the rest rectilinear); width/height set
the frame. Returns each in-frame body's pixel position, apparent size, and
magnitude, the Moon's phase orientation, a sky-state summary (twilight,
limiting magnitude, horizon row), the bright bodies just out of frame, and a
serialized prompt. Caelus computes the geometry and photometry; it does not
render the image. For "at sunset", resolve the set time with sky_events first.
`bortle` (1-9) sets the dark-sky class (night limit, star density, Milky Way
visibility); `deep_field` pins the complete naked-eye field (thousands of stars
at exact pixels); `overlays` projects reference frames (`ecliptic`, `signs`,
`houses`, `constellations`) as exact-pixel annotation layers. Output also carries
`pole`, `starfield`, `milkyWay`, and `overlays`.

### sky_view_sequence(date?, lat, lon, azimuth, altitude?, lens?, frames, step_minutes, bortle?)
The animation timeline: the same place, aim, and lens stepped through time.
Returns the celestial pole, the sidereal rotation per frame, and a compact
per-frame array (instant, twilight, Sun/Moon altitude, Moon bright-limb,
Milky-Way-in-frame). Each frame's full pixel spec comes from sky_view at that
instant; this plans the sequence. 2-60 frames.

### transits(date, lat, lon, transit_date?, orb?, house_system?)
Natal chart + transiting positions + transit-to-natal aspects within orb
(applying/separating), plus natal house per transiting body.

### synastry(a, b, orb?)
Two charts, inter-chart aspects, house overlays both ways.

### find_aspect_dates(body, aspect, target_lon|target_body, start, end)
Exact aspect dates in a range (bisection to ~1 minute), including retrograde
re-hits. Saturn square natal Moon across 2026–2027 returns direct/retrograde/
direct passes. Used for electional timing and inverse transit queries.

### rectification_grid(date, lat, lon, window?, step_minutes?)
Sweeps a day or window: ASC/MC per step, ASC sign-change boundaries.
Pairs with find_aspect_dates to check candidate times against dated events.

### sky_events(start, end, kinds, body?, lat?, lon?, target_lon?, zodiac?)
Event search in a date range (≤370 days): rise/set/meridian transits
(body + place), lunar phases, stations (retrograde/direct), zodiac degree
crossings, and solar/lunar eclipses (global circumstances: type,
magnitude, gamma; types match Swiss Ephemeris exactly). Times agree with
Swiss Ephemeris to the second; stations to ~1 minute (ill-conditioned by
nature).

### planetary_hours(date?, lat, lon)
The planetary hour in effect at the moment: ruler, day/night, hour number
(1–24), start/end (UTC), the planetary-day ruler, and the full 24-hour ruler
sequence (Chaldean order from the day ruler). Returns `available:false` above
the polar circles when the Sun neither rises nor sets that day.

### void_of_course(date?, zodiac?)
Whether the Moon makes no further Ptolemaic aspect to a traditional planet
(Sun..Saturn) before leaving its current sign: the sign, the sign-exit time
(UTC), and the next perfecting aspect (null when void).

### returns(date, lat, lon, body, search_start, search_end, return_lat?, return_lon?, house_system?, zodiac?)
Solar or lunar return: the instants a body (`sun` ~yearly, `moon` ~monthly)
returns to its natal longitude within a window (≤2 years), plus the full return
chart (same shape as `natal_chart`) for the first one, cast at
`return_lat`/`return_lon` (defaulting to the birthplace).

### progressions(date, target_date, zodiac?)
Secondary progressions (day-for-a-year) and solar-arc directions to a target
date. Per body: the secondary-progressed and solar-arc-directed longitude, plus
the solar arc. Longitudes only — no birthplace needed.

### composite(a, b, house_system?, zodiac?)
Two relationship charts: the midpoint composite (shorter-arc midpoint of each
body and angle) and the Davison chart (a real `natal_chart`-shaped chart cast
for the temporal and geographic midpoint).

### dignities(date, lat, lon, zodiac?)
Essential dignity and sect for the seven traditional planets: per planet its
sign, any dignity (domicile/exaltation/detriment/fall), planetary sect
(diurnal/nocturnal, null for Mercury), and whether it is in sect given the
chart's day/night status (Sun above the horizon).

### lots(date, lat, lon, zodiac?)
The seven Hermetic lots (Arabic parts) — Fortune, Spirit, Eros, Necessity,
Courage, Victory, Nemesis — cast from the Ascendant and reversing by sect (day
chart = Sun above the horizon). Per lot: its longitude and zodiacal position.
Anchored to the Ascendant, so an exact time and lat+lon are required.

### profections(date, lat, lon, target_date, zodiac?)
Annual and monthly profections to `target_date`. The natal Ascendant advances
one whole sign per year of life; the profected sign's traditional ruler is the
lord of the year. Returns the age, the month within the profection year, and the
annual and monthly profected sign (whole-sign house from the Ascendant + lord).
Needs the birth time and place for the Ascendant.

### firdaria(date, lat, lon, target_date?)
The Persian/medieval planetary time-lord periods: nine major periods totalling
75 years (the seven planets by sect, then the two nodes), each planetary period
split into seven sub-periods. Returns the full timeline (UTC start/end per period
and sub-period) and, when `target_date` is given, the major and sub lord active
then. Sect from the birth chart; pure time arithmetic, no zodiac.

### releasing(date, lat, lon, target_date?, lot?, max_level?, horizon_years?, zodiac?)
Zodiacal releasing (aphesis) from a Lot — Spirit (default) or Fortune. Periods
release sign by sign from the Lot's sign on the 360-day-year convention; each
level is a twelfth of the one above (L1..L4), and a loop back to the start sign
looses the bond, jumping once to the opposite sign. Returns the timeline down to
`max_level` over `horizon_years` (each period: level, sign, lord, UTC start/end,
loosing-of-the-bond flag) and, when `target_date` is given, the L1..L4 lords
active then. Anchored to the natal Lot, so an exact time and lat+lon are required.

### directions(date, lat, lon, key?, max_years?)
Primary (mundane) directions of the seven traditional planets to the four angles
(MC, IC, Ascendant, Descendant). The diurnal rotation carries each body to an
angle; the arc, converted by a time key (`naibod` 0.9856473°/yr default, or
`ptolemy` 1°/yr), gives the age. Returns the directions reached within
`max_years`, sorted by age, each with arc, age in years, and UTC date.
Circumpolar bodies have no Ascendant/Descendant directions. Equatorial, so
zodiac is irrelevant; needs the birth time and place.

### synthetic_validate(system)
Check an authored synthetic celestial system for ill-defined inputs: duplicate
body ids, non-positive periods, out-of-range eccentricity, or an observer that
is not a body in the system. Returns `impossible` and a list of `problems`, the
same honesty pattern as the compiler. No instant or place needed.

### synthetic_positions(system, date?, t_days?)
Positions of every body in an authored system at one instant. Three body modes:
`placement` (a fixed longitude), `periodic` (uniform motion, one cycle per
`periodDays`), and `kepler` (constant orbital elements). With `observer` set on
the system the positions are geocentric and apparent from that body, so outer
bodies can show retrograde. Pass `t_days` for the abstract world frame, or
`date` (UT ISO) when body `epoch` values are Julian Days. Returns longitude,
latitude, distance, speed, and a retrograde flag per body, plus the validation
diagnosis.

### synthetic_sky_view(system, lat, lon, azimuth, altitude?, date?, lens?, width?, height?, elevation_m?, bortle?, bodies?, include_stars?)
Sky View for a mix of real and synthetic bodies. The authored system is
registered on an ephemeral engine, then the visible sky is framed exactly like
`sky_view`. Synthetic bodies carry render attributes (`sizeDeg`, `magnitude`,
`color`) that flow into the pixel spec and the image prompt. Real Sun, Moon, and
planets stay for twilight and context unless `bodies` omits them; stars are off
by default for fictional skies.

## Resources (shipped)
- `caelus://glossary`: machine-readable definitions; aspect angles and default
  orbs, signs, bodies, the twelve house systems, and essential dignities
  (domicile/exaltation/detriment/fall).
- `caelus://accuracy`: the validation table, vs Swiss Ephemeris (`swiss`) and
  JPL Horizons apparent positions (`jpl`).

## Prompts
- `rectification_session` (shipped): a multi-turn script around
  `rectification_grid` and `find_aspect_dates`.
- `natal_reading` (shipped): guides a grounded reading over `chart_facts` —
  ranked fact atoms in, prose out, every claim citing the atom ids it rests
  on. The interpretation seam it needed (`chart_facts` + the brief contract)
  shipped in 0.18.0; the prompt closes the loop.
- `chronosense_agent_header` (shipped): ready-to-inject system-prompt snippet
  instructing an agent how to read `[CAELUS-CHRONO ...]` headers and emit a
  verified write-back cursor before mutating tools.
- `forensic_observation_loop` (shipped): structured 3-step verification prompt
  sequencing `verify_observation`, `chronolocate`, and `geolocate` for physical
  observation forensics.

## Transports & deployment
- **stdio** (shipped): `npx caelus-mcp` for Claude Desktop / local agents.
- **Streamable HTTP** (shipped): `buildServer()` is mounted at `/api/mcp` on
  ephemengine.com (Vercel), stateless and with no per-user state. The hosted
  server injects an embedded-tier engine; positions are identical to stdio.

## v0.3 surface (shipped)
`natal_chart`, `current_sky`, `transits`, and `synastry` take `zodiac`
(`tropical` default, or `sidereal:<ayanamsa>`: lahiri, fagan_bradley,
krishnamurti, raman, yukteshwar; star-anchored galcent_0sag and true_citra
since the fixed-star catalog); `find_aspect_dates` searches in either
zodiac. `house_system` widened to 12: placidus, whole_sign, equal, porphyry,
koch, regiomontanus, campanus, alcabitius, morinus, meridian, polich_page,
vehlow (Placidus and Koch fall back to whole_sign above the polar circles,
reported as before). Payloads gain a `zodiac` key only when sidereal.

## v0.4 surface (shipped)
`sky_events`: rise/set/transits, phases, stations, crossings.

## v0.5 surface (shipped)
`sky_events` gains `solar_eclipse` and `lunar_eclipse` kinds — the
Tier 3 extension.

## v0.9 surface (shipped)
Electional layer: `planetary_hours` and `void_of_course` tools; `natal_chart`
and `current_sky` tag each body with solar phase (cazimi/combust/under-the-beams)
and each aspect with an applying/separating phase. `caelus://glossary` gains an
`electional` block (solar-phase thresholds, Chaldean order and day rulers, the
void-of-course and aspect-phase definitions). Built on the validated electional
primitives in `caelus`, golden-pinned to the Python reference.

## v0.13 surface (shipped)
Derived-chart harvest: `returns`, `progressions`, `composite`, and `dignities`
surface engine functions (solar/lunar returns, secondary progressions and
solar arc, midpoint composite and Davison, essential dignity and sect) that
were already suite-pinned in `caelus` but not yet exposed over MCP. No engine
change; the new tools gain `verify_tools` engine-oracle checks and frozen
`golden-mcp` payloads. Thirteen tools total.

## v0.14 surface (shipped)
Hellenistic time-lords harvest (Roadmap Phase 1): `lots`, `profections`,
`firdaria`, and `releasing` surface the engine's sect-aware Hermetic lots,
annual/monthly profections (lord of the year), the firdaria planetary time-lord
periods, and zodiacal releasing (aphesis) over MCP. No engine change; each tool
gains `verify_tools` engine-oracle checks — including the Fortune/Spirit symmetry
invariant for lots, the 75-year-total and sub-period-tiling invariants for
firdaria, the +6 loosing-of-the-bond and L2-tiling invariants for releasing, and
the IC = MC + 180 and time-key invariants for directions — and a frozen
`golden-mcp` payload. The `directions` tool completes the Phase 1 surface.
Eighteen tools total.

## Vedic harvest (Roadmap Phase 2, shipped in caelus-mcp 0.14.0)
Vedic/Jyotish layer: `nakshatras` (the 27 lunar mansions, padas, and lords of
each planet and the Ascendant), `dasha` (Vimshottari, Yogini, or Ashtottari
periods from the Moon's nakshatra), `vargas` (the Parashari divisional charts
D1/D2/D3/D9/D10/D12/D30), and `yogas` (Pancha Mahapurusha, Gajakesari,
Budha-Aditya, Chandra-Mangala, Kemadruma, plus raja/dhana yogas and yogakarakas)
surface the engine's sidereal layer over MCP; `directions` gains an optional
inter-planetary (mundane, promissor → significator) block. These tools default
to the sidereal Lahiri zodiac. No engine change; each gains `verify_tools`
engine-oracle checks — nakshatra/pada/lord exactness, dasha timeline contiguity
and active-lord agreement with the engine, the D1 = rasi reduction and navamsa
match for vargas, and the conjunction/aspect/exchange association invariant for
raja/dhana yogas — and a frozen `golden-mcp` payload. Twenty-two tools total.

## Synthesis + search harvest (Roadmap Phase 4, shipped in caelus-mcp 0.16.0)
Analytic synthesis and mundane/search layer: `aspect_patterns` (the classical
configurations as maximal structured objects), `chart_signature` (element,
modality, quadrant, and hemisphere distributions, the dominant facets and the
classical chart ruler), `similar_skies` (cosine-similarity search for when the
sky most resembled a reference moment), `electional_search` (rank moments in a
window for a set of wanted aspects, void-of-course-aware), and `cosmic_weather`
(the day's active configurations with no birth chart needed). No engine change;
each gains `verify_tools` engine-oracle checks and a frozen `golden-mcp`
payload. Twenty-seven tools total.

## Interpretation harvest (shipped in caelus-mcp 0.18.0)
`chart_facts` exposes the interpretation seam: a chart's validated facts as
ranked, citable fact atoms plus a ready-to-interpret `brief`, so an LLM host
writes a reading grounded in correct math and cites the `[id]` each statement
rests on instead of re-deriving (and hallucinating) positions. The atoms span
placements, aspects, configurations, the structural signature, dispositors and
receptions, a body's tight conjunction with a bright fixed star
(`star:jupiter:Sirius`), and the Part of Fortune and Spirit (`lot:fortune`). The
engine ships the facts and the contract, never the interpretation content.
Twenty-nine tools total.

Every provenance anchor kind the tool names is resolvable, not decorative:
`named` places resolve through the bundled gazetteer (`place: "Paris, FR"` →
a city centroid, reported `approximate` with a `gazetteer:` note); `narrative`
whens resolve through a caller-supplied `calendars` map (`{ regnal: { "year 2":
"<UTC ISO>" } }` — the caller owns the mapping, an unmapped value resolves to
nothing rather than being invented); the full structured `where` union (geo /
named / region / relative / fictional / none) is accepted alongside the lat/lon
convenience. A `fictional` place never resolves to coordinates by design — the
chart computes the planetary layer, houseless, exactly the provenance layer's
`none`-place case. `verify_tools` pins each of these paths.

## Canonical output mode
`natal_chart`, `current_sky`, `returns`, and `parans` accept
`output: "canonical"` (plus `grid`: `arcsec` default, `milliarcsec`,
`centideg`, `dms` triples, or `accuracy` — each body snapped to its measured
validated accuracy). The payload is all-integer on the declared grid with a
sha256 `digest` over the canonical body: stable across machines, browsers,
and languages (the `canonical-golden` suite pins TS and Python digests
EQUAL, the engine's one tolerance-free golden), hashable for caching /
dedupe / provenance receipts, and boundary-coherent — sign, house, and the
aspect list are re-derived from the quantized values under a stated
tie-break (a boundary value belongs to the later sign/house), so displayed
numbers and discrete facts cannot disagree. `verify_tools` pins the MCP
digest equal to the engine's own `chartDigest`, no float anywhere in the
payload, and cross-call stability. See `docs/canonical-mode.md`.

The chart tools additionally take `remainders: "auto" | "arcsec" |
"milliarcsec"`: the optional remainder set — integer sub-quantum residues
quantization discarded, one per independently quantized leaf, keyed by path
and bound to the payload `digest` via `for`. Residues telescope
(`composeRemainders(payload, remainders)` rebuilds the finer-grid payload
exactly; time residues are integer microseconds, distance residues integer
nano-AU), the sidecar rides outside the digested body so requesting it never
changes the digest (on `returns` it sits top-level and binds to
`chart.digest`), and `nearBoundary` turns it into a rounding-boundary
fragility report. Bits mode (exact IEEE 754 doubles) exists on the engine
API only and never crosses MCP. All pinned by `verify_tools` and the
`canonical-golden` remainder cases.

## Parans harvest
`parans` surfaces the co-angular engine math that shipped in 0.17.0 (Roadmap
Phase 4b named it; the tool surface lagged the engine): every pair of bodies
simultaneously on one of the four angles (rising, culminating, setting,
anti-culminating) over the 24 hours from a date at a latitude, within a
stated tolerance in minutes. Longitude-independent — latitude alone fixes
the geometry. No engine change; `verify_tools` pins the tool to the
engine's `parans()` (pair, angles, and gap agreement plus the tolerance
bound) and a frozen `golden-mcp` payload holds the format.

### parans(date?, lat, bodies?, tolerance_min?)
Co-angular pairs as `{a, a_angle, b, b_angle, utc, gap_min}`, ordered by
(a, b, time); `a_angle`/`b_angle` are `rise | mtransit | set | itransit`.
Date defaults to now; bodies default to the seven classical planets.

## Sky dating (roadmap milestone 3, unreleased)
`date_sky` exposes the engine's `dateSky`: the inverse of a chart. The caller
describes a sky and a span of years, and the tool returns every window in
which the description held. The engine function is new in this release and is
pinned by `datesky-golden`; `verify_tools` pins the tool to it (window edges,
calendar stamps, funnel order, and the refusals), and two frozen `golden-mcp`
payloads hold the format. Thirty-six tools total.

### date_sky(constraints, start_year, end_year, zodiac?, pad?, limit?)
Each constraint names `body`, or `elongation: [a, b]` for the longitude of
`a` minus that of `b`, and one arc: `sign` (name or index 0-11), `lon` with
`orb`, or `from` with `to`. `pad` widens arcs, per constraint or for all of
them. Years are astronomical (`-409` is 410 BCE) and both ends are inclusive.

A constraint can instead be `visibility: {target, kind, lat, lon,
extinction?, spread?, method?, arcus_visionis?, altitude_m?}`, a first or
last visibility at a place with the fields of the `heliacal` tool, and
`within_days` to widen the event's window on each side. It holds on the local
days from the event's earliest date to its latest and is always taken last.
With one present the allowed span is a year shorter at each end, and the Sun,
the Moon, and the target count among the bodies named.

Returns `{searched, windows, truncated, funnel}`. A window is
`{start, end, days}`, and each end is
`{jd, calendar, year, era, month, day, ut}`: the Julian calendar before 15
October 1582 and the Gregorian after, with `era` as text (`"410 BCE"`) and
`ut` to the minute. `funnel` lists the constraints in scan order, slowest
body first, with the windows and days that survived each.

The tool refuses a span outside the validated range of the bodies named, and
the error states the years this server's data covers. A stdio server with the
era packs reaches about 3000 BCE for the Sun, the Moon, and the planets
through Pluto. The hosted endpoint runs the embedded tier and covers 1000 to 3000.

## Uncertain times (roadmap milestone 2, unreleased)
`chart_stability` exposes the engine's `chartStability`. The caller gives a
stated time, how far the true time may be from it, and optionally a place,
and the tool reports which of the chart's facts hold across that window. The
engine function is pinned by `stability-golden`; `verify_tools` pins the tool
to it (summary, window, each change and its instant, and the refusals), and
two frozen `golden-mcp` payloads hold the format. Thirty-seven tools total.

### chart_stability(date, lat?, lon?, uncertainty_minutes?, house_system?, zodiac?)
`uncertainty_minutes` is the half-width of the window, at most 720. Left out,
the window is the one-sigma uncertainty of delta T at the epoch. `lat` and
`lon` go together; without them the angles, houses, and sect are not computed.

Returns `{utc, window, summary, unstable, stable}`. `window` is
`{from_utc, to_utc, half_width_seconds}`. `summary` is `{facts, stable}` plus
`by_kind`, the same two counts per kind (`angle_sign`, `sect`, `sign`,
`house`, `retrograde`, `aspect`). Each entry of `unstable` is
`{kind, subject, value, share, changes}`: `value` is the fact at the stated
time, `share` the fraction of the window in which it holds, and `changes` a
list of `{utc, from, to}`. Each entry of `stable` is `{kind, subject, value}`.

## First and last visibility (roadmap milestone 5, unreleased)
`heliacal` exposes the engine's `heliacal`: the day a planet, a catalog star,
or the Moon is first or last seen from one place. The engine function is
pinned by `heliacal-golden`; `verify_tools` pins the tool to it (each event's
instant, the window, the implied arcus visionis, the round trip through the
arcus method, the crescent test, and the refusals), and four frozen
`golden-mcp` payloads hold the format. Thirty-eight tools total.

### heliacal(target, lat, lon, start_year, start_month?, start_day?, kind?, method?, arcus_visionis?, extinction?, spread?, altitude_m?)
`target` is a planet in snake_case, `moon`, or a catalog star name. The
search starts at 0h UT on the start date and returns the next occurrence of
each event at or after it. Years are astronomical, and a start date before
1583 is read in the Julian calendar.

`kind` is one of `morning_first` (alias `heliacal_rising`), `evening_last`
(alias `heliacal_setting`), `evening_first`, `morning_last`,
`acronychal_rising`, `cosmical_setting`. Left out, the tool returns every
event the target has: two for a star or an outer planet, four for Mercury and
Venus, two for the Moon, and for an outer planet or star under the arcus
method the two opposition events as well.

`method` is `visibility` (default) or `arcus`. The visibility method takes
`extinction` (V-band magnitudes per air mass, default 0.25) and `spread`
(default 0.05), and computes each event at the stated extinction and at that
value less and plus the spread. The arcus method requires `arcus_visionis` in
degrees. The Moon always uses Yallop's crescent test and reports its method
as `crescent`.

Returns `{target, place, searched_from, method, atmosphere?, arcus_visionis?,
events, not_found}`. `events` is in date order. Each event has `kind`,
`method`, `date` (the calendar stamp `date_sky` uses, in UT), `local_date`
(`{year, month, day}` in local mean time), and `conjunction` (the conjunction
or opposition it belongs to). A visibility event adds `earliest`, `latest`,
`window_days`, `margin`, `magnitude`, `altitude`, `azimuth`, `sun_altitude`,
and `arcus_visionis` (the Sun's depression when the body crossed the
horizon that day). An arcus event adds `sun_depression`. A crescent event
adds `earliest`, `latest`, `window_days`, `q`, `zone`, `lag_minutes`, `arcv`,
`arcl`, `daz`, and `width`. `not_found` lists the kinds with no event in the
search span, as for a star that never sets.

The tool refuses an unknown target, an event the target does not have, the
arcus method without its angle, and a start year outside the server's data.

## Physical observation and forensics (unreleased)
`verify_observation`, `chronolocate`, and `geolocate` expose the engine's
observation module (`packages/caelus/src/observe.ts`, golden-pinned to
`python/astroengine/observe.py` across 28 cases and 1,927 field checks). Each
tool lives in `caelus-mcp/core` with no Node dependency, is pinned against the
in-process engine in `verify_tools`, and has frozen `golden-mcp` payloads.
Forty-one tools total.

### verify_observation(date?, lat, lon, elevation_m?, slope_deg?, slope_azimuth_deg?, time_tolerance_min?, place_tolerance_deg?, bortle?, camera_aim_az_deg?, camera_aim_alt_deg?, prev_date?, deadline_date?, observed?)
Verifies physical observations (`shadow_bearing_deg`, `shadow_length_ratio`,
`sun_azimuth_deg`, `sun_altitude_deg`, `twilight`, `sun_visible`,
`moon_visible`, `moon_azimuth_deg`, `moon_altitude_deg`, `moon_illum`,
`moon_waxing`, `moon_bright_limb_deg`, `bodies_visible`, `shadow_sweep`, and
optional `tolerances`) against a claimed UTC timestamp (`date`, defaults to
now) and Earth coordinates. Returns `{verdict, consistency_score, checks,
scene, diagnostics}`.

When `observed` is omitted or empty, returns `verdict: "unconstrained"`,
`consistency_score: null`, empty `checks`, `diagnostics: null`, and the full
ground-truth `scene` (Sun, flat/sloped-ground 3D shadows, optional camera
lighting and glare risk, Moon geometry and bright-limb angle, visible planets,
diurnal transitions and planetary hour, and compact `chronosense` header).
When `observed` is provided and the claim is `inconsistent` or `impossible`,
`diagnostics` searches same-day clock/timezone shifts (`time_shift`), opposite
latitude (`hemisphere_flip`), and seasonal date shifts (`date_shift`).

### chronolocate(lat, lon, start, end, observed, elevation_m?, slope_deg?, slope_azimuth_deg?, bortle?, step_minutes?, max_windows?)
Finds every UTC window within `[start, end]` (range at most 370 days) at a
fixed location where all observations in `observed` hold simultaneously.
Analytically prunes impossible days from solar and lunar declinations and
phase, scans surviving spans with narrow-peak rescue, bisects window edges to
the second, and refines each peak. Returns `{place, start_utc, end_utc,
days_scanned, days_pruned, truncated, windows}` where each window carries
`start_utc`, `end_utc`, `best_utc`, `duration_minutes`, `fit_score`, and
`max_normalized_residual`. Refuses `end <= start`, spans over 370 days, or
empty `observed`.

### geolocate(date, observed, lat_min?, lat_max?, lon_min?, lon_max?, grid_step_deg?, max_candidates?, elevation_m?, slope_deg?, slope_azimuth_deg?, bortle?)
Inverts physical observations at a known UTC timestamp (`date`) to feasible
Earth coordinates or regions. On flat ground with both solar direction
(`sun_azimuth_deg` or `shadow_bearing_deg`) and solar elevation
(`sun_altitude_deg` or `shadow_length_ratio`), solves a closed-form spherical
celestial navigation fix with damped Gauss-Newton refinement and Jacobian
uncertainty (`method: "analytical"`). For all other observable combinations or
sloped terrain, sweeps a global spherical grid with antimeridian-wrapping
connected-component clustering and local refinement (`method: "grid"`).
Returns `{utc, jd_ut, method, subsolar, sublunar, candidates}` where each
candidate reports `lat`, `lon`, `fit_score`, `max_normalized_residual`,
`radius_km`, `lat_range`, `lon_range`, and `region_kind` (`point`, `arc`, or
`band`). Refuses empty `observed` or invalid bounds.

## Chronosense middleware and cursor auditing (FACT-002, unreleased)
`chronosense_tick` and `audit_chronosense_cursor` expose the engine's
chronosense middleware (`packages/caelus/src/chronosense.ts`, golden-pinned to
`python/astroengine/chronosense.py`). Both tools live in `caelus-mcp/core` with
no Node dependency, are pinned against the in-process engine in `verify_tools`,
and have frozen `golden-mcp` payloads. Forty-three tools total.

### chronosense_tick(date?, lat, lon, turn?, prev_date?, deadline_date?, deadline_label?, elevation_m?, genesis_digest?)
Computes a deterministic physical-horizon chronosense envelope for an agent turn
at `(date, lat, lon)` (`date` defaults to now, `turn` defaults to `1`). Returns
`{envelope, header, photoperiodVector, phaseStratumKey}` where `envelope` holds
the 8-character canonical chart digest (`clockId`), full `chartDigest`, explicit
local solar-midnight `nightCrossed`, photoperiod-warped `daySlot` (`1..12`,
`polar_day`, or `polar_night`), separated horizon (`horizonEvent`,
`horizonEtaMin`) and deadline (`deadlineLabel`, `deadlineEtaMin`,
`deadlineState`) countdowns, lunar phase metadata, follow-the-sun
`wavefrontQuadrant`, and compact plain-text `header` (`[CAELUS-CHRONO ...]`,
zero astrological vocabulary). `photoperiodVector` is the 10-D L2-normalized
physical phase descriptor and `phaseStratumKey` is `<horizon>:<season>:lon<0..5>`.

### audit_chronosense_cursor(cursor, envelope?, date?, lat?, lon?, turn?, prev_date?, deadline_date?, deadline_label?, elevation_m?, genesis_digest?, deadline_tolerance_min?, fact_tolerance?)
Audits an agent write-back `cursor` (camelCase or snake_case keys: `clock_id`,
`turn`, `night_crossed_ack`, `deadline_eta_min`, `cited_facts`) against either a
supplied `envelope` object from `chronosense_tick` or a freshly recomputed
envelope from `(date, lat, lon, ...)`. Verifies digest match, turn monotonicity,
explicit midnight crossing acknowledgment, deadline drift within
`deadline_tolerance_min` (default `5`), and optional `cited_facts` provenance
within `fact_tolerance` (default `0.5`). Returns `{ok, driftFlags,
correctivePrompt}`. Refuses calls that omit both `envelope` and `(date, lat, lon)`.

## Aspects within and between charts (unreleased)
Five tools over the engine's aspect sets, sharing one chart entry (natal,
natal + `transit_date`, or synastry through `partner`) and one clause format.
`search_aspects` finds aspects and patterns joined by variables (`?x`) in up to
500 charts. `aspect_pattern_dates` returns the intervals during which a pattern
holds. `similar_charts` and `similar_aspect_dates` rank charts and dates by the
aspects they share, and `aspect_statistics` counts aspects across a collection.
`lat` and `lon` are optional because planetary aspects do not depend on the
location; `asc` and `mc` require them. Date ranges are capped at 3 years when
the transiting Moon or a node can take part and at 30 years otherwise, and a
pattern with too many combinations returns an error. `verify_tools` checks the
results against `findAspects`, `synastryAspects`, `detectPatterns`, and
`query.aspect`, and six frozen `golden-mcp` payloads hold the format.
Forty-eight tools total.
