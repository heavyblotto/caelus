"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { J2000, skyClimate, type Engine } from "caelus";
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
import { skyPressuresOf } from "../../lib/sky-pressures";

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

/**
 * The home page's compact view of /worlds: the same four worlds, the same
 * Caelus sky and sky-selected AstrobotanyJS flora, in one tile with a preset
 * switch and a pause control. Everything else (scrubbers, eclipse jumps, the
 * static-sky comparison, the species table) stays on /worlds.
 *
 * The WebGPU runtime is a multi-megabyte bundle, so it loads only once the
 * stage is near the viewport.
 */
export default function WorldsMini() {
  const [presetId, setPresetId] = useState<string>(WORLD_DEMO_PRESETS[0].id);
  const [playing, setPlaying] = useState<boolean>(true);
  const [status, setStatus] = useState<"idle" | "booting" | "growing" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [grown, setGrown] = useState<GrownWorldInfo | null>(null);
  const [runtimeReady, setRuntimeReady] = useState<boolean>(false);
  const [near, setNear] = useState<boolean>(false);

  const preset: WorldDemoPreset = useMemo(
    () => WORLD_DEMO_PRESETS.find((p) => p.id === presetId) ?? WORLD_DEMO_PRESETS[0],
    [presetId],
  );

  const { engine, diagnosis, climate, pressures } = useMemo(() => {
    const eng = buildWorldEngine(embeddedData, preset);
    const clim = skyClimate(eng, preset.lat, preset.lon, {
      elevationM: preset.elevationM,
      bins: 24,
      samplesPerDay: 12,
    });
    return { engine: eng, diagnosis: diagnosePreset(preset), climate: clim, pressures: skyPressuresOf(clim) };
  }, [preset]);

  const [jd, setJd] = useState<number>(preset.startJd);
  const [sky, setSky] = useState<EvaluatedWorldSky>(() =>
    evaluateWorldSky(engine, preset, preset.startJd, diagnosis),
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<AstrobotanyStageHandle | null>(null);
  const engineRef = useRef<Engine>(engine);
  const presetRef = useRef<WorldDemoPreset>(preset);
  const diagnosisRef = useRef(diagnosis);
  const pressuresRef = useRef(pressures);
  const jdRef = useRef<number>(preset.startJd);
  const playingRef = useRef<boolean>(playing);
  const dayPhaseRef = useRef<number>(0);
  const grownKeyRef = useRef<string>("");

  engineRef.current = engine;
  presetRef.current = preset;
  diagnosisRef.current = diagnosis;
  pressuresRef.current = pressures;
  playingRef.current = playing;

  // Start paused for visitors who ask for reduced motion.
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  // Load the runtime only when the stage is close to the viewport.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  // Reset the clock when the world changes.
  useEffect(() => {
    jdRef.current = preset.startJd;
    setJd(preset.startJd);
    const ev = evaluateWorldSky(engine, preset, preset.startJd, diagnosis);
    setSky(ev);
    stageRef.current?.applySky(skyFrame(ev));
  }, [engine, preset, diagnosis]);

  // Mount the Three.js WebGPU + AstrobotanyJS runtime once.
  useEffect(() => {
    if (!near) return;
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
    };
  }, [near]);

  // Grow the flora for the active world, selected under its sky climate.
  useEffect(() => {
    const stage = stageRef.current;
    if (!runtimeReady || !stage) return;
    const key = `${preset.id}:${preset.defaultSeed}`;
    if (grownKeyRef.current === key) return;
    grownKeyRef.current = key;

    let cancelled = false;
    setStatus("growing");
    stage
      .loadPlanet(preset.planetName, preset.defaultSeed, { pressures })
      .then((info) => {
        if (cancelled) return;
        setGrown(info);
        const ev = evaluateWorldSky(engine, preset, jdRef.current, diagnosis);
        setSky(ev);
        stage.applySky(skyFrame(ev));
        if (ev.suns[0]) {
          stage.frameCameraToAzimuth(ev.suns[0].azimuthDeg, Math.max(8, ev.suns[0].altitudeApparentDeg));
        }
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [runtimeReady, preset, engine, diagnosis, pressures]);

  useEffect(() => {
    stageRef.current?.setPaused(!playing);
  }, [playing, runtimeReady]);

  // Simulation loop: Caelus evaluates the sky every frame, React reads it at about 9 Hz.
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let lastUi = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const stage = stageRef.current;
      if (playingRef.current && stage) {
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
  }, []);

  const sunsUp = sky.suns.filter((s) => s.aboveHorizon).length;
  const eclipsePct = Math.round(sky.eclipseFraction * 100);
  const regime =
    sky.eclipseFraction >= 0.96
      ? `Totality · ${eclipsePct}%`
      : sky.eclipseFraction > 0.01
        ? `Eclipse · ${eclipsePct}%`
        : regimeWords(sky.horizonRegime);

  return (
    <section
      className="tile tile--live worlds-mini"
      data-caption="manual"
      aria-label="A live alien world driven by Caelus"
    >
      <div className="tile__h">
        <b>WORLD</b>
        <span>
          Fig. 2. {preset.label}. Caelus computes the sky and solar insolation, and AstrobotanyJS
          selects and grows flora for that climate.
        </span>
        <i>
          <span
            className={`led ${status === "ready" ? "led--live" : status === "error" ? "led--bad" : "led--next"}`}
            aria-hidden="true"
          />
          {status === "ready"
            ? `${grown?.backend ?? "WebGPU"} live`
            : status === "error"
              ? "Renderer error"
              : status === "growing"
                ? "Growing flora"
                : "Loading runtime"}
        </i>
      </div>

      <div className="viz-toolbar row row--between row--wrap">
        <div className="preset-bar" role="group" aria-label="World">
          {WORLD_DEMO_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              aria-pressed={p.id === preset.id}
              onClick={() => setPresetId(p.id)}
            >
              {p.shortLabel}
            </button>
          ))}
        </div>
        <button type="button" className="chip" aria-pressed={!playing} onClick={() => setPlaying((v) => !v)}>
          {playing ? "Pause" : "Play"}
        </button>
      </div>

      <div className="worlds-stage-wrap worlds-stage-wrap--mini">
        <div ref={containerRef} className="worlds-canvas" aria-label="Interactive 3D alien world" />
        <div className="worlds-hud worlds-hud--tl">
          <div className="worlds-hud__credit mono">Flora: AstrobotanyJS (Adam Sturrock, MIT) · Sky: Caelus v0.27</div>
        </div>
        <div className="worlds-hud worlds-hud--tr">
          <span className="badge badge--ok mono">{regime}</span>
          <div className="worlds-hud__meta mono">
            <span>{regimeWords(sky.stage)}</span>
            <span>·</span>
            <span>{fmtLocalClock(jd, preset.dayDays)}</span>
          </div>
        </div>
        {status !== "ready" ? (
          <div className="worlds-overlay-status">
            <div className="worlds-overlay-box">
              <span className="mono small">
                {status === "error"
                  ? `The 3D renderer could not start (${error ?? "unknown error"}). The figures below are still computed locally.`
                  : status === "growing"
                    ? `Growing ${preset.planetName} flora for this climate...`
                    : "Loading the Three.js WebGPU and AstrobotanyJS runtime..."}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      <div className="telemetry" aria-label="Live sky figures for this world">
        <div className="telemetry__item">
          <span className="telemetry__label">Suns up</span>
          <span className="telemetry__val">
            {sunsUp} of {sky.suns.length}
          </span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Season</span>
          <span className="telemetry__val">{sky.seasonName}</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Yearly light</span>
          <span className="telemetry__val">{climate.insolation.mean.toFixed(2)} of a sun overhead</span>
        </div>
        <div className="telemetry__item">
          <span className="telemetry__label">Flora</span>
          <span className="telemetry__val">
            {grown ? `${grown.totalPlants} plants · ${grown.species.length} species` : "selecting"}
          </span>
        </div>
      </div>

      <div className="tile__f row row--between row--wrap">
        <span className="dim small">{preset.highlight}</span>
        <Link href={`/games?world=${encodeURIComponent(preset.id)}`} className="btn btn-secondary btn-sm">
          Open full world demo &rarr;
        </Link>
      </div>
    </section>
  );
}
