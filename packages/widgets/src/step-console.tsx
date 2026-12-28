/**
 * caelus-widgets - the control under a figure that unfolds in named steps.
 *
 * One Play button, one scale with a tick for each step, and the present step
 * named with a line on what it shows. The steps are spaced evenly along the
 * scale whatever their own positions are, so each keeps room for its name.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import type { ConsoleStation } from "./console.js";
import { ScaleInput } from "./scale-input.js";

/** A figure position as a place on the scale: 2.5 is halfway from the third step to the fourth. */
export function scaleOf(t: number, stations: ConsoleStation[]): number {
  const last = stations.length - 1;
  for (let i = 0; i < last; i++) {
    const [a, b] = [stations[i].t, stations[i + 1].t];
    if (t < b) return i + Math.max(0, (t - a) / (b - a));
  }
  return last;
}

/** The inverse of `scaleOf`. */
export function positionOf(v: number, stations: ConsoleStation[]): number {
  const i = Math.max(0, Math.min(stations.length - 2, Math.floor(v)));
  return stations[i].t + (stations[i + 1].t - stations[i].t) * Math.max(0, Math.min(1, v - i));
}

/** Runs a position from where it stands to 1, or straight there when the
 *  reader asked for reduced motion. */
export function useJourney(t: number, setT: (t: number) => void, ms: number): {
  playing: boolean; play: () => void; stop: () => void;
} {
  const raf = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const halt = (): void => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  };
  useEffect(() => halt, []);
  const stop = (): void => { halt(); setPlaying(false); };
  const play = (): void => {
    halt();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setT(1); return; }
    const from = t >= 0.999 ? 0 : t;
    const start = performance.now();
    const step = (now: number): void => {
      const x = Math.min(1, from + (now - start) / ms);
      setT(x);
      if (x < 1) raf.current = requestAnimationFrame(step);
      else stop();
    };
    setPlaying(true);
    raf.current = requestAnimationFrame(step);
  };
  return { playing, play, stop };
}

export function StepConsole({ t, stations, hints, label, playing, onPlay, onStop, onChange }: {
  t: number;
  stations: ConsoleStation[];
  /** One line on what each step shows, by step id. */
  hints: Record<string, string>;
  /** What the scale moves, for a screen reader. */
  label: string;
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
  onChange: (t: number) => void;
}): ReactElement {
  const id = useId();
  const v = scaleOf(t, stations);
  const last = stations.length - 1;
  const now = stations[Math.min(last, Math.floor(v + 1e-6))];
  const go = (to: number): void => { onStop(); onChange(positionOf(to, stations)); };
  const key = (e: KeyboardEvent): void => {
    const to = e.key === "ArrowRight" || e.key === "ArrowUp" ? Math.min(last, Math.floor(v + 1e-6) + 1)
      : e.key === "ArrowLeft" || e.key === "ArrowDown" ? Math.max(0, Math.ceil(v - 1e-6) - 1) : null;
    if (to === null) return;
    e.preventDefault();
    go(to);
  };
  return (
    <div className="steps">
      <button type="button" className="btn btn-secondary btn-sm steps__play" onClick={playing ? onStop : onPlay}>
        {playing ? "Pause" : "Play"}
      </button>
      <ScaleInput
        className="steps__scale" min={0} max={last} step="any" value={v} divisions={last} major={1}
        labels={stations.map((s) => s.label)} aria-label={label} aria-valuetext={now.label} aria-describedby={id}
        onChange={(e) => go(Number(e.target.value))} onKeyDown={key}
      />
      <p className="steps__now" id={id}><strong>{now.label}.</strong> {hints[now.id]}</p>
    </div>
  );
}
