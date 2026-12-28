"use client";

import { useEffect, useMemo, useState } from "react";
import { julianDay, sceneGeometry, skyView, type Engine } from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

// June 2026 New Moon (~2026-06-14 12:00 UTC) over New York at dusk (01:20 UTC = 21:20 EDT).
const NEW_MOON_2026_JD = julianDay(2026, 6, 14, 12, 0, 0, "gregorian");
const OBS_LAT = 40.7128;
const OBS_LON = -74.006;

const W = 680;
const H = 228;
const MOON_CX = 210;
const MOON_CY = 116;
const MOON_R = 54;

/**
 * Compute an SVG path for the lit lunar disc given illumination fraction in [0, 1].
 * Drawn with the bright limb pointing toward +X (0 deg right), then rotated by
 * the real zenith-relative bright-limb angle from Caelus.
 */
function litMoonPath(illum: number, r: number): string {
  const f = Math.max(0.01, Math.min(0.99, illum));
  const rx = Math.abs(2 * f - 1) * r;
  // Right half is the lit semicircle; inner ellipse closes the terminator.
  const sweepTerminator = f >= 0.5 ? 1 : 0;
  return [
    `M 0 ${-r}`,
    `A ${r} ${r} 0 0 1 0 ${r}`,
    `A ${rx.toFixed(2)} ${r} 0 0 ${sweepTerminator} 0 ${-r}`,
    "Z",
  ].join(" ");
}

export default function SkyLimbLab({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialDay = Math.max(1, Math.min(28, Number(spec?.daysAfterNew ?? 3.5)));
  const initialShowVec = spec?.showSunVector !== false;

  const [daysAfterNew, setDaysAfterNew] = useState<number>(initialDay);
  const [showSunVector, setShowSunVector] = useState<boolean>(initialShowVec);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDaysAfterNew(initialDay);
    setShowSunVector(initialShowVec);
  }, [resetSignal, initialDay, initialShowVec]);

  useEffect(() => {
    onDirtyChange(Math.abs(daysAfterNew - initialDay) > 0.01 || showSunVector !== initialShowVec);
  }, [daysAfterNew, showSunVector, initialDay, initialShowVec, onDirtyChange]);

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
    // Evaluate at fixed local dusk (01:20 UTC ~ 21:20 EDT in June).
    const baseDusk = Math.floor(NEW_MOON_2026_JD + 0.5) + 0.5555;
    const jd = baseDusk + Math.round(daysAfterNew);
    const sc = sceneGeometry(engine, jd, OBS_LAT, OBS_LON);
    const aimAz = sc.moon.azimuthDeg;
    const aimAlt = Math.max(10, sc.moon.altitudeApparentDeg);
    const view = skyView(
      engine,
      jd,
      {
        observer: { lat: OBS_LAT, lonEast: OBS_LON },
        aim: { azimuth: aimAz, altitude: aimAlt },
        lens: "wide",
        image: { width: W, height: H },
      },
      { maxStarMag: 3.5, maxStars: 60 },
    );
    const moonBody = view.bodies.find((b) => b.id === "moon");
    const limbAngleDeg =
      moonBody?.brightLimbAngleDeg ?? sc.moon.brightLimbZenithDeg ?? 270;
    const limbClock = moonBody?.brightLimbClock ?? sc.moon.brightLimbClock ?? "n/a";
    const illum = moonBody?.illum ?? sc.moon.illum;
    const phaseName = moonBody?.phaseName ?? sc.moon.phaseName;
    const elong = sc.moon.elongationDeg;
    return {
      illum,
      phaseName,
      limbAngleDeg,
      limbClock,
      elong,
      twilight: view.sky.twilight,
      zenithBrightness: view.sky.zenithBrightness,
      horizonBrightness: view.sky.horizonBrightness,
      sunAlt: view.sky.sunAltitudeDeg,
      moonAlt: sc.moon.altitudeApparentDeg,
    };
  }, [engine, daysAfterNew]);

  if (error) {
    return (
      <p style={{ margin: 0, color: "var(--warm, #B23A22)", fontFamily: "var(--sans, sans-serif)" }}>
        Could not compute lunar limb: {error}
      </p>
    );
  }

  if (!computed) {
    return (
      <div
        style={{
          minHeight: "250px",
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
        Computing dusk sky brightness and bright limb...
      </div>
    );
  }

  // Convert compass clockwise-from-top angle (0 = up/zenith) to SVG rotate angle
  // for a base shape whose bright side faces +X (90 deg clockwise from top).
  const svgRot = computed.limbAngleDeg - 90;
  const dirRad = ((computed.limbAngleDeg - 90) * Math.PI) / 180;
  const vx = MOON_CX + Math.cos(dirRad) * (MOON_R + 38);
  const vy = MOON_CY + Math.sin(dirRad) * (MOON_R + 38);

  // Common artist error: tilting the lit crescent 90 deg perpendicular to the Sun vector.
  const wrongRad = ((computed.limbAngleDeg + 90 - 90) * Math.PI) / 180;
  const wx = MOON_CX + Math.cos(wrongRad) * (MOON_R + 32);
  const wy = MOON_CY + Math.sin(wrongRad) * (MOON_R + 32);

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
            Day +{Math.round(daysAfterNew)} · {computed.phaseName}
          </span>
          <span
            style={{
              fontSize: "13px",
              color: "var(--dim, #46505C)",
            }}
          >
            {Math.round(computed.illum * 100)}% lit · Sun elongation {computed.elong.toFixed(0)}°
          </span>
        </div>

        <button
          type="button"
          aria-pressed={showSunVector}
          onClick={() => setShowSunVector((v) => !v)}
          style={{
            minHeight: "34px",
            padding: "0 12px",
            borderRadius: "var(--r-ctl, 8px)",
            border: showSunVector
              ? "1px solid var(--ok, #4F7355)"
              : "1px solid var(--line2, #A9B4AB)",
            background: showSunVector ? "var(--panel2, #F4F6F1)" : "var(--panel, #FCFCF9)",
            color: showSunVector ? "var(--ok, #4F7355)" : "var(--text, #1C2530)",
            fontFamily: "var(--sans, system-ui, sans-serif)",
            fontSize: "13px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {showSunVector ? "Real Sun vector: on" : "Show real Sun vector"}
        </button>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Moon ${computed.phaseName} at ${Math.round(computed.illum * 100)}% illumination with bright limb at ${computed.limbClock}`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
        }}
      >
        {/* Subtle crosshair for zenith reference */}
        <line x1={MOON_CX} y1={24} x2={MOON_CX} y2={208} stroke="var(--line, #D5DCD3)" strokeDasharray="3 4" />
        <line x1={116} y1={MOON_CY} x2={304} y2={MOON_CY} stroke="var(--line, #D5DCD3)" strokeDasharray="3 4" />
        <text x={MOON_CX} y={18} textAnchor="middle" fill="var(--faint, #5E6873)" fontSize={10.5} fontFamily="var(--sans, sans-serif)">
          Zenith (12 o&apos;clock)
        </text>

        {/* Dark disc + rotated lit phase */}
        <circle
          cx={MOON_CX}
          cy={MOON_CY}
          r={MOON_R}
          fill="var(--text, #1C2530)"
          fillOpacity={0.14}
          stroke="var(--line2, #A9B4AB)"
          strokeWidth={1.2}
        />
        <g transform={`translate(${MOON_CX}, ${MOON_CY}) rotate(${svgRot.toFixed(1)})`}>
          <path d={litMoonPath(computed.illum, MOON_R)} fill="var(--panel, #FCFCF9)" stroke="var(--accent, #2F4A8A)" strokeWidth={1.6} />
        </g>

        {/* Wrong artist angle comparison */}
        <line
          x1={MOON_CX}
          y1={MOON_CY}
          x2={wx}
          y2={wy}
          stroke="var(--warm, #B23A22)"
          strokeWidth={1.4}
          strokeDasharray="4 4"
        />
        <text
          x={wx + (wx > MOON_CX ? 6 : -6)}
          y={wy + 4}
          textAnchor={wx > MOON_CX ? "start" : "end"}
          fill="var(--warm, #B23A22)"
          fontSize={10.5}
          fontFamily="var(--sans, sans-serif)"
        >
          90° error
        </text>

        {/* Real Sun direction vector */}
        {showSunVector ? (
          <g>
            <line
              x1={MOON_CX}
              y1={MOON_CY}
              x2={vx}
              y2={vy}
              stroke="var(--ok, #4F7355)"
              strokeWidth={2.2}
            />
            <circle cx={vx} cy={vy} r={5} fill="var(--ok, #4F7355)" />
            <text
              x={vx + (vx > MOON_CX ? 8 : -8)}
              y={vy + 4}
              textAnchor={vx > MOON_CX ? "start" : "end"}
              fill="var(--ok, #4F7355)"
              fontSize={11.5}
              fontWeight={600}
              fontFamily="var(--sans, sans-serif)"
            >
              To Sun
            </text>
          </g>
        ) : null}

        {/* Right-hand telemetry panel */}
        <line x1={376} y1={28} x2={376} y2={200} stroke="var(--line, #D5DCD3)" strokeWidth={1} />
        <text x={402} y={54} fill="var(--text, #1C2530)" fontSize={14} fontWeight={600} fontFamily="var(--sans, system-ui, sans-serif)">
          brightLimbClock: {computed.limbClock}
        </text>
        <text x={402} y={76} fill="var(--dim, #46505C)" fontSize={12.5} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Bright limb angle: {computed.limbAngleDeg.toFixed(1)}° from zenith
        </text>
        <text x={402} y={108} fill="var(--text, #1C2530)" fontSize={13} fontWeight={600} fontFamily="var(--sans, system-ui, sans-serif)">
          Dusk sky brightness (21:20 EDT)
        </text>
        <text x={402} y={130} fill="var(--dim, #46505C)" fontSize={12.5} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Stage: {computed.twilight} · Sun {computed.sunAlt.toFixed(1)}°
        </text>
        <text x={402} y={152} fill="var(--dim, #46505C)" fontSize={12.5} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Zenith: {computed.zenithBrightness.toFixed(1)} mag/arcsec²
        </text>
        <text x={402} y={174} fill="var(--dim, #46505C)" fontSize={12.5} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Horizon: {computed.horizonBrightness.toFixed(1)} mag/arcsec²
        </text>
        <text x={402} y={196} fill="var(--faint, #5E6873)" fontSize={11.5} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Moon altitude: {computed.moonAlt.toFixed(1)}° (smaller mag = brighter)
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
          <span>Days after June 2026 new moon</span>
          <span style={{ fontWeight: 400, color: "var(--faint, #5E6873)" }}>
            New York (40.7°N, 74.0°W)
          </span>
        </span>
        <GraduatedRange
          min={1}
          max={28}
          step={1}
          value={daysAfterNew}
          divisions={27}
          major={9}
          labels={["Day 1", "Day 10", "Day 19", "Day 28"]}
          aria-label="Days after June 2026 new moon"
          onChange={(e) => setDaysAfterNew(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
