"use client";

import { useEffect, useMemo, useState } from "react";
import { julianDay, sceneGeometry, type Engine } from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

// Chamonix, France on summer solstice afternoon (sunAlt ~43.2 deg, shadow bearing ~79.4 deg ENE).
const CHAMONIX_JD = julianDay(2026, 6, 21, 15, 0, 0, "gregorian");
const CHAM_LAT = 45.9237;
const CHAM_LON = 6.8694;

const ASPECTS: ReadonlyArray<{ label: string; deg: number }> = [
  { label: "East (90°)", deg: 90 },
  { label: "South (180°)", deg: 180 },
  { label: "West (270°)", deg: 270 },
];

const W = 680;
const H = 250;
const CX = 165;
const CY = 128;
const MAX_R = 90;

export default function ShadowCompass({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialSlope = Math.max(0, Math.min(25, Number(spec?.slopeDeg ?? 18)));
  const initialAspect = Number(spec?.slopeAzimuthDeg ?? 90);

  const [slopeDeg, setSlopeDeg] = useState<number>(initialSlope);
  const [aspectDeg, setAspectDeg] = useState<number>(initialAspect);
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
        if (alive) setError(err instanceof Error ? err.message : "Engine load failed");
      });
    return () => {
      alive = false;
    };
  }, []);

  const computed = useMemo(() => {
    if (!engine) return null;
    const flat = sceneGeometry(engine, CHAMONIX_JD, CHAM_LAT, CHAM_LON);
    const sloped = sceneGeometry(engine, CHAMONIX_JD, CHAM_LAT, CHAM_LON, {
      slopeDeg,
      slopeAzimuthDeg: aspectDeg,
    });
    return { flat, sloped };
  }, [engine, slopeDeg, aspectDeg]);

  if (error) {
    return (
      <p style={{ margin: 0, color: "var(--warm, #B23A22)", fontFamily: "var(--sans, sans-serif)" }}>
        Could not compute shadow geometry: {error}
      </p>
    );
  }

  if (!computed) {
    return (
      <div
        style={{
          minHeight: "260px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
          color: "var(--faint, #5E6873)",
          fontFamily: "var(--sans, system-ui, sans-serif)",
          fontSize: "14px",
        }}
      >
        Computing Chamonix sloped shadow with Caelus...
      </div>
    );
  }

  const { flat, sloped } = computed;
  const flatLen = flat.shadow.lengthRatio ?? 0;
  const slopedLen = sloped.shadow.lengthRatio ?? 0;
  const bearingDeg = flat.shadow.bearingDeg ?? 79.4;
  const pctDelta = flatLen > 0 ? ((slopedLen - flatLen) / flatLen) * 100 : 0;

  // Top-down compass coordinates (0 deg = North / up).
  const scaleLen = MAX_R / 2.2;
  const rad = ((bearingDeg - 90) * Math.PI) / 180;
  const fx = CX + Math.cos(rad) * flatLen * scaleLen;
  const fy = CY + Math.sin(rad) * flatLen * scaleLen;
  const sx = CX + Math.cos(rad) * Math.min(2.2, slopedLen) * scaleLen;
  const sy = CY + Math.sin(rad) * Math.min(2.2, slopedLen) * scaleLen;

  // Side-profile cross-section along the shadow bearing plane.
  const profOx = 420;
  const profOy = 170;
  const poleH = 62;
  const effectiveSlopeRad =
    (Math.atan(
      Math.tan((slopeDeg * Math.PI) / 180) *
        Math.cos(((aspectDeg - bearingDeg) * Math.PI) / 180),
    ));
  const flatTipX = profOx + flatLen * poleH;
  const slopedHoriz = sloped.shadow.horizontalLengthRatio ?? flatLen;
  const slopedTipX = profOx + Math.min(2.1, slopedHoriz) * poleH;
  const slopedTipY = profOy + Math.tan(effectiveSlopeRad) * Math.min(2.1, slopedHoriz) * poleH;

  const slopeLineL = {
    x: profOx - 70,
    y: profOy - Math.tan(effectiveSlopeRad) * 70,
  };
  const slopeLineR = {
    x: profOx + 165,
    y: profOy + Math.tan(effectiveSlopeRad) * 165,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "10px",
          fontFamily: "var(--sans, system-ui, sans-serif)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
          <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--text, #1C2530)" }}>
            Slope {slopeDeg}° · aspect {aspectDeg}°
          </span>
          <span
            style={{
              padding: "3px 10px",
              borderRadius: "var(--r-pill, 999px)",
              background: Math.abs(pctDelta) > 15 ? "var(--marker, #F6E9B0)" : "var(--panel2, #F4F6F1)",
              border: `1px solid ${Math.abs(pctDelta) > 15 ? "var(--warm, #B23A22)" : "var(--ok, #4F7355)"}`,
              color: Math.abs(pctDelta) > 15 ? "var(--warm, #B23A22)" : "var(--ok, #4F7355)",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            {sloped.shadow.selfShadowed
              ? "Slope self-shadowed"
              : `Length ${slopedLen.toFixed(2)}× (${pctDelta >= 0 ? "+" : ""}${pctDelta.toFixed(0)}% vs flat)`}
          </span>
        </div>

        <div
          role="group"
          aria-label="Hillside downhill aspect"
          style={{
            display: "inline-flex",
            padding: "3px",
            borderRadius: "var(--r-pill, 999px)",
            background: "var(--panel2, #F4F6F1)",
            border: "1px solid var(--line, #D5DCD3)",
          }}
        >
          {ASPECTS.map((a) => {
            const active = aspectDeg === a.deg;
            return (
              <button
                key={a.deg}
                type="button"
                aria-pressed={active}
                onClick={() => setAspectDeg(a.deg)}
                style={{
                  minHeight: "34px",
                  padding: "0 10px",
                  borderRadius: "var(--r-pill, 999px)",
                  border: active ? "1px solid var(--line2, #A9B4AB)" : "1px solid transparent",
                  background: active ? "var(--panel, #FCFCF9)" : "transparent",
                  color: active ? "var(--text, #1C2530)" : "var(--dim, #46505C)",
                  fontFamily: "var(--sans, system-ui, sans-serif)",
                  fontSize: "12.5px",
                  fontWeight: active ? 600 : 500,
                  cursor: "pointer",
                }}
              >
                {a.label}
              </button>
            );
          })}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Flat versus ${slopeDeg} degree sloped gnomon shadow in Chamonix`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
        }}
      >
        {/* Left: Top-down gnomon compass */}
        <circle cx={CX} cy={CY} r={MAX_R} fill="var(--panel, #FCFCF9)" stroke="var(--line2, #A9B4AB)" strokeWidth={1.2} />
        <circle cx={CX} cy={CY} r={MAX_R / 2} fill="none" stroke="var(--line, #D5DCD3)" strokeWidth={1} />
        <text x={CX} y={CY - MAX_R - 7} textAnchor="middle" fill="var(--faint, #5E6873)" fontSize={10.5} fontFamily="var(--sans, sans-serif)">N</text>
        <text x={CX} y={CY + MAX_R + 15} textAnchor="middle" fill="var(--faint, #5E6873)" fontSize={10.5} fontFamily="var(--sans, sans-serif)">S</text>
        <text x={CX + MAX_R + 10} y={CY + 4} textAnchor="start" fill="var(--faint, #5E6873)" fontSize={10.5} fontFamily="var(--sans, sans-serif)">E</text>
        <text x={CX - MAX_R - 10} y={CY + 4} textAnchor="end" fill="var(--faint, #5E6873)" fontSize={10.5} fontFamily="var(--sans, sans-serif)">W</text>

        {/* Flat shadow reference */}
        <line x1={CX} y1={CY} x2={fx} y2={fy} stroke="var(--line2, #A9B4AB)" strokeWidth={5} strokeLinecap="round" />
        {/* Sloped shadow */}
        {!sloped.shadow.selfShadowed ? (
          <line x1={CX} y1={CY} x2={sx} y2={sy} stroke="var(--accent, #2F4A8A)" strokeWidth={2.6} strokeLinecap="round" />
        ) : null}
        <circle cx={CX} cy={CY} r={4} fill="var(--text, #1C2530)" />
        <text x={CX} y={24} textAnchor="middle" fill="var(--dim, #46505C)" fontSize={11.5} fontWeight={600} fontFamily="var(--sans, sans-serif)">
          Top-down bearing ({bearingDeg.toFixed(1)}°)
        </text>

        {/* Divider */}
        <line x1={322} y1={24} x2={322} y2={226} stroke="var(--line, #D5DCD3)" strokeWidth={1} />

        {/* Right: Side profile cross-section */}
        <text x={495} y={24} textAnchor="middle" fill="var(--dim, #46505C)" fontSize={11.5} fontWeight={600} fontFamily="var(--sans, sans-serif)">
          Side profile along shadow ray
        </text>

        {/* Flat plane */}
        <line x1={350} y1={profOy} x2={610} y2={profOy} stroke="var(--line2, #A9B4AB)" strokeWidth={1.3} strokeDasharray="5 4" />
        {/* Sloped plane */}
        <line x1={slopeLineL.x} y1={slopeLineL.y} x2={slopeLineR.x} y2={slopeLineR.y} stroke="var(--text, #1C2530)" strokeWidth={1.6} />

        {/* Vertical pole */}
        <line x1={profOx} y1={profOy} x2={profOx} y2={profOy - poleH} stroke="var(--text, #1C2530)" strokeWidth={3} strokeLinecap="round" />

        {/* Sun ray to flat vs sloped tip */}
        <line x1={profOx} y1={profOy - poleH} x2={flatTipX} y2={profOy} stroke="var(--line2, #A9B4AB)" strokeWidth={1.2} strokeDasharray="3 3" />
        {!sloped.shadow.selfShadowed ? (
          <>
            <line x1={profOx} y1={profOy - poleH} x2={slopedTipX} y2={slopedTipY} stroke="var(--warm, #B23A22)" strokeWidth={1.5} strokeDasharray="4 3" />
            <line x1={profOx} y1={profOy} x2={slopedTipX} y2={slopedTipY} stroke="var(--accent, #2F4A8A)" strokeWidth={3} strokeLinecap="round" />
            <circle cx={slopedTipX} cy={slopedTipY} r={4} fill="var(--accent, #2F4A8A)" />
          </>
        ) : null}

        <text x={352} y={224} fill="var(--faint, #5E6873)" fontSize={11.5} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Flat checker expects {flatLen.toFixed(2)}× · Ground {slopedLen.toFixed(2)}× · Sun {flat.sun.altitudeApparentDeg.toFixed(1)}°
        </text>
      </svg>

      <label
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "4px",
          fontFamily: "var(--sans, system-ui, sans-serif)",
        }}
      >
        <span
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "13px",
            fontWeight: 600,
            color: "var(--text, #1C2530)",
          }}
        >
          <span>Hillside slope tilt</span>
          <span style={{ fontWeight: 400, color: "var(--faint, #5E6873)" }}>
            Chamonix (45.9°N, 6.9°E) · 21 Jun 2026, 15:00 UTC
          </span>
        </span>
        <GraduatedRange
          min={0}
          max={25}
          step={1}
          value={slopeDeg}
          divisions={25}
          major={5}
          labels={["0°", "5°", "10°", "15°", "20°", "25°"]}
          aria-label="Hillside slope tilt in degrees"
          onChange={(e) => setSlopeDeg(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
