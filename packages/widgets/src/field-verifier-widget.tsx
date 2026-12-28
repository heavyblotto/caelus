/**
 * caelus-widgets - the field verifier.
 *
 * Split from field-verifier.ts because this component uses React hooks; hosts
 * with React Server Components import it across a client boundary.
 *
 * It stands in the shared shell (tool.tsx) and has three modes: check a
 * claim, find the time, or find the place. The figures are inline SVG with
 * coordinates rounded to 0.1. A photo the reader opens stays in the browser:
 * the host passes an engine, and there is nowhere to upload it to.
 */
import type { ChangeEvent, DragEvent, KeyboardEvent, PointerEvent, ReactElement, ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  ChronolocateWindow, Engine, GeolocateCandidate, ObservationCheck, ObservationVerification,
  ObservedConstraints, TwilightObservation,
} from "caelus";
import {
  compassDialGeometry, computeAnalemmaHeatmap, coordText, fieldVerifierAnswer, fieldVerifierCode,
  FIELD_VERIFIER_EXAMPLES, FIELD_VERIFIER_MAX_SPAN_DAYS, FIELD_VERIFIER_PLACES, FIELD_VERIFIER_PRESETS,
  bestWindow, fieldVerifierQueryOk, fixMapGeometry, jdUtToIso, legacyMode, momentText, parseJpegExif, r1,
  readFieldVerifierQuery, runFieldVerifier, shiftText, timelineGeometry,
  type AnalemmaHeatmap, type CompassDialGeometry, type FieldVerifierMode, type FieldVerifierQuery,
  type FieldVerifierResult, type FixMapGeometry, type TimelineGeometry,
} from "./field-verifier.js";
import { ScaleTickMarks } from "./graduated-range.js";
import { ScaleInput } from "./scale-input.js";
import { sameValue } from "./tool-core.js";
import {
  Choice, codeTabs, DateTimeField, DetailTabs, Field, FieldPair, FigCaption, MoreOptions, NumberField, Panel,
  PickTable, PlaceFields, placeName, Removable, SelectField, Tool, TwoWidths, type ToolCode,
} from "./tool.js";
import { useLiveResult, useToolState } from "./tool-state.js";

export interface FieldVerifierProps {
  engine: Engine;
  /** Result of the first example, computed ahead, so the first drawing is
   *  in the page before any script runs. */
  initial?: FieldVerifierResult | null;
  renderCode?: (tabs: ToolCode[]) => ReactNode;
}

const READER = {
  examples: FIELD_VERIFIER_EXAMPLES,
  read: readFieldVerifierQuery,
  readSelection: (v: unknown): string | null => (typeof v === "string" && v.length < 40 ? v : null),
  legacy: legacyMode,
};

const MODES: ReadonlyArray<{ id: FieldVerifierMode; label: string }> = [
  { id: "verify", label: "Check claim" },
  { id: "chronolocate", label: "Find time" },
  { id: "geolocate", label: "Find place" },
];

const LIGHT: ReadonlyArray<{ id: TwilightObservation; label: string }> = [
  { id: "day", label: "Day, Sun up" },
  { id: "civil", label: "Civil twilight, Sun to 6° down" },
  { id: "nautical", label: "Nautical twilight, 6° to 12° down" },
  { id: "astronomical", label: "Astronomical twilight, 12° to 18° down" },
  { id: "night", label: "Night, Sun more than 18° down" },
  { id: "daylight", label: "Day or civil twilight" },
  { id: "dark", label: "Dark, Sun more than 6° down" },
];

/** What the reader can say they saw. Adding one starts it at `start`. */
const OBSERVATIONS = {
  shadowBearingDeg: { label: "Shadow points to", unit: "degrees", min: 0, max: 360, start: 90, help: "0 is north and 90 is east." },
  shadowLengthRatio: { label: "Shadow length", unit: "times the height", min: 0, max: 100, start: 1 },
  twilight: { label: "Light", start: "day" },
  sunAltitudeDeg: { label: "Height of the Sun", unit: "degrees", min: -90, max: 90, start: 30 },
  moonVisible: { label: "Moon in the sky", start: true },
  moonBrightLimbDeg: {
    label: "Bright edge of the Moon", unit: "degrees", min: 0, max: 360, start: 0,
    help: "0 is right, 90 is up, and 180 is left.",
  },
  moonIllum: { label: "Lit part of the Moon", unit: "0 to 1", min: 0, max: 1, start: 0.5 },
  moonWaxing: { label: "Moon phase", start: true },
} as const;
type ObservationId = keyof typeof OBSERVATIONS;
const OBSERVATION_IDS = Object.keys(OBSERVATIONS) as ObservationId[];

const FIELD_LABEL: Record<string, string> = {
  ...Object.fromEntries(OBSERVATION_IDS.map((id) => [id, OBSERVATIONS[id].label])),
  sunAzimuthDeg: "Direction of the Sun", sunVisible: "Sun in the sky", moonAzimuthDeg: "Direction of the Moon",
  moonAltitudeDeg: "Height of the Moon", bodiesVisible: "Bodies seen", shadowSweep: "Shadow movement",
};
const RESULT_LABEL: Record<string, string> = {
  consistent: "Fits", marginal: "Only just fits", inconsistent: "Does not fit", impossible: "Impossible",
  unconstrained: "Not checked",
};

const DEG = Math.PI / 180;
const STAGE_W = 480;
const STAGE_H = 260;
const BASE_X = 240;
const BASE_Y = 178;
const POLE = 78;

/** The top of the object and the tip of its shadow, on the stage. */
interface Handles { poleY: number; tipX: number; tipY: number }

const mod360 = (x: number): number => ((x % 360) + 360) % 360;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Where a shadow of this direction and length ends on the stage. */
function shadowTip(bearing: number, ratio: number, north: number): [number, number] {
  const a = mod360(bearing - north) * DEG;
  const len = clamp(ratio * POLE, 18, 138);
  return [
    r1(clamp(BASE_X + len * Math.sin(a), 20, STAGE_W - 20)),
    r1(clamp(BASE_Y - len * Math.cos(a), 20, STAGE_H - 18)),
  ];
}

function measure(h: Handles, north: number): { shadowBearingDeg: number; shadowLengthRatio: number } {
  const length = Math.hypot(h.tipX - BASE_X, h.tipY - BASE_Y);
  return {
    shadowBearingDeg: r1(mod360(Math.atan2(h.tipX - BASE_X, BASE_Y - h.tipY) / DEG + north)),
    shadowLengthRatio: Math.round((length / Math.max(8, BASE_Y - h.poleY)) * 1000) / 1000,
  };
}

// ---------------------------------------------------------------- scene

/** The object and its shadow, over a drawn ground or the reader's own photo.
 *  Dragging either end measures the shadow. */
function Scene({ observed, scene, slopeDeg, tint, onMeasure, onPhoto }: {
  observed: ObservedConstraints; scene: ObservationVerification["scene"] | null; slopeDeg: number;
  tint: "day" | "twilight" | "night"; onMeasure: (m: Partial<ObservedConstraints>) => void;
  /** The time and place a photo carries. */
  onPhoto: (d: { utc: string | null; at: { lat: number; lonEast: number } | null }) => void;
}): ReactElement {
  const [north, setNorth] = useState(0);
  const [held, setHeld] = useState<{ handles: Handles; bearing: number; ratio: number } | null>(null);
  const [dragging, setDragging] = useState<"pole" | "tip" | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const northId = useId();

  // The object URL is let go when the photo is replaced or the page closes.
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const { shadowBearingDeg: bearing, shadowLengthRatio: ratio } = observed;
  const active = bearing !== undefined || ratio !== undefined || photo !== null;
  const [tipX, tipY] = shadowTip(bearing ?? 90, ratio ?? 1, north);
  // What the reader dragged stands until the numbers change some other way.
  const h: Handles = held && held.bearing === bearing && held.ratio === ratio
    ? held.handles : { poleY: BASE_Y - POLE, tipX, tipY };

  const move = (next: Handles, at = north): void => {
    const m = measure(next, at);
    setHeld({ handles: next, bearing: m.shadowBearingDeg, ratio: m.shadowLengthRatio });
    onMeasure(m);
  };
  const place = (which: "pole" | "tip", x: number, y: number): void => move(which === "pole"
    ? { ...h, poleY: r1(clamp(y, 14, BASE_Y - 12)) }
    : { ...h, tipX: r1(clamp(x, 12, STAGE_W - 12)), tipY: r1(clamp(y, 12, STAGE_H - 12)) });
  const drag = (e: PointerEvent<HTMLDivElement>): void => {
    const box = stage.current?.getBoundingClientRect();
    if (!dragging || !box?.width) return;
    place(dragging, ((e.clientX - box.left) / box.width) * STAGE_W, ((e.clientY - box.top) / box.height) * STAGE_H);
  };
  const grab = (which: "pole" | "tip") => (e: PointerEvent<HTMLButtonElement>): void => {
    stage.current?.setPointerCapture(e.pointerId);
    setDragging(which);
  };
  const nudge = (which: "pole" | "tip") => (e: KeyboardEvent<HTMLButtonElement>): void => {
    const by = e.shiftKey ? 10 : 2;
    const step = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[e.key];
    if (!step) return;
    e.preventDefault();
    place(which, (which === "pole" ? BASE_X : h.tipX) + step[0], (which === "pole" ? h.poleY : h.tipY) + step[1]);
  };

  // Reading a photo takes a moment, so its data goes to the newest inputs.
  const photoData = useRef(onPhoto);
  photoData.current = onPhoto;
  const load = async (f: File): Promise<void> => {
    if (!f.type.startsWith("image/")) { setMessage("Choose a JPEG, PNG, or WebP image."); return; }
    setPhoto(URL.createObjectURL(f));
    const exif = parseJpegExif(await f.arrayBuffer());
    const at = exif && exif.lat !== null && exif.lonEast !== null ? { lat: exif.lat, lonEast: exif.lonEast } : null;
    if (exif?.utc || at) {
      photoData.current({ utc: exif?.utc ?? null, at });
      const found = [
        exif?.utc ? `${exif.utcVerified ? "the time" : "a time with no time zone, read as UT"}` : "",
        at ? "the place" : "",
      ].filter(Boolean).join(" and ");
      setMessage(`The photo gave ${found}. Drag the ends of the lines onto the object and its shadow.`);
    } else {
      setMessage("The photo holds no time or place. Drag the ends of the lines onto the object and its shadow.");
    }
  };
  const predicted = scene?.shadow.cast && scene.shadow.bearingDeg !== null && scene.shadow.lengthRatio !== null
    ? shadowTip(scene.shadow.bearingDeg, scene.shadow.lengthRatio, north) : null;
  const limb = observed.moonBrightLimbDeg;
  const rise = Math.tan(slopeDeg * DEG) * 80;
  const pct = (x: number, y: number): { left: string; top: string } =>
    ({ left: `${((x / STAGE_W) * 100).toFixed(2)}%`, top: `${((y / STAGE_H) * 100).toFixed(2)}%` });

  return (
    <div className="scene">
      <div
        ref={stage} className="scene__stage" data-tint={tint} data-over={over ? "" : undefined}
        onPointerMove={drag} onPointerUp={() => setDragging(null)} onPointerCancel={() => setDragging(null)}
        onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void load(f);
        }}
      >
        {photo && <img src={photo} alt="Your photo" />}
        <svg
          viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} role="img"
          aria-label={active && bearing !== undefined
            ? `An object and its shadow, which points to ${bearing} degrees${ratio === undefined ? "" : ` and is ${ratio} times as long as the object is high`}`
            : "The scene of the observation"}
        >
          {!photo && (
            <>
              <rect className="scene__sky" x={0} y={0} width={STAGE_W} height={116} />
              <rect className="scene__ground" x={0} y={116} width={STAGE_W} height={STAGE_H - 116} />
              {slopeDeg > 0 && (
                <line className="scene__slope" x1={0} y1={r1(BASE_Y - rise)} x2={STAGE_W} y2={r1(BASE_Y + rise)} />
              )}
              {limb !== undefined && (
                <>
                  <circle className="scene__moon" cx={386} cy={56} r={20} />
                  <line
                    className="scene__seen" x1={386} y1={56}
                    x2={r1(386 + 32 * Math.cos(limb * DEG))} y2={r1(56 - 32 * Math.sin(limb * DEG))}
                  />
                </>
              )}
            </>
          )}
          <line
            className="scene__north" x1={36} y1={52} x2={r1(36 + 24 * Math.sin(-north * DEG))}
            y2={r1(52 - 24 * Math.cos(-north * DEG))}
          />
          {active && (
            <>
              {predicted && <line className="scene__predicted" x1={BASE_X} y1={BASE_Y} x2={predicted[0]} y2={predicted[1]} />}
              <line className="scene__object" x1={BASE_X} y1={BASE_Y} x2={BASE_X} y2={h.poleY} />
              <line className="scene__seen" x1={BASE_X} y1={BASE_Y} x2={h.tipX} y2={h.tipY} />
            </>
          )}
        </svg>
        <span className="scene__n" style={pct(36, 72)}>North</span>
        {active && (
          <>
            <button
              type="button" className="scene__handle" style={pct(BASE_X, h.poleY)} onPointerDown={grab("pole")}
              onKeyDown={nudge("pole")} aria-label="Top of the object. Drag it, or use the arrow keys."
            />
            <button
              type="button" className="scene__handle" style={pct(h.tipX, h.tipY)} onPointerDown={grab("tip")}
              onKeyDown={nudge("tip")} aria-label="End of the shadow. Drag it, or use the arrow keys."
            />
          </>
        )}
      </div>
      <div className="scene__tools">
        <input
          ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Photo to measure"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const f = e.target.files?.[0];
            if (f) void load(f);
            e.target.value = "";
          }}
        />
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => file.current?.click()}>
          Measure a photo
        </button>
        {photo && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPhoto(null); setMessage(null); }}>
            Remove photo
          </button>
        )}
        <p className="help" role="status">{message ?? "A photo stays on this device."}</p>
      </div>
      {photo && (
        <div className="scene__turn">
          <label htmlFor={northId}>Direction at the top of the photo, {north}°</label>
          <ScaleInput
            id={northId} divisions={24} major={6} labels={["North", "East", "South", "West", ""]}
            min={0} max={360} step={1} value={north}
            onChange={(e) => { const n = Number(e.target.value) % 360; setNorth(n); move(h, n); }}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- figures

function Dial({ g }: { g: CompassDialGeometry }): ReactElement {
  const { cx, cy, radius: r, sun, predictedShadow: p, observedShadow: o, moon } = g;
  const side = (x: number): "start" | "middle" | "end" => (x < cx - 10 ? "end" : x > cx + 10 ? "start" : "middle");
  const point = (deg: number): [number, number] => [r1(cx + (r + 11) * Math.sin(deg * DEG)), r1(cy - (r + 11) * Math.cos(deg * DEG) + 3.5)];
  return (
    <svg
      className="dial" viewBox={`0 0 ${g.size} ${g.size}`} role="img"
      aria-label={`Compass. The Sun stands at ${sun.azimuthDeg} degrees, ${sun.altitudeDeg} degrees ${sun.aboveHorizon ? "up" : "from the horizon, below it"}.`}
    >
      <circle className="ins-frame dial__ring" cx={cx} cy={cy} r={r} />
      {(["N", "E", "S", "W"] as const).map((c, i) => {
        const [x, y] = point(i * 90);
        return <text key={c} x={x} y={y} textAnchor="middle">{c}</text>;
      })}
      {o.wedgePath && <path className="ins-band" d={o.wedgePath} />}
      {p.cast && <line className="scene__predicted" x1={cx} y1={cy} x2={p.x} y2={p.y} />}
      {o.present && <line className="scene__seen" x1={cx} y1={cy} x2={o.x} y2={o.y} />}
      <circle className={sun.aboveHorizon ? "dial__sun" : "dial__below"} cx={sun.x} cy={sun.y} r={5} />
      <text className="dial__name" x={sun.labelX} y={sun.labelY + 3} textAnchor={side(sun.labelX)}>Sun</text>
      {(moon.visible || moon.observedLimbDeg !== null) && (
        <>
          <circle className={moon.visible ? "dial__moon" : "dial__below"} cx={moon.x} cy={moon.y} r={5} />
          {moon.predLimbArrow && <line className="scene__predicted" {...moon.predLimbArrow} />}
          {moon.obsLimbArrow && <line className="scene__seen" {...moon.obsLimbArrow} />}
          <text className="dial__name" x={moon.labelX} y={moon.labelY + 3} textAnchor={side(moon.labelX)}>Moon</text>
        </>
      )}
    </svg>
  );
}

/** Observed and predicted length of the shadow on one scale. */
function LengthBar({ bar }: { bar: CompassDialGeometry["ratioBar"] }): ReactElement {
  const x = (v: number): number => r1(8 + (Math.min(v, bar.domainMax) / bar.domainMax) * 304);
  const text = (v: number): string => (v > 6 ? "over 6" : v.toFixed(2));
  return (
    <svg
      className="length-bar" viewBox="0 0 320 62" role="img"
      aria-label={`Shadow length: ${bar.observed === null ? "not observed" : `${text(bar.observed)} observed`}, ${bar.predicted === null ? "no shadow predicted" : `${text(bar.predicted)} predicted`}`}
    >
      {bar.tolLo !== null && bar.tolHi !== null && (
        <rect className="ins-band" x={x(bar.tolLo)} y={18} width={r1(Math.max(2, x(bar.tolHi) - x(bar.tolLo)))} height={20} />
      )}
      <line className="ins-axisline" x1={8} y1={38} x2={312} y2={38} />
      <ScaleTickMarks
        at={38} long={5} short={3}
        marks={{
          major: Array.from({ length: Math.floor(bar.domainMax) + 1 }, (_, i) => x(i)),
          minor: Array.from({ length: Math.floor(bar.domainMax * 2) + 1 }, (_, i) => x(i / 2)),
        }}
      />
      {Array.from({ length: Math.floor(bar.domainMax) + 1 }, (_, i) => (
        <text key={i} x={x(i)} y={57} textAnchor="middle">{i}</text>
      ))}
      {bar.predicted !== null && <line className="scene__predicted" x1={x(bar.predicted)} y1={18} x2={x(bar.predicted)} y2={38} />}
      {bar.observed !== null && <line className="scene__seen" x1={x(bar.observed)} y1={18} x2={x(bar.observed)} y2={38} />}
      <text x={8} y={12}>Shadow length, in heights of the object</text>
    </svg>
  );
}

function Heatmap({ map, narrow }: { map: AnalemmaHeatmap; narrow?: boolean }): ReactElement {
  const [w, h] = narrow ? [12, 16] : [29, 20];
  const left = narrow ? 32 : 40;
  const W = left + 24 * w + 4;
  const H = 12 * h + 26;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Months and hours of ${map.year} in which the Sun could give this observation: ${map.feasibleCount} of 288`}
    >
      {map.cells.map((c) => (
        <rect
          key={`${c.month}-${c.hourUtc}`} x={left + c.hourUtc * w + 0.5} y={(c.month - 1) * h + 0.5} width={w - 1} height={h - 1}
          className={c.feasible ? "heat heat--fits" : c.score > 0.05 ? "heat heat--near" : c.sunAltDeg > 0 ? "heat heat--day" : "heat"}
        />
      ))}
      {map.months.map((m, i) => <text key={m} className="ins-lab" x={left - 6} y={i * h + h * 0.76} textAnchor="end">{m}</text>)}
      {[0, 6, 12, 18].map((hour) => (
        <text key={hour} className="ins-lab" x={left + hour * w} y={H - 8}>{String(hour).padStart(2, "0")}:00</text>
      ))}
    </svg>
  );
}

function Timeline({ g, picked, onPick, narrow }: {
  g: TimelineGeometry; picked: string | null; onPick: (id: string) => void; narrow?: boolean;
}): ReactElement {
  const { width, height, padL, padT, plotW, plotH, horizonY } = g;
  const bottom = r1(padT + plotH);
  const right = r1(padL + plotW);
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Height of the Sun from ${momentText(g.jdStart)} to ${momentText(g.jdEnd)}, with ${g.windows.length} times that fit`}
    >
      <rect className="ins-frame" x={padL} y={padT} width={plotW} height={plotH} />
      <text className="ins-lab" x={padL - 6} y={padT + 10} textAnchor="end">{g.maxAlt}°</text>
      <text className="ins-lab" x={padL - 6} y={bottom} textAnchor="end">{g.minAlt}°</text>
      {horizonY !== null && (
        <>
          <line className="ins-axisline" x1={padL} y1={horizonY} x2={right} y2={horizonY} />
          <text className="ins-lab" x={padL - 6} y={horizonY + 5} textAnchor="end">0°</text>
        </>
      )}
      {g.windows.map((w) => {
        const on = String(w.index) === picked;
        const shown = Math.max(3, w.width);
        return (
          <g key={w.index} className={`fit${on ? " fit--on" : ""}`} onClick={() => onPick(String(w.index))}>
            <rect className="fit__reach" x={r1(w.peakX - 14)} y={padT} width={28} height={plotH} />
            <rect className="fit__bar" x={r1(w.peakX - shown / 2)} y={padT} width={r1(shown)} height={plotH} />
          </g>
        );
      })}
      <polyline className="ins-line" points={g.solarCurvePoints} />
      {g.solarLowerPoints && <polyline className="ins-line ins-line--beside" points={g.solarLowerPoints} />}
      <ScaleTickMarks
        at={bottom} long={6} short={3}
        marks={{
          major: g.ticks.map((t) => t.x),
          minor: Array.from({ length: 21 }, (_, i) => r1(padL + (i * plotW) / 20)),
        }}
      />
      {g.ticks.map((t, i) => (narrow && i % 2 ? null : (
        <text
          key={i} className="ins-lab" x={t.x} y={bottom + 22}
          textAnchor={i === 0 ? "start" : i === g.ticks.length - 1 ? "end" : "middle"}
        >
          {momentText(g.jdStart + (i / 4) * (g.jdEnd - g.jdStart)).replace(narrow || (i > 0 && i < 4) ? / \d+, .*/ : /, .*/, "")}
        </text>
      )))}
    </svg>
  );
}

function FixMap({ g, picked, onPick, narrow }: {
  g: FixMapGeometry; picked: string | null; onPick: (id: string) => void; narrow?: boolean;
}): ReactElement {
  const bottom = r1(g.padT + g.plotH);
  const right = r1(g.padL + g.plotW);
  const lon = (v: number): string => (v === 0 ? "0°" : `${Math.abs(v)}°${Math.abs(v) === 180 ? "" : v < 0 ? "W" : "E"}`);
  const lat = (v: number): string => (v === 0 ? "0°" : `${Math.abs(v)}°${v < 0 ? "S" : "N"}`);
  return (
    <svg viewBox={`0 0 ${g.width} ${g.height}`} role="img" aria-label={`World map with ${g.candidates.length} areas that fit`}>
      <rect className="ins-frame" x={g.padL} y={g.padT} width={g.plotW} height={g.plotH} />
      {g.lonLines.map((l, i) => (
        <g key={l.lon}>
          <line className="ins-grid" x1={l.x} y1={g.padT} x2={l.x} y2={bottom} />
          {!(narrow && i % 2 === 0 && l.lon !== 0) && !(l.lon === 180 || l.lon === -180) && (
            <text className="ins-lab" x={l.x} y={bottom + 18} textAnchor="middle">{lon(l.lon)}</text>
          )}
        </g>
      ))}
      {g.latLines.map((l) => (
        <g key={l.lat}>
          <line className="ins-grid" x1={g.padL} y1={l.y} x2={right} y2={l.y} />
          {Math.abs(l.lat) < 90 && !(narrow && Math.abs(l.lat) === 30) && (
            <text className="ins-lab" x={g.padL - 5} y={l.y + 5} textAnchor="end">{lat(l.lat)}</text>
          )}
        </g>
      ))}
      {g.terminatorPolylines.map((pts, i) => <polyline key={i} className="ins-line ins-line--beside" points={pts} />)}
      {g.candidates.map((c) => (
        <g key={c.index} className={`fit${String(c.index) === picked ? " fit--on" : ""}`} onClick={() => onPick(String(c.index))}>
          {c.bboxRects.map((b, i) => <rect key={i} className="ins-band" {...b} />)}
          {c.contourPolylines.map((pts, i) => <polyline key={i} className="fit__edge" points={pts} />)}
          <circle className="fit__dot" cx={c.x} cy={c.y} r={5} />
          {g.candidates.length > 1 && c.index < 3 && (
            <text className="ins-lab ins-lab--strong" x={c.labelX} y={c.labelY} textAnchor={c.labelX < c.x ? "end" : "start"}>
              {c.index + 1}
            </text>
          )}
        </g>
      ))}
      {([["Sun", g.subsolar, "dial__sun"], ["Moon", g.sublunar, "dial__moon"]] as const).map(([name, p, cls]) => (
        <g key={name}>
          <circle className={cls} cx={p.x} cy={p.y} r={5} />
          <text className="ins-lab" x={clamp(p.x, g.padL + 20, right - 20)} y={p.y + (p.y > bottom - 24 ? -10 : 20)} textAnchor="middle">{name}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- the tool

const checkValue = (v: number | string | boolean | null): string =>
  (v === null ? "None" : typeof v === "boolean" ? (v ? "Yes" : "No") : typeof v === "number"
    ? String(Math.round(v * 100) / 100) : LIGHT.find((l) => l.id === v)?.label.split(",")[0] ?? v);

/** A number in the unit of its field: degrees, or a plain ratio. */
const inUnit = (field: string, v: number): string =>
  `${v < 0 && v.toFixed(2) !== "-0.00" ? "\u2212" : ""}${Math.abs(v).toFixed(2)}${field.endsWith("Deg") ? "°" : ""}`;

const CHECK_COLUMNS = [
  { head: "Observation", cell: (c: ObservationCheck) => FIELD_LABEL[c.field] ?? c.field },
  { head: "Observed", number: true, cell: (c: ObservationCheck) => (typeof c.observed === "number" ? inUnit(c.field, c.observed) : checkValue(c.observed)) },
  { head: "Predicted", number: true, cell: (c: ObservationCheck) => (typeof c.expected === "number" ? inUnit(c.field, c.expected) : checkValue(c.expected)) },
  { head: "Difference", number: true, cell: (c: ObservationCheck) => (c.residual === null || c.tolerance === null ? "" : inUnit(c.field, c.residual)) },
  { head: "Allowed", number: true, cell: (c: ObservationCheck) => (c.tolerance === null ? "" : inUnit(c.field, c.tolerance)) },
  {
    head: "Share of the allowance",
    cell: (c: ObservationCheck) => {
      if (c.tolerance === null) return null;
      const share = c.normalizedResidual ?? (c.status === "impossible" ? 2 : 0);
      return (
        <span className="allowance" role="img" aria-label={`${share > 2 ? "more than 2" : share.toFixed(2)} times the allowance`}>
          <i style={{ width: `${(clamp(share / 2, 0, 1) * 100).toFixed(1)}%` }} />
        </span>
      );
    },
  },
  { head: "Result", cell: (c: ObservationCheck) => <>{RESULT_LABEL[c.status] ?? c.status}{c.note && <small>{c.note}</small>}</> },
];

/** What a repaired claim would say, with the button that adopts it. */
function Repairs({ d, onUse }: {
  d: NonNullable<ObservationVerification["diagnostics"]>;
  onUse: (change: { jdUt?: number; lat?: number }) => void;
}): ReactElement {
  const rows = [
    {
      id: "time", change: `Clock ${shiftText(d.timeShift.offsetMinutes)}`, gives: `${momentText(d.timeShift.jdUt)} UT`,
      verdict: d.timeShift.verdict, score: d.timeShift.fitScore, label: "Use this time", use: { jdUt: d.timeShift.jdUt },
    },
    {
      id: "hemisphere", change: "Other hemisphere", gives: coordText(d.hemisphereFlip.lat, d.hemisphereFlip.lonEast),
      verdict: d.hemisphereFlip.verdict, score: d.hemisphereFlip.fitScore, label: "Use this place", use: { lat: d.hemisphereFlip.lat },
    },
    ...(d.dateShift ? [{
      id: "date",
      change: `Date ${Math.abs(Math.round(d.dateShift.offsetDays))} days ${d.dateShift.offsetDays < 0 ? "earlier" : "later"}`,
      gives: `${momentText(d.dateShift.jdUt)} UT`, verdict: d.dateShift.verdict, score: d.dateShift.fitScore,
      label: "Use this date", use: { jdUt: d.dateShift.jdUt },
    }] : []),
  ];
  return (
    <Panel title="One change that could repair it">
      <PickTable
        label="One change that could repair it" rows={rows} rowId={(r) => r.id}
        columns={[
          { head: "Change", cell: (r) => r.change },
          { head: "Gives", cell: (r) => r.gives },
          { head: "Fit, 0 to 1", number: true, cell: (r) => r.score.toFixed(2) },
          { head: "Result", cell: (r) => RESULT_LABEL[r.verdict] ?? r.verdict },
          {
            head: "Try it",
            cell: (r) => <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUse(r.use)}>{r.label}</button>,
          },
        ]}
      />
    </Panel>
  );
}

function SkyThen({ scene }: { scene: ObservationVerification["scene"] }): ReactElement {
  const { sun, moon, shadow } = scene;
  const height = (alt: number): string => `${Math.abs(alt).toFixed(1)}° ${alt < 0 ? "below the horizon" : "high"}`;
  return (
    <>
      <dl className="tool-facts">
        <div><dt>Sun</dt><dd>Direction {sun.azimuthDeg.toFixed(1)}°, {height(sun.altitudeApparentDeg)}</dd></div>
        <div>
          <dt>Shadow</dt>
          <dd>
            {shadow.cast && shadow.bearingDeg !== null
              ? `Points to ${shadow.bearingDeg.toFixed(1)}°, ${shadow.lengthRatio === null ? "too long to measure" : `${shadow.lengthRatio.toFixed(3)} times the height`}`
              : shadow.selfShadowed ? "None, the slope faces away from the Sun" : "None, the Sun is down"}
          </dd>
        </div>
        <div>
          <dt>Moon</dt>
          <dd>
            {moon.visible
              ? `${height(moon.altitudeApparentDeg)}, ${Math.round(moon.illum * 100)}% lit${moon.brightLimbZenithDeg == null ? "" : `, bright edge at ${moon.brightLimbZenithDeg.toFixed(1)}°`}`
              : "Below the horizon"}
          </dd>
        </div>
      </dl>
      <p className="help">As one line for a log or a language model</p>
      <code className="tool-line">{scene.chronosense.line}</code>
    </>
  );
}

export function FieldVerifier({ engine, initial = null, renderCode }: FieldVerifierProps): ReactElement {
  const state = useToolState<FieldVerifierQuery, string>(READER);
  const { query, edit } = state;
  const check = fieldVerifierQueryOk(query);
  const live = useLiveResult<FieldVerifierQuery, FieldVerifierResult>({
    query, ok: check.ok, whole: state.whole, delay: 150,
    initial: initial ? { query: FIELD_VERIFIER_EXAMPLES[0].query, result: initial } : null,
    compute: (q) => runFieldVerifier(engine, q),
  });
  const shown = live.done?.query ?? query;
  const result = live.done?.result ?? null;
  const verify = result?.verify ?? null;
  const chrono = result?.chronolocate ?? null;
  const geo = result?.geolocate ?? null;

  // The mode is a choice of its own: changing it leaves the example standing.
  const keepMode = (q: FieldVerifierQuery): FieldVerifierQuery => ({ ...q, mode: query.mode });
  const exampleId = FIELD_VERIFIER_EXAMPLES.find((e) => sameValue(keepMode(e.query), query))?.id ?? null;
  const preset = FIELD_VERIFIER_PRESETS.find((p) => p.id === exampleId);

  const dial = useMemo(() => (verify ? compassDialGeometry(verify.scene, shown.observed) : null), [verify, shown]);
  const heat = useMemo(
    () => (chrono ? computeAnalemmaHeatmap(engine, shown.place, shown.observed, Number(shown.searchStartUtc.slice(0, 4))) : null),
    [engine, chrono, shown],
  );
  const code = useMemo(() => codeTabs(fieldVerifierCode(query, live.stale ? null : result)), [query, result, live.stale]);

  const observed = query.observed;
  const see = (patch: Partial<ObservedConstraints>): void => {
    const next = { ...observed, ...patch };
    for (const k of Object.keys(next) as Array<keyof ObservedConstraints>) if (next[k] === undefined) delete next[k];
    edit({ ...query, observed: next });
  };
  const site = (patch: Partial<FieldVerifierQuery["place"]>): void => edit({ ...query, place: { ...query.place, ...patch } });
  const inUse = OBSERVATION_IDS.filter((id) => observed[id] !== undefined);
  const addId = useId();
  const picks = chrono?.windows.length ?? geo?.candidates.length ?? 0;
  const picked = state.selection !== null && Number(state.selection) < picks ? state.selection
    : chrono && picks > 0 ? String(bestWindow(chrono.windows)) : picks > 0 ? "0" : null;
  const { elevationM, slopeDeg, slopeAzimuthDeg } = query.place;
  const where = placeName(FIELD_VERIFIER_PLACES, query.place);
  const seen = `${inUse.length} ${inUse.length === 1 ? "observation" : "observations"}`;
  const changed = (elevationM ? 1 : 0) + (slopeDeg ? 1 : 0)
    + (query.mode === "verify" ? (query.timeToleranceMin ? 1 : 0) + (query.placeToleranceDeg ? 1 : 0) : 0);

  return (
    <Tool
      className="tool-page--beside" title="Field Verifier"
      question="Does this shadow match the claim?"
      examples={FIELD_VERIFIER_EXAMPLES} exampleId={exampleId}
      onExample={(id) => state.open(id, keepMode)} onReset={() => state.open(state.from, keepMode)}
      link={state.link} live={live} renderCode={renderCode} code={code}
      summary={query.mode === "geolocate"
        ? `${seen}, ${query.utc.slice(0, 16).replace("T", " ")} UT`
        : query.mode === "verify"
          ? `${where}, ${query.utc.slice(0, 16).replace("T", " ")} UT, ${seen}`
          : `${where}, ${query.searchStartUtc.slice(0, 10)} to ${query.searchEndUtc.slice(0, 10)}, ${seen}`}
      answer={result ? fieldVerifierAnswer(result) : "Checking"}
      modes={<Choice label="What to do" value={query.mode} options={MODES} onChange={(mode) => edit({ ...query, mode })} />}
      inputs={(
        <>
          {query.mode === "chronolocate" ? (
            <>
              <DateTimeField label="Search from, UT" value={query.searchStartUtc} onChange={(searchStartUtc) => edit({ ...query, searchStartUtc })} />
              <DateTimeField
                label="Search to, UT" value={query.searchEndUtc} onChange={(searchEndUtc) => edit({ ...query, searchEndUtc })}
                help={`Up to ${FIELD_VERIFIER_MAX_SPAN_DAYS} days.`}
              />
            </>
          ) : (
            <DateTimeField
              label={query.mode === "verify" ? "Claimed time, UT" : "Time, UT"} value={query.utc}
              onChange={(utc) => edit({ ...query, utc })}
            />
          )}
          {query.mode !== "geolocate" && (
            <PlaceFields
              places={FIELD_VERIFIER_PLACES} value={query.place}
              onChange={(at) => {
                const p = FIELD_VERIFIER_PLACES.find((x) => x.lat === at.lat && x.lonEast === at.lonEast);
                site(p ? { ...at, elevationM: p.elevationM, slopeDeg: p.slopeDeg, slopeAzimuthDeg: p.slopeAzimuthDeg } : at);
              }}
            />
          )}
          {inUse.map((id) => {
            const o = OBSERVATIONS[id];
            return (
              <Removable key={id} name={o.label} onRemove={() => see({ [id]: undefined })}>
                {id === "twilight" ? (
                  <SelectField label={o.label} value={observed.twilight!} options={LIGHT} onChange={(twilight) => see({ twilight })} />
                ) : id === "moonVisible" ? (
                  <SelectField
                    label={o.label} value={observed.moonVisible ? "yes" : "no"}
                    options={[{ id: "yes", label: "Yes" }, { id: "no", label: "No" }]}
                    onChange={(v) => see({ moonVisible: v === "yes" })}
                  />
                ) : id === "moonWaxing" ? (
                  <SelectField
                    label={o.label} value={observed.moonWaxing ? "waxing" : "waning"}
                    options={[{ id: "waxing", label: "Waxing" }, { id: "waning", label: "Waning" }]}
                    onChange={(v) => see({ moonWaxing: v === "waxing" })}
                  />
                ) : "unit" in o ? (
                  <NumberField
                    label={o.label} unit={o.unit} min={o.min} max={o.max} value={observed[id] as number}
                    help={"help" in o ? o.help : undefined} onChange={(v) => see({ [id]: v })}
                  />
                ) : null}
              </Removable>
            );
          })}
          {inUse.length < OBSERVATION_IDS.length && (
            <Field label="Add observation" htmlFor={addId}>
              <select
                id={addId} value=""
                onChange={(e) => {
                  const id = e.target.value as ObservationId;
                  if (id) see({ [id]: OBSERVATIONS[id].start });
                }}
              >
                <option value="">Choose one</option>
                {OBSERVATION_IDS.filter((id) => observed[id] === undefined).map((id) => (
                  <option key={id} value={id}>{OBSERVATIONS[id].label}</option>
                ))}
              </select>
            </Field>
          )}
          {check.issue && <p className="field__error">{check.issue}</p>}
          <MoreOptions changed={changed}>
            <FieldPair>
              <NumberField label="Elevation" unit="m" min={-500} max={12000} value={elevationM} onChange={(v) => site({ elevationM: v })} />
              <NumberField label="Ground slope" unit="degrees" min={0} max={89} value={slopeDeg} onChange={(v) => site({ slopeDeg: v })} />
            </FieldPair>
            {slopeDeg > 0 && (
              <NumberField label="Slope faces" unit="degrees" min={0} max={360} value={slopeAzimuthDeg} onChange={(v) => site({ slopeAzimuthDeg: v })} />
            )}
            {query.mode === "verify" && (
              <>
                <NumberField
                  label="Time may be off by" unit="minutes" min={0} max={1440} value={query.timeToleranceMin}
                  onChange={(timeToleranceMin) => edit({ ...query, timeToleranceMin })}
                />
                <NumberField
                  label="Place may be off by" unit="degrees" min={0} max={90} value={query.placeToleranceDeg}
                  onChange={(placeToleranceDeg) => edit({ ...query, placeToleranceDeg })}
                />
              </>
            )}
          </MoreOptions>
        </>
      )}
      figure={(
        <>
          {verify && dial && (
            <>
              <div className="verify-figure">
                <div className="verify-figure__scene">
                  <Scene
                    key={state.from} observed={observed} scene={verify.scene} slopeDeg={slopeDeg}
                    tint={verify.scene.sun.altitudeApparentDeg > 0 ? "day" : verify.scene.sun.altitudeApparentDeg > -18 ? "twilight" : "night"}
                    onMeasure={see}
                    onPhoto={({ utc, at }) => edit({ ...query, utc: utc ?? query.utc, place: { ...query.place, ...at } })}
                  />
                </div>
                <div>
                  <Dial g={dial} />
                  {dial.ratioBar.show && <LengthBar bar={dial.ratioBar} />}
                </div>
              </div>
              <ul className="key">
                <li><i className="key-line key-line--seen" />Observed</li>
                <li><i className="key-line key-line--predicted" />Predicted</li>
                <li><i className="key-swatch key-swatch--band" />Allowed difference</li>
              </ul>
            </>
          )}
          {chrono && (
            <>
              <TwoWidths
                wide={<Timeline g={timelineGeometry(engine, chrono, 760, 320)} picked={picked} onPick={state.select} />}
                narrow={<Timeline g={timelineGeometry(engine, chrono, 340, 240)} picked={picked} onPick={state.select} narrow />}
              />
              <FigCaption>The curve is the height of the Sun{chrono.jdEnd - chrono.jdStart > 10 ? " at noon, and the dashed one at midnight" : ""}, and each bar is a time that fits.</FigCaption>
            </>
          )}
          {geo && (
            <>
              <TwoWidths
                wide={<FixMap g={fixMapGeometry(geo, 760, 390)} picked={picked} onPick={state.select} />}
                narrow={<FixMap g={fixMapGeometry(geo, 340, 200)} picked={picked} onPick={state.select} narrow />}
              />
              <FigCaption>
                The Sun and Moon are marked where each stood overhead, and the dashed line is the edge of daylight.
              </FigCaption>
            </>
          )}
          {preset && query.mode === "verify" && <p className="help">{preset.note}</p>}
        </>
      )}
      details={(
        <>
          {verify?.diagnostics && (
            <Repairs
              d={verify.diagnostics}
              onUse={({ jdUt, lat }) => edit({
                ...query,
                utc: jdUt === undefined ? query.utc : jdUtToIso(jdUt),
                place: lat === undefined ? query.place : { ...query.place, lat },
              })}
            />
          )}
          {verify && (
            <DetailTabs
              tabs={[
                {
                  id: "checks", title: "Each observation",
                  content: verify.checks.length === 0
                    ? <p>Add something you observed to compare it with the prediction.</p>
                    : <PickTable label="Each observation" rows={verify.checks} rowId={(c) => c.field} columns={CHECK_COLUMNS} />,
                },
                { id: "sky", title: "The sky at that time", content: <SkyThen scene={verify.scene} /> },
              ]}
            />
          )}
          {chrono && (
            <DetailTabs
              tabs={[
                {
                  id: "times", title: "Times that fit",
                  content: chrono.windows.length === 0
                    ? <p>Nothing fits in this span. Widen it, or remove an observation.</p>
                    : (
                      <>
                        <PickTable<{ w: ChronolocateWindow; id: string }>
                          label="Times that fit" rows={chrono.windows.map((w, i) => ({ w, id: String(i) }))} rowId={(r) => r.id}
                          picked={picked} onPick={(r) => state.select(r.id)}
                          columns={[
                            { head: "Best at, UT", cell: ({ w }) => momentText(w.bestJd) },
                            { head: "From", cell: ({ w }) => momentText(w.jdStart) },
                            { head: "To", cell: ({ w }) => momentText(w.jdEnd) },
                            { head: "Minutes", number: true, cell: ({ w }) => w.durationMinutes.toFixed(1) },
                            { head: "Fit, 0 to 1", number: true, cell: ({ w }) => w.fitScore.toFixed(3) },
                          ]}
                        />
                        <p className="help">
                          {chrono.daysScanned} days searched, {chrono.daysPruned} ruled out without a full search.
                        </p>
                      </>
                    ),
                },
                ...(heat ? [{
                  id: "year", title: "Months and hours",
                  content: (
                    <>
                      <div className="heat-figure"><Heatmap map={heat} /></div>
                      <div className="heat-figure heat-figure--narrow"><Heatmap map={heat} narrow /></div>
                      <ul className="key">
                        <li><i className="key-swatch key-swatch--on" />Fits</li>
                        <li><i className="key-swatch key-swatch--band" />Nearly fits</li>
                        <li><i className="key-swatch heat-key--day" />Daylight</li>
                      </ul>
                      <FigCaption>
                        Hours of the day in UT, for the middle of each month of {heat.year}. The Moon is left out.
                      </FigCaption>
                    </>
                  ),
                }] : []),
              ]}
            />
          )}
          {geo && (
            <Panel title="Areas that fit">
              {geo.candidates.length === 0
                ? <p>No place on Earth fits at this time.</p>
                : (
                  <>
                    <PickTable<{ c: GeolocateCandidate; id: string }>
                      label="Areas that fit" rows={geo.candidates.map((c, i) => ({ c, id: String(i) }))} rowId={(r) => r.id}
                      picked={picked} onPick={(r) => state.select(r.id)}
                      columns={[
                        { head: "Center", cell: ({ c }) => coordText(c.lat, c.lon) },
                        { head: "Latitude", number: true, cell: ({ c }) => c.lat.toFixed(3) },
                        { head: "Longitude", number: true, cell: ({ c }) => c.lon.toFixed(3) },
                        { head: "Radius", number: true, cell: ({ c }) => `${Math.round(c.radiusKm).toLocaleString("en-US")} km` },
                        { head: "Shape", cell: ({ c }) => c.regionKind.charAt(0).toUpperCase() + c.regionKind.slice(1) },
                        { head: "Fit, 0 to 1", number: true, cell: ({ c }) => c.fitScore.toFixed(3) },
                      ]}
                    />
                    <p className="help">
                      {geo.method === "analytical"
                        ? "Solved directly from the direction and height of the Sun."
                        : `Found by testing a grid of places ${query.gridStepDeg ?? 4}° apart.`}
                    </p>
                  </>
                )}
            </Panel>
          )}
        </>
      )}
      method={[
        {
          title: "How it works",
          body: (
            <p>
              The Sun and Moon are placed for the time and place, with the bending of light in the air
              at that elevation. The shadow falls on level or sloping ground, and the tilt of the
              Moon&apos;s bright edge is measured from straight up, so the lens of a camera does not
              change it.
            </p>
          ),
        },
        {
          title: "Accuracy",
          body: (
            <p>
              The Sun and Moon are within 0.02° from 1920 to 2080. Each observation has an allowed
              difference, 10° for the direction of a shadow, that widens when you say the time or place
              may be off. A claim that fails is tried again with another hour, hemisphere, or date.
            </p>
          ),
        },
        {
          title: "Limits",
          body: (
            <p>
              The same shadow falls on other dates and in other places, so a match does not prove a claim. Photos are read in this browser and never leave your device. For dates outside
              1920 to 2080, run the code with the full data.
            </p>
          ),
        },
      ]}
      next={[
        { href: "/docs/observation", title: "Physical observation", line: "Shadows, twilight, and the Moon as evidence." },
        { href: "/instruments/first-visibility", title: "First Visibility", line: "When does it vanish and return?" },
        { href: "/instruments/eclipses", title: "Eclipses", line: "Which eclipses can I see from here?" },
      ]}
    />
  );
}
