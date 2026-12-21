"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { WORLD_NAMES } from "../../lib/world-names";
import WorldsMiniFrame from "./WorldsMiniFrame";
import { readLiveGate, whenLoadedAndIdle, type LiveGate } from "./worldsMiniGate";
import type { WorldsMiniProps } from "./WorldsMini";

/**
 * The home page's compact /worlds stage.
 *
 * What a first visit pays for is this shell: the tile's markup around a still
 * of the world, which is in the server's HTML. The sky engine (a few hundred
 * kilobytes) loads once the page is idle and the tile is within half a screen of
 * the viewport, or as soon as the reader touches a control; the 3D runtime
 * (megabytes) is WorldsMini's to start, and only when it is cheap to.
 */
export default function WorldsMiniIsland() {
  const [Mini, setMini] = useState<ComponentType<WorldsMiniProps> | null>(null);
  const [presetId, setPresetId] = useState<string>(WORLD_NAMES[0].id);
  const [asked, setAsked] = useState<boolean>(false);
  const [askedPlay, setAskedPlay] = useState<boolean>(false);
  const [gate, setGate] = useState<LiveGate | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const loadingRef = useRef<boolean>(false);

  const load = useCallback(() => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    import("./WorldsMini").then(
      (mod) => setMini(() => mod.default),
      () => {
        loadingRef.current = false;
      },
    );
  }, []);

  useEffect(() => {
    setGate(readLiveGate());
  }, []);

  // Fetch the engine once the page is idle and the tile is within half a screen of view.
  useEffect(() => {
    const el = sectionRef.current;
    if (Mini || !el) return;
    let cancelIdle: (() => void) | null = null;
    const arm = () => {
      cancelIdle ??= whenLoadedAndIdle(load);
    };
    if (typeof IntersectionObserver === "undefined") {
      arm();
      return () => cancelIdle?.();
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          arm();
        }
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelIdle?.();
    };
  }, [Mini, load]);

  const ask = useCallback(() => {
    setAsked(true);
    load();
  }, [load]);

  if (Mini) return <Mini initialPresetId={presetId} startLive={asked} startPlaying={askedPlay} />;

  return (
    <WorldsMiniFrame
      sectionRef={sectionRef}
      presets={WORLD_NAMES}
      presetId={presetId}
      onPreset={(id) => {
        setPresetId(id);
        ask();
      }}
      running={false}
      onToggleRun={() => {
        setAskedPlay(true);
        ask();
      }}
      status={asked ? "booting" : "still"}
      live={false}
      showRun={Boolean(gate && gate.canRun && !gate.auto && !asked)}
      onRun={ask}
    />
  );
}
