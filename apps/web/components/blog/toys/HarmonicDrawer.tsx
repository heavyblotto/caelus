"use client";

import { useEffect, useMemo, useState } from "react";
import { J2000 } from "caelus";
import { Measured } from "caelus-widgets/measured";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyChoice, ToyKey, ToyRange } from "./kit";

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

  const [amplitude, , , , , termName] = LUNAR_TERMS[terms - 1];
  const residualAxis = Math.max(0.25, Math.min(2.2, stats.maxAbsRes * 1.15 || 0.25));
  const axisMax = view === "curve" ? FULL_PEAK_DEG : residualAxis;

  return (
    <Toy
      answer={
        terms === LUNAR_TERMS.length
          ? "All 12 waves together make the full line."
          : `With ${terms} of 12 waves, the Moon is off by up to ${stats.maxAbsRes.toFixed(2)}°.`
      }
      detail={
        <>
          {terms === 1 ? "The only wave" : "The last wave added"} is the {termName.toLowerCase()}, {Math.abs(amplitude).toFixed(3)}°
          high. The RMS error is {stats.rmsRes.toFixed(3)}°.
        </>
      }
    >
      <ToyChoice
        legend="Show"
        options={[["curve", "The waves and their sum"], ["residual", "The error left over"]]}
        value={view}
        onChange={setView}
      />
      <Measured className="toy__stage" max={720}>
        {(W) => {
          const plotH = H - PAD_T - PAD_B;
          const midY = PAD_T + plotH / 2;
          const xAt = (day: number) => PAD_L + (day / days) * (W - PAD_L - PAD_R);
          const yAt = (deg: number) => midY - (deg * (plotH / 2 - 6)) / axisMax;
          const xs = series.map((s) => xAt(s.day));
          return (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={
                view === "curve"
                  ? `The Moon's distance from its mean longitude over ${days} days: ${terms} waves summed, against all 12`
                  : `The error in degrees left after summing ${terms} of 12 waves`
              }
            >
              <line x1={PAD_L} y1={midY} x2={W - PAD_R} y2={midY} stroke="var(--line2)" />
              <text x={PAD_L - 6} y={PAD_T + 8} textAnchor="end">+{axisMax.toFixed(1)}°</text>
              <text x={PAD_L - 6} y={midY + 4} textAnchor="end">0°</text>
              <text x={PAD_L - 6} y={H - PAD_B} textAnchor="end">−{axisMax.toFixed(1)}°</text>
              {[0, 15, 30, 45, 60].filter((d) => d <= days).map((d) => (
                <g key={d}>
                  <line x1={xAt(d)} y1={H - PAD_B} x2={xAt(d)} y2={H - PAD_B + 5} stroke="var(--line2)" />
                  <text x={xAt(d)} y={H - 8} textAnchor={d === 0 ? "start" : d === days ? "end" : "middle"}>Day {d}</text>
                </g>
              ))}
              {view === "curve" ? (
                <>
                  {Array.from({ length: terms }, (_, i) => (
                    <path
                      key={i}
                      d={toPath(xs, series.map((s) => yAt(s.parts[i])))}
                      fill="none"
                      stroke={i === terms - 1 ? "var(--ok)" : "var(--line2)"}
                      strokeWidth={i === terms - 1 ? 1.75 : 1}
                    />
                  ))}
                  <path d={toPath(xs, stats.partial.map(yAt))} fill="none" stroke="var(--accent)" strokeWidth={2.25} />
                  <path d={toPath(xs, series.map((s) => yAt(s.fullSum)))} fill="none" stroke="var(--text)" strokeWidth={1.25} strokeDasharray="4 4" />
                </>
              ) : (
                <path d={toPath(xs, stats.residuals.map(yAt))} fill="none" stroke="var(--accent)" strokeWidth={2} />
              )}
            </svg>
          );
        }}
      </Measured>
      {view === "curve" ? (
        <ToyKey
          items={[
            [<line key="a" x1="1" y1="5" x2="23" y2="5" stroke="var(--accent)" strokeWidth="2.25" />, "Sum so far"],
            [<line key="b" x1="1" y1="5" x2="23" y2="5" stroke="var(--text)" strokeWidth="1.25" strokeDasharray="4 4" />, "All 12 waves"],
            [<line key="c" x1="1" y1="5" x2="23" y2="5" stroke="var(--ok)" strokeWidth="1.75" />, "Last wave added"],
          ]}
        />
      ) : null}
      <ToyRange
        label={`Waves added: ${terms}`}
        name="Number of waves added"
        min={1}
        max={LUNAR_TERMS.length}
        step={1}
        value={terms}
        divisions={11}
        major={11}
        labels={["1", "12"]}
        onChange={(e) => setTerms(Number(e.target.value))}
      />
    </Toy>
  );
}
