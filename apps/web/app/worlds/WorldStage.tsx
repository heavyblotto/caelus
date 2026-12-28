"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { WORLD_NAMES } from "../../lib/world-names";
import { WORLD_STILL, readLiveGate, whenLoadedAndIdle } from "./gate";
import { useWorld, type WorldState, type WorldStore } from "./world-store";
import { clockOf, dayFraction } from "./format";

/** The one line over the scene: what is being shown right now. */
function labelOf(s: WorldState, active: boolean): string | null {
  if (s.status === "error") return "Could not start the 3D scene";
  if (s.status === "booting") return "Loading 3D scene...";
  if (s.status === "growing") return "Generating plants...";
  if (!s.live || !s.now || !s.preset) return null;
  if (active) return "Drag to orbit, scroll to zoom, press Esc to release";
  if (s.sky === "static") return "Static sky (comparison mode)";
  const covered = Math.round(s.now.eclipseFraction * 100);
  const day = dayFraction(s.now, s.preset.lat);
  const time = day === null ? "" : `, ${clockOf(day)} local time`;
  if (covered >= 96) return `Total eclipse${time}`;
  if (covered > 1) return `Eclipse (${covered}% covered)${time}`;
  const light = s.now.stage === "day" ? "Daylight" : s.now.stage === "night" ? "Night" : "Twilight";
  return `${light}${time}`;
}

/**
 * A live world with its picture, its worlds to choose from, and its controls.
 *
 * The still is in the server's HTML at its final size. The sky engine and the
 * 3D runtime load once the page is idle and the scene is in view, and only for
 * a reader who can afford them (gate.ts); on a phone they wait for "Run it
 * live". The canvas then fades in over the same view.
 *
 * The scene ignores the pointer until it is clicked, so a page can always be
 * scrolled past it, and lets go on Escape or when the pointer leaves.
 */
export default function WorldStage({
  store,
  sizes,
  controls,
  children,
}: {
  store: WorldStore;
  /** `sizes` of the still: the width it is drawn at before it is cropped, 2.3 times the height of the scene. */
  sizes: string;
  /** More controls for the row under the scene. */
  controls?: ReactNode;
  /** The caption, and anything else under the row. */
  children?: ReactNode;
}) {
  const s = useWorld(store, (x) => x);
  const [canRun, setCanRun] = useState(true);
  const [active, setActive] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const world = WORLD_NAMES.find((w) => w.id === s.worldId) ?? WORLD_NAMES[0];

  useEffect(() => {
    if (!box.current || !canvas.current) return;
    store.attach(box.current, canvas.current);
    const asked = new URLSearchParams(window.location.search).get("world");
    if (asked && WORLD_NAMES.some((w) => w.id === asked)) store.choose(asked);
    const gate = readLiveGate();
    setCanRun(gate.canRun);
    let cancelIdle: (() => void) | null = null;
    let io: IntersectionObserver | null = null;
    if (gate.auto) {
      io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io?.disconnect();
          cancelIdle = whenLoadedAndIdle(() => store.run());
        },
        { threshold: 0.25 },
      );
      io.observe(box.current);
    }
    return () => {
      io?.disconnect();
      cancelIdle?.();
      store.detach();
    };
  }, [store]);

  // Let go when the reader presses Escape or touches anything else.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setActive(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setActive(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [active]);

  const steer = (e: KeyboardEvent) => {
    const moves: Record<string, [number, number, number]> = {
      ArrowLeft: [-6, 0, 1],
      ArrowRight: [6, 0, 1],
      ArrowUp: [0, -4, 1],
      ArrowDown: [0, 4, 1],
      "+": [0, 0, 0.9],
      "=": [0, 0, 0.9],
      "-": [0, 0, 1.1],
    };
    const move = moves[e.key];
    if (!active || !move) return;
    e.preventDefault();
    void store.driver().then((d) => d.orbit(...move));
  };

  const label = labelOf(s, active);
  const running = s.wantLive && s.playing && s.status !== "error";

  return (
    <div className="world-stage" data-live={s.live ? "" : undefined}>
      <div
        ref={box}
        className="world-stage__scene"
        data-active={active ? "" : undefined}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && e.buttons === 0) setActive(false);
        }}
      >
        {/* Dragging must not take the focus, or the arrow keys stop steering. */}
        <div
          ref={canvas}
          className="world-stage__canvas"
          aria-hidden="true"
          onMouseDown={(e) => e.preventDefault()}
        />
        <img
          key={world.id}
          className="world-stage__still"
          src={WORLD_STILL.src(world.id)}
          srcSet={WORLD_STILL.srcSet(world.id)}
          sizes={sizes}
          width={WORLD_STILL.width}
          height={WORLD_STILL.height}
          alt={`${world.label}. ${world.highlight}`}
          fetchPriority="high"
          draggable={false}
        />
        {s.live ? (
          <button
            type="button"
            className="world-stage__grab"
            aria-label="Explore the 3D view. Use arrow keys to orbit the camera, plus and minus to zoom, and Escape to release."
            onClick={() => setActive(true)}
            onKeyDown={steer}
          />
        ) : null}
        {label ? <p className="world-stage__label">{label}</p> : null}
      </div>

      <div className="world-stage__row">
        <div className="chips chips--scroll" role="group" aria-label="World">
          {WORLD_NAMES.map((w) => (
            <button
              key={w.id}
              type="button"
              className="chip"
              aria-pressed={w.id === world.id}
              onClick={() => store.choose(w.id)}
            >
              {w.shortLabel}
            </button>
          ))}
        </div>
        <div className="world-stage__run">
          {canRun ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm world-stage__play"
              onClick={() => (s.wantLive ? store.set({ playing: !s.playing }) : store.run())}
              disabled={s.status === "error"}
            >
              {running ? "Pause" : s.wantLive ? "Play" : "Run it live"}
            </button>
          ) : null}
          {controls}
        </div>
      </div>
      {children}
    </div>
  );
}
