"use client";

import { useEffect, useMemo, useState } from "react";
import {
  canonicalChart,
  canonicalChartWithRemainders,
  chartDigest,
  doubleBitsHex,
  nearBoundary,
  type Engine,
} from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

// Exact Sun 0 deg Aries crossing: 2026-03-20 14:45:54 UTC.
const EQUINOX_2026_JD = 2461120.1152128736;
const OBS_LAT = 40.7128;
const OBS_LON = -74.006;

const W = 680;
const H = 186;

export default function FloatingPointHairline({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialOffset = Math.max(-5, Math.min(5, Number(spec?.offsetSec ?? -0.1)));
  const initialMode: "raw" | "canonical" = spec?.mode === "canonical" ? "canonical" : "raw";
  const crossJd = Number(spec?.jd ?? EQUINOX_2026_JD);

  const [offsetSec, setOffsetSec] = useState<number>(initialOffset);
  const [mode, setMode] = useState<"raw" | "canonical">(initialMode);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOffsetSec(initialOffset);
    setMode(initialMode);
  }, [resetSignal, initialOffset, initialMode]);

  useEffect(() => {
    onDirtyChange(Math.abs(offsetSec - initialOffset) > 0.001 || mode !== initialMode);
  }, [offsetSec, mode, initialOffset, initialMode, onDirtyChange]);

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
    const baseChart = engine.chartAt(crossJd - 0.1 / 86400, OBS_LAT, OBS_LON);
    const baseHex = doubleBitsHex(baseChart.bodies.sun.lon);
    const baseDigest = chartDigest(baseChart, { grid: "arcsec" }).slice(0, 16);

    const ch = engine.chartAt(crossJd + offsetSec / 86400, OBS_LAT, OBS_LON);
    const rawLon = ch.bodies.sun.lon;
    const signedArcsec = (rawLon > 180 ? rawLon - 360 : rawLon) * 3600;
    const hex = doubleBitsHex(rawLon);
    const canon = canonicalChart(ch, { grid: "arcsec" });
    const canonLon = typeof canon.bodies.sun.lon === "number" ? canon.bodies.sun.lon : 0;
    const canonSigned = canonLon > 648000 ? canonLon - 1296000 : canonLon;
    const digest = chartDigest(ch, { grid: "arcsec" }).slice(0, 16);

    let flags: ReturnType<typeof nearBoundary> = [];
    let sunRemText = "0";
    try {
      const packed = canonicalChartWithRemainders(ch, { grid: "arcsec" });
      if (packed.remainders.mode === "refine") {
        flags = nearBoundary(packed.remainders, { maxMarginPerMille: 80 });
        const rv = packed.remainders.values["bodies.sun.lon"];
        if (typeof rv === "number") sunRemText = `${rv >= 0 ? "+" : ""}${rv}`;
      }
    } catch {
      flags = [];
    }

    const sunFlag = flags.find((f) => f.path === "bodies.sun.lon");
    const hexChanged = Array.from(hex).filter((c, i) => c !== baseHex[i]).length;
    const digestChanged = Array.from(digest).filter((c, i) => c !== baseDigest[i]).length;

    return {
      rawLon,
      signedArcsec,
      hex,
      baseHex,
      hexChanged,
      canonSigned,
      canonSign: canon.bodies.sun.sign,
      digest,
      baseDigest,
      digestChanged,
      sunRemText,
      sunFlag,
    };
  }, [engine, crossJd, offsetSec]);

  if (error) {
    return (
      <p style={{ margin: 0, color: "var(--warm, #B23A22)", fontFamily: "var(--sans, sans-serif)" }}>
        Could not compute sign boundary: {error}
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
        Computing 2026 equinox crossing with Caelus...
      </div>
    );
  }

  // Visual caliper spans -0.6" to +0.6" (about +-15 s would leave the window; +-5 s = ~+-0.21").
  const spanArcsec = 0.6;
  const xMin = 44;
  const xMax = W - 44;
  const xMid = W / 2;
  const xOf = (arcsec: number) =>
    xMid + Math.max(-1, Math.min(1, arcsec / spanArcsec)) * ((xMax - xMin) / 2);

  const rawX = xOf(computed.signedArcsec);
  const canonX = xOf(computed.canonSigned);
  const activeHex = mode === "raw" ? computed.hex : computed.digest;
  const refHex = mode === "raw" ? computed.baseHex : computed.baseDigest;
  const changedCount = mode === "raw" ? computed.hexChanged : computed.digestChanged;

  const segBtn = (active: boolean) => ({
    minHeight: "34px",
    padding: "0 12px",
    borderRadius: "var(--r-pill, 999px)",
    border: active ? "1px solid var(--line2, #A9B4AB)" : "1px solid transparent",
    background: active ? "var(--panel, #FCFCF9)" : "transparent",
    color: active ? "var(--text, #1C2530)" : "var(--dim, #46505C)",
    fontFamily: "var(--sans, system-ui, sans-serif)",
    fontSize: "13px",
    fontWeight: active ? 600 : 500,
    cursor: "pointer" as const,
  });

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
            Equinox {offsetSec >= 0 ? "+" : ""}
            {offsetSec.toFixed(2)} s
          </span>
          <span
            style={{
              padding: "3px 10px",
              borderRadius: "var(--r-pill, 999px)",
              background: changedCount === 0 ? "var(--panel2, #F4F6F1)" : "var(--marker, #F6E9B0)",
              border: `1px solid ${changedCount === 0 ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)"}`,
              color: changedCount === 0 ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            {changedCount === 0
              ? `Locked vs -0.10 s (${computed.canonSign})`
              : `${changedCount} of 16 hex nibbles changed`}
          </span>
        </div>

        <div
          role="group"
          aria-label="Representation mode"
          style={{
            display: "inline-flex",
            padding: "3px",
            borderRadius: "var(--r-pill, 999px)",
            background: "var(--panel2, #F4F6F1)",
            border: "1px solid var(--line, #D5DCD3)",
          }}
        >
          <button
            type="button"
            aria-pressed={mode === "raw"}
            onClick={() => setMode("raw")}
            style={segBtn(mode === "raw")}
          >
            Raw IEEE-754
          </button>
          <button
            type="button"
            aria-pressed={mode === "canonical"}
            onClick={() => setMode("canonical")}
            style={segBtn(mode === "canonical")}
          >
            Canonical quantum
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Solar longitude caliper at ${offsetSec.toFixed(2)} seconds from the 2026 spring equinox`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
        }}
      >
        {/* 1-arcsec rounding bucket around 0" Aries */}
        <rect
          x={xOf(-0.5)}
          y={44}
          width={xOf(0.5) - xOf(-0.5)}
          height={44}
          fill={mode === "canonical" ? "var(--ok, #4F7355)" : "var(--accent, #2F4A8A)"}
          fillOpacity={0.1}
        />

        {/* Boundary axis */}
        <line x1={xMin} y1={88} x2={xMax} y2={88} stroke="var(--line2, #A9B4AB)" strokeWidth={1.2} />
        <line
          x1={xMid}
          y1={36}
          x2={xMid}
          y2={96}
          stroke="var(--text, #1C2530)"
          strokeWidth={1.5}
          strokeDasharray="4 3"
        />
        <text
          x={xMid}
          y={26}
          textAnchor="middle"
          fill="var(--text, #1C2530)"
          fontSize={12}
          fontWeight={600}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          0°00′00″ Aries (Pisces ← | → Aries)
        </text>

        {[-0.5, -0.25, 0, 0.25, 0.5].map((a) => (
          <g key={a}>
            <line
              x1={xOf(a)}
              y1={84}
              x2={xOf(a)}
              y2={93}
              stroke="var(--line2, #A9B4AB)"
              strokeWidth={1}
            />
            <text
              x={xOf(a)}
              y={108}
              textAnchor="middle"
              fill="var(--faint, #5E6873)"
              fontSize={10.5}
              fontFamily="var(--sans, system-ui, sans-serif)"
            >
              {a === 0 ? "0″" : `${a > 0 ? "+" : ""}${a.toFixed(2)}″`}
            </text>
          </g>
        ))}

        {/* Quantized bucket pin */}
        <circle
          cx={canonX}
          cy={66}
          r={6}
          fill={mode === "canonical" ? "var(--ok, #4F7355)" : "var(--panel, #FCFCF9)"}
          stroke="var(--ok, #4F7355)"
          strokeWidth={2}
        />

        {/* Continuous float needle */}
        <line
          x1={rawX}
          y1={46}
          x2={rawX}
          y2={88}
          stroke="var(--warm, #B23A22)"
          strokeWidth={2}
        />
        <circle cx={rawX} cy={46} r={4} fill="var(--warm, #B23A22)" />

        {/* Readout */}
        <text
          x={xMin}
          y={136}
          fill="var(--faint, #5E6873)"
          fontSize={11.5}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          {mode === "raw"
            ? `Raw double: ${computed.rawLon.toFixed(9)}° (IEEE-754 hex vs -0.10 s baseline)`
            : `Quantized: ${computed.canonSigned}" (${computed.canonSign}) · remainder ${computed.sunRemText} mas · digest prefix vs -0.10 s`}
        </text>

        {/* 16 hex nibble strip */}
        {Array.from(activeHex).map((ch, i) => {
          const changed = ch !== refHex[i];
          const nx = xMin + i * 36;
          return (
            <g key={i}>
              <rect
                x={nx}
                y={146}
                width={31}
                height={28}
                rx={5}
                fill={changed ? "var(--marker, #F6E9B0)" : "var(--panel, #FCFCF9)"}
                stroke={changed ? "var(--warm, #B23A22)" : "var(--line, #D5DCD3)"}
                strokeWidth={changed ? 1.5 : 1}
              />
              <text
                x={nx + 15.5}
                y={165}
                textAnchor="middle"
                fill={changed ? "var(--warm, #B23A22)" : "var(--ok, #4F7355)"}
                fontSize={13}
                fontWeight={600}
                fontFamily="var(--mono, ui-monospace, monospace)"
              >
                {ch}
              </text>
            </g>
          );
        })}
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
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span>Offset from 0° Aries crossing</span>
          <span style={{ fontWeight: 400, color: "var(--faint, #5E6873)" }}>
            {computed.sunFlag
              ? `nearBoundary flagged (${computed.sunFlag.marginPerMille}‰ margin)`
              : "Inside 1″ quantum"}
          </span>
        </span>
        <GraduatedRange
          min={-5}
          max={5}
          step={0.05}
          value={offsetSec}
          divisions={20}
          major={5}
          labels={["-5 s", "-2.5 s", "0 s", "+2.5 s", "+5 s"]}
          aria-label="Seconds offset from the 2026 spring equinox"
          onChange={(e) => setOffsetSec(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
