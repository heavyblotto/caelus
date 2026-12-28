"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { Engine } from "caelus";
import {
  verifyLiveMoonAlignmentDeg,
  type PlanetoryPoseEcl,
  type PlanetoryWorldDescriptor,
  type Vec3Tuple,
  type WorldAlmanacPreset,
} from "../../../lib/planetory-almanac";
import { readLiveGate, whenLoadedAndIdle } from "../../worlds/gate";

interface Stage {
  loadWorld: (opts: {
    worldDesc: PlanetoryWorldDescriptor;
    companionPlane: Vec3Tuple;
    site: { lat: number; lonEast: number };
    pose: PlanetoryPoseEcl;
    quality?: "low" | "medium" | "high";
  }) => Promise<{ readyMs: number; radius: number; moonsCount: number; sampledMoonsEcl: Vec3Tuple[] } | null>;
  setPose: (pose: PlanetoryPoseEcl) => void;
  setSite: (latDeg: number, lonEastDeg: number) => void;
  aimAtSite: (
    latDeg: number, lonEastDeg: number, pose?: PlanetoryPoseEcl,
    opts?: { immediate?: boolean; distanceMul?: number },
  ) => void;
  setRendering: (enabled: boolean) => void;
  dispose: () => Promise<void>;
}

/** What the page can ask of a running globe. Each does nothing before then. */
export interface GlobeHandle {
  pose: (pose: PlanetoryPoseEcl) => void;
  /** Turn the camera to the place. */
  aim: (lat: number, lonEast: number, pose: PlanetoryPoseEcl) => void;
}

const RUNTIME = "/demos/planetory-runtime.mjs";

/**
 * The world in 3D, over a still of its opening view.
 *
 * It starts on its own only for a reader who can afford it, and waits for
 * "Run it live" everywhere else. It takes no wheel, drag, or touch until it is
 * clicked, and lets go on Escape or when the pointer leaves.
 */
export function Globe({ handle, engine, preset, lat, lonEast, pose, label, onAlignment, onLive }: {
  handle: Ref<GlobeHandle>;
  engine: Engine;
  preset: WorldAlmanacPreset;
  lat: number;
  lonEast: number;
  pose: PlanetoryPoseEcl;
  /** The moment on show, in a few words. */
  label: string;
  /** How far the moons it draws are from the calculated ones, in degrees. */
  onAlignment: (deg: number | null) => void;
  onLive: (live: boolean) => void;
}) {
  const [wanted, setWanted] = useState(false);
  const [canRun, setCanRun] = useState(true);
  const [status, setStatus] = useState<"still" | "loading" | "live" | "error">("still");
  const [active, setActive] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const loaded = useRef("");
  const now = useRef({ engine, preset, lat, lonEast, pose, onAlignment });
  now.current = { engine, preset, lat, lonEast, pose, onAlignment };

  useImperativeHandle(handle, () => ({
    pose: (p) => stage.current?.setPose(p),
    aim: (a, o, p) => stage.current?.aimAtSite(a, o, p, { distanceMul: 3.4 }),
  }), []);

  const load = useRef(async (s: Stage): Promise<void> => {
    const n = now.current;
    loaded.current = n.preset.id;
    setStatus("loading");
    n.onAlignment(null);
    const info = await s.loadWorld({
      worldDesc: n.preset.planetory,
      companionPlane: n.preset.companionPlane,
      site: { lat: n.lat, lonEast: n.lonEast },
      pose: n.pose,
      quality: "medium",
    });
    if (!info || stage.current !== s || loaded.current !== n.preset.id) return;
    n.onAlignment(verifyLiveMoonAlignmentDeg(n.engine, n.preset, info.sampledMoonsEcl));
    s.setSite(now.current.lat, now.current.lonEast);
    s.setPose(now.current.pose);
    setStatus("live");
  });

  useEffect(() => {
    const gate = readLiveGate();
    setCanRun(gate.canRun);
    if (!gate.auto || !box.current) return;
    let cancel: (() => void) | null = null;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      cancel = whenLoadedAndIdle(() => setWanted(true));
    }, { threshold: 0.25 });
    io.observe(box.current);
    return () => { io.disconnect(); cancel?.(); };
  }, []);

  useEffect(() => {
    if (!wanted || !canvas.current || !box.current) return;
    let gone = false;
    let mounted: Stage | null = null;
    let inView = true;
    const apply = () => stage.current?.setRendering(inView && !document.hidden);
    const io = new IntersectionObserver((entries) => {
      inView = entries.some((e) => e.isIntersecting);
      apply();
    });
    io.observe(box.current);
    document.addEventListener("visibilitychange", apply);
    setStatus("loading");
    void (async () => {
      try {
        const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ RUNTIME)) as {
          mountPlanetoryStage: (el: HTMLElement) => Promise<Stage>;
        };
        if (gone || !canvas.current) return;
        mounted = await mod.mountPlanetoryStage(canvas.current);
        if (gone) { await mounted.dispose(); return; }
        stage.current = mounted;
        await load.current(mounted);
        apply();
      } catch {
        if (!gone) setStatus("error");
      }
    })();
    return () => {
      gone = true;
      io.disconnect();
      document.removeEventListener("visibilitychange", apply);
      if (stage.current && stage.current === mounted) {
        stage.current = null;
        void mounted?.dispose();
      }
    };
  }, [wanted]);

  // Another world is loaded into the stage that is already running.
  useEffect(() => {
    const s = stage.current;
    if (s && loaded.current !== preset.id) load.current(s).catch(() => setStatus("error"));
  }, [preset.id]);

  useEffect(() => {
    if (status === "live") stage.current?.setPose(pose);
  }, [pose, status]);

  useEffect(() => { onLive(status === "live"); }, [status, onLive]);

  const placed = useRef(`${lat} ${lonEast}`);
  useEffect(() => {
    if (status !== "live" || placed.current === `${lat} ${lonEast}`) return;
    placed.current = `${lat} ${lonEast}`;
    stage.current?.setSite(lat, lonEast);
    stage.current?.aimAtSite(lat, lonEast, now.current.pose, { distanceMul: 3.5 });
  }, [lat, lonEast, status]);

  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setActive(false); };
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setActive(false); };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", down);
    };
  }, [active]);

  const line = status === "error"
    ? "Could not initialize the 3D globe"
    : status === "loading"
      ? "Loading 3D globe..."
      : status === "still"
        ? "Static preview"
        : active ? "Drag to rotate, scroll to zoom, or press Esc to release" : label;

  return (
    <div
      ref={box} className="globe" data-live={status === "live" ? "" : undefined} data-active={active ? "" : undefined}
      onPointerLeave={(e) => { if (e.pointerType === "mouse" && e.buttons === 0) setActive(false); }}
    >
      <div ref={canvas} className="globe__canvas" aria-hidden="true" />
      <img
        className="globe__still" src={`/demos/posters/almanac-${preset.id}.webp`} width={1690} height={880}
        alt={`${preset.planetName} viewed from space above the selected coordinates`} draggable={false}
      />
      {status === "live" && (
        <button
          type="button" className="globe__grab" onClick={() => setActive(true)}
          aria-label="Click to interact with the 3D globe. Press Escape to release."
        />
      )}
      <p className="globe__label">{line}</p>
      {status === "still" && canRun && (
        <button type="button" className="btn btn-secondary btn-sm globe__run" onClick={() => setWanted(true)}>
          Start 3D globe
        </button>
      )}
    </div>
  );
}
