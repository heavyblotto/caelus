/**
 * caelus-widgets - the retrograde-scrub client widget.
 *
 * The scale moves the date through the window, with a button for each station;
 * the graph's date line and the view from above follow, and one sentence reads
 * the longitude, speed, and state on that date. All of it interpolates the
 * scene: no engine calls on the interaction path.
 */
"use client";
import { useId, useState, type ReactElement } from "react";
import type { WheelTheme } from "caelus-wheel";
import { type ConsoleStation } from "./console.js";
import { Measured } from "./measured.js";
import { capital, dayOf, inSign, nameOf, theName } from "./names.js";
import {
  restCursor, RetrogradeFigure, retroAt, retroState, type RetrogradeScene,
} from "./retrograde-scrub.js";
import { ScaleInput } from "./scale-input.js";

export interface RetrogradeScrubProps {
  scene: RetrogradeScene;
  size?: number;
  theme?: Partial<WheelTheme>;
}

/** The loop's stations, as positions along the scale. */
export function retroStations(scene: RetrogradeScene): ConsoleStation[] {
  const span = scene.to - scene.from;
  return scene.stations.map((s) => ({
    id: `${s.kind}-${s.jdUt.toFixed(2)}`,
    label: s.kind === "retrograde" ? "Turns retrograde" : "Turns direct",
    t: (s.jdUt - scene.from) / span,
  }));
}

/** Where the body stands on a date and which way it moves, in one sentence. */
export function retroSentence(scene: RetrogradeScene, cursor: number): string {
  const { lon, speed } = retroAt(scene, cursor);
  const state = retroState(speed);
  const pace = `${Math.abs(speed).toFixed(2)}° a day`;
  return `On ${dayOf(cursor)}, ${theName(scene.body)} stands at ${inSign(lon)}, `
    + (state === "stationary" ? "standing still against the zodiac." : `moving ${state === "direct" ? "forward" : "backward"} ${pace}.`);
}

export function RetrogradeScrub({
  scene, size = 460, theme,
}: RetrogradeScrubProps): ReactElement {
  const [cursor, setCursor] = useState(restCursor(scene));
  const id = useId();
  return (
    <div className="lens lens--stack">
      <Measured max={size}>
        {(w) => <RetrogradeFigure scene={scene} cursor={cursor} size={w} theme={theme} part={theme && "graph"} />}
      </Measured>
      <div className="field">
        <label htmlFor={id}>Date, {dayOf(cursor)}</label>
        <ScaleInput
          id={id} moment min={scene.from} max={scene.to} step="any" value={cursor} divisions={24} major={6}
          aria-valuetext={dayOf(cursor)} onChange={(e) => setCursor(Number(e.target.value))}
        />
      </div>
      <div className="lens__buttons">
        {scene.stations.map((s) => (
          <button
            key={s.jdUt} type="button" className="btn btn-secondary btn-sm"
            onClick={() => setCursor(s.jdUt)}
          >
            {nameOf(scene.body)} turns {s.kind}
          </button>
        ))}
      </div>
      <p className="lens__answer" aria-live="polite">{capital(retroSentence(scene, cursor))}</p>
      {theme && (
        <Measured max={300}>
          {(w) => <RetrogradeFigure scene={scene} cursor={cursor} size={w} theme={theme} part="orbits" />}
        </Measured>
      )}
    </div>
  );
}
