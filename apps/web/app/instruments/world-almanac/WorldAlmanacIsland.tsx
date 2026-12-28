"use client";

import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from "react";
import { embeddedData } from "caelus/data-embedded";
import {
  Choice, codeTabs, DetailTabs, FigCaption, Panel, PickTable, PlaceFields, placeName, SelectField, Tool, TwoWidths,
} from "caelus-widgets/tool";
import { useLiveResult, useToolState } from "caelus-widgets/tool-state";
import GraduatedRange from "../../../components/motifs/GraduatedRange";
import initial from "../../../lib/instrument-defaults/world-almanac.json";
import {
  ALMANAC_EXAMPLES, WORLD_ALMANAC_PRESETS, almanacAnswer, almanacCodeBundle, buildAlmanacEngine,
  buildWorldAlmanacSeasonsPack, computeAlmanacSnapshot, evaluateAlmanacInstant, formatAlmanacDayTime,
  formatHorizonRegime, formatLocalClock, getWorldAlmanacPreset, openingMoment, readAlmanacMoment, readAlmanacQuery,
  type AlmanacInstant, type AlmanacQuery, type WorldAlmanacPreset, type WorldAlmanacSnapshot,
} from "../../../lib/planetory-almanac";
import { renderCode } from "../toolCode";
import { Globe, type GlobeHandle } from "./Globe";

const READER = { examples: ALMANAC_EXAMPLES, read: readAlmanacQuery, readSelection: readAlmanacMoment };

/** Playback speed, in days of the world per second. */
const SPEEDS = [
  { id: "0.02", label: "Slow" },
  { id: "0.06", label: "Medium" },
  { id: "0.2", label: "Fast" },
] as const;
type Speed = (typeof SPEEDS)[number]["id"];

const engines = new Map<string, ReturnType<typeof buildAlmanacEngine>>();
function engineFor(preset: WorldAlmanacPreset) {
  let e = engines.get(preset.id);
  if (!e) engines.set(preset.id, (e = buildAlmanacEngine(embeddedData, preset)));
  return e;
}

const signed = (v: number, digits = 1): string => `${v > 0 ? "+" : ""}${v.toFixed(digits)}`.replace("-", "−");
const percent = (v: number, digits = 0): string => `${(v * 100).toFixed(digits)}%`;
const height = (deg: number): string => `${Math.abs(deg).toFixed(1)}° ${deg < 0 ? "below horizon" : "above horizon"}`;
/** Moments a hundredth of a second apart are the same one. */
const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-7;

function TideFigure({ tides, preset, at, onPick, narrow }: {
  tides: WorldAlmanacSnapshot["tides"]; preset: WorldAlmanacPreset; at: AlmanacInstant;
  onPick: (jd: number) => void; narrow?: boolean;
}) {
  const [W, H, left] = narrow ? [340, 220, 48] : [760, 260, 60];
  const right = W - 6;
  const [top, bottom] = [10, H - 30];
  const perUnit = tides.rangeM !== null && tides.rangeRelative > 1e-6 ? tides.rangeM / tides.rangeRelative : 1;
  const unit = perUnit === 1 ? "×" : " m";
  const lo = Math.min(0, tides.minRelative);
  const hi = Math.max(0, tides.maxRelative);
  const pad = Math.max(0.5, (hi - lo) * 0.08);
  const x = (t: number): number => Math.round((left + ((t - tides.startT) / (tides.endT - tides.startT)) * (right - left)) * 10) / 10;
  const y = (v: number): number => Math.round((bottom - ((v - lo + pad) / (hi - lo + 2 * pad)) * (bottom - top)) * 10) / 10;
  const click = (e: MouseEvent<SVGSVGElement>): void => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    const near = tides.extrema.find((m) => Math.abs(x(m.t) - px) < 8);
    const t = tides.startT + ((px - left) / (right - left)) * (tides.endT - tides.startT);
    onPick(near ? near.t : Math.max(tides.startT, Math.min(tides.endT, t)));
  };
  const days = Array.from({ length: Math.round((tides.endT - tides.startT) / preset.dayDays) }, (_, i) => i);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`} role="img" className="tide-figure" onClick={click}
      aria-label={`Tide height over ${days.length} days, ranging from ${signed(tides.minRelative * perUnit, 0)} to ${signed(tides.maxRelative * perUnit, 0)}${unit}`}
    >
      <rect className="ins-frame" x={left} y={top} width={right - left} height={bottom - top} />
      {[lo, 0, hi].map((v) => (
        <g key={v}>
          <line className={v === 0 ? "ins-axisline" : "ins-grid"} x1={left} y1={y(v)} x2={right} y2={y(v)} />
          <text className="ins-lab" x={left - 6} y={y(v) + 5} textAnchor="end">{signed(v * perUnit, 0)}{unit}</text>
        </g>
      ))}
      {days.map((d) => (
        <g key={d}>
          <line className="ins-grid" x1={x(tides.startT + d * preset.dayDays)} y1={top} x2={x(tides.startT + d * preset.dayDays)} y2={bottom} />
          <text className="ins-lab" x={x(tides.startT + d * preset.dayDays) + 2} y={H - 10}>Day {d + 1}</text>
        </g>
      ))}
      <polyline className="ins-line" points={tides.samples.map((s) => `${x(s.t)},${y(s.relative)}`).join(" ")} />
      {tides.extrema.map((m) => (
        <rect key={m.t} className={m.kind === "high" ? "tide-high" : "tide-low"} x={x(m.t) - 4} y={y(m.relative) - 4} width={8} height={8} />
      ))}
      {at.jd >= tides.startT && at.jd <= tides.endT && (
        <line className="tide-at" x1={x(at.jd)} y1={top} x2={x(at.jd)} y2={bottom} />
      )}
    </svg>
  );
}

/** The world's year and moons as a calendar for a game table. */
function CalendarFile({ pack }: { pack: ReturnType<typeof buildWorldAlmanacSeasonsPack> }) {
  const [said, setSaid] = useState("");
  const save = (): void => {
    const url = URL.createObjectURL(new Blob([pack.json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = pack.filename;
    a.click();
    URL.revokeObjectURL(url);
    setSaid("Downloaded");
  };
  const copy = (): void => {
    if (!navigator.clipboard) { setSaid("Copy failed"); return; }
    navigator.clipboard.writeText(pack.json).then(() => setSaid("Copied"), () => setSaid("Copy failed"));
  };
  const { summary } = pack;
  return (
    <Panel title="Export calendar for Foundry VTT">
      <p>Export this world&apos;s year length, solar days, and moon cycles as a JSON calendar for the Foundry VTT Seasons &amp; Stars module.</p>
      <dl className="tool-facts">
        <div><dt>Year</dt><dd>{summary.wholeYearDays} days of {summary.solarDayHours} hours</dd></div>
        <div><dt>Leap years</dt><dd>{summary.leapSummary}</dd></div>
        <div>
          <dt>Moon cycles</dt>
          <dd>{summary.moonCycles.map((m) => `${m.name} ${m.cycleCalendarDays.toFixed(2)} days`).join(", ")}</dd>
        </div>
      </dl>
      <div className="globe-controls">
        <button type="button" className="btn btn-secondary btn-sm" onClick={save}>Download calendar</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>Copy calendar</button>
        <span className="help" role="status">{said}</span>
      </div>
    </Panel>
  );
}

export default function WorldAlmanacIsland() {
  const state = useToolState<AlmanacQuery, number>(READER);
  const { query, edit } = state;
  const live = useLiveResult<AlmanacQuery, WorldAlmanacSnapshot>({
    query, ok: true, whole: state.whole,
    initial: { query: ALMANAC_EXAMPLES[0].query, result: initial as unknown as WorldAlmanacSnapshot },
    compute: (q) => {
      const p = getWorldAlmanacPreset(q.world);
      return computeAlmanacSnapshot(engineFor(p), p, q.lat, q.lonEast);
    },
  });
  // The page always has a result: it starts with a stored one and keeps the
  // last until the next is ready.
  const { query: shown, result: snapshot } = live.done!;
  const preset = getWorldAlmanacPreset(shown.world);
  const engine = engineFor(preset);
  const { lat, lonEast } = shown;

  const globe = useRef<GlobeHandle>(null);
  const [alignment, setAlignment] = useState<number | null>(null);
  const [globeLive, setGlobeLive] = useState(false);
  const [speed, setSpeed] = useState<Speed>("0.06");
  // While the clock runs, the moment on show is its own and not a selection.
  const [clock, setClock] = useState<number | null>(null);
  const playing = clock !== null;
  const end = preset.startJd + preset.spanDays;
  const jd = Math.max(preset.startJd, Math.min(end, clock ?? state.selection ?? openingMoment(preset, snapshot)));
  const at = useMemo(() => evaluateAlmanacInstant(engine, preset, jd, lat, lonEast), [engine, preset, jd, lat, lonEast]);

  const go = (t: number, aim = true): void => {
    setClock(null);
    state.select(t);
    if (aim) globe.current?.aim(lat, lonEast, evaluateAlmanacInstant(engine, preset, t, lat, lonEast).pose);
  };
  const toggle = (): void => {
    if (clock === null) setClock(jd);
    else { state.select(Math.round(clock * 1e5) / 1e5); setClock(null); }
  };
  useEffect(() => { setClock(null); }, [query]);

  const jdRef = useRef(jd);
  jdRef.current = jd;
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let drawn = last;
    let t = jdRef.current;
    const step = (now: number): void => {
      t += (Math.min(100, now - last) / 1000) * Number(speed);
      last = now;
      if (t > end) t = preset.startJd + ((t - preset.startJd) % preset.spanDays);
      globe.current?.pose(evaluateAlmanacInstant(engine, preset, t, lat, lonEast).pose);
      // The words and tables follow at 12 frames a second.
      if (now - drawn >= 85) { drawn = now; setClock(t); }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, engine, preset, lat, lonEast, end]);

  const code = useMemo(() => codeTabs(almanacCodeBundle(preset, lat, lonEast, snapshot)), [preset, lat, lonEast, snapshot]);
  const pack = useMemo(() => buildWorldAlmanacSeasonsPack(preset, engine, lat, lonEast), [preset, engine, lat, lonEast]);

  const scaleId = useId();
  const moonName = (id: string): string => preset.moons.find((m) => m.id === id)?.label ?? id;
  const when = (t: number): string => formatAlmanacDayTime(t, preset.startJd, preset.dayDays);
  const { days, eclipses } = snapshot.almanac;
  const { tides, climate } = snapshot;
  const next = eclipses.find((e) => e.peakT > jd + 1e-4) ?? eclipses[0];
  const label = `${when(jd)}, ${at.eclipseFraction >= 0.01
    ? `${percent(at.eclipseFraction)} of the Sun eclipsed` : at.sunAboveHorizon ? "daylight" : at.sunAltitudeDeg > -18 ? "twilight" : "night"}`;
  const sites = getWorldAlmanacPreset(query.world).quickSites;
  const site = sites.find((s) => s.lat === query.lat && s.lonEast === query.lonEast);
  const timeButton = (t: number | null | undefined, name: string) => (t == null ? "None" : (
    <button type="button" aria-label={`Show ${name}`} onClick={() => go(t)}>{formatLocalClock(t, preset.startJd, preset.dayDays)}</button>
  ));

  return (
    <Tool
      title="World Almanac"
      question="What happens in this world's sky?"
      examples={ALMANAC_EXAMPLES} exampleId={state.exampleId} onExample={state.open} onReset={state.reset}
      link={state.link} live={live} renderCode={renderCode} code={code}
      summary={`${getWorldAlmanacPreset(query.world).planetName}, ${placeName(sites, query)}`}
      answer={almanacAnswer(preset, snapshot)}
      inputs={(
        <>
          <SelectField
            label="World" value={query.world} options={WORLD_ALMANAC_PRESETS.map((p) => ({ id: p.id, label: p.planetName }))}
            onChange={(id) => state.open(id)}
          />
          <PlaceFields places={sites} value={query} onChange={(p) => edit({ ...query, ...p })} />
          {site && <p className="help">{site.note}</p>}
        </>
      )}
      figure={(
        <>
          <Globe
            handle={globe} engine={engine} preset={preset} lat={lat} lonEast={lonEast} pose={at.pose} label={label}
            onAlignment={setAlignment} onLive={setGlobeLive}
          />
          <div className="globe-time">
            <label htmlFor={scaleId}>World clock ({when(jd)})</label>
            <GraduatedRange
              id={scaleId} moment min={0} max={preset.spanDays} step={0.002} value={jd - preset.startJd}
              divisions={20} major={4}
              onChange={(e) => go(preset.startJd + Number(e.target.value), false)}
            />
            <div className="ins-axis" aria-hidden="true">
              {days.map((d) => <span key={d.dayIndex} style={{ left: `${(d.dayIndex / preset.spanDays) * 100}%` }}>Day {d.dayIndex + 1}</span>)}
            </div>
          </div>
          <div className="globe-controls">
            <button type="button" className="btn btn-secondary btn-sm globe-play" onClick={toggle}>{playing ? "Pause" : "Play"}</button>
            <Choice label="Speed" value={speed} options={SPEEDS} onChange={setSpeed} />
            {next && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(next.peakT)}>Jump to next eclipse</button>
            )}
            <button
              type="button" className="btn btn-secondary btn-sm" disabled={!globeLive}
              onClick={() => globe.current?.aim(lat, lonEast, at.pose)}
            >
              Center on pin
            </button>
          </div>
          <FigCaption>
            The pin marks your chosen coordinates. Planetory 0.2.0 renders {preset.planetName} from seed {preset.planetory.seed}, while Caelus
            computes the Sun, moons, eclipses, and tides.
          </FigCaption>
          <p className="help">{preset.summary}</p>
        </>
      )}
      details={(
        <>
          <DetailTabs
            tabs={[
              {
                id: "eclipses", title: "Eclipses",
                content: eclipses.length > 0 ? (
                  <PickTable
                    label="Eclipses" rows={eclipses} rowId={(e) => String(e.peakT)}
                    picked={String(eclipses.find((e) => same(e.peakT, jd))?.peakT ?? "")} onPick={(e) => go(e.peakT)}
                    columns={[
                      { head: "Peak", cell: (e) => when(e.peakT) },
                      { head: "Moon", cell: (e) => moonName(e.moonId) },
                      { head: "Sun covered", number: true, cell: (e) => percent(e.maxFraction, 1) },
                      { head: "Lasts", number: true, cell: (e) => `${e.durationMinutes.toFixed(1)} minutes` },
                    ]}
                  />
                ) : (
                  <>
                    <p>No eclipses are visible from these coordinates during this {preset.spanDays}-day window because the moons&apos; shadows pass over other latitudes.</p>
                    {preset.id !== "eclipse-triad" && (
                      <button type="button" className="btn btn-secondary btn-sm tool-showmore" onClick={() => state.open("eclipse-triad")}>
                        Switch to Aurelia to see eclipses
                      </button>
                    )}
                  </>
                ),
              },
              {
                id: "days", title: "Days",
                content: (
                  <>
                  <PickTable
                    label="Days" rows={days} rowId={(d) => String(d.dayIndex)}
                    columns={[
                      { head: "Day", cell: (d) => `Day ${d.dayIndex + 1}` },
                      { head: "Sun", cell: (d) => formatHorizonRegime(d.suns[0]?.horizonRegime ?? "diurnal_cycle") },
                      { head: "Daylight", number: true, cell: (d) => `${(d.daylightFraction * 24).toFixed(2)} hours` },
                      { head: "Sunrise", number: true, cell: (d) => timeButton(d.suns[0]?.rise, `sunrise on day ${d.dayIndex + 1}`) },
                      { head: "Sunset", number: true, cell: (d) => timeButton(d.suns[0]?.set, `sunset on day ${d.dayIndex + 1}`) },
                      ...preset.moons.map((m) => ({
                        head: `${m.label} lit at 12:00`, number: true,
                        cell: (d: (typeof days)[number]) => percent(d.moons.find((x) => x.id === m.id)?.illumination ?? 0),
                      })),
                    ]}
                  />
                  <p className="help">
                    All times use the world&apos;s shared universal clock, so local sunrise and sunset shift with longitude.
                  </p>
                  </>
                ),
              },
              {
                id: "tides", title: "Tides",
                content: (
                  <>
                    <TwoWidths
                      wide={<TideFigure tides={tides} preset={preset} at={at} onPick={(t) => go(t, false)} />}
                      narrow={<TideFigure tides={tides} preset={preset} at={at} onPick={(t) => go(t, false)} narrow />}
                    />
                    <FigCaption>
                      Equilibrium ocean height driven by the combined gravitational pull of the Sun and moons. Filled
                      squares mark high tides and open squares mark low tides.
                    </FigCaption>
                    <PickTable
                      label="High and low tides" rows={tides.extrema} rowId={(m) => String(m.t)} limit={5}
                      picked={String(tides.extrema.find((m) => same(m.t, jd))?.t ?? "")} onPick={(m) => go(m.t)}
                      columns={[
                        { head: "Time", cell: (m) => when(m.t) },
                        { head: "Tide", cell: (m) => (m.kind === "high" ? "High" : "Low") },
                        { head: "Height", number: true, cell: (m) => (m.heightM === null ? "Unknown" : `${signed(m.heightM)} m`) },
                        { head: "Relative pull (Earth Moon = 1)", number: true, cell: (m) => signed(m.relative) },
                      ]}
                    />
                  </>
                ),
              },
              {
                id: "moment", title: "This moment",
                content: (
                  <dl className="tool-facts">
                    <div><dt>Sun</dt><dd>Azimuth {at.sunAzimuthDeg.toFixed(0)}°, {height(at.sunAltitudeDeg)}</dd></div>
                    <div><dt>Solar eclipse</dt><dd>{at.eclipseFraction >= 0.001 ? `${percent(at.eclipseFraction, 1)} covered` : "None"}</dd></div>
                    <div>
                      <dt>Tide</dt>
                      <dd>
                        {at.tide.heightM !== null ? `${signed(at.tide.heightM)} m (` : ""}
                        {signed(at.tide.relative)}× Earth&apos;s lunar pull{at.tide.heightM !== null ? ")" : ""}
                      </dd>
                    </div>
                    {at.moons.map((m) => (
                      <div key={m.id}><dt>{m.label}</dt><dd>{percent(m.illum)} lit, {height(m.altitudeDeg)}</dd></div>
                    ))}
                  </dl>
                ),
              },
              {
                id: "year", title: "Annual summary",
                content: (
                  <dl className="tool-facts">
                    <div>
                      <dt>Sunlight</dt>
                      <dd>
                        {climate.insolation.mean.toFixed(3)} of an overhead Sun&apos;s flux (averaged over day and night), with a
                        seasonal swing of {climate.insolation.seasonality.toFixed(2)}
                      </dd>
                    </div>
                    <div>
                      <dt>Daylight</dt>
                      <dd>{percent(climate.photoperiod.min)} to {percent(climate.photoperiod.max)} of each day</dd>
                    </div>
                    <div>
                      <dt>Eclipses</dt>
                      <dd>
                        {percent(climate.eclipse.lossFraction, 2)} of annual sunlight blocked, up to {percent(climate.eclipse.maxFraction)} peak coverage
                      </dd>
                    </div>
                    <div>
                      <dt>Tides</dt>
                      <dd>
                        {climate.tide.dominantId ? `${moonName(climate.tide.dominantId)} is the strongest driver, with a combined mean pull of` : "Combined mean pull is"}{" "}
                        {climate.tide.totalMean.toFixed(1)}× Earth&apos;s lunar pull
                      </dd>
                    </div>
                  </dl>
                ),
              },
            ]}
          />
          <CalendarFile pack={pack} />
        </>
      )}
      method={[
        {
          title: "How it works",
          body: (
            <p>
              The moons&apos; orbits are derived directly from the Planetory seed that renders the 3D globe, so
              the visualization and calculations share the exact same sky. From those orbits, Caelus computes every
              sunrise, sunset, eclipse, and tidal peak for your selected coordinates.
            </p>
          ),
        },
        {
          title: "Accuracy",
          body: (
            <p>
              {snapshot.diagnosis.valid
                ? "All moon orbits pass stability checks for the Roche limit, Hill radius, and Kepler's laws."
                : `Orbit validation flagged an issue: ${snapshot.diagnosis.issues.join("; ")}.`}{" "}
              The 3D globe and Caelus agree on eclipse midpoints to within 0.01°.
              {alignment !== null && ` Currently, the rendered moons match the computed positions within ${Math.max(alignment, 0.000001).toFixed(6)}°.`}
            </p>
          ),
        },
        {
          title: "Limits",
          body: (
            <p>
              The 3D renderer draws moon shadows with a uniform soft penumbra, so partial eclipse edges are
              approximate. Tidal heights reflect the equilibrium gravitational pull without modeling coastlines
              or ocean depth.
            </p>
          ),
        },
      ]}
      next={[
        { href: "/docs/synthetic", title: "Custom worlds", line: "Define a custom star, planet, and moon system." },
        { href: "/games", title: "Games", line: "See how live astronomical skies work in games." },
        { href: "/instruments/eclipses", title: "Eclipses", line: "Which eclipses can I see from here?" },
      ]}
    />
  );
}
