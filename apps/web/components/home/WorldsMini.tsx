"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { J2000, skyClimate, type Engine, type SkyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import {
  WORLD_DEMO_PRESETS,
  buildWorldEngine,
  diagnosePreset,
  evaluateWorldSky,
  type EvaluatedWorldSky,
  type WorldDemoPreset,
} from "../../lib/astrobotany-worlds";
import type { AstrobotanyStageHandle, GrownWorldInfo } from "../../lib/astrobotany-runtime-types";
import { skyPressuresOf, type SkyPressures } from "../../lib/sky-pressures";
import WorldsMiniFrame, { type WorldsMiniPresetInfo } from "./WorldsMiniFrame";
import { readLiveGate, whenLoadedAndIdle, type LiveGate } from "./worldsMiniGate";

type RuntimeModule = {
  mountAstrobotanyStage: (container: HTMLElement) => Promise<AstrobotanyStageHandle>;
};

/**
 * Most sky rotations per second the renderer is shown, as on /worlds: 0.5
 * keeps the sky to one brightness change a second, under the three-flash
 * limit of WCAG 2.3.1.
 */
const MAX_SKY_ROTATIONS_PER_SEC = 0.5;

const regimeWords = (r: string) => r.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function fmtLocalClock(jd: number, dayDays: number): string {
  const frac = (((jd - J2000) / Math.max(1e-6, dayDays)) % 1 + 1) % 1;
  const minsTotal = Math.floor(frac * 24 * 60);
  return `${String(Math.floor(minsTotal / 60)).padStart(2, "0")}:${String(minsTotal % 60).padStart(2, "0")} local`;
}

function skyFrame(ev: EvaluatedWorldSky) {
  return {
    mode: "caelus" as const,
    staticNight: false,
    effectiveDepressionDeg: ev.effectiveDepressionDeg,
    stage: ev.stage,
    season: ev.season,
    eclipseFraction: ev.eclipseFraction,
    suns: ev.suns,
    moons: ev.moons,
  };
}

interface WorldClimate {
  climate: SkyClimate;
  pressures: SkyPressures;
}

/** A world's climate is a pure function of its preset, so one computation serves the session. */
const climateCache = new Map<string, WorldClimate>();

function climateOf(engine: Engine, preset: WorldDemoPreset): WorldClimate {
  let hit = climateCache.get(preset.id);
  if (!hit) {
    const climate = skyClimate(engine, preset.lat, preset.lon, {
      elevationM: preset.elevationM,
      bins: 24,
      samplesPerDay: 12,
    });
    hit = { climate, pressures: skyPressuresOf(climate) };
    climateCache.set(preset.id, hit);
  }
  return hit;
}

const FRAME_PRESETS: readonly WorldsMiniPresetInfo[] = WORLD_DEMO_PRESETS.map((p) => ({
  id: p.id,
  label: p.label,
  shortLabel: p.shortLabel,
  highlight: p.highlight,
}));

export interface WorldsMiniProps {
  /** The world the shell was showing when this loaded. */
  initialPresetId?: string;
  /** The reader asked for the live world before this loaded. */
  startLive?: boolean;
  /** They asked with Play, so run it forward even under reduced motion. */
  startPlaying?: boolean;
}

/**
 * The home page's compact view of /worlds: the same four worlds, the same
 * Caelus sky and sky-selected AstrobotanyJS flora, in one tile with a preset
 * switch and a pause control. Everything else (scrubbers, eclipse jumps, the
 * static-sky comparison, the species table) stays on /worlds.
 *
 * The tile opens on a still of the world. The WebGPU runtime is a
 * multi-megabyte bundle, so it is fetched only when the stage is in view, the
 * page is loaded and idle, the tab is visible, and the reader has not asked
 * for less motion or less data (worldsMiniGate.ts); otherwise one control in
 * the tile starts it. The still fades out once the canvas has drawn the same
 * world, and the stage stops drawing whenever it cannot be seen.
 */
export default function WorldsMini({ initialPresetId, startLive = false, startPlaying = false }: WorldsMiniProps) {
  const [presetId, setPresetId] = useState<string>(() =>
    WORLD_DEMO_PRESETS.some((p) => p.id === initialPresetId) ? (initialPresetId as string) : WORLD_DEMO_PRESETS[0].id,
  );
  // Start paused for visitors who ask for reduced motion, unless they pressed Play.
  const [playing, setPlaying] = useState<boolean>(
    () =>
      startPlaying ||
      typeof window === "undefined" ||
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  const [wantLive, setWantLive] = useState<boolean>(startLive || startPlaying);
  const [status, setStatus] = useState<"booting" | "growing" | "ready" | "error">("booting");
  const [live, setLive] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [grown, setGrown] = useState<GrownWorldInfo | null>(null);
  const [runtimeReady, setRuntimeReady] = useState<boolean>(false);
  const [gate, setGate] = useState<LiveGate | null>(null);
  const [inView, setInView] = useState<boolean>(false);
  const [onScreen, setOnScreen] = useState<boolean>(false);
  const [tabVisible, setTabVisible] = useState<boolean>(true);
  const [climateReadyFor, setClimateReadyFor] = useState<string>("");

  const preset: WorldDemoPreset = useMemo(
    () => WORLD_DEMO_PRESETS.find((p) => p.id === presetId) ?? WORLD_DEMO_PRESETS[0],
    [presetId],
  );

  const { engine, diagnosis } = useMemo(
    () => ({ engine: buildWorldEngine(embeddedData, preset), diagnosis: diagnosePreset(preset) }),
    [preset],
  );

  // The year-long climate integral is the one slow computation here, so it runs
  // in an idle moment after the tile has rendered, not during it.
  const worldClimate: WorldClimate | null =
    climateReadyFor === preset.id || climateCache.has(preset.id) ? (climateCache.get(preset.id) ?? null) : null;
  const pressures = worldClimate?.pressures ?? null;

  useEffect(() => {
    if (climateCache.has(preset.id)) {
      setClimateReadyFor(preset.id);
      return;
    }
    return whenLoadedAndIdle(() => {
      climateOf(engine, preset);
      setClimateReadyFor(preset.id);
    }, 600);
  }, [engine, preset]);

  const [jd, setJd] = useState<number>(preset.startJd);
  const [sky, setSky] = useState<EvaluatedWorldSky>(() =>
    evaluateWorldSky(engine, preset, preset.startJd, diagnosis),
  );

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<AstrobotanyStageHandle | null>(null);
  const engineRef = useRef<Engine>(engine);
  const presetRef = useRef<WorldDemoPreset>(preset);
  const diagnosisRef = useRef(diagnosis);
  const jdRef = useRef<number>(preset.startJd);
  const dayPhaseRef = useRef<number>(0);
  const grownKeyRef = useRef<string>("");

  engineRef.current = engine;
  presetRef.current = preset;
  diagnosisRef.current = diagnosis;

  const seen = onScreen && tabVisible;

  useEffect(() => {
    setGate(readLiveGate());
    const onVisibility = () => setTabVisible(document.visibilityState !== "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Where the stage is: on screen at all (keep drawing), and properly in view (may start).
  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      setOnScreen(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        setOnScreen(e.isIntersecting);
        setInView(e.isIntersecting && e.intersectionRatio >= 0.25);
      },
      { threshold: [0, 0.25] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Start unasked only for a reader who can afford it, and only while they are looking.
  useEffect(() => {
    if (wantLive || !gate?.auto || !inView || !tabVisible) return;
    return whenLoadedAndIdle(() => setWantLive(true));
  }, [wantLive, gate, inView, tabVisible]);

  // Reset the clock when the world changes.
  useEffect(() => {
    jdRef.current = preset.startJd;
    dayPhaseRef.current = ((preset.startJd / preset.dayDays) % 1 + 1) % 1;
    setJd(preset.startJd);
    const ev = evaluateWorldSky(engine, preset, preset.startJd, diagnosis);
    setSky(ev);
    stageRef.current?.applySky(skyFrame(ev));
  }, [engine, preset, diagnosis]);

  // Mount the Three.js WebGPU + AstrobotanyJS runtime once it is wanted.
  useEffect(() => {
    if (!wantLive) return;
    let cancelled = false;
    let handle: AstrobotanyStageHandle | null = null;

    async function boot() {
      if (!containerRef.current) return;
      try {
        setStatus("booting");
        const runtimeUrl = "/demos/astrobotany-runtime.mjs";
        const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ runtimeUrl)) as RuntimeModule;
        if (cancelled || !containerRef.current) return;
        handle = await mod.mountAstrobotanyStage(containerRef.current);
        if (cancelled) {
          handle.dispose();
          return;
        }
        stageRef.current = handle;
        setRuntimeReady(true);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      }
    }
    void boot();

    return () => {
      cancelled = true;
      handle?.dispose();
      stageRef.current = null;
      grownKeyRef.current = "";
      setRuntimeReady(false);
      setLive(false);
    };
  }, [wantLive]);

  // Grow the flora for the active world, selected under its sky climate.
  useEffect(() => {
    const stage = stageRef.current;
    if (!runtimeReady || !stage || !pressures) return;
    const key = `${preset.id}:${preset.defaultSeed}`;
    if (grownKeyRef.current === key) return;
    grownKeyRef.current = key;

    let cancelled = false;
    let finished = false;
    setLive(false);
    setStatus("growing");
    stage
      .loadPlanet(preset.planetName, preset.defaultSeed, { pressures })
      .then(async (info) => {
        if (cancelled) return;
        setGrown(info);
        const ev = evaluateWorldSky(engine, preset, jdRef.current, diagnosis);
        setSky(ev);
        stage.applySky(skyFrame(ev));
        if (ev.suns[0]) {
          stage.frameCameraToAzimuth(ev.suns[0].azimuthDeg, Math.max(8, ev.suns[0].altitudeApparentDeg));
        }
        finished = true;
        setStatus("ready");
        // Two drawn frames: the first compiles the new plants' pipelines.
        await stage.nextFrame();
        await stage.nextFrame();
        if (!cancelled) setLive(true);
      })
      .catch((err) => {
        if (cancelled) return;
        finished = true;
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      });
    return () => {
      cancelled = true;
      if (!finished) grownKeyRef.current = "";
    };
  }, [runtimeReady, preset, engine, diagnosis, pressures]);

  // Draw and animate only while the stage can be seen.
  useEffect(() => {
    const stage = stageRef.current;
    if (!runtimeReady || !stage) return;
    stage.setRendering(seen);
    stage.setPaused(!playing || !seen);
  }, [playing, seen, runtimeReady]);

  // Simulation loop: Caelus evaluates the sky every frame, React reads it at about 9 Hz.
  // It runs from the moment the still gives way to the canvas, so the world moves on
  // from the frame the still showed, and stops with the drawing.
  useEffect(() => {
    if (!runtimeReady || !live || !playing || !seen) return;
    let rafId = 0;
    let last = performance.now();
    let lastUi = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const stage = stageRef.current;
      if (stage) {
        const p = presetRef.current;
        const rate = p.defaultRateDaysPerSec;
        jdRef.current += dt * rate;
        let skyJd = jdRef.current;
        if (rate / p.dayDays > MAX_SKY_ROTATIONS_PER_SEC) {
          dayPhaseRef.current = (dayPhaseRef.current + dt * MAX_SKY_ROTATIONS_PER_SEC) % 1;
          skyJd = (Math.floor(jdRef.current / p.dayDays) + dayPhaseRef.current) * p.dayDays;
        } else {
          dayPhaseRef.current = ((jdRef.current / p.dayDays) % 1 + 1) % 1;
        }
        const ev = evaluateWorldSky(engineRef.current, p, skyJd, diagnosisRef.current);
        stage.applySky(skyFrame(ev));
        if (now - lastUi > 110) {
          lastUi = now;
          setJd(jdRef.current);
          setSky(ev);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [runtimeReady, live, playing, seen]);

  const choosePreset = useCallback(
    (id: string) => {
      if (id !== presetId) setLive(false);
      setPresetId(id);
      setWantLive(true);
    },
    [presetId],
  );

  const toggleRun = useCallback(() => {
    if (!wantLive) {
      setWantLive(true);
      setPlaying(true);
    } else {
      setPlaying((v) => !v);
    }
  }, [wantLive]);

  const sunsUp = sky.suns.filter((s) => s.aboveHorizon).length;
  const eclipsePct = Math.round(sky.eclipseFraction * 100);
  const regime =
    sky.eclipseFraction >= 0.96
      ? `Totality · ${eclipsePct}%`
      : sky.eclipseFraction > 0.01
        ? `Eclipse · ${eclipsePct}%`
        : regimeWords(sky.horizonRegime);

  return (
    <WorldsMiniFrame
      stageRef={stageWrapRef}
      canvasRef={containerRef}
      presets={FRAME_PRESETS}
      presetId={preset.id}
      onPreset={choosePreset}
      running={wantLive && playing}
      onToggleRun={toggleRun}
      status={wantLive ? status : "still"}
      backend={grown?.backend}
      error={error}
      live={live}
      showRun={Boolean(!wantLive && gate && gate.canRun && !gate.auto)}
      onRun={() => setWantLive(true)}
      hud={{ regime, stage: regimeWords(sky.stage), clock: fmtLocalClock(jd, preset.dayDays) }}
      sunsUp={`${sunsUp} of ${sky.suns.length}`}
      season={sky.seasonName}
      yearlyLight={worldClimate ? `${worldClimate.climate.insolation.mean.toFixed(2)} of a sun overhead` : null}
      flora={
        grown && live
          ? `${grown.totalPlants} plants · ${grown.species.length} species`
          : wantLive && status !== "error"
            ? "selecting"
            : null
      }
    />
  );
}
