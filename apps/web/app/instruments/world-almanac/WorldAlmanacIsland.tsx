"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { embeddedData } from "caelus/data-embedded";
import GraduatedRange from "../../../components/motifs/GraduatedRange";
import {
  WORLD_ALMANAC_PRESETS,
  almanacCodeBundle,
  buildAlmanacEngine,
  buildWorldAlmanacSeasonsPack,
  computeAlmanacSnapshot,
  evaluateAlmanacInstant,
  formatAlmanacDayTime,
  formatCoordPair,
  formatHorizonRegime,
  formatLocalClock,
  getWorldAlmanacPreset,
  verifyLiveMoonAlignmentDeg,
  type PlanetoryPoseEcl,
  type PlanetoryWorldDescriptor,
  type Vec3Tuple,
  type WorldAlmanacPreset,
} from "../../../lib/planetory-almanac";
import InstrumentWorkbench, {
  useUrlPreset,
  type InstrumentCodeBundle,
  type InstrumentPresetOption,
} from "../InstrumentWorkbench";

interface PlanetoryStageHandle {
  loadWorld: (opts: {
    worldDesc: PlanetoryWorldDescriptor;
    companionPlane: Vec3Tuple;
    site: { lat: number; lonEast: number };
    pose: PlanetoryPoseEcl;
    quality?: "low" | "medium" | "high";
  }) => Promise<{
    readyMs: number;
    radius: number;
    moonsCount: number;
    sampledMoonsEcl: Vec3Tuple[];
  } | null>;
  setPose: (pose: PlanetoryPoseEcl) => void;
  setSite: (latDeg: number, lonEastDeg: number) => void;
  aimAtSite: (
    latDeg: number,
    lonEastDeg: number,
    pose?: PlanetoryPoseEcl,
    opts?: { immediate?: boolean; distanceMul?: number },
  ) => void;
  setRendering: (enabled: boolean) => void;
  dispose: () => Promise<void>;
}

interface PlanetoryRuntimeModule {
  mountPlanetoryStage: (container: HTMLElement) => Promise<PlanetoryStageHandle>;
}

const PRESET_OPTIONS: InstrumentPresetOption[] = WORLD_ALMANAC_PRESETS.map((p) => ({
  id: p.id,
  label: p.label,
  summary: p.summary,
}));
const VALID_PRESETS = PRESET_OPTIONS.map((p) => p.id);
const DEFAULT_PRESET = WORLD_ALMANAC_PRESETS[0].id;

const PLAY_RATES = [
  { label: "0.02 d/s", value: 0.02 },
  { label: "0.06 d/s", value: 0.06 },
  { label: "0.20 d/s", value: 0.2 },
] as const;

function pickInitialJd(
  preset: WorldAlmanacPreset,
  snapshot: ReturnType<typeof computeAlmanacSnapshot>,
): number {
  if (preset.id === "eclipse-triad" && snapshot.almanac.eclipses.length > 0) {
    return snapshot.almanac.eclipses[0].peakT;
  }
  if (preset.id === "tidal-archipelago" && snapshot.tides.extrema.length > 0) {
    const highs = snapshot.tides.extrema.filter((e) => e.kind === "high");
    if (highs.length > 0) {
      return highs.reduce((best, cur) => (cur.relative > best.relative ? cur : best), highs[0]).t;
    }
  }
  return preset.startJd + 0.5;
}

function fmtSigned(val: number, digits = 1): string {
  const s = val >= 0 ? "+" : "";
  return `${s}${val.toFixed(digits)}`;
}

export default function WorldAlmanacIsland() {
  const [presetId, setPresetId] = useUrlPreset(VALID_PRESETS, DEFAULT_PRESET);
  const preset = useMemo(() => getWorldAlmanacPreset(presetId), [presetId]);

  const [site, setSite] = useState<{ presetId: string; lat: number; lonEast: number }>(() => ({
    presetId: preset.id,
    lat: preset.defaultSite.lat,
    lonEast: preset.defaultSite.lonEast,
  }));

  const lat = site.presetId === preset.id ? site.lat : preset.defaultSite.lat;
  const lonEast = site.presetId === preset.id ? site.lonEast : preset.defaultSite.lonEast;

  const engine = useMemo(() => buildAlmanacEngine(embeddedData, preset), [preset]);
  const snapshot = useMemo(
    () => computeAlmanacSnapshot(engine, preset, lat, lonEast),
    [engine, preset, lat, lonEast],
  );
  const seasonsPack = useMemo(
    () => buildWorldAlmanacSeasonsPack(preset, engine, lat, lonEast),
    [preset, engine, lat, lonEast],
  );

  const initialJd = useMemo(() => pickInitialJd(preset, snapshot), [preset, snapshot]);
  const [jdState, setJdState] = useState<{ key: string; jd: number }>(() => ({
    key: `${preset.id}:${lat}:${lonEast}`,
    jd: initialJd,
  }));

  const stateKey = `${preset.id}:${lat}:${lonEast}`;
  const jd = jdState.key === stateKey ? jdState.jd : initialJd;

  const [playing, setPlaying] = useState(false);
  const [rateDaysPerSec, setRateDaysPerSec] = useState<number>(0.06);
  const [activeJumpLabel, setActiveJumpLabel] = useState<string>("Initial showcase instant");
  const [stageStatus, setStageStatus] = useState<"booting" | "loading" | "ready" | "error">("booting");
  const [stageError, setStageError] = useState<string | null>(null);
  const [readyMs, setReadyMs] = useState<number | null>(null);
  const [alignmentDeg, setAlignmentDeg] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string>("");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PlanetoryStageHandle | null>(null);
  const runtimeReadyRef = useRef(false);
  const loadedPresetRef = useRef<string>("");

  const instant = useMemo(
    () => evaluateAlmanacInstant(engine, preset, jd, lat, lonEast),
    [engine, preset, jd, lat, lonEast],
  );

  const engineRef = useRef(engine);
  const presetRef = useRef(preset);
  const latRef = useRef(lat);
  const lonRef = useRef(lonEast);
  const jdRef = useRef(jd);
  const instantRef = useRef(instant);
  const playingRef = useRef(playing);
  const rateRef = useRef(rateDaysPerSec);

  engineRef.current = engine;
  presetRef.current = preset;
  latRef.current = lat;
  lonRef.current = lonEast;
  jdRef.current = jd;
  instantRef.current = instant;
  playingRef.current = playing;
  rateRef.current = rateDaysPerSec;

  const setJdForCurrent = useCallback(
    (nextJd: number, label?: string) => {
      const clamped = Math.max(
        preset.startJd,
        Math.min(preset.startJd + preset.spanDays, nextJd),
      );
      jdRef.current = clamped;
      setJdState({ key: `${preset.id}:${lat}:${lonEast}`, jd: clamped });
      if (label) setActiveJumpLabel(label);
    },
    [preset.id, preset.startJd, preset.spanDays, lat, lonEast],
  );

  const jumpToTimestamp = useCallback(
    (targetJd: number, label: string, aimCamera = true) => {
      setPlaying(false);
      const clamped = Math.max(
        preset.startJd,
        Math.min(preset.startJd + preset.spanDays, targetJd),
      );
      jdRef.current = clamped;
      setJdState({ key: `${preset.id}:${lat}:${lonEast}`, jd: clamped });
      setActiveJumpLabel(label);
      const nextInstant = evaluateAlmanacInstant(engine, preset, clamped, lat, lonEast);
      if (aimCamera) {
        stageRef.current?.aimAtSite(lat, lonEast, nextInstant.pose, { distanceMul: 3.4 });
      } else {
        stageRef.current?.setPose(nextInstant.pose);
      }
    },
    [engine, preset, lat, lonEast],
  );

  const updateSiteCoords = useCallback(
    (nextLat: number, nextLonEast: number, label?: string) => {
      const clampedLat = Math.max(-85, Math.min(85, Math.round(nextLat * 10) / 10));
      const clampedLon = Math.max(-180, Math.min(180, Math.round(nextLonEast * 10) / 10));
      setSite({ presetId: preset.id, lat: clampedLat, lonEast: clampedLon });
      if (label) setActiveJumpLabel(label);
    },
    [preset.id],
  );

  const handleSelectPreset = useCallback((nextId: string) => {
    setPlaying(false);
    setPresetId(nextId);
    const nextPreset = getWorldAlmanacPreset(nextId);
    setSite({
      presetId: nextPreset.id,
      lat: nextPreset.defaultSite.lat,
      lonEast: nextPreset.defaultSite.lonEast,
    });
    setActiveJumpLabel("Initial showcase instant");
  }, [setPresetId]);

  // Lazy-mount the standalone Planetory 0.2.0 WebGL2 bundle in the browser only
  useEffect(() => {
    let cancelled = false;
    let handle: PlanetoryStageHandle | null = null;

    async function boot() {
      if (!containerRef.current) return;
      try {
        setStageStatus("booting");
        const runtimeUrl = "/demos/planetory-runtime.mjs";
        const mod = (await import(
          /* webpackIgnore: true */ /* @vite-ignore */ runtimeUrl
        )) as PlanetoryRuntimeModule;
        if (cancelled || !containerRef.current) return;

        handle = await mod.mountPlanetoryStage(containerRef.current);
        if (cancelled) {
          await handle.dispose();
          return;
        }
        stageRef.current = handle;
        runtimeReadyRef.current = true;

        setStageStatus("loading");
        const p = presetRef.current;
        loadedPresetRef.current = p.id;
        const info = await handle.loadWorld({
          worldDesc: p.planetory,
          companionPlane: p.companionPlane,
          site: { lat: latRef.current, lonEast: lonRef.current },
          pose: instantRef.current.pose,
          quality: "medium",
        });
        if (cancelled || !info) return;

        setReadyMs(info.readyMs);
        setAlignmentDeg(verifyLiveMoonAlignmentDeg(engineRef.current, p, info.sampledMoonsEcl));
        setStageStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setStageError(err instanceof Error ? err.message : String(err));
        setStageStatus("error");
      }
    }

    void boot();

    return () => {
      cancelled = true;
      runtimeReadyRef.current = false;
      loadedPresetRef.current = "";
      if (handle) {
        void handle.dispose();
      }
      stageRef.current = null;
    };
  }, []);

  // Reload Planetory world cleanly when the active preset changes
  useEffect(() => {
    if (!runtimeReadyRef.current || !stageRef.current) return;
    if (loadedPresetRef.current === preset.id) return;
    loadedPresetRef.current = preset.id;

    let cancelled = false;
    setStageStatus("loading");
    setAlignmentDeg(null);
    stageRef.current
      .loadWorld({
        worldDesc: preset.planetory,
        companionPlane: preset.companionPlane,
        site: { lat, lonEast },
        pose: instantRef.current.pose,
        quality: "medium",
      })
      .then((info) => {
        if (cancelled || !info) return;
        setReadyMs(info.readyMs);
        setAlignmentDeg(verifyLiveMoonAlignmentDeg(engine, preset, info.sampledMoonsEcl));
        setStageStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setStageError(err instanceof Error ? err.message : String(err));
        setStageStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [engine, preset, lat, lonEast]);

  // Pause rendering when off screen or hidden
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let inView = true;
    const apply = () => stageRef.current?.setRendering(inView && !document.hidden);
    const io = new IntersectionObserver((entries) => {
      inView = entries.some((e) => e.isIntersecting);
      apply();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", apply);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", apply);
    };
  }, []);

  // Push site marker + pose updates to Planetory whenever lat/lonEast or jd change
  useEffect(() => {
    if (!stageRef.current || stageStatus !== "ready") return;
    stageRef.current.setSite(lat, lonEast);
    stageRef.current.setPose(instant.pose);
  }, [lat, lonEast, instant.pose, stageStatus]);

  // Smooth clock playback loop when user clicks Play
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = performance.now();
    let lastUiCommit = lastTs;

    const step = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const p = presetRef.current;
      const span = p.spanDays;
      let next = jdRef.current + dtSec * rateRef.current;
      if (next > p.startJd + span) {
        next = p.startJd + ((next - p.startJd) % span);
      }
      jdRef.current = next;
      const ev = evaluateAlmanacInstant(engineRef.current, p, next, latRef.current, lonRef.current);
      stageRef.current?.setPose(ev.pose);

      // Update React readouts at ~12 Hz so tables and cursor track smoothly without overhead
      if (now - lastUiCommit >= 85) {
        lastUiCommit = now;
        setJdState({ key: `${p.id}:${latRef.current}:${lonRef.current}`, jd: next });
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing]);

  // Reproducible Code & Live JSON bundle for InstrumentWorkbench
  const code = useMemo<InstrumentCodeBundle>(
    () => almanacCodeBundle(preset, lat, lonEast, snapshot),
    [preset, lat, lonEast, snapshot],
  );

  // Tide SVG geometry (computed cleanly for both SSR and live browser)
  const tideChart = useMemo(() => {
    const W = 920;
    const H = 232;
    const padL = 62;
    const padR = 64;
    const padT = 22;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const { samples, extrema, minRelative, maxRelative, startT, endT } = snapshot.tides;
    const tSpan = Math.max(1e-6, endT - startT);
    const yPad = Math.max(0.5, (maxRelative - minRelative) * 0.1);
    const yMin = Math.min(0, minRelative) - yPad;
    const yMax = Math.max(0, maxRelative) + yPad;
    const ySpan = Math.max(1e-6, yMax - yMin);

    const xOf = (t: number) => padL + ((t - startT) / tSpan) * plotW;
    const yOf = (val: number) => padT + (1 - (val - yMin) / ySpan) * plotH;

    const polyPoints = samples
      .map((s) => `${xOf(s.t).toFixed(1)},${yOf(s.relative).toFixed(1)}`)
      .join(" ");

    const areaPoints =
      samples.length > 0
        ? `${xOf(samples[0].t).toFixed(1)},${yOf(0).toFixed(1)} ${polyPoints} ${xOf(samples[samples.length - 1].t).toFixed(1)},${yOf(0).toFixed(1)}`
        : "";

    const dayTicks: Array<{ x: number; label: string }> = [];
    const nDays = Math.ceil(preset.tideSpanDays);
    for (let d = 0; d <= nDays; d++) {
      const td = startT + d * preset.dayDays;
      if (td <= endT + 1e-6) {
        dayTicks.push({ x: xOf(td), label: `Day ${d + 1}` });
      }
    }

    const scaleM =
      snapshot.tides.rangeM !== null && snapshot.tides.rangeRelative > 1e-6
        ? snapshot.tides.rangeM / snapshot.tides.rangeRelative
        : null;

    const yTicks = [yMin + yPad, 0, yMax - yPad];

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      xOf,
      yOf,
      yMin,
      yMax,
      yTicks,
      scaleM,
      polyPoints,
      areaPoints,
      dayTicks,
      extrema,
      startT,
      endT,
    };
  }, [snapshot.tides, preset.tideSpanDays, preset.dayDays]);

  const handleTideSvgClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (!(rect.width > 0)) return;
      const svgX = ((e.clientX - rect.left) / rect.width) * tideChart.W;
      const frac = Math.max(0, Math.min(1, (svgX - tideChart.padL) / tideChart.plotW));
      const targetJd = tideChart.startT + frac * (tideChart.endT - tideChart.startT);
      jumpToTimestamp(
        targetJd,
        `Tide curve (${formatAlmanacDayTime(targetJd, preset.startJd, preset.dayDays)})`,
        false,
      );
    },
    [tideChart, jumpToTimestamp, preset.startJd, preset.dayDays],
  );

  const downloadSeasonsPack = useCallback(() => {
    try {
      const blob = new Blob([seasonsPack.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = seasonsPack.filename;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(`Downloaded ${seasonsPack.filename}.`);
      setTimeout(() => setExportStatus(""), 2500);
    } catch {
      setExportStatus("Download unavailable in this browser.");
    }
  }, [seasonsPack]);

  const copySeasonsPack = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(seasonsPack.json);
      setExportStatus("Copied Seasons & Stars JSON to clipboard.");
      setTimeout(() => setExportStatus(""), 2500);
    } catch {
      setExportStatus("Clipboard unavailable.");
    }
  }, [seasonsPack]);

  const moonLabelById = useMemo(
    () => new Map(preset.moons.map((m) => [m.id, m.label])),
    [preset.moons],
  );

  const scrubOffset = Math.max(0, Math.min(preset.spanDays, jd - preset.startJd));
  const eclipsePct = Math.round(instant.eclipseFraction * 1000) / 10;
  const cursorInTideSpan = jd >= tideChart.startT && jd <= tideChart.endT;
  const cursorX = cursorInTideSpan ? tideChart.xOf(jd) : null;
  const cursorY = cursorInTideSpan ? tideChart.yOf(instant.tide.relative) : null;

  const topExtrema = useMemo(() => {
    const highs = snapshot.tides.extrema
      .filter((e) => e.kind === "high")
      .sort((a, b) => b.relative - a.relative)
      .slice(0, 3);
    const lows = snapshot.tides.extrema
      .filter((e) => e.kind === "low")
      .sort((a, b) => a.relative - b.relative)
      .slice(0, 2);
    return [...highs, ...lows].sort((a, b) => a.t - b.t);
  }, [snapshot.tides.extrema]);

  return (
    <InstrumentWorkbench
      id="I-06"
      title="World Almanac"
      presets={PRESET_OPTIONS}
      activePreset={preset.id}
      onSelectPreset={handleSelectPreset}
      code={code}
    >
      {/* Opener sheet */}
      <div className="bench">
        <header className="tile s12">
          <div className="tile__h">
            <b>I-06</b>
            <span>World Almanac</span>
            <i>
              <span
                className={`led ${stageStatus === "ready" ? "led--live" : ""}`}
                aria-hidden="true"
              />
              {stageStatus === "ready"
                ? `Live WebGL2${readyMs !== null ? ` (${readyMs} ms)` : ""}`
                : stageStatus === "error"
                  ? "WebGL2 unavailable"
                  : "Loading Planetory"}
            </i>
          </div>
          <div className="tile__b stack--sm">
            <h1>World Almanac</h1>
            <p>
              Pair a 3D Planetory globe with Caelus <code>worldAlmanac()</code>,{" "}
              <code>tideSeries()</code>, and <code>skyClimate()</code>. Select any sunrise,
              sunset, solar eclipse peak, or tidal extremum below to scrub the globe directly to
              that timestamp and watch the terminator or moon shadow cross the site marker.
            </p>
          </div>
        </header>

        {/* Left 7 cols: Live Planetory 3D Globe */}
        <section className="tile s7" aria-label="Interactive 3D Planetory globe">
          <div className="tile__h">
            <b>FIG. 1</b>
            <span>
              Planetory 0.2.0 WebGL2 globe of {preset.planetName} (seed {preset.planetory.seed},{" "}
              {preset.obliquityDeg}° tilt) synced to Caelus at {formatCoordPair(lat, lonEast)}
            </span>
            <i>{formatAlmanacDayTime(jd, preset.startJd, preset.dayDays)}</i>
          </div>
          <div className="tile__b stack--sm">
            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "16 / 10",
                minHeight: "360px",
                background: "#020203",
                border: "1px solid var(--line2)",
                borderRadius: "var(--r-fig)",
                overflow: "hidden",
              }}
            >
              <div
                ref={containerRef}
                aria-label={`Interactive 3D globe of ${preset.planetName}`}
                style={{ width: "100%", height: "100%" }}
              />

              {stageStatus !== "ready" && (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "var(--sp-4)",
                    background: "rgba(2, 2, 3, 0.72)",
                    color: "#FCFCF9",
                    textAlign: "center",
                    fontSize: "var(--fs-sm)",
                  }}
                >
                  {stageStatus === "error" ? (
                    <div>
                      <strong>WebGL2 globe unavailable.</strong>
                      <div style={{ marginTop: "0.35rem", opacity: 0.85 }}>
                        {stageError || "This browser could not initialize a WebGL2 context."} The
                        Caelus almanac tables and tide curves remain live below.
                      </div>
                    </div>
                  ) : (
                    <span>Preparing Planetory terrain, atmosphere tables, and moons...</span>
                  )}
                </div>
              )}

              <div
                style={{
                  position: "absolute",
                  left: "12px",
                  bottom: "12px",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "6px",
                  pointerEvents: "none",
                }}
              >
                <span
                  style={{
                    padding: "3px 8px",
                    borderRadius: "var(--r-ctl)",
                    background: "rgba(252, 252, 249, 0.92)",
                    color: "#1C2530",
                    border: "1px solid #A9B4AB",
                    fontSize: "0.78rem",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  Pin: {formatCoordPair(lat, lonEast)}
                </span>
                {eclipsePct >= 1 && (
                  <span
                    style={{
                      padding: "3px 8px",
                      borderRadius: "var(--r-ctl)",
                      background: "#B23A22",
                      color: "#FCFCF9",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    Solar eclipse {eclipsePct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            {/* Playback & timeline scrubber */}
            <div className="row row--between row--wrap" style={{ gap: "var(--sp-2)" }}>
              <div className="row row--wrap" style={{ gap: "var(--sp-2)" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${playing ? "btn-secondary" : "btn-primary"}`}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? "Pause clock" : "Play clock"}
                </button>
                <div className="seg" role="group" aria-label="Playback rate">
                  {PLAY_RATES.map((r) => (
                    <button
                      key={r.label}
                      type="button"
                      className={rateDaysPerSec === r.value ? "is-active" : ""}
                      onClick={() => setRateDaysPerSec(r.value)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="row row--wrap" style={{ gap: "var(--sp-2)" }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    stageRef.current?.aimAtSite(lat, lonEast, instant.pose, { distanceMul: 3.4 })
                  }
                >
                  Aim at site pin
                </button>
                {snapshot.almanac.eclipses.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const nextEcl =
                        snapshot.almanac.eclipses.find((e) => e.peakT > jd + 1e-4) ??
                        snapshot.almanac.eclipses[0];
                      const mName = moonLabelById.get(nextEcl.moonId) ?? nextEcl.moonId;
                      jumpToTimestamp(
                        nextEcl.peakT,
                        `Eclipse peak (${mName}, ${(nextEcl.maxFraction * 100).toFixed(0)}%)`,
                        true,
                      );
                    }}
                  >
                    Next eclipse peak
                  </button>
                )}
              </div>
            </div>

            <div className="stack--sm">
              <div className="row row--between row--wrap">
                <label
                  htmlFor="wa-time-scrubber"
                  className="small"
                  style={{ fontWeight: 600, color: "var(--text)" }}
                >
                  Timeline ({preset.spanDays} local days)
                </label>
                <span className="small dim" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {formatAlmanacDayTime(jd, preset.startJd, preset.dayDays)} · {activeJumpLabel}
                </span>
              </div>
              <GraduatedRange
                id="wa-time-scrubber"
                min={0}
                max={preset.spanDays}
                step={0.002}
                value={scrubOffset}
                divisions={20}
                major={4}
                labels={["D1", "D2", "D3", "D4", "D5", "D6"]}
                aria-label="Scrub world time across the 5-day almanac span"
                onChange={(e) => {
                  setPlaying(false);
                  const nextJd = preset.startJd + Number(e.target.value);
                  setJdForCurrent(
                    nextJd,
                    `Scrubbed (${formatAlmanacDayTime(nextJd, preset.startJd, preset.dayDays)})`,
                  );
                }}
              />
            </div>
          </div>
        </section>

        {/* Right 5 cols: Site Selector + Live Readings + Annual Sky Climate */}
        <section className="tile s5" aria-label="Observer site and live sky conditions">
          <div className="tile__h">
            <b>SITE</b>
            <span>Observer coordinates &amp; live sky</span>
            <i>{preset.obliquityDeg}° tilt</i>
          </div>
          <div className="tile__b stack--sm">
            <p className="small">{preset.summary}</p>

            {/* Quick site selector chips */}
            <div className="stack--sm">
              <span className="small" style={{ fontWeight: 600, color: "var(--text)" }}>
                Observer site presets
              </span>
              <div className="row row--wrap" style={{ gap: "6px" }}>
                {preset.quickSites.map((qs) => {
                  const active = Math.abs(qs.lat - lat) < 0.05 && Math.abs(qs.lonEast - lonEast) < 0.05;
                  return (
                    <button
                      key={qs.id}
                      type="button"
                      className="chip"
                      aria-pressed={active}
                      title={qs.note}
                      onClick={() => {
                        updateSiteCoords(qs.lat, qs.lonEast, `Site: ${qs.label}`);
                        const nextEv = evaluateAlmanacInstant(engine, preset, jd, qs.lat, qs.lonEast);
                        stageRef.current?.aimAtSite(qs.lat, qs.lonEast, nextEv.pose, {
                          distanceMul: 3.5,
                        });
                      }}
                    >
                      {qs.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Latitude and Longitude sliders */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "var(--sp-3)",
              }}
            >
              <div>
                <div className="row row--between">
                  <label htmlFor="wa-lat" className="small" style={{ fontWeight: 600 }}>
                    Latitude
                  </label>
                  <span className="small" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {fmtSigned(lat, 1)}°
                  </span>
                </div>
                <GraduatedRange
                  id="wa-lat"
                  min={-85}
                  max={85}
                  step={1}
                  value={lat}
                  divisions={16}
                  major={4}
                  onChange={(e) => updateSiteCoords(Number(e.target.value), lonEast, "Custom site")}
                />
              </div>
              <div>
                <div className="row row--between">
                  <label htmlFor="wa-lon" className="small" style={{ fontWeight: 600 }}>
                    Longitude (E)
                  </label>
                  <span className="small" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {fmtSigned(lonEast, 1)}°
                  </span>
                </div>
                <GraduatedRange
                  id="wa-lon"
                  min={-180}
                  max={180}
                  step={1}
                  value={lonEast}
                  divisions={16}
                  major={4}
                  onChange={(e) => updateSiteCoords(lat, Number(e.target.value), "Custom site")}
                />
              </div>
            </div>

            {/* Instantaneous telemetry */}
            <div className="kv-list" aria-label="Instantaneous sky readings">
              <div className="kv-row">
                <span className="lab">Sun altitude / azimuth</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {fmtSigned(instant.sunAltitudeDeg, 1)}° · Az {instant.sunAzimuthDeg.toFixed(0)}°
                </span>
              </div>
              <div className="kv-row">
                <span className="lab">Solar eclipse cover</span>
                <span
                  style={{
                    fontVariantNumeric: "tabular-nums",
                    color: eclipsePct >= 1 ? "var(--warm)" : "var(--text)",
                    fontWeight: eclipsePct >= 1 ? 600 : 400,
                  }}
                >
                  {eclipsePct >= 1 ? `${eclipsePct.toFixed(1)}% covered` : "0.0% (uneclipsed)"}
                </span>
              </div>
              <div className="kv-row">
                <span className="lab">Equilibrium tide now</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {fmtSigned(instant.tide.relative, 1)}× EM
                  {instant.tide.heightM !== null ? ` (${fmtSigned(instant.tide.heightM, 1)} m)` : ""}
                </span>
              </div>
              {instant.moons.map((m) => (
                <div className="kv-row" key={m.id}>
                  <span className="lab">{m.label}</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {(m.illum * 100).toFixed(0)}% lit · alt {fmtSigned(m.altitudeDeg, 1)}°
                  </span>
                </div>
              ))}
            </div>

            {/* Annual skyClimate() summary */}
            <div
              style={{
                borderTop: "1px solid var(--line)",
                paddingTop: "var(--sp-3)",
              }}
            >
              <div
                className="row row--between"
                style={{ marginBottom: "var(--sp-2)", alignItems: "baseline" }}
              >
                <strong className="small">Annual sky climate</strong>
                <span className="small dim">skyClimate() · 24 bins</span>
              </div>
              <div className="kv-list">
                <div className="kv-row">
                  <span className="lab">Mean insolation / seasonality</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {snapshot.climate.insolation.mean.toFixed(3)} F₀ · S ={" "}
                    {snapshot.climate.insolation.seasonality.toFixed(2)}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="lab">Photoperiod swing</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {(snapshot.climate.photoperiod.min * 100).toFixed(0)}% to{" "}
                    {(snapshot.climate.photoperiod.max * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="kv-row">
                  <span className="lab">Eclipse loss / peak</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {(snapshot.climate.eclipse.lossFraction * 100).toFixed(2)}% · max{" "}
                    {(snapshot.climate.eclipse.maxFraction * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="kv-row">
                  <span className="lab">Dominant tidal body</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {snapshot.climate.tide.dominantId
                      ? (moonLabelById.get(snapshot.climate.tide.dominantId) ??
                        snapshot.climate.tide.dominantId)
                      : "None"}{" "}
                    ({snapshot.climate.tide.totalMean.toFixed(1)}× EM mean)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Second row: Daily Almanac Table (7 cols) + Eclipse Calendar Table (5 cols) */}
        <section className="tile s7" aria-label="Daily sunrise, sunset, and moon almanac table">
          <div className="tile__h">
            <b>TABLE 1</b>
            <span>
              Daily sun and moon almanac from worldAlmanac() at {formatCoordPair(lat, lonEast)};
              click sunrise or sunset to scrub the globe
            </span>
            <i>{snapshot.almanac.days.length} local days</i>
          </div>
          <div className="tile__b stack--sm">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Regime</th>
                    <th>Daylight (h)</th>
                    <th>Sunrise (local)</th>
                    <th>Sunset (local)</th>
                    <th>Midday moon phase</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.almanac.days.map((day) => {
                    const sun = day.suns[0];
                    const isCurrentDay = jd >= day.tStart && jd < day.tEnd;
                    return (
                      <tr
                        key={day.dayIndex}
                        style={isCurrentDay ? { background: "var(--marker)" } : undefined}
                      >
                        <td style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                          Day {day.dayIndex + 1}
                        </td>
                        <td>{formatHorizonRegime(sun?.horizonRegime ?? "diurnal_cycle")}</td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>
                          {(day.daylightFraction * 24).toFixed(2)}
                        </td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>
                          {sun?.rise != null ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{
                                minHeight: "28px",
                                padding: "0 0.45rem",
                                color: "var(--accent)",
                                borderColor: "var(--line2)",
                              }}
                              onClick={() =>
                                jumpToTimestamp(
                                  sun.rise!,
                                  `Day ${day.dayIndex + 1} sunrise (${formatLocalClock(sun.rise!, preset.startJd, preset.dayDays)})`,
                                  true,
                                )
                              }
                            >
                              {formatLocalClock(sun.rise, preset.startJd, preset.dayDays)} →
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>
                          {sun?.set != null ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{
                                minHeight: "28px",
                                padding: "0 0.45rem",
                                color: "var(--accent)",
                                borderColor: "var(--line2)",
                              }}
                              onClick={() =>
                                jumpToTimestamp(
                                  sun.set!,
                                  `Day ${day.dayIndex + 1} sunset (${formatLocalClock(sun.set!, preset.startJd, preset.dayDays)})`,
                                  true,
                                )
                              }
                            >
                              {formatLocalClock(sun.set, preset.startJd, preset.dayDays)} →
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="small" style={{ fontVariantNumeric: "tabular-nums" }}>
                          {day.moons
                            .map((m) => {
                              const label = moonLabelById.get(m.id) ?? m.id;
                              return `${label} ${(m.illumination * 100).toFixed(0)}%`;
                            })
                            .join(" · ")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="tile s5" aria-label="Solar eclipse calendar">
          <div className="tile__h">
            <b>TABLE 2</b>
            <span>
              Solar eclipse windows from when(inEclipse(...)); click any row to jump to peak
              occultation
            </span>
            <i>{snapshot.almanac.eclipses.length} events</i>
          </div>
          <div className="tile__b stack--sm">
            {snapshot.almanac.eclipses.length > 0 ? (
              <div className="table-scroll" style={{ maxHeight: "22rem", overflowY: "auto" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Moon</th>
                      <th>Peak (local)</th>
                      <th>Dur. (min)</th>
                      <th>Cover (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.almanac.eclipses.map((ecl, idx) => {
                      const mLabel = moonLabelById.get(ecl.moonId) ?? ecl.moonId;
                      const isNear = Math.abs(jd - ecl.peakT) < 0.002;
                      return (
                        <tr
                          key={`${ecl.moonId}-${idx}`}
                          style={{
                            cursor: "pointer",
                            background: isNear ? "var(--marker)" : undefined,
                          }}
                          onClick={() =>
                            jumpToTimestamp(
                              ecl.peakT,
                              `${mLabel} eclipse peak (${(ecl.maxFraction * 100).toFixed(1)}%)`,
                              true,
                            )
                          }
                        >
                          <td style={{ fontWeight: 600 }}>{mLabel}</td>
                          <td style={{ fontVariantNumeric: "tabular-nums" }}>
                            <button
                              type="button"
                              style={{
                                background: "none",
                                border: 0,
                                padding: 0,
                                color: "var(--accent)",
                                font: "inherit",
                                fontWeight: 600,
                                cursor: "pointer",
                                textDecoration: "underline",
                                textUnderlineOffset: "2px",
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                jumpToTimestamp(
                                  ecl.peakT,
                                  `${mLabel} eclipse peak (${(ecl.maxFraction * 100).toFixed(1)}%)`,
                                  true,
                                );
                              }}
                            >
                              {formatAlmanacDayTime(ecl.peakT, preset.startJd, preset.dayDays)}
                            </button>
                          </td>
                          <td style={{ fontVariantNumeric: "tabular-nums" }}>
                            {ecl.durationMinutes.toFixed(1)}
                          </td>
                          <td
                            style={{
                              fontVariantNumeric: "tabular-nums",
                              color: ecl.maxFraction >= 0.99 ? "var(--warm)" : "var(--text)",
                              fontWeight: ecl.maxFraction >= 0.99 ? 600 : 400,
                            }}
                          >
                            {(ecl.maxFraction * 100).toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="stack--sm">
                <p className="small">
                  No solar eclipses occur at {formatCoordPair(lat, lonEast)} during this{" "}
                  {preset.spanDays}-day window because the coplanar moon shadows pass outside this
                  site latitude.
                </p>
                {preset.id !== "eclipse-triad" && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ alignSelf: "flex-start" }}
                    onClick={() => handleSelectPreset("eclipse-triad")}
                  >
                    Switch to Aurelia (3-moon eclipses)
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Third row: Full-width Equilibrium Tide SVG Curve */}
        <section className="tile s12" aria-label="Equilibrium tide curve">
          <div className="tile__h">
            <b>FIG. 2</b>
            <span>
              Newtonian quadrupole equilibrium tide from tideSeries() across{" "}
              {snapshot.tides.bodies.join(", ")} ({snapshot.tides.extrema.length} refined extrema);
              click any peak or along the curve to scrub the globe
            </span>
            <i>
              Range {snapshot.tides.rangeRelative.toFixed(1)}× EM
              {snapshot.tides.rangeM !== null ? ` (${snapshot.tides.rangeM.toFixed(1)} m)` : ""}
            </i>
          </div>
          <div className="tile__b stack--sm">
            <div
              style={{
                background: "var(--panel-inset)",
                border: "1px solid var(--line)",
                borderRadius: "var(--r-fig)",
                padding: "var(--sp-2)",
              }}
            >
              <svg
                viewBox={`0 0 ${tideChart.W} ${tideChart.H}`}
                role="img"
                aria-label={`Equilibrium tide curve over ${preset.tideSpanDays} local days at ${formatCoordPair(lat, lonEast)}`}
                style={{ display: "block", width: "100%", height: "auto", cursor: "crosshair" }}
                onClick={handleTideSvgClick}
              >
                {/* Horizontal zero baseline and range-frame reference lines */}
                {tideChart.yTicks.map((yv, idx) => {
                  const y = tideChart.yOf(yv);
                  const isZero = Math.abs(yv) < 1e-6;
                  return (
                    <g key={idx}>
                      <line
                        x1={tideChart.padL}
                        x2={tideChart.W - tideChart.padR}
                        y1={y}
                        y2={y}
                        stroke={isZero ? "var(--line2)" : "var(--line)"}
                        strokeDasharray={isZero ? "4 3" : undefined}
                        strokeWidth={1}
                      />
                      <text
                        x={tideChart.padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="var(--faint)"
                        fontSize="11"
                      >
                        {yv >= 0 ? `+${yv.toFixed(0)}` : yv.toFixed(0)}×
                      </text>
                      {tideChart.scaleM !== null && (
                        <text
                          x={tideChart.W - tideChart.padR + 8}
                          y={y + 4}
                          textAnchor="start"
                          fill="var(--faint)"
                          fontSize="11"
                        >
                          {yv * tideChart.scaleM >= 0
                            ? `+${(yv * tideChart.scaleM).toFixed(0)} m`
                            : `${(yv * tideChart.scaleM).toFixed(0)} m`}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Local day dividers */}
                {tideChart.dayTicks.map((dt) => (
                  <g key={dt.label}>
                    <line
                      x1={dt.x}
                      x2={dt.x}
                      y1={tideChart.padT}
                      y2={tideChart.H - tideChart.padB}
                      stroke="var(--line)"
                      strokeWidth={1}
                    />
                    <text
                      x={dt.x}
                      y={tideChart.H - 12}
                      textAnchor="middle"
                      fill="var(--dim)"
                      fontSize="11"
                    >
                      {dt.label}
                    </text>
                  </g>
                ))}

                {/* Subtle shaded area and 2px indigo summed curve */}
                {tideChart.areaPoints && (
                  <polygon points={tideChart.areaPoints} fill="var(--accent)" opacity="0.08" />
                )}
                {tideChart.polyPoints && (
                  <polyline
                    points={tideChart.polyPoints}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                )}

                {/* Refined high/low tide extrema markers (clickable) */}
                {tideChart.extrema.map((ex, idx) => {
                  const cx = tideChart.xOf(ex.t);
                  const cy = tideChart.yOf(ex.relative);
                  const isHigh = ex.kind === "high";
                  return (
                    <circle
                      key={idx}
                      cx={cx}
                      cy={cy}
                      r={4.2}
                      fill={isHigh ? "var(--accent)" : "var(--panel)"}
                      stroke={isHigh ? "var(--panel)" : "var(--ok)"}
                      strokeWidth={1.6}
                      style={{ cursor: "pointer" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        jumpToTimestamp(
                          ex.t,
                          `${isHigh ? "High" : "Low"} tide (${fmtSigned(ex.relative, 1)}× EM)`,
                          true,
                        );
                      }}
                    >
                      <title>{`${isHigh ? "High tide" : "Low tide"} at ${formatAlmanacDayTime(ex.t, preset.startJd, preset.dayDays)}: ${fmtSigned(ex.relative, 1)}x Earth-Moon${ex.heightM !== null ? ` (${fmtSigned(ex.heightM, 1)} m)` : ""}`}</title>
                    </circle>
                  );
                })}

                {/* Vermilion live-clock cursor */}
                {cursorX !== null && cursorY !== null && (
                  <g>
                    <line
                      x1={cursorX}
                      x2={cursorX}
                      y1={tideChart.padT}
                      y2={tideChart.H - tideChart.padB}
                      stroke="var(--warm)"
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={cursorX}
                      cy={cursorY}
                      r={5}
                      fill="var(--warm)"
                      stroke="var(--panel)"
                      strokeWidth={1.5}
                    />
                  </g>
                )}

                {/* Axis unit annotations */}
                <text x={tideChart.padL} y={13} fill="var(--faint)" fontSize="10.5">
                  Relative tide (× Earth-Moon)
                </text>
                {tideChart.scaleM !== null && (
                  <text
                    x={tideChart.W - tideChart.padR}
                    y={13}
                    textAnchor="end"
                    fill="var(--faint)"
                    fontSize="10.5"
                  >
                    Equilibrium height (m)
                  </text>
                )}
              </svg>
            </div>

            {/* Clickable peak/trough jump chips */}
            <div className="row row--wrap" style={{ gap: "6px", alignItems: "center" }}>
              <span className="small dim">Jump to tidal alignment:</span>
              {topExtrema.map((ex, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="chip"
                  onClick={() =>
                    jumpToTimestamp(
                      ex.t,
                      `${ex.kind === "high" ? "High" : "Low"} tide (${fmtSigned(ex.relative, 1)}× EM)`,
                      true,
                    )
                  }
                >
                  {ex.kind === "high" ? "High" : "Low"}{" "}
                  {formatAlmanacDayTime(ex.t, preset.startJd, preset.dayDays)} (
                  {fmtSigned(ex.relative, 0)}×
                  {ex.heightM !== null ? ` / ${fmtSigned(ex.heightM, 0)} m` : ""})
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Fourth row: Seasons & Stars Export (6 cols) + Honest Model Disclosure (6 cols) */}
        <section className="tile s6" aria-label="Foundry Seasons and Stars export">
          <div className="tile__h">
            <b>EXPORT</b>
            <span>Foundry VTT Seasons &amp; Stars calendar</span>
            <i>{seasonsPack.summary.wholeYearDays} days/yr</i>
          </div>
          <div className="tile__b stack--sm">
            <p className="small">
              Export this world&apos;s orbital year, local clock length, and synodic moon cycles as
              a ready-to-import <strong>Seasons &amp; Stars</strong> calendar JSON file generated
              from the active Caelus <code>WorldFrame</code>.
            </p>
            <div className="kv-list">
              <div className="kv-row">
                <span className="lab">Calendar year</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {seasonsPack.summary.wholeYearDays} local days ({seasonsPack.summary.solarDayHours}{" "}
                  h/day)
                </span>
              </div>
              <div className="kv-row">
                <span className="lab">Leap rule</span>
                <span>{seasonsPack.summary.leapSummary}</span>
              </div>
              <div className="kv-row">
                <span className="lab">Moon cycles</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {seasonsPack.summary.moonCycles
                    .map((m) => `${m.name} (${m.cycleCalendarDays.toFixed(2)} d)`)
                    .join(" · ")}
                </span>
              </div>
            </div>
            <div className="row row--wrap" style={{ gap: "var(--sp-2)" }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={downloadSeasonsPack}>
                Download Seasons &amp; Stars JSON
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copySeasonsPack()}>
                Copy JSON
              </button>
              {exportStatus && (
                <span className="small dim" role="status" aria-live="polite">
                  {exportStatus}
                </span>
              )}
            </div>
          </div>
        </section>

        <section className="tile s6" aria-label="Model scope and verification disclosure">
          <div className="tile__h">
            <b>NOTE</b>
            <span>Renderer scope &amp; orbit verification</span>
            <i>
              {snapshot.diagnosis.valid ? "System valid" : `${snapshot.diagnosis.issues.length} issue(s)`}
            </i>
          </div>
          <div className="tile__b stack--sm">
            <div
              className="note"
              style={{
                background: "var(--marker)",
                border: "1px solid var(--line2)",
                borderRadius: "var(--r-ctl)",
                padding: "var(--sp-3)",
                color: "var(--text)",
              }}
            >
              Planetory draws the 3D globe and circular coplanar moon shadows; Caelus computes the
              sunrise and sunset timetable, eclipse contact windows, annual sky climate, and
              equilibrium tide from the reverse-mapped orbits. Planetory renders a fixed smoothstep
              shadow rim, so eclipse center timing agrees to under 0.01 deg while visual penumbra
              softness is approximate.
            </div>
            <div className="kv-list">
              <div className="kv-row">
                <span className="lab">Caelus diagnostics</span>
                <span style={{ color: snapshot.diagnosis.valid ? "var(--ok)" : "var(--warm)" }}>
                  {snapshot.diagnosis.valid
                    ? "Valid (0 Roche, Hill, or Kepler issues)"
                    : snapshot.diagnosis.issues.join("; ")}
                </span>
              </div>
              <div className="kv-row">
                <span className="lab">Moon Kepler clock lock</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {preset.secPerDay.toFixed(2)} s/day (spread{" "}
                  {preset.maxSecPerDayRelSpread.toExponential(1)})
                </span>
              </div>
              <div className="kv-row">
                <span className="lab">Live WebGL2 moon check</span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {alignmentDeg !== null
                    ? `${alignmentDeg.toFixed(6)}° max error at epoch`
                    : "Pending WebGL2 boot"}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </InstrumentWorkbench>
  );
}
