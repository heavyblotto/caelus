# Synthetic ephemeris: imaginary bodies that move

## What this is

`compileForm` places authored bodies at one static longitude as a snapshot.
A sky that never moves has no transits, no returns, and no seasons.

The synthetic module gives imaginary bodies **motion over time** from authored
parameters. Every derived computation built on `Engine.position` (transits,
returns, retrograde, phases, SkyView) works on them unchanged.

Determinism is non-negotiable: every export is a pure function of `(system, t)`.

## Body modes

| Mode | Parameters | Motion |
|------|------------|--------|
| `placement` | `lonDeg` | Fixed longitude (parity with `compileForm`) |
| `periodic` | `periodDays`, `phaseDeg`, `epoch?` | `lon(t) = phaseDeg + 360·(t − epoch)/periodDays` |
| `kepler` | `a`, `e`, `i`, `node`, `peri`, `M0`, `periodDays`, `epoch?` | Constant Keplerian elements via `KeplerOrbit` |

Angles in the Kepler tier are **degrees**; `a` is in arbitrary length units
(consistent within one system); `e` is in `[0, 1)`.

## Two consumption paths

### 1. World frame (self-contained)

```ts
import { syntheticPositions, syntheticEphemeris } from "caelus";

const sys = {
  id: "twin-moons",
  bodies: [
    { id: "fast", mode: "periodic", periodDays: 20, phaseDeg: 0 },
    { id: "slow", mode: "periodic", periodDays: 80, phaseDeg: 0 },
  ],
  observer: "fast", // optional vantage point
};

syntheticPositions(sys, 5).fast.lonDeg; // 90 (quarter period)

const eph = syntheticEphemeris(sys);
eph.position("slow", t).retrograde; // apparent retrograde from the observer
```

When `observer` is set, positions are geocentric/apparent from that body.
When unset, positions are heliocentric.

Time `t` is in the same day units as each body's `periodDays` and `epoch`
(abstract world frame, not necessarily a Julian Day).

### 2. Engine integration (real sky)

```ts
import { Engine, registerSyntheticSystem, julianDay } from "caelus";
import { embeddedData } from "caelus/data-embedded";

const engine = new Engine(embeddedData);
registerSyntheticSystem(engine, {
  id: "nemesis",
  bodies: [{
    id: "nemesis", mode: "kepler",
    a: 520, e: 0.1, i: 5, node: 0, peri: 0, M0: 0,
    periodDays: 4_300_000, epoch: julianDay(2000, 1, 1),
  }],
  render: { nemesis: { sizeDeg: 0.3, magnitude: -0.5, color: "pale gold" } },
});

engine.position("nemesis", julianDay(2025, 6, 21)).retrograde; // apparent from Earth
returns(engine, "nemesis", natalJd, jdStart, jdEnd); // works unchanged
```

Bodies register through `Engine.registerSource` (heliocentric xyz at TT Julian
Day, same contract as Chiron). Render attrs register through
`Engine.registerRender` and flow into SkyView.

The synthetic `observer` does not apply on the real engine path because that is
Earth's sky. Use `syntheticPositions` for a self-contained fictional world.

## SkyView wiring

Pass synthetic body ids in `bodies` (any string id works). Appearance comes from
`Engine.registerRender` and/or `opts.render`:

```ts
skyView(engine, jd, view, {
  bodies: ["sun", "moon", "nemesis"],
  render: { nemesis: { sizeDeg: 0.4, magnitude: -1.2, color: "pale gold" } },
});
```

Authored `sizeDeg`, `magnitude`, and `color` land on each `SkyBody` and in the
serialized prompt so `skyViewSequence` frames stay visually consistent.

## Sky climate

`skyClimate` answers a different question from `sceneGeometry`. A scene is one
instant; a sky climate is what one site receives over a whole cycle. It is the
input a game needs for anything slower than the frame: which plants suit a
latitude, how long the dark season lasts, how often an eclipse interrupts the
day, how strong the tides are.

```ts
import { Engine, skyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";

// world: a WorldFrame; system: the SyntheticSystem it belongs to
const engine = new Engine(embeddedData).withWorld(world, system);
const climate = skyClimate(engine, 54, 0, { bins: 24, samplesPerDay: 12 });

climate.insolation.mean;        // 1.0 = the Sun at 1 AU on a facing surface
climate.insolation.seasonality; // 0 flat year, 1 a season with no light at all
climate.photoperiod.min;        // shortest lit share of a day in the cycle
climate.eclipse.lossFraction;   // share of the light taken by eclipses
climate.night.fraction;         // share of the cycle that is night
climate.tide.totalMean;         // tide raised, the Moon's on Earth = 1
```

The span defaults to one orbit of the observer's world and is cut into `bins`.
Each bin is sampled over whole solar days, so a bin's figures are daily means
and not the value at one hour. `sky_climate` in `python/astroengine/climate.py`
is the reference; the TypeScript port replays 13 golden cases against it.

What the record leaves out:

- No atmosphere beyond the world frame's own refraction: no clouds,
  absorption, or scattering. Flux is geometric.
- Eclipses of a sun by a moon are counted. A sun passing behind another sun
  is not.
- `tide.totalMean` adds every body's tide as if all were aligned, so it is an
  upper bound.
- A cycle longer than one bin and shorter than the span can alias. Lower
  `bins` until a bin is longer than the cycle.
- It is a summary of forcing. Caelus does not model weather, ecology, or
  biomes; `/games` shows one way a game can consume the record.

## Validation

`validateSyntheticSystem(sys)` reports duplicate ids, bad periods, invalid
eccentricity, and dangling observers, following the same `impossible` / `problems`
honesty pattern as `compileForm`. `syntheticEphemeris` carries the diagnosis
on every result.

## MCP

Three tools on `caelus-mcp`:

- `synthetic_validate`: check a system JSON
- `synthetic_positions`: world-frame positions at `t_days` or a UT `date`
- `synthetic_sky_view`: register on an ephemeral engine and run Sky View

See [MCP setup](/docs/mcp) for client wiring.
