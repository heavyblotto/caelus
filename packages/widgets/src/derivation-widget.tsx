/**
 * caelus-widgets — the interactive derivation widget.
 *
 * Split from the scene/figure module because this component calls
 * hooks: a host with React Server Components imports the scene module
 * server-side (the plate) and this module only across a client
 * boundary. The server render at `initialT` is the plate; hydration
 * attaches the console and changes nothing above it.
 *
 * The controls:
 * - One Play button and one scale with a tick for each step.
 * - Follow one body: press a body; it keeps its highlight through the
 *   morph, its longitude tick stays drawn, and a sentence reads its
 *   position. Press again to release.
 * - The clock and the latitude: four minutes is one Ascendant degree, and
 *   past the arctic circle the ecliptic and the horizon stop crossing. A
 *   press is a params change recomputed through the engine, never a clock
 *   read, so determinism holds.
 * - Free orbit: drag the figure to look around; release returns to the
 *   step's own view.
 *
 * The clock and latitude controls need an engine; they render only
 * when the host passes `getEngine`, and the data tier loads on first
 * use, not on render.
 */
import type { PointerEvent, ReactElement } from "react";
import { useEffect, useRef, useState } from "react";
import type { Engine } from "caelus";
import { labelScaleFor, type WheelTheme } from "caelus-wheel";
import {
  DerivationFigure, deriveScene, HOME_DERIVATION_STATIONS,
  shiftInstant, STATION_CAPTIONS, STEP_HINTS, type DerivationScene,
} from "./derivation.js";
import { Measured } from "./measured.js";
import { capital, inSign, theName } from "./names.js";
import { StepConsole, useJourney } from "./step-console.js";

/** One journey through every step, ms. */
const PLAY_MS = 11000;
/** Orbit constraints, degrees. */
const ORBIT_AZ = 45;
const ORBIT_ALT = 30;
/** Orbit drag scale, degrees per pixel. */
const ORBIT_SCALE = 0.3;
/** The clock nudge: four minutes, one Ascendant degree. */
const NUDGE_MIN = 4;
/** The latitude step. */
const NUDGE_LAT = 5;

export interface ChartDerivationProps {
  scene: DerivationScene;
  size?: number;
  /** Resting scrub position; the plate renders here. Defaults to the
   *  scene's params, then to 1 (the finished wheel). */
  initialT?: number;
  /** Async engine loader. Enables the clock and latitude controls;
   *  the tier loads on first use. */
  getEngine?: () => Promise<Engine>;
  /** Run the forward journey once on mount. The host decides this
   *  (first encounter per session, gated by prefers-reduced-motion);
   *  the widget just obeys. */
  autoplay?: boolean;
  /** Wheel theme at t = 1; defaults to the plate theme. */
  theme?: Partial<WheelTheme>;
}

const signed = (deg: number): string => `${Math.abs(deg).toFixed(1)}°`;

export function ChartDerivation({
  scene, size = 460, initialT, getEngine, autoplay, theme,
}: ChartDerivationProps): ReactElement {
  const [t, setT] = useState(initialT ?? scene.params.t ?? 1);
  const [follow, setFollow] = useState(scene.params.follow);
  const [orbit, setOrbit] = useState<{ az: number; alt: number } | null>(null);
  const [nudge, setNudge] = useState({ min: 0, lat: 0 });
  const [live, setLive] = useState<DerivationScene | null>(null);

  const { playing, play, stop } = useJourney(t, setT, PLAY_MS);
  useEffect(() => {
    if (autoplay) play();
    // mount-only by design: autoplay is a first-encounter behavior
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- clock + latitude: params in, scene out ----------------------
  useEffect(() => {
    if (!getEngine || (nudge.min === 0 && nudge.lat === 0)) {
      setLive(null);
      return;
    }
    let stale = false;
    getEngine()
      .then((eng) => {
        const p = scene.params;
        const lat = Math.max(-89.9, Math.min(89.9, p.place.latDeg + nudge.lat));
        const s = deriveScene(eng, {
          ...p,
          instant: shiftInstant(p.instant, nudge.min),
          place: { ...p.place, latDeg: lat },
        });
        if (!stale) setLive(s);
      })
      .catch(() => {
        if (!stale) setLive(null);
      });
    return () => {
      stale = true;
    };
  }, [nudge, getEngine, scene]);

  // ---- free orbit: drag the figure; release returns ----------------
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const swallowPick = useRef(false);
  const orbitHandlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (t >= 1) return; // the finished wheel is the page, not a camera
      drag.current = { x: e.clientX, y: e.clientY, moved: false };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || !(e.buttons & 1)) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      d.moved = true;
      setOrbit({
        az: Math.max(-ORBIT_AZ, Math.min(ORBIT_AZ, -dx * ORBIT_SCALE)),
        alt: Math.max(-ORBIT_ALT, Math.min(ORBIT_ALT, dy * ORBIT_SCALE)),
      });
    },
    onPointerUp: () => {
      if (drag.current?.moved) swallowPick.current = true;
      drag.current = null;
      setOrbit(null);
    },
    onPointerLeave: () => {
      drag.current = null;
      setOrbit(null);
    },
  };
  const pick = (id: string) => {
    if (swallowPick.current) {
      swallowPick.current = false;
      return;
    }
    setFollow((f) => (f === id ? undefined : id));
  };

  const base = live ?? scene;
  const followed = follow ? base.bodies.find((b) => b.id === follow) : undefined;
  const lat = Math.max(-89.9, Math.min(89.9, scene.params.place.latDeg + nudge.lat));
  const station = HOME_DERIVATION_STATIONS.reduce((best, s) =>
    Math.abs(s.t - t) < Math.abs(best.t - t) ? s : best);

  return (
    <div className="lens lens--stack">
      <Measured max={size} className="lens__figure">
        {(w) => (
          <div {...orbitHandlers} className="lens__orbit" style={{ touchAction: "pan-y" }}>
            <DerivationFigure
              scene={base} t={t} size={w} follow={follow} orbit={orbit ?? undefined} onPick={pick}
              overlays openingAim={{ az: base.ascAz, alt: 15 }}
              theme={theme && { ...theme, labelScale: labelScaleFor(w, t >= 1 ? undefined : 0.022) }}
            />
          </div>
        )}
      </Measured>
      <StepConsole
        t={t} stations={HOME_DERIVATION_STATIONS} hints={STEP_HINTS} label="From the sky to the chart wheel"
        playing={playing} onPlay={play} onStop={stop} onChange={setT}
      />
      <p className="help" aria-live="polite">
        {followed
          ? `${capital(theName(followed.id))} is ${signed(followed.altDeg)} ${followed.altDeg < 0 ? "below" : "above"} the horizon, at ${inSign(followed.lon)}, ${signed(followed.lat)} ${followed.lat < 0 ? "south" : "north"} of the ecliptic.`
          : "Select a body to follow it through the steps. Drag the sky to look around."}
      </p>
      {getEngine && (
        <div className="lens__controls">
          <div className="field" role="group" aria-label="Time">
            <span className="field__label">
              Time, {nudge.min === 0 ? "as in the chart" : `${Math.abs(nudge.min)} minutes ${nudge.min < 0 ? "earlier" : "later"}`}
            </span>
            <div className="lens__buttons">
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => setNudge((n) => ({ ...n, min: n.min - NUDGE_MIN }))}>
                {NUDGE_MIN} minutes earlier
              </button>
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => setNudge((n) => ({ ...n, min: n.min + NUDGE_MIN }))}>
                {NUDGE_MIN} minutes later
              </button>
            </div>
          </div>
          <div className="field" role="group" aria-label="Latitude">
            <span className="field__label">Latitude, {signed(lat)} {lat < 0 ? "south" : "north"}</span>
            <div className="lens__buttons">
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => setNudge((n) => ({ ...n, lat: n.lat - NUDGE_LAT }))}>
                {NUDGE_LAT}° south
              </button>
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => setNudge((n) => ({ ...n, lat: n.lat + NUDGE_LAT }))}>
                {NUDGE_LAT}° north
              </button>
            </div>
          </div>
        </div>
      )}
      {scene.params.captions && <p className="help">{STATION_CAPTIONS[station.id]}</p>}
    </div>
  );
}
