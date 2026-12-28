"use client";

import { useEffect, useMemo, useState } from "react";
import type { Engine } from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import { shadowOnSlope, SHADOW_START, type SlopeShadow } from "../../../lib/slope-shadow";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

const ASPECTS: ReadonlyArray<{ label: string; deg: number }> = [
  { label: "East", deg: 90 },
  { label: "South", deg: 180 },
  { label: "West", deg: 270 },
];

/** Each drawing is this wide and tall; the two sit side by side or stack. */
const W = 320;
const H = 230;
const CX = 160;
const CY = 118;
const MAX_R = 82;
const POLE = 72;
const FOOT = { x: 96, y: 134 };

function Plan({ shadow }: { shadow: SlopeShadow }) {
  const scale = MAX_R / 2.2;
  const rad = ((shadow.bearingDeg - 90) * Math.PI) / 180;
  const tip = (length: number) => ({
    x2: (CX + Math.cos(rad) * Math.min(2.2, length) * scale).toFixed(2),
    y2: (CY + Math.sin(rad) * Math.min(2.2, length) * scale).toFixed(2),
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`From above: the shadow points ${shadow.bearingDeg.toFixed(0)} degrees from north, clockwise.`}>
      <circle cx={CX} cy={CY} r={MAX_R} fill="var(--panel)" stroke="var(--line2)" />
      <circle cx={CX} cy={CY} r={MAX_R / 2} fill="none" stroke="var(--line)" />
      <g textAnchor="middle" fill="var(--faint)" fontSize="14">
        <text x={CX} y={CY - MAX_R - 8}>N</text>
        <text x={CX} y={CY + MAX_R + 19}>S</text>
        <text x={CX + MAX_R + 14} y={CY + 5}>E</text>
        <text x={CX - MAX_R - 14} y={CY + 5}>W</text>
      </g>
      <line x1={CX} y1={CY} {...tip(shadow.flatLength)} stroke="var(--line2)" strokeWidth="8" strokeLinecap="round" />
      {shadow.selfShadowed ? null : (
        <line x1={CX} y1={CY} {...tip(shadow.length)} stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
      )}
      <circle cx={CX} cy={CY} r="5" fill="var(--text)" />
    </svg>
  );
}

function Profile({ shadow, slopeDeg, aspectDeg }: { shadow: SlopeShadow; slopeDeg: number; aspectDeg: number }) {
  // The slope as cut by the vertical plane that holds the stick and its shadow.
  const fall = Math.tan((slopeDeg * Math.PI) / 180) * Math.cos(((aspectDeg - shadow.bearingDeg) * Math.PI) / 180);
  const ground = (dx: number) => ({ x: (FOOT.x + dx).toFixed(2), y: (FOOT.y + fall * dx).toFixed(2) });
  const top = { x: FOOT.x, y: FOOT.y - POLE };
  const flat = { x: (FOOT.x + shadow.flatLength * POLE).toFixed(2), y: FOOT.y };
  const tip = ground(Math.min(2.6, shadow.horizontalLength) * POLE);
  const [left, right] = [ground(-70), ground(200)];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="From the side: the stick, the sloped ground, and the shadow on it.">
      <line x1="26" y1={FOOT.y} x2="296" y2={FOOT.y} stroke="var(--line2)" strokeDasharray="5 4" />
      <line x1={FOOT.x} y1={FOOT.y} x2={flat.x} y2={flat.y} stroke="var(--line2)" strokeWidth="8" strokeLinecap="round" />
      <line x1={top.x} y1={top.y} x2={flat.x} y2={flat.y} stroke="var(--line2)" />
      <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke="var(--text)" strokeWidth="1.5" />
      <line x1={FOOT.x} y1={FOOT.y} x2={top.x} y2={top.y} stroke="var(--text)" strokeWidth="4" strokeLinecap="round" />
      {shadow.selfShadowed ? null : (
        <>
          <line x1={top.x} y1={top.y} x2={tip.x} y2={tip.y} stroke="var(--ink-ochre)" strokeWidth="1.5" />
          <line x1={FOOT.x} y1={FOOT.y} x2={tip.x} y2={tip.y} stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      <text x={FOOT.x + 12} y={top.y + 4} fill="var(--faint)" fontSize="14">
        Sun {shadow.sunAltitudeDeg.toFixed(1)}° high
      </text>
    </svg>
  );
}

/**
 * A stick on a tilted hillside. With `spec.initial` (computed on the server by
 * lib/slope-shadow.ts) the drawing is complete before the engine arrives.
 */
export default function ShadowCompass({ spec, resetSignal, onDirtyChange }: BlogToyInnerProps) {
  const initialSlope = Math.max(0, Math.min(25, Number(spec?.slopeDeg ?? SHADOW_START.slopeDeg)));
  const initialAspect = Number(spec?.slopeAzimuthDeg ?? SHADOW_START.aspectDeg);
  const initial = spec?.initial as SlopeShadow | undefined;

  const [slopeDeg, setSlopeDeg] = useState(initialSlope);
  const [aspectDeg, setAspectDeg] = useState(initialAspect);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSlopeDeg(initialSlope);
    setAspectDeg(initialAspect);
  }, [resetSignal, initialSlope, initialAspect]);

  useEffect(() => {
    onDirtyChange(slopeDeg !== initialSlope || aspectDeg !== initialAspect);
  }, [slopeDeg, aspectDeg, initialSlope, initialAspect, onDirtyChange]);

  useEffect(() => {
    let alive = true;
    getSharedEngine()
      .then((eng) => {
        if (alive) setEngine(eng);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "The engine did not load.");
      });
    return () => {
      alive = false;
    };
  }, []);

  const shadow = useMemo(
    () => (engine ? shadowOnSlope(engine, slopeDeg, aspectDeg) : initial),
    [engine, slopeDeg, aspectDeg, initial],
  );

  if (error) {
    return <p className="blog-toy__error" role="status">The shadow could not be computed: {error}</p>;
  }
  if (!shadow) return <div className="blog-toy__loading" role="status">Computing the shadow</div>;

  const change = shadow.flatLength > 0 ? ((shadow.length - shadow.flatLength) / shadow.flatLength) * 100 : 0;
  const compared =
    Math.abs(change) < 0.5 ? "the same as on flat ground" : `${Math.abs(change).toFixed(0)}% ${change < 0 ? "shorter" : "longer"} than on flat ground`;

  return (
    <div className="slope-shadow">
      <p className="slope-shadow__answer" aria-live="polite">
        {shadow.selfShadowed
          ? "The hillside faces away from the Sun and sits in its own shadow."
          : `The shadow is ${shadow.length.toFixed(2)} times the stick's height, ${compared}.`}
      </p>
      <div className="slope-shadow__drawings">
        <Plan shadow={shadow} />
        <Profile shadow={shadow} slopeDeg={slopeDeg} aspectDeg={aspectDeg} />
      </div>
      <div className="key">
        <span><svg viewBox="0 0 24 8" width="24" height="8" aria-hidden="true"><line x1="3" y1="4" x2="21" y2="4" stroke="var(--line2)" strokeWidth="7" strokeLinecap="round" /></svg> On flat ground</span>
        <span><svg viewBox="0 0 24 8" width="24" height="8" aria-hidden="true"><line x1="2" y1="4" x2="22" y2="4" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" /></svg> On this slope</span>
      </div>
      <div className="slope-shadow__controls">
        <label className="field">
          <span className="field__label">Slope: {slopeDeg}°</span>
          <GraduatedRange
            min={0}
            max={25}
            step={1}
            value={slopeDeg}
            divisions={25}
            major={5}
            aria-label="Slope of the ground in degrees"
            onChange={(e) => setSlopeDeg(Number(e.target.value))}
          />
        </label>
        <fieldset className="field">
          <legend>Slope faces</legend>
          <div className="chips">
            {ASPECTS.map((a) => (
              <button key={a.deg} type="button" className="chip" aria-pressed={aspectDeg === a.deg} onClick={() => setAspectDeg(a.deg)}>
                {a.label}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
