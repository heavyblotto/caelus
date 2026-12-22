"use client";

import { useEffect, useMemo, useState } from "react";
import { J2000 } from "caelus";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

const RAD = Math.PI / 180;

/**
 * Leading periodic terms of the Moon's ecliptic longitude (Meeus ch. 47).
 * The first four match apps/web/lib/summed-line.ts verbatim; the remaining
 * eight continue the same series so readers can feel how each smaller wave
 * shaves down the residual error against the full 12-term sum.
 *
 * Tuple: [amplitudeDeg, coeffD, coeffM, coeffMp, coeffF, label].
 */
const LUNAR_TERMS: ReadonlyArray<
  readonly [number, number, number, number, number, string]
> = [
  [6.288774, 0, 0, 1, 0, "Equation of the center"],
  [1.274027, 2, 0, -1, 0, "Evection"],
  [0.658314, 2, 0, 0, 0, "Variation"],
  [0.213618, 0, 0, 2, 0, "Second anomaly"],
  [-0.185116, 0, 1, 0, 0, "Annual equation"],
  [-0.114332, 0, 0, 0, 2, "Reduction to ecliptic"],
  [0.058793, 2, 0, -2, 0, "Higher evection"],
  [0.057066, 2, -1, -1, 0, "Solar-evection beat"],
  [0.053322, 2, 0, 1, 0, "Variation-anomaly beat"],
  [0.045758, 2, -1, 0, 0, "Solar-variation beat"],
  [-0.040923, 0, 1, -1, 0, "Annual-anomaly beat"],
  [-0.03472, 1, 0, 0, 0, "Parallactic inequality"],
];

// Same four-term peak used in apps/web/lib/summed-line.ts to anchor the axis.
const FULL_PEAK_DEG = LUNAR_TERMS.reduce((acc, t) => acc + Math.abs(t[0]), 0);
const SAMPLES = 180;
const W = 680;
const H = 200;
const PAD_L = 44;
const PAD_R = 16;
const PAD_T = 16;
const PAD_B = 26;

interface SamplePoint {
  day: number;
  parts: number[];
  fullSum: number;
}

function buildSeries(jd0: number, days: number): SamplePoint[] {
  const out: SamplePoint[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const day = (i / SAMPLES) * days;
    const T = (jd0 + day - 2451545.0) / 36525;
    const D = (297.8501921 + 445267.1114034 * T) * RAD;
    const M = (357.5291092 + 35999.0502909 * T) * RAD;
    const Mp = (134.9633964 + 477198.8675055 * T) * RAD;
    const F = (93.272095 + 483202.0175233 * T) * RAD;
    const parts = LUNAR_TERMS.map(
      ([amp, d, m, mp, f]) => amp * Math.sin(d * D + m * M + mp * Mp + f * F),
    );
    const fullSum = parts.reduce((a, b) => a + b, 0);
    out.push({ day, parts, fullSum });
  }
  return out;
}

function toPath(xs: number[], ys: number[]): string {
  let d = "";
  for (let i = 0; i < xs.length; i++) {
    d += `${i === 0 ? "M" : "L"}${xs[i].toFixed(1)} ${ys[i].toFixed(1)}`;
  }
  return d;
}

export default function HarmonicDrawer({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialTerms = Math.max(
    1,
    Math.min(LUNAR_TERMS.length, Number(spec?.initialTerms ?? 4)),
  );
  const initialView: "curve" | "residual" =
    spec?.view === "residual" ? "residual" : "curve";
  const jd0 = Number(spec?.jd0 ?? J2000 + 9140);
  const days = Math.max(15, Math.min(120, Number(spec?.days ?? 60)));

  const [terms, setTerms] = useState<number>(initialTerms);
  const [view, setView] = useState<"curve" | "residual">(initialView);

  useEffect(() => {
    setTerms(initialTerms);
    setView(initialView);
  }, [resetSignal, initialTerms, initialView]);

  useEffect(() => {
    onDirtyChange(terms !== initialTerms || view !== initialView);
  }, [terms, view, initialTerms, initialView, onDirtyChange]);

  const series = useMemo(() => buildSeries(jd0, days), [jd0, days]);

  const stats = useMemo(() => {
    const partial = series.map((s) => {
      let sum = 0;
      for (let k = 0; k < terms; k++) sum += s.parts[k];
      return sum;
    });
    const residuals = series.map((s, i) => s.fullSum - partial[i]);
    const maxAbsRes = residuals.reduce((m, r) => Math.max(m, Math.abs(r)), 0);
    const rmsRes = Math.sqrt(
      residuals.reduce((acc, r) => acc + r * r, 0) / residuals.length,
    );
    return { partial, residuals, maxAbsRes, rmsRes };
  }, [series, terms]);

  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const midY = PAD_T + plotH / 2;
  const xAt = (day: number) => PAD_L + (day / days) * plotW;

  const yScale =
    view === "curve"
      ? (plotH / 2 - 4) / FULL_PEAK_DEG
      : (plotH / 2 - 8) / Math.max(0.25, Math.min(2.2, stats.maxAbsRes * 1.15 || 0.25));
  const yAt = (deg: number) => midY - deg * yScale;

  const xs = series.map((s) => xAt(s.day));
  const fullPath = toPath(xs, series.map((s) => yAt(s.fullSum)));
  const partialPath = toPath(xs, stats.partial.map((v) => yAt(v)));
  const activeTerm = LUNAR_TERMS[terms - 1];
  const residualAxisMax =
    view === "residual" ? Math.max(0.25, Math.min(2.2, stats.maxAbsRes * 1.15 || 0.25)) : FULL_PEAK_DEG;

  const segBtn = (active: boolean) => ({
    minHeight: "34px",
    padding: "0 14px",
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
    <div className="blog-toy__body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "baseline",
            gap: "10px 18px",
            fontFamily: "var(--sans, system-ui, sans-serif)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--text, #1C2530)" }}>
            {terms} of {LUNAR_TERMS.length} terms
          </span>
          <span style={{ fontSize: "13px", color: "var(--dim, #46505C)" }}>
            Added: {activeTerm[5]} ({Math.abs(activeTerm[0]).toFixed(3)}°)
          </span>
          <span
            style={{
              fontSize: "13px",
              color: stats.maxAbsRes < 0.05 ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)",
              fontWeight: 600,
            }}
          >
            Max residual {stats.maxAbsRes.toFixed(3)}° ({(stats.maxAbsRes * 60).toFixed(1)}′)
          </span>
        </div>

        <div
          role="group"
          aria-label="View mode"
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
            aria-pressed={view === "curve"}
            onClick={() => setView("curve")}
            style={segBtn(view === "curve")}
          >
            Curve
          </button>
          <button
            type="button"
            aria-pressed={view === "residual"}
            onClick={() => setView("residual")}
            style={segBtn(view === "residual")}
          >
            Residual
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={
          view === "curve"
            ? `Lunar longitude anomaly from ${terms} periodic terms versus the 12-term reference curve over ${days} days`
            : `Residual error in degrees left after summing ${terms} of 12 lunar periodic terms`
        }
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
        }}
      >
        <line x1={PAD_L} y1={midY} x2={W - PAD_R} y2={midY} stroke="var(--line2, #A9B4AB)" strokeWidth={1} />
        <line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} stroke="var(--line, #D5DCD3)" strokeWidth={1} />

        <text
          x={PAD_L - 6}
          y={PAD_T + 8}
          textAnchor="end"
          fill="var(--faint, #5E6873)"
          fontSize={11}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          +{residualAxisMax.toFixed(1)}°
        </text>
        <text
          x={PAD_L - 6}
          y={midY + 4}
          textAnchor="end"
          fill="var(--faint, #5E6873)"
          fontSize={11}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          0°
        </text>
        <text
          x={PAD_L - 6}
          y={H - PAD_B}
          textAnchor="end"
          fill="var(--faint, #5E6873)"
          fontSize={11}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          −{residualAxisMax.toFixed(1)}°
        </text>

        {[0, 15, 30, 45, 60]
          .filter((d) => d <= days)
          .map((d) => (
            <g key={d}>
              <line
                x1={xAt(d)}
                y1={H - PAD_B}
                x2={xAt(d)}
                y2={H - PAD_B + 5}
                stroke="var(--line2, #A9B4AB)"
                strokeWidth={1}
              />
              <text
                x={xAt(d)}
                y={H - 8}
                textAnchor={d === 0 ? "start" : d === days ? "end" : "middle"}
                fill="var(--faint, #5E6873)"
                fontSize={11}
                fontFamily="var(--sans, system-ui, sans-serif)"
              >
                {d === 0 ? "Day 0" : `${d} d`}
              </text>
            </g>
          ))}

        {view === "curve" ? (
          <>
            {Array.from({ length: terms }, (_, idx) => (
              <path
                key={idx}
                d={toPath(xs, series.map((s) => yAt(s.parts[idx])))}
                fill="none"
                stroke={idx === terms - 1 ? "var(--ok, #4F7355)" : "var(--line2, #A9B4AB)"}
                strokeWidth={idx === terms - 1 ? 1.5 : 0.9}
                strokeOpacity={idx === terms - 1 ? 0.85 : 0.55}
              />
            ))}
            <path
              d={fullPath}
              fill="none"
              stroke="var(--warm, #B23A22)"
              strokeWidth={1.3}
              strokeDasharray="4 4"
            />
            <path
              d={partialPath}
              fill="none"
              stroke="var(--accent, #2F4A8A)"
              strokeWidth={2.2}
            />
          </>
        ) : (
          <>
            {series.map((s, i) => {
              if (i % 3 !== 0) return null;
              const r = stats.residuals[i];
              return (
                <line
                  key={i}
                  x1={xs[i]}
                  y1={midY}
                  x2={xs[i]}
                  y2={yAt(r)}
                  stroke="var(--warm, #B23A22)"
                  strokeWidth={1.6}
                  strokeOpacity={0.75}
                />
              );
            })}
            <path
              d={toPath(xs, stats.residuals.map((r) => yAt(r)))}
              fill="none"
              stroke="var(--accent, #2F4A8A)"
              strokeWidth={1.8}
            />
          </>
        )}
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
          <span>Terms included</span>
          <span style={{ fontWeight: 400, color: "var(--faint, #5E6873)" }}>
            RMS error {stats.rmsRes.toFixed(3)}° · Dashed line = 12-term reference
          </span>
        </span>
        <GraduatedRange
          min={1}
          max={LUNAR_TERMS.length}
          step={1}
          value={terms}
          divisions={11}
          major={11}
          labels={["1 term", "12 terms"]}
          aria-label="Number of lunar periodic terms included"
          onChange={(e) => setTerms(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
