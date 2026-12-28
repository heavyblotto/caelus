/**
 * Drawings for the guides and for the panels that open Features. Each one is
 * computed here from the same calls the guide shows, once, when the page is
 * built, so a drawing and its listing cannot drift apart. `bare` gives the
 * lines alone, for a small panel.
 */
import {
  allOf, calendarDate, dateSky, deltaT, deltaTSigma, ephemeris, inSign, julianDay, notRetrograde,
  riseSet, sceneGeometry, solarEclipseLimits, solarEclipseLocal, solarEclipses, visibility, when,
  type BodyId,
} from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { WORLD_DEMO_PRESETS, buildWorldEngine } from "../../lib/astrobotany-worlds";
import { sampleChart, sampleEngine as engine } from "../../lib/sample-chart";
import { Figure } from "../Caption";
import Plot, { Rules, path, type PlotMark } from "./Plot";

type XY = [number, number];

/** Compute on first use and keep: several pages share a drawing. */
function once<T>(make: () => T): () => T {
  let value: { v: T } | undefined;
  return () => (value ??= { v: make() }).v;
}

const span = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

// ---------------------------------------------------------------- Charts

/** The sample chart as rings, cusps, aspect lines, and body marks, with no text. */
export function WheelDrawing() {
  const { asc } = sampleChart.angles;
  const at = (lon: number, r: number): XY => {
    const a = ((180 + lon - asc) * Math.PI) / 180;
    return [150 + r * Math.cos(a), 100 - r * Math.sin(a)];
  };
  const line = (lon: number, r0: number, r1: number) => {
    const [x0, y0] = at(lon, r0);
    const [x1, y1] = at(lon, r1);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const bodies = Object.entries(sampleChart.bodies).filter(([id, b]) => b && id !== "mean_node");
  return (
    <svg className="wheel-drawing" viewBox="0 0 300 200" aria-hidden="true">
      <g fill="none" stroke="var(--line2)">
        {[92, 78, 48].map((r) => (
          <circle key={r} cx="150" cy="100" r={r} />
        ))}
        <path d={span(12).slice(1).map((f) => line(f * 360, 78, 92)).join("")} />
        <path d={sampleChart.cusps.map((c) => line(c, 48, 78)).join("")} stroke="var(--line)" />
      </g>
      <path d={line(asc, 48, 92) + line(sampleChart.angles.mc, 48, 92)} stroke="var(--warm)" strokeWidth="1.5" />
      <g strokeWidth="1">
        {sampleChart.aspects.map((a) => {
          const p = sampleChart.bodies[a.a as BodyId];
          const q = sampleChart.bodies[a.b as BodyId];
          if (!p || !q) return null;
          const [x0, y0] = at(p.lon, 48);
          const [x1, y1] = at(q.lon, 48);
          const hard = a.aspect === "square" || a.aspect === "opposition";
          return (
            <line key={`${a.a}-${a.b}-${a.aspect}`} x1={x0.toFixed(1)} y1={y0.toFixed(1)} x2={x1.toFixed(1)} y2={y1.toFixed(1)}
              stroke={hard ? "var(--ink-plum)" : "var(--accent)"} />
          );
        })}
      </g>
      {bodies.map(([id, b]) => {
        const [x, y] = at(b!.lon, 63);
        return <circle key={id} cx={x.toFixed(1)} cy={y.toFixed(1)} r="4" fill="var(--accent)" />;
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- Events

const eclipse2026 = once(() => solarEclipses(engine, julianDay(2026, 8, 1), julianDay(2026, 9, 1))[0]);

const MADRID = { lat: 40.42, lonEast: -3.7 };

/** The Sun and Moon as Madrid sees them at five instants of the August 2026 eclipse. */
export function EclipseDiscs() {
  const e = eclipse2026();
  const local = solarEclipseLocal(engine, e.tMax, MADRID.lat, MADRID.lonEast)!;
  const mid = local.maxTime!;
  const see = { topocentric: true, observer: { lat: MADRID.lat, lonEast: MADRID.lonEast } };
  const discs = [-0.78, -0.4, 0, 0.4, 0.78].map((f) => {
    const jd = mid + f * (f < 0 ? mid - local.c1! : local.c4! - mid);
    const sun = engine.position("sun", jd, see);
    const moon = engine.position("moon", jd, see);
    const sunR = 959.63 / 3600 / sun.dist!;
    // The Moon's angular radius follows from its distance: 1737.4 km, 1 AU = 149,597,870.7 km.
    const moonR = ((Math.asin(1737.4 / (moon.dist! * 149597870.7)) * 180) / Math.PI);
    return {
      f,
      dx: ((moon.lon - sun.lon) * Math.cos((sun.lat * Math.PI) / 180)) / sunR,
      dy: (moon.lat - sun.lat) / sunR,
      r: moonR / sunR,
    };
  });
  return (
    <svg className="wheel-drawing" viewBox="0 0 300 200" aria-hidden="true">
      {discs.map((d, i) => {
        const cx = 34 + i * 58;
        const R = 25;
        return (
          <g key={d.f}>
            <clipPath id={`disc-${i}`}>
              <circle cx={cx} cy="100" r={R} />
            </clipPath>
            <circle cx={cx} cy="100" r={R} fill="var(--ink-ochre)" />
            <circle cx={(cx - d.dx * R).toFixed(2)} cy={(100 - d.dy * R).toFixed(2)} r={(d.r * R).toFixed(2)}
              fill="var(--text)" clipPath={`url(#disc-${i})`} />
          </g>
        );
      })}
    </svg>
  );
}

const track = once(() => {
  const e = eclipse2026();
  const rows = span(160).flatMap((f) => {
    const p = solarEclipseLimits(engine, e.begin + (e.end - e.begin) * f);
    return p ? [p] : [];
  });
  return { rows, max: solarEclipseLimits(engine, e.tMax)! };
});

const LON: XY = [-60, 20];
const LAT: XY = [82, 34];
const mapX = (lon: number) => (lon - LON[0]) / (LON[1] - LON[0]);
const mapY = (lat: number) => (LAT[0] - lat) / (LAT[0] - LAT[1]);

export function EclipseTrackFigure() {
  const { rows, max } = track();
  const near = rows.filter((r) => r.center.lat < LAT[0] - 0.5 && r.center.lonEast > LON[0] && r.center.lonEast < LON[1]);
  const pt = (p: { lat: number; lonEast: number } | null): XY[] => (p ? [[mapX(p.lonEast), mapY(p.lat)]] : []);
  // Where the path turns, its "north" edge changes hands. Sort each pair by the
  // side it lies on, facing along the path.
  const edges = near.map((r, i) => {
    const [a, b] = [near[Math.max(0, i - 1)].center, near[Math.min(near.length - 1, i + 1)].center];
    const [ax, ay, bx, by] = [mapX(a.lonEast), mapY(a.lat), mapX(b.lonEast), mapY(b.lat)];
    const pair = [...pt(r.north), ...pt(r.south)];
    const side = (p: XY) => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
    return pair.sort((p, q) => side(p) - side(q));
  });
  const north = edges.flatMap((e) => (e.length === 2 ? [e[0]] : []));
  const south = edges.flatMap((e) => (e.length === 2 ? [e[1]] : []));
  const places: Array<[string, number, number, PlotMark["side"]]> = [
    ["Reykjavík", 64.15, -21.94, "right"],
    ["A Coruña", 43.37, -8.4, "left"],
    ["Madrid", 40.42, -3.7, "below"],
  ];
  const width = Math.round(max.widthKm ?? 0);
  return (
    <Figure
      first
      caption={
        <>
          The path of totality on 12 August 2026, {width} km wide at greatest eclipse, from{" "}
          <code>solarEclipseLimits</code>. A total eclipse is seen only between the two edges.
        </>
      }
    >
      <Plot
        ratio="16 / 9"
        label="Latitude and longitude plot of the 12 August 2026 total solar eclipse. The path runs south from Greenland, past western Iceland, and across northern Spain. Madrid is just outside it."
        x={[-60, -40, -20, 0, 20].map((v) => ({ at: mapX(v), text: v === 0 ? "0°" : `${Math.abs(v)}°${v < 0 ? "W" : "E"}` }))}
        y={[40, 50, 60, 70, 80].map((v) => ({ at: mapY(v), text: `${v}°N` }))}
        marks={[
          { x: mapX(max.center.lonEast), y: mapY(max.center.lat), text: "Greatest eclipse", side: "left", tone: "accent" },
          ...places.map(([text, lat, lon, side]) => ({ x: mapX(lon), y: mapY(lat), text, side })),
        ]}
      >
        <Rules xs={[-40, -20, 0].map(mapX)} ys={[40, 50, 60, 70, 80].map(mapY)} />
        <path className="plot__area-accent" d={`${path([...north, ...south.reverse()])}Z`} />
        <path className="plot__line" d={path(near.flatMap((r) => pt(r.center)))} />
      </Plot>
    </Figure>
  );
}

// ---------------------------------------------------------------- First and last visibility

const MEMPHIS = { lat: 29.85, lonEast: 31.25 };
const FIRST_DAY = 13;
const DAYS = 13;

/** Best margin each morning, for a clear, a typical, and a hazy sky. */
const siriusMargins = once(() => {
  const start = julianDay(139, 7, FIRST_DAY, 0, 0, 0, "julian");
  return [0.2, 0.25, 0.3].map((extinction) =>
    Array.from({ length: DAYS }, (_, d) => {
      let best = -Infinity;
      for (let m = 0; m <= 150; m += 2) {
        const v = visibility(engine, "Sirius", start + d + (60 + m) / 1440, MEMPHIS.lat, MEMPHIS.lonEast, { extinction });
        if (v.margin !== null && v.margin > best) best = v.margin;
      }
      return best;
    }),
  );
});

export function SiriusFigure() {
  const [clear, typical, hazy] = siriusMargins();
  const top = 3.5;
  const bottom = -4.5;
  const Y = (m: number) => (top - m) / (top - bottom);
  const X = (day: number) => (day - FIRST_DAY) / (DAYS - 1);
  const line = (row: number[]) => path(row.map((m, i): XY => [X(FIRST_DAY + i), Y(m)]));
  const first = FIRST_DAY + typical.findIndex((m) => m > 0);
  return (
    <Figure
      first
      caption={
        <>
          How far Sirius stood above the limit of the naked eye at its best moment each morning at Memphis in July 139,
          from <code>visibility</code>. The bold line is a typical sky; the thin lines are a clearer and a hazier one.
        </>
      }
    >
      <Plot
        ratio="16 / 9"
        label={`Three rising lines for a clear, a typical, and a hazy sky. In a typical sky Sirius first becomes visible on ${first} July; the clear line crosses a day earlier and the hazy line a day later.`}
        x={[13, 15, 17, 19, 21, 23, 25].map((d) => ({ at: X(d), text: `${d} July`, wide: d % 4 !== 1 }))}
        y={[-4, -2, 0, 2].map((m) => ({ at: Y(m), text: m > 0 ? `+${m} mag` : m === 0 ? "limit" : `${String(m).replace("-", "−")} mag` }))}
        marks={[
          { x: X(first), y: Y(typical[first - FIRST_DAY]), tone: "accent" },
          { x: X(first) + 0.03, y: Y(-1.5), text: `First seen ${first} July`, dot: false, tone: "accent" },
          { x: 0.02, y: Y(0) - 0.07, text: "visible", dot: false },
          { x: 0.02, y: Y(0) + 0.07, text: "hidden", dot: false },
        ]}
      >
        <Rules ys={[-4, -2, 2].map(Y)} />
        <path className="plot__axis" d={`M0 ${Y(0) * 1000}H1000`} />
        <path className="plot__line plot__line--thin" d={line(clear) + line(hazy)} />
        <path className="plot__line" d={line(typical)} />
      </Plot>
    </Figure>
  );
}

// ---------------------------------------------------------------- Finding times

const YEAR: XY = [julianDay(2026, 1, 1), julianDay(2027, 1, 1)];

const conditions = once(() => {
  const terms = [
    inSign("sun", "Taurus"),
    inSign("moon", "Cancer"),
    notRetrograde("mercury"),
  ];
  return [...terms, allOf(...terms)].map((p) => when(engine, p, YEAR[0], YEAR[1]));
});

/** Three conditions through 2026, and below them the moments when all three hold. */
export function ConditionBars() {
  const f = (jd: number) => ((jd - YEAR[0]) / (YEAR[1] - YEAR[0])) * 260 + 20;
  return (
    <svg className="wheel-drawing" viewBox="0 0 300 200" aria-hidden="true">
      {conditions().map((spans, i) => {
        const last = i === 3;
        const y = 30 + i * 38;
        return (
          <g key={i}>
            <line x1="20" x2="280" y1={y + 22} y2={y + 22} stroke={last ? "var(--line2)" : "var(--line)"} />
            {spans.map(([a, b]) => (
              <rect key={a} x={f(a).toFixed(1)} y={y} width={Math.max(3, f(b) - f(a)).toFixed(1)} height="18"
                fill={last ? "var(--accent)" : "var(--line2)"} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

const SEARCH: XY = [julianDay(-800, 1, 1, 0, 0, 0, "julian"), julianDay(0, 1, 1, 0, 0, 0, "julian")];

const horoscope = once(() =>
  dateSky(
    engine,
    [
      { body: "jupiter", sign: "Pisces" },
      { body: "venus", sign: "Taurus" },
      { body: "saturn", sign: "Cancer" },
      { body: "mars", sign: "Gemini" },
    ],
    SEARCH[0],
    SEARCH[1],
    { keepStages: true },
  ),
);

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function SkyDatingFigure() {
  const { funnel, windows } = horoscope();
  const at = (jd: number) => (jd - SEARCH[0]) / (SEARCH[1] - SEARCH[0]);
  const years = windows.map((w) => 1 - calendarDate(w.start, "julian").year);
  return (
    <Figure
      first
      caption={
        <>
          Four recorded placements searched from 801 to 1 BCE with <code>dateSky</code>. Each row keeps only the
          dates that also satisfy the rows above it. The {windows.length} left are in{" "}
          {years.slice(0, -1).join(", ")}, and {years.at(-1)} BCE.
        </>
      }
    >
      <ol className="funnel">
        {funnel.map((stage, i) => (
          <li key={stage.label}>
            <span className="funnel__name">
              {i > 0 ? "and " : ""}
              {sentence(stage.label)}
            </span>
            <span className="funnel__count">
              {stage.windows} windows, {Math.round(stage.days).toLocaleString("en-US")} days
            </span>
            <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
              <path className="plot__rule" d="M0 100H1000" />
              <path
                className={i === funnel.length - 1 ? "funnel__span funnel__span--last" : "funnel__span"}
                d={(stage.spans ?? []).map(([a, b]) => `M${((at(a) + at(b)) * 500).toFixed(1)} 0V100`).join("")}
              />
            </svg>
          </li>
        ))}
      </ol>
      <div className="funnel__years">
        {windows.map((w, i) => (
          <span key={w.start} style={{ left: `${(at(w.start) * 100).toFixed(1)}%` }}>
            {years[i]}
            <span className="plot__wide"> BCE</span>
          </span>
        ))}
      </div>
    </Figure>
  );
}

// ---------------------------------------------------------------- Rise, set, and sky events

const LONDON = { lat: 51.5, lonEast: -0.13 };
const hhmm = (jd: number) => new Date((jd - 2440587.5) * 86400000 + 30000).toISOString().slice(11, 16);

export function LondonDayFigure() {
  const day = julianDay(2025, 6, 21);
  const top = 70;
  const bottom = -45;
  const Y = (alt: number) => (top - alt) / (top - bottom);
  const samples = span(144).map((f) => {
    const g = sceneGeometry(engine, day + f, LONDON.lat, LONDON.lonEast);
    return { f, sun: g.sun.altitudeApparentDeg, moon: g.moon.altitudeApparentDeg };
  });
  const event = (body: BodyId, kind: "rise" | "set" | "mtransit") =>
    riseSet(engine, body, day, LONDON.lat, LONDON.lonEast, kind)!;
  const noon = event("sun", "mtransit");
  const noonAlt = sceneGeometry(engine, noon, LONDON.lat, LONDON.lonEast).sun.altitudeApparentDeg;
  const [rise, set, moonrise] = [event("sun", "rise"), event("sun", "set"), event("moon", "rise")];
  return (
    <Figure
      first
      caption={
        <>
          The height of the Sun and the Moon over London on 21 June 2025, in degrees above the horizon, with the
          events <code>riseSet</code> returns.
        </>
      }
    >
      <Plot
        ratio="16 / 9"
        label={`Altitude curves over one day. The Moon rises at ${hhmm(moonrise)} UT, the Sun rises at ${hhmm(rise)}, stands highest at ${hhmm(noon)}, and sets at ${hhmm(set)}.`}
        x={[0, 6, 12, 18, 24].map((h) => ({ at: h / 24, text: `${String(h).padStart(2, "0")}:00` }))}
        y={[-30, 0, 30, 60].map((a) => ({ at: Y(a), text: `${String(a).replace("-", "−")}°` }))}
        marks={[
          { x: rise - day, y: Y(0), text: `Rises ${hhmm(rise)}`, side: "right", tone: "accent" },
          { x: noon - day, y: Y(noonAlt), text: `Highest ${hhmm(noon)}`, side: "above", tone: "accent" },
          { x: set - day, y: Y(0), text: `Sets ${hhmm(set)}`, side: "left", tone: "accent" },
          { x: 0.33, y: Y(samples[48].moon), text: "Moon", side: "below", dot: false },
          { x: 0.62, y: Y(samples[89].sun) - 0.02, text: "Sun", side: "right", dot: false, tone: "accent" },
        ]}
      >
        <Rules ys={[-30, 30, 60].map(Y)} />
        <path className="plot__axis" d={`M0 ${(Y(0) * 1000).toFixed(1)}H1000`} />
        <path className="plot__line plot__line--moss" d={path(samples.map((s): XY => [s.f, Y(s.moon)]))} />
        <path className="plot__line" d={path(samples.map((s): XY => [s.f, Y(s.sun)]))} />
      </Plot>
    </Figure>
  );
}

// ---------------------------------------------------------------- Deep time

export function DeltaTFigure() {
  const from = -3000;
  const to = 2000;
  const X = (y: number) => (y - from) / (to - from);
  const hours = 24;
  const Y = (s: number) => 1 - s / 3600 / hours;
  const rows = span(200).map((f) => {
    const year = from + (to - from) * f;
    const y = Math.floor(year);
    const jd = julianDay(y, 1, 1, 0, 0, 0, y < 1583 ? "julian" : "gregorian");
    return { x: f, dt: deltaT(jd), sigma: deltaTSigma(year) };
  });
  const at = (year: number) => deltaT(julianDay(year, 1, 1, 0, 0, 0, "julian"));
  const oldest = rows[0];
  const h = (s: number) => (s / 3600).toFixed(1);
  return (
    <Figure
      first
      caption={
        <>
          How far a clock set by the turning Earth differs from uniform time, from <code>deltaT</code>. The shaded
          band is the one-sigma uncertainty from <code>deltaTSigma</code>. Eclipse records reach back to 720 BCE.
        </>
      }
    >
      <Plot
        ratio="16 / 9"
        label={`Curve of delta T falling from ${h(oldest.dt)} hours at 3001 BCE, uncertain by ${h(oldest.sigma)} hour, to about a minute at 2000 CE.`}
        x={[-2999, -1999, -999, 1, 1000, 2000].map((y) => ({
          at: X(y), text: y <= 0 ? `${1 - y} BCE` : `${y} CE`, wide: y === -1999 || y === 1 || y === 1000,
        }))}
        y={[0, 6, 12, 18, 24].map((v) => ({ at: 1 - v / hours, text: v === 0 ? "0" : `${v} h` }))}
        marks={[
          { x: X(-719), y: Y(at(-719)), text: "Records begin", side: "right" },
        ]}
      >
        <Rules ys={[0.25, 0.5, 0.75]} />
        <path className="plot__area-accent"
          d={`${path([...rows.map((r): XY => [r.x, Y(r.dt + r.sigma)]), ...[...rows].reverse().map((r): XY => [r.x, Y(r.dt - r.sigma)])])}Z`} />
        <path className="plot__line" d={path(rows.map((r): XY => [r.x, Y(r.dt)]))} />
      </Plot>
    </Figure>
  );
}

// ---------------------------------------------------------------- Observation

/** The shadow of an upright stick in Madrid at each hour of 21 June 2026, seen from above. */
export function ShadowFan() {
  const day = julianDay(2026, 6, 21);
  const hours = Array.from({ length: 9 }, (_, i) => day + (8 + i) / 24);
  const tips = hours.flatMap((jd) => {
    const { shadow } = sceneGeometry(engine, jd, MADRID.lat, MADRID.lonEast);
    if (shadow.lengthRatio === null || shadow.bearingDeg === null) return [];
    const a = (shadow.bearingDeg * Math.PI) / 180;
    return [[150 + Math.sin(a) * shadow.lengthRatio * 96, 140 - Math.cos(a) * shadow.lengthRatio * 96] as XY];
  });
  const noon = tips.reduce((a, b) => (Math.hypot(a[0] - 150, a[1] - 140) < Math.hypot(b[0] - 150, b[1] - 140) ? a : b));
  return (
    <svg className="wheel-drawing" viewBox="0 0 300 200" aria-hidden="true">
      <clipPath id="fan-frame"><rect x="14" y="14" width="272" height="172" /></clipPath>
      <g clipPath="url(#fan-frame)">
        <path fill="none" stroke="var(--line2)" d={`M${tips.map((t) => t.map((v) => v.toFixed(1)).join(" ")).join("L")}`} />
        {tips.map((t, i) => (
          <line key={i} x1="150" y1="140" x2={t[0].toFixed(1)} y2={t[1].toFixed(1)} strokeLinecap="round"
            stroke={t === noon ? "var(--accent)" : "var(--line2)"} strokeWidth={t === noon ? 5 : 3} />
        ))}
      </g>
      <circle cx="150" cy="140" r="6" fill="var(--text)" />
    </svg>
  );
}

// ---------------------------------------------------------------- Worlds

/** The drawing opens near midnight, in local days after the preset starts. */
const MIDNIGHT = 0.58;

const twinSuns = once(() => {
  const preset = WORLD_DEMO_PRESETS.find((p) => p.id === "ice-moon-binary")!;
  const world = buildWorldEngine(embeddedData, preset);
  const days = 1;
  return span(160).map((f) => {
    const g = sceneGeometry(world, preset.startJd + (MIDNIGHT + f * days) * preset.dayDays, preset.lat, preset.lon);
    return { f, gold: g.suns[0].altitudeApparentDeg, goldAz: g.suns[0].azimuthDeg, amber: g.suns[1].altitudeApparentDeg, amberAz: g.suns[1].azimuthDeg };
  });
});

function TwinSunsPlot() {
  const top = 100;
  const bottom = -60;
  const Y = (alt: number) => (top - alt) / (top - bottom);
  const rows = twinSuns();
  const late = [...rows].reverse().find((r) => r.gold > 40)!;
  const lead = rows.find((r) => r.amber > 40)!;
  return (
    <Plot
      ratio="16 / 9"
      label="Two altitude curves over one local day. The suns rise and set minutes apart, one slightly ahead of the other, and both are below the horizon at night."
      x={[{ at: 0, text: "Midnight" }, { at: 0.5, text: "Midday" }, { at: 1, text: "Midnight" }]}
      y={[-45, 0, 45].map((a) => ({ at: Y(a), text: `${String(a).replace("-", "−")}°` }))}
      marks={[
        { x: late.f, y: Y(late.gold), text: "Gold sun", side: "right", dot: false, tone: "ochre" },
        { x: lead.f, y: Y(lead.amber), text: "Red sun", side: "left", dot: false, tone: "warm" },
      ]}
    >
      <Rules ys={[-45, 45].map(Y)} />
      <rect className="plot__night" x="0" y={(Y(0) * 1000).toFixed(1)} width="1000" height={((1 - Y(0)) * 1000).toFixed(1)} />
      <path className="plot__axis" d={`M0 ${(Y(0) * 1000).toFixed(1)}H1000`} />
      <path className="plot__line plot__line--warm" d={path(rows.map((r): XY => [r.f, Y(r.amber)]))} />
      <path className="plot__line plot__line--ochre" d={path(rows.map((r): XY => [r.f, Y(r.gold)]))} />
    </Plot>
  );
}

/** The pair at eight moments of one day, as they cross the sky from east to west. */
export function TwinSunsDrawing() {
  const up = twinSuns().filter((r) => r.gold > 2 && r.amber > 2);
  const moments = span(7).map((f) => up[Math.round(f * (up.length - 1))]);
  const x = (azimuth: number) => 24 + ((azimuth - 60) / 240) * 252;
  const y = (altitude: number) => 168 - altitude * 1.6;
  return (
    <svg className="wheel-drawing" viewBox="0 0 300 200" aria-hidden="true">
      <rect className="plot__night" x="0" y="168" width="300" height="32" />
      <line x1="0" x2="300" y1="168" y2="168" stroke="var(--line2)" />
      {moments.map((m) => (
        <g key={m.f}>
          <circle cx={x(m.goldAz).toFixed(1)} cy={y(m.gold).toFixed(1)} r="9" fill="var(--ink-ochre)" />
          <circle cx={x(m.amberAz).toFixed(1)} cy={y(m.amber).toFixed(1)} r="6" fill="var(--warm)" />
        </g>
      ))}
    </svg>
  );
}

export function TwinSunsFigure() {
  return (
    <Figure
      first
      caption={
        <>
          The height of two suns over an invented ice moon for one of its days, in degrees above the horizon, from{" "}
          <code>sceneGeometry</code> on a custom world.
        </>
      }
    >
      <TwinSunsPlot />
    </Figure>
  );
}

// ---------------------------------------------------------------- Output

const GRAPH_BODIES: BodyId[] = ["sun", "mars", "jupiter", "saturn"];

/** Two years of longitudes as a graphic ephemeris. */
export function EphemerisDrawing() {
  const series = ephemeris(engine, GRAPH_BODIES, {
    start: YEAR[0], end: julianDay(2028, 1, 1), step: 7, value: "longitude",
  });
  const inks = ["", " plot__line--ochre", " plot__line--dashed", " plot__line--moss"];
  return (
    <Plot bare label="">
      <Rules ys={[0.25, 0.5, 0.75]} />
      {Object.entries(series).map(([body, points], i) => {
        const pts = points.map((p, k): XY => [k / (points.length - 1), 1 - (((p.value % 360) + 360) % 360) / 360]);
        return <path key={body} className={`plot__line${inks[i]}`} d={path(pts, (a, b) => Math.abs(a[1] - b[1]) > 0.5)} />;
      })}
    </Plot>
  );
}
