# caelus-mcp

MCP server for [Caelus](https://github.com/heavyblotto/caelus) astrology
computation: forty-eight chart tools over stdio. Computation only: positions, houses,
aspects with orbs, event search, electional, returns, progressions, composite,
dignities, Hermetic lots, the Hellenistic time-lords (profections, firdaria,
zodiacal releasing), primary directions, the Vedic layer (nakshatras,
dashas, vargas, yogas), sky-view image-prompt frames (project the visible sky to
image pixels with positions, magnitudes, Moon phase, twilight, and the Milky
Way), physical observation verification, chronolocation, geolocation,
chronosense agent middleware and cursor auditing, and a
`chart_facts` interpretation projection (ranked, citable fact atoms plus an LLM
brief), leaving interpretation to the model. It needs
no API keys, ephemeris files, or network calls; the engine data ships inside
the package.

## Setup

Claude Code / Claude Desktop, one line:

```bash
claude mcp add caelus -- npx caelus-mcp
```

Or any MCP client that speaks stdio:

```json
{
  "mcpServers": {
    "caelus": { "command": "npx", "args": ["caelus-mcp"] }
  }
}
```

- **Claude Desktop** — `claude_desktop_config.json`
- **Cursor** — `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global)
- **Anything else** — spawn `npx caelus-mcp` and speak JSON-RPC over stdio

A hosted Streamable HTTP endpoint is also live at
`https://www.ephemengine.com/api/mcp` for clients that prefer a remote server.

## Tools

| tool | what it answers |
|------|-----------------|
| `natal_chart` | A person's birth chart: 13 bodies with sign, house, retrograde, speed; ASC/MC; cusps; aspects |
| `current_sky` | The sky at a moment and place (defaults to now), not tied to a person |
| `transits` | Transiting planets vs a natal chart: aspects within orb, applying/separating, natal house per body |
| `synastry` | Two charts compared: inter-chart aspects, house overlays both ways |
| `search_aspects` | Aspects and multi-aspect patterns in natal, natal + transit, or synastry charts, one or many |
| `aspect_pattern_dates` | When an aspect pattern holds, in the sky or between transits and a natal chart |
| `similar_charts` | A collection ranked by how closely its aspects match a target chart's |
| `similar_aspect_dates` | Dates whose aspects are most like a reference date's |
| `aspect_statistics` | How often aspects occur across a collection, and which occur together |
| `find_aspect_dates` | Exact dates a transiting body aspects a longitude or another body, retrograde re-hits included |
| `rectification_grid` | ASC/MC sweep across a window of hours for birth-time rectification |
| `sky_events` | Rise/set/meridian transits, lunar phases, stations, zodiac crossings in a date range (≤370 days) |
| `sky_view` | Frame the visible sky from a place and moment: per-body pixel positions, apparent sizes, magnitudes, Moon phase orientation, twilight, limiting magnitude, deep star field, Milky Way, overlays (ecliptic/signs/houses/constellations), and a ready-to-use image prompt |
| `sky_view_sequence` | An animation timeline of Sky View frames: the celestial pole, sidereal rotation per frame, and a per-frame summary (twilight, Sun/Moon, Milky Way) |
| `synthetic_validate` | Check an authored synthetic system for duplicate ids, bad periods, invalid eccentricity, or a dangling observer |
| `synthetic_positions` | Positions, speed, and retrograde for every body in a synthetic system at one instant (world frame) |
| `synthetic_sky_view` | Sky View with real and synthetic bodies; authored size, magnitude, and colour flow into the pixel spec |
| `planetary_hours` | The planetary hour in effect at a moment and place: ruler, day/night, hour number, start/end, day ruler, and the 24-hour ruler sequence |
| `void_of_course` | Whether the Moon is void-of-course at a moment: its sign, sign-exit time, and next perfecting aspect to Sun–Saturn |
| `returns` | Solar/lunar return instants in a window plus the first return chart, cast at the return location (defaults to the birthplace) |
| `progressions` | Secondary progressions (day-for-a-year) and solar-arc directions to a target date: per body the secondary and directed longitude, plus the solar arc |
| `composite` | Two relationship charts for a pair: the midpoint composite (bodies and angles) and the Davison chart |
| `dignities` | Essential dignity (domicile/exaltation/detriment/fall) and sect for the seven traditional planets at a moment and place |
| `lots` | The seven Hermetic lots (Arabic parts) — Fortune, Spirit, Eros, Necessity, Courage, Victory, Nemesis — cast from the Ascendant, sect-aware |
| `profections` | Annual and monthly profections to a target date: age, the profected signs and their whole-sign houses, and the lord of the year |
| `firdaria` | The firdaria planetary time-lord periods: the full 75-year timeline (nine periods, seven sub-periods each) and the lords active at a target date |
| `releasing` | Zodiacal releasing (aphesis) from the Lot of Spirit or Fortune: the L1–L4 period timeline and the lords active at a target date, with loosing of the bond |
| `directions` | Primary directions of the seven traditional planets to the four angles (MC/IC/Asc/Desc), and optionally between the planets (mundane), by the Naibod or Ptolemy time key, sorted by age |
| `nakshatras` | The nakshatra (lunar mansion), pada, and ruling planet of each classical planet and the Ascendant on the sidereal zodiac (Lahiri by default) |
| `dasha` | Vedic dasha periods from the Moon's nakshatra — Vimshottari (120y), Yogini (36y), or Ashtottari (108y): the maha → antar timeline and the lords active at a target date |
| `vargas` | Parashari divisional charts (D1 rasi, D2, D3, D9 navamsa, D10, D12, D30): the divisional sign of each planet and the Ascendant |
| `yogas` | Vedic yogas on the rasi chart: Pancha Mahapurusha, Gajakesari, Budha-Aditya, Chandra-Mangala, Kemadruma, plus raja/dhana yogas and yogakarakas |
| `verify_observation` | Verify physical observations (shadows, Sun/Moon position, twilight, lunar bright-limb tilt, visible planets, or shadow sweep) against a claimed timestamp and location with counterfactual diagnostics, or omit `observed` for ground-truth scene geometry and chronosense |
| `chronolocate` | Find every UTC window at a location within a date range (up to 370 days) where a set of physical observations held simultaneously |
| `geolocate` | Invert physical observations at a known UTC timestamp to Earth coordinates via analytical celestial navigation or a global antimeridian-wrapping spherical grid |
| `chronosense_tick` | Compute a physical-horizon chronosense envelope, compact `[CAELUS-CHRONO ...]` header, 10-D `photoperiodVector`, and `phaseStratumKey` for an agent turn |
| `audit_chronosense_cursor` | Deterministically audit an agent write-back cursor (`clock_id`, `turn`, `night_crossed_ack`, `deadline_eta_min`, `cited_facts`) against the authoritative envelope |

`natal_chart` and `current_sky` also tag each body with its solar phase
(cazimi/combust/under-the-beams) and each aspect with applying/separating.

Bodies (core chart): sun through pluto, chiron, mean and true node. Optional
bodies (mean/true Lilith, asteroids, Uranians) follow engine data on the Node
loader path. House systems: twelve total — placidus (default), whole_sign,
equal, porphyry, koch, regiomontanus, campanus, alcabitius, morinus,
meridian, polich_page, vehlow. Placidus and Koch fall back to whole_sign
above the polar circles and say so in the payload. `zodiac` supports tropical
(default) and seven sidereal ayanamsas on chart tools.

## Output

Token-frugal JSON: terse keys, positions to 0.01°, a full natal chart is
~3 KB. Each aspect is a structured object the client can use directly:

```json
{ "a": "moon", "b": "venus", "aspect": "trine", "orb": 2.09, "phase": "separating" }
```

A `natal_chart` or `current_sky` response feeds
[caelus-wheel](https://www.npmjs.com/package/caelus-wheel)'s `<ChartWheel>`
directly — no adapter:

```tsx
const payload = JSON.parse(result.content[0].text);
<ChartWheel chart={payload} size={520} />
```

## Dates are UT

Tools take ISO 8601 UTC date-times. Convert local birth times first — the
tool descriptions instruct the model to do this, and
[caelus-birth](https://www.npmjs.com/package/caelus-birth) does it correctly
in code (historical tzdb rules, DST edge cases flagged). Longitude is
east-positive everywhere; the Americas are negative.

## Accuracy

Checked against Swiss Ephemeris across 1850–2150: Sun–Saturn ≤1″,
Uranus ≤1.9″, Neptune ≤4.6″, Moon ≤2.5″, Pluto ≤3.4″ (Chebyshev
pack), Chiron ≤1″, mean node ≤1″, true node ≤1′ vs SE's built-in
ephemeris, asteroids ≤1″ (Horizons fits), Uranians ≤2.3″. Tables:
[ephemengine.com/validation](https://ephemengine.com/validation).

## Hosting without Node

`caelus-mcp/core` exports the same `buildServer()` with no Node dependency: it
imports no `node:*` module and reads no `process` global, so it runs in an edge
function or a Cloudflare Worker with no Node compatibility flag. The host
passes an engine and whatever it would otherwise read from disk.

```ts
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { buildServer } from "caelus-mcp/core";
import accuracy from "caelus/accuracy.json";

const server = buildServer(new Engine(embeddedData), {
  version: "0.26.0",
  accuracy: { swiss: accuracy, jpl: null },
});
```

The options are `version`, `accuracy` (the tables behind `caelus://accuracy`),
`gazetteer` (city rows that resolve named places in `chart_facts`), and
`embedOrigin` (where the chart widget bundle is served). The default export,
`caelus-mcp`, is the Node entry: it wraps the same core, fills those options
from the package's files, and builds its engine from the full data packs.

## The caelus packages

- [caelus](https://www.npmjs.com/package/caelus) — the engine
- [caelus-birth](https://www.npmjs.com/package/caelus-birth) — local birth time + place → UT
- [caelus-wheel](https://www.npmjs.com/package/caelus-wheel) — React SVG chart wheel
- caelus-mcp — this package

Spec and design notes:
[MCP_SPEC.md](https://github.com/heavyblotto/caelus/blob/main/MCP_SPEC.md).
