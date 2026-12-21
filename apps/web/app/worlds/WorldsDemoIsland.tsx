"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { J2000, skyClimate, type Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import CodeBlock from "../../components/CodeBlock";
import GraduatedRange from "../../components/motifs/GraduatedRange";
import {
  AFTER_CAELUS_SNIPPET,
  BEFORE_STATIC_SNIPPET,
  DROP_IN_BRIDGE_MODULE,
  WORLD_DEMO_PRESETS,
  buildWorldEngine,
  diagnosePreset,
  evaluateWorldSky,
  findNextEclipseWindow,
  type EclipseWindow,
  type EvaluatedWorldSky,
  type WorldDemoPreset,
} from "../../lib/astrobotany-worlds";
import type {
  AstrobotanyStageHandle,
  GrownWorldInfo,
} from "../../lib/astrobotany-runtime-types";
import { skyPressuresOf } from "../../lib/sky-pressures";
import {
  exoPlaSimSettings,
  planetClimateSandboxUrl,
  seasonsAndStarsPack,
} from "../../lib/world-exports";

type RuntimeModule = {
  mountAstrobotanyStage: (container: HTMLElement) => Promise<AstrobotanyStageHandle>;
};

type SkyMode = "caelus" | "static";

const ASTROBOTANY_REPO = "https://github.com/AdamJSturrock/AstrobotanyJS";
const ASTROBOTANY_STUDIO = "https://adamjsturrock.github.io/AstrobotanyJS/";
const PROCTHREETREE_REPO = "https://github.com/SamG-Coder/ProcThreeTree";

const regimeWords = (r: string) => r.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function fmtDeg(v: number, digits = 1): string {
  const sign = v >= 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}°`;
}

function fmtCountdown(daysDelta: number): string {
  const totalSec = Math.max(0, Math.round(daysDelta * 86400));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function fmtLocalClock(jd: number, dayDays: number): string {
  const frac = (((jd - J2000) / Math.max(1e-6, dayDays)) % 1 + 1) % 1;
  const minsTotal = Math.floor(frac * 24 * 60);
  const h = Math.floor(minsTotal / 60);
  const m = minsTotal % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")} local`;
}

function fmtYearDay(jd: number, yearDays: number): string {
  const day = (((jd - J2000) % yearDays) + yearDays) % yearDays;
  return `Day ${day.toFixed(1)} / ${yearDays.toFixed(0)}`;
}

/**
 * Most sky rotations per second the renderer is shown. A full rotation is one
 * bright and one dark phase, so 0.5 keeps the sky to one brightness change a
 * second, under the three-flash limit of WCAG 2.3.1, at any playback speed.
 */
const MAX_SKY_ROTATIONS_PER_SEC = 0.5;

const UNIFORM_MAPPING = [
  {
    astro: "DirectionalLight[0..n] + world.sun",
    caelus: "sceneGeometry().suns[i] (az, altApp, fluxWeight)",
    effect: "Moves physical sun disc(s), dual colored shadows, and frost-grain glint direction",
  },
  {
    astro: "world.glow.value",
    caelus: "effectiveDepressionDeg + eclipseFraction",
    effect: "Flares bioluminescence automatically during twilight, night, and eclipse totality",
  },
  {
    astro: "setSeason(0..4)",
    caelus: "topocentricWorldAzAlt().lonDeg vs equinoxLonDeg",
    effect: "Drives Flush, Bloom, Spore, and Dormant phenology from true orbital phase",
  },
  {
    astro: "scene.background / scene.fog / HemisphereLight",
    caelus: "multiBody.stage + effectiveDepressionDeg + eclipse",
    effect: "Replaces the binary N key with continuous atmospheric twilight and totality darkening",
  },
  {
    astro: "Moon occultation + HUD lookahead",
    caelus: "when(engine, inEclipse(sunId, moonId, lat, lon))",
    effect: "Nyquist-safe eclipse window finder that never misses fast or grazing moon transits",
  },
  {
    astro: "Author-time world validation",
    caelus: "diagnoseSyntheticSystem() + validateWorldFrame()",
    effect: "Checks Roche limits, Hill spheres, Kepler's third law, and super-refraction at build time",
  },
  {
    astro: "planet.starTemperature",
    caelus: "skyClimate().spectrum.meanTempK",
    effect: "Tints planet pigments using the combined spectrum of starlight reaching the site",
  },
  {
    astro: "Which genomes are planted (evolvePlanet + fitnessOf)",
    caelus: "skyClimate() light, seasons, nights, eclipses, tide",
    effect: "Chooses seven species that fit the planet and the site's sky, so orbit and latitude change what grows",
  },
] as const;

/**
 * `embedded`: the island sits under a page that has its own H1 (Games), so its
 * heading drops to H2.
 */
export default function WorldsDemoIsland({ embedded = false }: { embedded?: boolean } = {}) {
  const Heading = embedded ? "h2" : "h1";
  const [presetId, setPresetId] = useState<string>(WORLD_DEMO_PRESETS[0].id);
  const [skyMode, setSkyMode] = useState<SkyMode>("caelus");
  const [staticNight, setStaticNight] = useState<boolean>(false);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speedMul, setSpeedMul] = useState<number>(1);
  const [seedOffset, setSeedOffset] = useState<number>(0);

  const [stageStatus, setStageStatus] = useState<"booting" | "growing" | "ready" | "error">("booting");
  const [runtimeReady, setRuntimeReady] = useState<boolean>(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [grownInfo, setGrownInfo] = useState<GrownWorldInfo | null>(null);
  const [copiedBridge, setCopiedBridge] = useState<boolean>(false);
  const [copiedExoPlaSim, setCopiedExoPlaSim] = useState<boolean>(false);
  const [copiedCalendar, setCopiedCalendar] = useState<boolean>(false);

  // Latitude chosen for the site, remembered against the world it was chosen on:
  // switching world falls back to that world's own site.
  const [siteChoice, setSiteChoice] = useState<{ presetId: string; lat: number } | null>(null);
  const siteLat = siteChoice && siteChoice.presetId === presetId ? siteChoice.lat : null;

  const basePreset: WorldDemoPreset = useMemo(
    () => WORLD_DEMO_PRESETS.find((p) => p.id === presetId) ?? WORLD_DEMO_PRESETS[0],
    [presetId],
  );
  // The site the sky is evaluated at and the flora is selected for.
  const preset: WorldDemoPreset = useMemo(
    () => (siteLat === null || siteLat === basePreset.lat ? basePreset : { ...basePreset, lat: siteLat }),
    [basePreset, siteLat],
  );

  // Build Caelus v0.27 world engine and diagnosis synchronously for the active preset
  const { engine, diagnosis, initialEclipse, climate, pressures, pcsHandoff, exoPlaSim, calendarPack } =
    useMemo(() => {
      const diag = diagnosePreset(preset);
      const eng = buildWorldEngine(embeddedData, preset);
      const ecl = findNextEclipseWindow(eng, preset, preset.startJd - 0.02, 18);
      // What this sky delivers to the site over a full year, and what that asks of a plant.
      const clim = skyClimate(eng, preset.lat, preset.lon, {
        elevationM: preset.elevationM,
        bins: 24,
        samplesPerDay: 12,
      });
      return {
        engine: eng,
        diagnosis: diag,
        initialEclipse: ecl,
        climate: clim,
        pressures: skyPressuresOf(clim),
        pcsHandoff: planetClimateSandboxUrl(preset, clim),
        exoPlaSim: exoPlaSimSettings(preset, clim),
        calendarPack: seasonsAndStarsPack(preset, eng),
      };
    }, [preset]);

  const [jd, setJd] = useState<number>(preset.startJd);
  const [eclipseWin, setEclipseWin] = useState<EclipseWindow | null>(initialEclipse);

  // Keep mutable refs for the 60 fps simulation loop without re-binding RAF
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<AstrobotanyStageHandle | null>(null);
  const engineRef = useRef<Engine>(engine);
  const presetRef = useRef<WorldDemoPreset>(preset);
  const diagnosisRef = useRef(diagnosis);
  const pressuresRef = useRef(pressures);
  const jdRef = useRef<number>(preset.startJd);
  const skyModeRef = useRef<SkyMode>(skyMode);
  const staticNightRef = useRef<boolean>(staticNight);
  const playingRef = useRef<boolean>(playing);
  const speedMulRef = useRef<number>(speedMul);
  const dayPhaseRef = useRef<number>(0);

  engineRef.current = engine;
  presetRef.current = preset;
  diagnosisRef.current = diagnosis;
  pressuresRef.current = pressures;
  skyModeRef.current = skyMode;
  staticNightRef.current = staticNight;
  playingRef.current = playing;
  speedMulRef.current = speedMul;

  // Read optional ?world=<presetId> query param on first client mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = new URLSearchParams(window.location.search).get("world");
    if (w && WORLD_DEMO_PRESETS.some((p) => p.id === w)) {
      setPresetId(w);
    }
  }, []);

  // Start paused for visitors who ask for reduced motion
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlaying(false);
      stageRef.current?.setPaused(true);
    }
  }, []);

  // Reset clock and eclipse cache whenever preset changes
  useEffect(() => {
    jdRef.current = preset.startJd;
    setJd(preset.startJd);
    setEclipseWin(initialEclipse);
    setSeedOffset(0);
  }, [preset, initialEclipse]);

  // Live evaluated sky snapshot (SSR-safe initial render + throttled live updates)
  const [skyEval, setSkyEval] = useState<EvaluatedWorldSky>(() =>
    evaluateWorldSky(engine, preset, preset.startJd, diagnosis),
  );

  // Sync immediate evaluation when preset or manual jd changes
  useEffect(() => {
    const ev = evaluateWorldSky(engine, preset, jdRef.current, diagnosis);
    setSkyEval(ev);
    stageRef.current?.applySky({
      mode: skyMode,
      staticNight,
      effectiveDepressionDeg: ev.effectiveDepressionDeg,
      stage: ev.stage,
      season: ev.season,
      eclipseFraction: ev.eclipseFraction,
      suns: ev.suns,
      moons: ev.moons,
    });
  }, [engine, preset, diagnosis, skyMode, staticNight]);

  // Mount lazy Three.js WebGPU + AstrobotanyJS runtime once on client
  useEffect(() => {
    let cancelled = false;
    let handle: AstrobotanyStageHandle | null = null;

    async function boot() {
      if (!containerRef.current) return;
      try {
        setStageStatus("booting");
        const runtimeUrl = "/demos/astrobotany-runtime.mjs";
        const mod = (await import(
          /* webpackIgnore: true */ /* @vite-ignore */ runtimeUrl
        )) as RuntimeModule;
        if (cancelled || !containerRef.current) return;

        handle = await mod.mountAstrobotanyStage(containerRef.current);
        if (cancelled) {
          handle.dispose();
          return;
        }
        stageRef.current = handle;

        setStageStatus("growing");
        const activePreset = presetRef.current;
        const bootSeed = activePreset.defaultSeed;
        mountedPresetKeyRef.current = `${activePreset.id}:${activePreset.lat}:${bootSeed}`;
        const info = await handle.loadPlanet(activePreset.planetName, bootSeed, {
          pressures: pressuresRef.current,
        });
        if (cancelled) return;
        setGrownInfo(info);

        const ev = evaluateWorldSky(
          engineRef.current,
          activePreset,
          jdRef.current,
          diagnosisRef.current,
        );
        setSkyEval(ev);
        handle.applySky({
          mode: skyModeRef.current,
          staticNight: staticNightRef.current,
          effectiveDepressionDeg: ev.effectiveDepressionDeg,
          stage: ev.stage,
          season: ev.season,
          eclipseFraction: ev.eclipseFraction,
          suns: ev.suns,
          moons: ev.moons,
        });
        if (ev.suns[0]) {
          handle.frameCameraToAzimuth(ev.suns[0].azimuthDeg, ev.suns[0].altitudeApparentDeg);
        }
        setStageStatus("ready");
        setRuntimeReady(true);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setStageError(msg);
        setStageStatus("error");
      }
    }

    void boot();

    return () => {
      cancelled = true;
      if (handle) {
        handle.dispose();
      }
      stageRef.current = null;
    };
  }, []);

  // Stop drawing while the stage is off screen or the tab is hidden.
  useEffect(() => {
    const el = containerRef.current;
    if (!runtimeReady || !el || typeof IntersectionObserver === "undefined") return;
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
  }, [runtimeReady]);

  // Re-grow AstrobotanyJS forest when preset or seedOffset changes after initial boot
  const mountedPresetKeyRef = useRef<string>("");
  useEffect(() => {
    if (!runtimeReady || !stageRef.current) return;
    const key = `${preset.id}:${preset.lat}:${preset.defaultSeed + seedOffset}`;
    if (mountedPresetKeyRef.current === key) return;
    mountedPresetKeyRef.current = key;

    let cancelled = false;
    setStageStatus("growing");
    stageRef.current
      .loadPlanet(preset.planetName, preset.defaultSeed + seedOffset, { pressures })
      .then((info) => {
        if (cancelled) return;
        setGrownInfo(info);
        const ev = evaluateWorldSky(engine, preset, jdRef.current, diagnosis);
        setSkyEval(ev);
        stageRef.current?.applySky({
          mode: skyModeRef.current,
          staticNight: staticNightRef.current,
          effectiveDepressionDeg: ev.effectiveDepressionDeg,
          stage: ev.stage,
          season: ev.season,
          eclipseFraction: ev.eclipseFraction,
          suns: ev.suns,
          moons: ev.moons,
        });
        if (ev.suns[0]) {
          stageRef.current?.frameCameraToAzimuth(
            ev.suns[0].azimuthDeg,
            ev.suns[0].altitudeApparentDeg,
          );
        }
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
  }, [runtimeReady, preset, seedOffset, engine, diagnosis, pressures]);

  // 60 fps Caelus simulation loop driving Three.js lights/uniforms + 10 Hz React telemetry
  useEffect(() => {
    let rafId = 0;
    let lastFrameMs = performance.now();
    let lastUiMs = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastFrameMs) / 1000));
      lastFrameMs = now;

      if (playingRef.current && skyModeRef.current === "caelus" && stageRef.current) {
        const rate = presetRef.current.defaultRateDaysPerSec * speedMulRef.current;
        jdRef.current += dtSec * rate;

        // When the clock runs faster than the sky may safely turn, the year
        // still advances at full speed but the time of day shown advances at
        // the capped rate, so seasons sweep without strobing day and night.
        const dayDays = presetRef.current.dayDays;
        let skyJd = jdRef.current;
        if (rate / dayDays > MAX_SKY_ROTATIONS_PER_SEC) {
          dayPhaseRef.current = (dayPhaseRef.current + dtSec * MAX_SKY_ROTATIONS_PER_SEC) % 1;
          skyJd = (Math.floor(jdRef.current / dayDays) + dayPhaseRef.current) * dayDays;
        } else {
          dayPhaseRef.current = ((jdRef.current / dayDays) % 1 + 1) % 1;
        }

        const ev = evaluateWorldSky(
          engineRef.current,
          presetRef.current,
          skyJd,
          diagnosisRef.current,
        );
        stageRef.current.applySky({
          mode: "caelus",
          staticNight: staticNightRef.current,
          effectiveDepressionDeg: ev.effectiveDepressionDeg,
          stage: ev.stage,
          season: ev.season,
          eclipseFraction: ev.eclipseFraction,
          suns: ev.suns,
          moons: ev.moons,
        });

        if (now - lastUiMs > 110) {
          lastUiMs = now;
          setJd(jdRef.current);
          setSkyEval(ev);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const applyManualJd = useCallback(
    (nextJd: number) => {
      jdRef.current = nextJd;
      setJd(nextJd);
      const ev = evaluateWorldSky(engine, preset, nextJd, diagnosis);
      setSkyEval(ev);
      stageRef.current?.applySky({
        mode: skyMode,
        staticNight,
        effectiveDepressionDeg: ev.effectiveDepressionDeg,
        stage: ev.stage,
        season: ev.season,
        eclipseFraction: ev.eclipseFraction,
        suns: ev.suns,
        moons: ev.moons,
      });
    },
    [engine, preset, diagnosis, skyMode, staticNight],
  );

  const jumpToEclipse = useCallback(() => {
    const win =
      eclipseWin && eclipseWin.endJd > jdRef.current - 0.05
        ? eclipseWin
        : findNextEclipseWindow(engine, preset, jdRef.current, 18);
    if (!win) return;
    setEclipseWin(win);
    setSkyMode("caelus");
    // Land 6 simulated minutes before first contact so the transit unfolds right in front of the viewer
    const targetJd = win.startJd - 6 / 1440;
    applyManualJd(targetJd);
    const peakEv = evaluateWorldSky(engine, preset, win.peakJd, diagnosis);
    if (peakEv.suns[0]) {
      stageRef.current?.frameCameraToAzimuth(
        peakEv.suns[0].azimuthDeg,
        Math.max(8, peakEv.suns[0].altitudeApparentDeg),
      );
    }
    setSpeedMul(1);
    setPlaying(true);
  }, [eclipseWin, engine, preset, diagnosis, applyManualJd]);

  const lookAtPrimaryStar = useCallback(() => {
    const s0 = skyEval.suns[0];
    if (!s0) return;
    stageRef.current?.frameCameraToAzimuth(
      s0.azimuthDeg,
      Math.max(8, s0.altitudeApparentDeg),
    );
  }, [skyEval]);

  const handleCopyBridge = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(DROP_IN_BRIDGE_MODULE);
      setCopiedBridge(true);
      setTimeout(() => setCopiedBridge(false), 1800);
    } catch {
      // Clipboard blocked in non-secure context; ignore silently
    }
  }, []);

  const handleDownloadBridge = useCallback(() => {
    const blob = new Blob([DROP_IN_BRIDGE_MODULE], { type: "text/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "caelus-sky.mjs";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const handleCopyExoPlaSim = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(exoPlaSim.copyText);
      setCopiedExoPlaSim(true);
      setTimeout(() => setCopiedExoPlaSim(false), 1800);
    } catch {
      // Clipboard blocked in non-secure context; ignore silently
    }
  }, [exoPlaSim.copyText]);

  const handleCopyCalendar = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(calendarPack.json);
      setCopiedCalendar(true);
      setTimeout(() => setCopiedCalendar(false), 1800);
    } catch {
      // Clipboard blocked in non-secure context; ignore silently
    }
  }, [calendarPack.json]);

  const handleDownloadCalendar = useCallback(() => {
    const blob = new Blob([calendarPack.json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = calendarPack.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [calendarPack.json, calendarPack.filename]);

  // Scrubber fractions
  const dayOffsetFrac = (((jd - preset.startJd) / preset.dayDays) % 1 + 1) % 1;
  const yearFrac = (((jd - J2000) / preset.yearDays) % 1 + 1) % 1;

  // Eclipse HUD status
  const eclipseBanner = useMemo(() => {
    if (skyMode === "static") return { label: "Static sky stub", tone: "muted" as const };
    if (skyEval.eclipseFraction >= 0.96) {
      return { label: `Totality · ${(skyEval.eclipseFraction * 100).toFixed(0)}%`, tone: "warm" as const };
    }
    if (skyEval.eclipseFraction > 0.01) {
      return { label: `Eclipse · ${(skyEval.eclipseFraction * 100).toFixed(0)}%`, tone: "warm" as const };
    }
    if (eclipseWin && eclipseWin.startJd > jd) {
      return { label: `Next eclipse in ${fmtCountdown(eclipseWin.startJd - jd)}`, tone: "accent" as const };
    }
    return { label: regimeWords(skyEval.horizonRegime), tone: "ok" as const };
  }, [skyMode, skyEval.eclipseFraction, skyEval.horizonRegime, eclipseWin, jd]);

  return (
    <div className="bench" id="worlds">
      <header className="head">
        <div>
          <span className="lab">
            <span className="led led--live" aria-hidden="true" />
            Live integration · Caelus v0.27 and AstrobotanyJS
          </span>
          <Heading>Live alien worlds with Caelus and AstrobotanyJS</Heading>
        </div>
        <div className="stack--sm">
          <p>
            This demo integrates Caelus <code>v0.27</code> (<code>WorldFrame</code>,{" "}
            <code>SyntheticSystem</code>, <code>sceneGeometry</code>, and{" "}
            <code>when(inEclipse)</code>) into{" "}
            <a href={ASTROBOTANY_REPO} target="_blank" rel="noreferrer">
              AstrobotanyJS
            </a>
            , Adam Sturrock&apos;s MIT-licensed procedural alien flora engine for Three.js WebGPU.
            The <code>skyClimate</code> function summarizes a full year of sunlight, seasons,
            eclipses, and tides at the chosen latitude, and the page selects seven species that
            match those conditions. Change the site latitude to see the species list update, toggle
            between the original static sky and the live Caelus sky below, or download the drop-in{" "}
            <code>caelus-sky.mjs</code> adapter for your own scenes.
          </p>
          <div className="row row--wrap">
            <a
              href={ASTROBOTANY_STUDIO}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
            >
              Open AstrobotanyJS Studio
            </a>
            <a href="#drop-in-kit" className="btn btn-primary btn-sm">
              Drop-in adapter kit
            </a>
            <a href="#attribution" className="btn btn-secondary btn-sm">
              MIT attribution
            </a>
          </div>
        </div>
      </header>

      {/* Primary 12-column live WebGPU / WebGL2 stage */}
      <section className="tile s12 tile--live">
        <div className="tile__h">
          <b>W-01</b>
          <span>
            {preset.planetName} · {preset.highlight}
          </span>
          <i>
            <span
              className={`led ${stageStatus === "ready" ? "led--live" : stageStatus === "error" ? "led--bad" : "led--next"}`}
              aria-hidden="true"
            />
            {stageStatus === "ready"
              ? `${grownInfo?.backend ?? "WebGPU"} live`
              : stageStatus === "growing"
                ? "Growing AstrobotanyJS flora..."
                : stageStatus === "error"
                  ? "Renderer error"
                  : "Loading Three.js runtime..."}
          </i>
        </div>

        {/* Preset bar + Caelus vs. Static Sky A/B switcher */}
        <div className="tile__b worlds-toolbar">
          <div className="preset-bar" role="tablist" aria-label="World presets">
            {WORLD_DEMO_PRESETS.map((p) => {
              const active = p.id === preset.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`chip preset-chip${active ? " chip--active" : ""}`}
                  onClick={() => setPresetId(p.id)}
                >
                  {p.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="worlds-mode-switch" role="group" aria-label="Sky engine comparison">
            <button
              type="button"
              className={`btn btn-sm ${skyMode === "caelus" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setSkyMode("caelus")}
            >
              Caelus v0.27 sky
            </button>
            <button
              type="button"
              className={`btn btn-sm ${skyMode === "static" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setSkyMode("static")}
            >
              Original static sky
            </button>
            {skyMode === "static" ? (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setStaticNight((n) => !n)}
              >
                {staticNight ? "Static: night (N)" : "Static: day (N)"}
              </button>
            ) : null}
          </div>
        </div>

        {/* Full-width 3D canvas with crisp Workbench HUD overlays */}
        <div className="tile__b--flush worlds-stage-wrap">
          <div ref={containerRef} className="worlds-canvas" aria-label="Interactive 3D alien world" />

          {/* Top-left HUD: Attribution + WorldDiagnosis */}
          <div className="worlds-hud worlds-hud--tl">
            <div className="worlds-hud__row">
              <span className="badge badge--ok mono">
                Diagnosis: {diagnosis.valid ? "valid, 0 issues" : `${diagnosis.issues.length} issues`}
              </span>
              {grownInfo ? (
                <span className="badge badge--muted mono">
                  {grownInfo.totalPlants} plants · {grownInfo.species.length} species · {grownInfo.buildMs} ms
                </span>
              ) : null}
            </div>
            <div className="worlds-hud__credit mono">
              Flora: AstrobotanyJS (Adam Sturrock, MIT) · Sky: Caelus v0.27
            </div>
          </div>

          {/* Top-right HUD: Eclipse / Horizon regime + local sky state */}
          <div className="worlds-hud worlds-hud--tr">
            <span className={`badge badge--${eclipseBanner.tone} mono`}>
              {eclipseBanner.label}
            </span>
            <div className="worlds-hud__meta mono">
              <span>{skyMode === "static" ? "static stub" : regimeWords(skyEval.stage)}</span>
              <span>·</span>
              <span>{fmtLocalClock(jd, preset.dayDays)}</span>
              <span>·</span>
              <span>
                {skyMode === "static" ? "Season 1.00 (locked)" : `${skyEval.seasonName} (${skyEval.season.toFixed(2)})`}
              </span>
            </div>
          </div>

          {/* Loading or error veil */}
          {stageStatus !== "ready" ? (
            <div className="worlds-overlay-status">
              <div className="worlds-overlay-box">
                <span className="mono small">
                  {stageStatus === "error"
                    ? `3D renderer could not initialize (${stageError ?? "unknown error"}). Live Caelus telemetry below still computes locally.`
                    : stageStatus === "growing"
                      ? `Growing procedural ${preset.planetName} flora via AstrobotanyJS...`
                      : "Loading standalone Three.js WebGPU + AstrobotanyJS runtime..."}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Playback, quick jumps, and synchronized diurnal + orbital scrubbers */}
        <div className="tile__b worlds-controls">
          <div className="worlds-controls__actions">
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => {
                setPlaying((p) => {
                  const next = !p;
                  stageRef.current?.setPaused(!next);
                  return next;
                });
              }}
            >
              {playing ? "Pause" : "Play"}
            </button>

            <div className="seg" role="group" aria-label="Simulation speed">
              {[
                { label: "1x", value: 1 },
                { label: "10x", value: 10 },
                { label: "60x", value: 60 },
                { label: "Year", value: Math.max(120, Math.round(preset.yearDays / 18 / preset.defaultRateDaysPerSec)) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={speedMul === opt.value ? "is-active" : undefined}
                  onClick={() => {
                    setSpeedMul(opt.value);
                    setPlaying(true);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {preset.eclipsePair ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={jumpToEclipse}>
                Jump to eclipse
              </button>
            ) : null}

            <button type="button" className="btn btn-sm btn-secondary" onClick={lookAtPrimaryStar}>
              Aim at star
            </button>

            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setSeedOffset((s) => s + 1)}
            >
              Re-seed flora
            </button>

            <div className="seg" role="group" aria-label="Site latitude">
              {[...new Set([basePreset.lat, 0, 35, 70])].map((lat) => (
                <button
                  key={lat}
                  type="button"
                  className={preset.lat === lat ? "is-active" : undefined}
                  title={lat === basePreset.lat ? "This world's demo site" : "Move the site and reselect the flora"}
                  onClick={() => setSiteChoice({ presetId, lat })}
                >
                  {lat === 0 ? "Equator" : `${Math.abs(lat)}°${lat < 0 ? "S" : "N"}`}
                </button>
              ))}
            </div>
          </div>

          <div className="worlds-scrubbers">
            <label className="worlds-scrubber">
              <span className="mono small">
                <b>Local day</b> · {fmtLocalClock(jd, preset.dayDays)}
              </span>
              <GraduatedRange
                divisions={24}
                major={6}
                labels={["0h", "6h", "12h", "18h", "24h"]}
                min={0}
                max={1}
                step={0.0005}
                value={dayOffsetFrac}
                onChange={(e) => {
                  const f = Number(e.target.value);
                  const baseDay = Math.floor((jd - preset.startJd) / preset.dayDays);
                  applyManualJd(preset.startJd + (baseDay + f) * preset.dayDays);
                }}
              />
            </label>

            <label className="worlds-scrubber">
              <span className="mono small">
                <b>Orbital year (setSeason)</b> · {fmtYearDay(jd, preset.yearDays)} · {skyEval.seasonName}
              </span>
              <GraduatedRange
                divisions={20}
                major={5}
                labels={["Start of year", "", "Mid-year", "", "End"]}
                min={0}
                max={1}
                step={0.001}
                value={yearFrac}
                onChange={(e) => {
                  const f = Number(e.target.value);
                  const baseYear = Math.floor((jd - J2000) / preset.yearDays);
                  applyManualJd(J2000 + (baseYear + f) * preset.yearDays);
                }}
              />
            </label>
          </div>
        </div>

        <div className="tile__f row row--between row--wrap">
          <span className="dim small">{preset.summary}</span>
          <span className="mono small dim">
            Drag to orbit · Scroll to zoom · Hover ground for AstrobotanyJS footsteps
          </span>
        </div>
      </section>

      {/* Live Caelus Telemetry */}
      <article className="tile s6">
        <div className="tile__h">
          <b>W-02</b>
          <span>Caelus v0.27 sky geometry</span>
          <i className="mono">{preset.world.id}</i>
        </div>
        <div className="tile__b stack">
          <div className="stat-grid">
            <div className="stat-cell">
              <span className="stat-cell__k">Horizon regime</span>
              <span className="stat-cell__v mono">{skyEval.horizonRegime}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-cell__k">Composite stage</span>
              <span className="stat-cell__v mono">{skyEval.stage}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-cell__k">Effective depression</span>
              <span className="stat-cell__v mono">{fmtDeg(skyEval.effectiveDepressionDeg, 2)}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-cell__k">Eclipse occultation</span>
              <span className="stat-cell__v mono">{(skyEval.eclipseFraction * 100).toFixed(1)}%</span>
            </div>
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Body</th>
                  <th>Kind</th>
                  <th>Alt (app)</th>
                  <th>Azimuth</th>
                  <th>Diam</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody className="mono">
                {skyEval.suns.map((s) => (
                  <tr key={s.id}>
                    <td>{s.id}</td>
                    <td>sun · {s.effectiveTempK} K</td>
                    <td>{fmtDeg(s.altitudeApparentDeg)}</td>
                    <td>{s.azimuthDeg.toFixed(1)}°</td>
                    <td>{s.angularDiameterDeg.toFixed(2)}°</td>
                    <td>
                      {s.eclipseFraction > 0.01
                        ? `eclipsed ${(s.eclipseFraction * 100).toFixed(0)}%`
                        : s.aboveHorizon
                          ? `flux ${s.fluxWeight.toFixed(2)}`
                          : "below horizon"}
                    </td>
                  </tr>
                ))}
                {skyEval.moons.map((m) => (
                  <tr key={m.id}>
                    <td>{m.id}</td>
                    <td>moon</td>
                    <td>{fmtDeg(m.altitudeApparentDeg)}</td>
                    <td>{m.azimuthDeg.toFixed(1)}°</td>
                    <td>{m.angularDiameterDeg.toFixed(2)}°</td>
                    <td>{m.aboveHorizon ? `illum ${(m.illum * 100).toFixed(0)}%` : "below horizon"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {eclipseWin ? (
            <div className="callout mono small">
              when(inEclipse): contact at JD {eclipseWin.startJd.toFixed(4)} · duration{" "}
              {eclipseWin.durationMinutes.toFixed(1)} min · peak {(eclipseWin.maxFraction * 100).toFixed(1)}%
            </div>
          ) : null}
        </div>
      </article>

      {/* Live AstrobotanyJS Uniforms & Grown Species */}
      <article className="tile s6">
        <div className="tile__h">
          <b>W-03</b>
          <span>AstrobotanyJS live uniforms and flora</span>
          <i className="mono">src/three/material.js</i>
        </div>
        <div className="tile__b stack">
          <div className="stat-grid">
            <div className="stat-cell">
              <span className="stat-cell__k">world.glow.value</span>
              <span className="stat-cell__v mono">
                {skyMode === "static" ? (staticNight ? "2.60" : "1.00") : skyEval.glowValue.toFixed(2)}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-cell__k">setSeason(s)</span>
              <span className="stat-cell__v mono">
                {skyMode === "static"
                  ? "1.00 (Bloom)"
                  : `${skyEval.season.toFixed(2)} (${skyEval.seasonName})`}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-cell__k">Star temp (planet)</span>
              <span className="stat-cell__v mono">
                {grownInfo ? `${grownInfo.starTempK} K` : `${Object.values(preset.sunTempsK)[0]} K`}
              </span>
            </div>
            <div className="stat-cell">
              <span className="stat-cell__k">Gravity</span>
              <span className="stat-cell__v mono">
                {grownInfo ? `${grownInfo.gravityG} g` : "preset"}
              </span>
            </div>
          </div>

          <div className="stack--sm">
            <span className="field__label">
              Sky climate at {Math.abs(preset.lat)}°{preset.lat < 0 ? "S" : "N"} over one year (Caelus skyClimate)
            </span>
            <div className="stat-grid">
              <div className="stat-cell">
                <span className="stat-cell__k">Light on the ground</span>
                <span className="stat-cell__v mono">{climate.insolation.mean.toFixed(2)} of a sun overhead</span>
              </div>
              <div className="stat-cell">
                <span className="stat-cell__k">Seasonal swing</span>
                <span className="stat-cell__v mono">{(climate.insolation.seasonality * 100).toFixed(0)}%</span>
              </div>
              <div className="stat-cell">
                <span className="stat-cell__k">Lit share of the day</span>
                <span className="stat-cell__v mono">
                  {(climate.photoperiod.min * 100).toFixed(0)}% to {(climate.photoperiod.max * 100).toFixed(0)}%
                </span>
              </div>
              <div className="stat-cell">
                <span className="stat-cell__k">Tide (Earth's Moon = 1)</span>
                <span className="stat-cell__v mono">
                  {climate.tide.totalMean >= 100
                    ? Math.round(climate.tide.totalMean).toLocaleString("en-US")
                    : climate.tide.totalMean.toFixed(1)}
                </span>
              </div>
            </div>
          </div>

          <div className="stack--sm">
            <span className="field__label">
              Species selected for this planet under this sky (AstrobotanyJS genomes)
            </span>
            <p className="dim small">
              Plant genomes, growth rules, and planet fitness come directly from AstrobotanyJS.
              This demo adds a sky fitness score: each sky pressure acts on a declared set of
              plant traits (dark nights on lit veins, seasonal swing on leaf fall and deep roots,
              thin light on head size and cover, a recurring eclipse on heartbeat), and every term
              is standardised against the full range of species that planet can grow, so no
              pressure carries a weight of its own. The sky score is placed on the planet
              score&apos;s scale and the two carry equal weight during seeded selection.
            </p>
            {grownInfo?.selection ? (
              <p className="dim small">
                Mean sky fit {grownInfo.selection.selected.sky.toFixed(2)}, against{" "}
                {grownInfo.selection.baseline.sky.toFixed(2)} for the same number of unselected draws.
              </p>
            ) : null}
            {grownInfo && grownInfo.species.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Common name</th>
                      <th>Latin</th>
                      <th>Family</th>
                      <th>Planet fit</th>
                      <th>Sky fit</th>
                      <th>Copies</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grownInfo.species.map((sp) => (
                      <tr key={`${sp.family}-${sp.common}`}>
                        <td>{sp.common}</td>
                        <td className="dim">
                          <em>{sp.latin}</em>
                        </td>
                        <td className="mono">{sp.family}</td>
                        <td className="mono">{sp.planetFit === null ? "n/a" : sp.planetFit.toFixed(2)}</td>
                        <td className="mono">{sp.skyFit === null ? "n/a" : sp.skyFit.toFixed(2)}</td>
                        <td className="mono">{sp.copies}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="dim small">Growing species list from AstrobotanyJS...</p>
            )}
          </div>
        </div>
      </article>

      {/* Climate hand-off & Foundry VTT calendar export (zero GPL bundled) */}
      <article className="tile s12" id="world-exports">
        <div className="tile__h">
          <b>W-04</b>
          <span>Climate hand-off and calendar export</span>
          <i className="mono">{preset.planetName} · zero GPL bundled</i>
        </div>
        <div className="tile__b stack">
          <p className="dim small">
            Export orbital, stellar, rotational, and lunar parameters for{" "}
            <strong>{preset.planetName}</strong> directly from Caelus without bundling external GPL
            simulators. Planet Climate Sandbox accepts the world in its URL hash; web-exoplasim
            takes manual settings from the table below; Foundry VTT Seasons &amp; Stars imports the
            generated JSON calendar pack.
          </p>

          <details className="drawer" open>
            <summary>
              <span>Climate hand-off and calendar export tools</span>
              <span className="dim small">
                {exoPlaSim.warnings.length > 0
                  ? `${exoPlaSim.warnings.length} ExoPlaSim range/model note${exoPlaSim.warnings.length === 1 ? "" : "s"}`
                  : "All ExoPlaSim sliders in range"}
              </span>
            </summary>

            <div className="tile__b stack">
              {/* 1. Planet Climate Sandbox deep link */}
              <div className="stack--sm">
                <div className="row row--between row--wrap">
                  <span className="field__label">Planet Climate Sandbox (URL hash deep link)</span>
                  <a
                    href={pcsHandoff.url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    Open in Planet Climate Sandbox
                  </a>
                </div>
                <p className="dim small">
                  Passes <code>insolation={pcsHandoff.params.insolation}</code>,{" "}
                  <code>starTemp={pcsHandoff.params.starTemp}</code>,{" "}
                  <code>rotationHours={pcsHandoff.params.rotationHours}</code>,{" "}
                  <code>tidallyLocked={String(pcsHandoff.params.tidallyLocked)}</code>, and{" "}
                  <code>obliquity={pcsHandoff.params.obliquity}</code> in the hash to the external
                  GPL-3.0 sandbox.
                </p>
                <div className="note small">
                  {pcsHandoff.caveats.join(" ")}
                </div>
              </div>

              {/* 2. web-exoplasim copyable parameter table */}
              <div className="stack--sm">
                <div className="row row--between row--wrap">
                  <span className="field__label">web-exoplasim (copyable GCM settings)</span>
                  <div className="row row--wrap">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleCopyExoPlaSim}
                    >
                      {copiedExoPlaSim ? "Copied settings" : "Copy settings"}
                    </button>
                    <a
                      href={exoPlaSim.appUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      Open web-exoplasim
                    </a>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Parameter</th>
                        <th scope="col">Value</th>
                        <th scope="col">ExoPlaSim range</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exoPlaSim.rows.map((row) => (
                        <tr key={row.key}>
                          <th scope="row">
                            <code>{row.key}</code>
                          </th>
                          <td>{row.formattedValue}</td>
                          <td className="dim">{row.range}</td>
                          <td>
                            <span className={`badge ${row.inRange ? "badge--ok" : "badge--warm"}`}>
                              {row.inRange ? "In range" : "Out of range"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {exoPlaSim.warnings.length > 0 ? (
                  <div className="note small">
                    {exoPlaSim.warnings.join(" ")}
                  </div>
                ) : null}
              </div>

              {/* 3. Foundry VTT Seasons & Stars JSON calendar pack */}
              <div className="stack--sm">
                <div className="row row--between row--wrap">
                  <span className="field__label">Foundry VTT Seasons &amp; Stars calendar pack</span>
                  <div className="row row--wrap">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleDownloadCalendar}
                    >
                      Download JSON pack
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleCopyCalendar}
                    >
                      {copiedCalendar ? "Copied JSON" : "Copy JSON"}
                    </button>
                  </div>
                </div>
                <p className="dim small">
                  {calendarPack.summary.wholeYearDays} local days/year ({calendarPack.calendar.time.hoursInDay}-hour clock;{" "}
                  {calendarPack.summary.isTidallyLocked
                    ? "tidally locked, 24-hour standard days"
                    : `true solar day ${calendarPack.summary.solarDayHours} h`}
                  ) · {calendarPack.calendar.months.length} months ·{" "}
                  {calendarPack.calendar.seasons.length} seasons ·{" "}
                  {calendarPack.summary.moonCycles.length > 0
                    ? calendarPack.summary.moonCycles
                        .map((m) => `${m.name} (${m.cycleCalendarDays} d synodic)`)
                        .join(", ")
                    : "No moons"}{" "}
                  · {calendarPack.summary.leapSummary}.
                </p>
                <details className="drawer">
                  <summary>
                    <span>Preview {calendarPack.filename}</span>
                    <span className="dim small">{calendarPack.json.length} bytes</span>
                  </summary>
                  <div className="tile__b">
                    <CodeBlock
                      label={calendarPack.filename}
                      lang="json"
                      code={calendarPack.json}
                    />
                  </div>
                </details>
              </div>
            </div>
          </details>
        </div>
      </article>

      {/* Integration Band & Drop-In Kit for Adam Sturrock / AstrobotanyJS */}
      <div className="band" id="drop-in-kit">
        <span className="band__kicker">INTEGRATION KIT FOR ASTROBOTANYJS</span>
        <h2>Add Caelus to AstrobotanyJS or Asteria</h2>
        <p>
          Use the adapter below to connect Caelus <code>v0.27</code> to AstrobotanyJS&apos;s{" "}
          <code>examples/planet-field.html</code>, Studio scenes, or Asteria planets without
          modifying any flora geometry.
        </p>
        <div className="band__meta row row--wrap">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadBridge}>
            Download caelus-sky.mjs
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyBridge}>
            {copiedBridge ? "Copied module" : "Copy caelus-sky.mjs"}
          </button>
        </div>
      </div>

      {/* Before / After Diff */}
      <article className="tile s12">
        <div className="tile__h">
          <b>W-05</b>
          <span>Before and after · examples/planet-field.html</span>
          <i className="mono">~20 lines replaced</i>
        </div>
        <div className="tile__b">
          <div className="code-compare">
            <div>
              <CodeBlock
                label="Before: AstrobotanyJS static sky stub"
                lang="typescript"
                code={BEFORE_STATIC_SNIPPET}
              />
            </div>
            <div>
              <CodeBlock
                label="After: Caelus v0.27 live sky, eclipses & seasons"
                lang="typescript"
                code={AFTER_CAELUS_SNIPPET}
              />
            </div>
          </div>
        </div>
      </article>

      {/* Exact Uniform Mapping Table */}
      <article className="tile s12">
        <div className="tile__h">
          <b>W-06</b>
          <span>Uniform and API mapping</span>
          <i className="mono">Zero changes to flora shaders</i>
        </div>
        <div className="tile__b">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>AstrobotanyJS target</th>
                  <th>Caelus v0.27 source</th>
                  <th>Live effect in scene</th>
                </tr>
              </thead>
              <tbody>
                {UNIFORM_MAPPING.map((row) => (
                  <tr key={row.astro}>
                    <td className="mono">{row.astro}</td>
                    <td className="mono">{row.caelus}</td>
                    <td>{row.effect}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </article>

      {/* Complete Standalone Drop-in Module */}
      <article className="tile s12">
        <div className="tile__h">
          <b>W-07</b>
          <span>Standalone adapter module · caelus-sky.mjs</span>
          <i className="mono">MIT · zero extra deps</i>
        </div>
        <div className="tile__b stack--sm">
          <p className="dim small">
            Save this file into <code>AstrobotanyJS/examples/caelus-sky.mjs</code> (or import it
            beside <code>studio/stage.js</code>). <code>worldFrameFromAstrobotanyPlanet(planet)</code>{" "}
            reads <code>starTemperature</code>, <code>gravity</code>, <code>temperature</code>, and{" "}
            <code>air.pressure</code> straight from AstrobotanyJS <code>PLANETS</code> or Asteria
            and validates the generated system with <code>diagnoseSyntheticSystem</code> and{" "}
            <code>validateWorldFrame</code>.
          </p>
          <CodeBlock label="caelus-sky.mjs" lang="typescript" code={DROP_IN_BRIDGE_MODULE} />
        </div>
      </article>

      {/* 100% Attribution & Open-Source Provenance */}
      <article className="tile s12" id="attribution">
        <div className="tile__h">
          <b>W-08</b>
          <span>Attribution and open-source provenance</span>
          <i className="mono">MIT · upstream pinned</i>
        </div>
        <div className="tile__b stack">
          <p>
            Every alien tree, coral, bloom, mushroom, shader motion wave, bioluminescent pulse,
            and planet pigment palette on this page is generated by{" "}
            <strong>AstrobotanyJS</strong>, created by <strong>Adam Sturrock</strong> under the
            MIT license. Caelus supplies the sky, sun/moon orbits, atmospheric twilight, eclipse
            timing, and orbital season clock, and chooses which AstrobotanyJS genomes are planted
            at each site. It does not change how any plant is grown or drawn.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Author and project</th>
                  <th>License</th>
                  <th>Pinned reference</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Procedural alien flora, WebGPU TSL materials, planet palettes</td>
                  <td>
                    <a href={ASTROBOTANY_REPO} target="_blank" rel="noreferrer">
                      AstrobotanyJS
                    </a>{" "}
                    by Adam Sturrock (
                    <a href={ASTROBOTANY_STUDIO} target="_blank" rel="noreferrer">
                      live Studio
                    </a>
                    )
                  </td>
                  <td className="mono">MIT</td>
                  <td className="mono">2f7af18d (2026-12-18)</td>
                </tr>
                <tr>
                  <td>Earth tree kin recipes &amp; bark/leaf growth rules</td>
                  <td>
                    <a href={PROCTHREETREE_REPO} target="_blank" rel="noreferrer">
                      ProcThreeTree
                    </a>{" "}
                    by SamG-Coder
                  </td>
                  <td className="mono">MIT</td>
                  <td className="mono">third_party/astrobotanyjs/THIRD_PARTY.md</td>
                </tr>
                <tr>
                  <td>WorldFrame, SyntheticSystem DAG, sceneGeometry, Nyquist when()</td>
                  <td>Caelus v0.27 (TypeScript ephemeris engine)</td>
                  <td className="mono">MIT</td>
                  <td className="mono">packages/caelus/src/world.ts</td>
                </tr>
                <tr>
                  <td>Sky climate record, sky fit and species selection</td>
                  <td>Caelus v0.27 and this page</td>
                  <td className="mono">MIT</td>
                  <td className="mono">packages/caelus/src/climate.ts</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </article>
    </div>
  );
}
