"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AU_KM,
  J2000,
  deriveKeplerPeriodDays,
  inEclipse,
  when,
  type Engine,
  type SyntheticSystem,
  type WorldFrame,
} from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import { computeSunEclipseFraction } from "../../../lib/astrobotany-worlds";
import { Measured } from "caelus-widgets/measured";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyKey, ToyRange, ToyStatus } from "./kit";

// Matches Preset 1 (Red dwarf jungle) from apps/web/lib/astrobotany-worlds.ts.
const RED_DWARF_GM = 3.3e10;
const RED_DWARF_A_AU = 0.18;
const RED_DWARF_YEAR = deriveKeplerPeriodDays(RED_DWARF_A_AU, RED_DWARF_GM);
const JUNGLE_WORLD_GM = 520_000;
const CRIMSON_MOON_A_KM = 92_000;
const CRIMSON_MOON_PERIOD = deriveKeplerPeriodDays(CRIMSON_MOON_A_KM / AU_KM, JUNGLE_WORLD_GM);

const RED_DWARF_SYSTEM: SyntheticSystem = {
  id: "blog-red-dwarf-nyquist",
  observer: "jungle_world",
  bodies: [
    {
      id: "red_dwarf",
      mode: "barycenter",
      physical: {
        radiusKm: 240_000,
        gmKm3S2: RED_DWARF_GM,
        luminositySolar: 0.04,
        effectiveTempK: 3100,
      },
    },
    {
      id: "jungle_world",
      mode: "kepler",
      parentId: "red_dwarf",
      a: RED_DWARF_A_AU,
      e: 0.012,
      i: 0.0,
      node: 0.0,
      peri: 0.0,
      M0: 0.0,
      periodDays: RED_DWARF_YEAR,
      epoch: J2000,
      physical: { radiusKm: 6_900, gmKm3S2: JUNGLE_WORLD_GM },
      spinOrientation: { obliquityDeg: 10.0, equinoxLonDeg: 0.0 },
    },
    {
      id: "crimson_moon",
      mode: "kepler",
      parentId: "jungle_world",
      aKm: CRIMSON_MOON_A_KM,
      e: 0.004,
      i: 0.08,
      node: 0.0,
      peri: 0.0,
      M0: 162.0,
      periodDays: CRIMSON_MOON_PERIOD,
      epoch: J2000,
      referencePlane: "system",
      physical: { radiusKm: 1_550, gmKm3S2: 3_200, albedo: 0.14 },
    },
  ],
};

const RED_DWARF_WORLD: WorldFrame = {
  id: "blog_red_dwarf_world",
  observerBodyId: "jungle_world",
  ellipsoid: { equatorialRadiusKm: 6_900, flattening: 0.0032 },
  orientation: {
    mode: "authored_obliquity",
    obliquityDeg: 10.0,
    equinoxLonDeg: 180.0,
    epochJd: J2000,
    primeMeridianDeg: 0.0,
    rotationPeriodDays: 1.0,
  },
  timescale: "linear_t",
  atmosphere: {
    model: "exponential_erfcx",
    datumPressureHpa: 1180,
    datumTempK: 299,
    refractivityStp: 3.1e-4,
    scaleHeightKm: 7.4,
    zenithExtinctionMag: 0.24,
  },
  emitters: { suns: ["red_dwarf"], moons: ["crimson_moon"] },
};

const STEP_MINUTES = [2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 720] as const;
const WIN_START_OFFSET = 8.85;
const WIN_HOURS = 12;
const WIN_END_OFFSET = WIN_START_OFFSET + WIN_HOURS / 24;
const H = 190;
const PAD_L = 44;
const PAD_R = 20;
const PAD_T = 28;
const PAD_B = 34;

function formatStep(min: number): string {
  if (min < 60) return `${min} min`;
  const h = min / 60;
  return Number.isInteger(h) ? `${h} h` : `${h.toFixed(1)} h`;
}

interface ComputedScene {
  startJd: number;
  endJd: number;
  eclipseStart: number;
  eclipseEnd: number;
  durationMin: number;
  curve: Array<{ jd: number; frac: number }>;
  worldEngine: Engine;
}

export default function NyquistTrap({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialIdx = Math.max(
    0,
    Math.min(STEP_MINUTES.length - 1, Number(spec?.initialStepIdx ?? 9)), // 120 min default: misses the 40 min eclipse
  );
  const initialShowWhen = spec?.showWhen !== false;

  const [stepIdx, setStepIdx] = useState<number>(initialIdx);
  const [showWhen, setShowWhen] = useState<boolean>(initialShowWhen);
  const [data, setData] = useState<ComputedScene | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStepIdx(initialIdx);
    setShowWhen(initialShowWhen);
  }, [resetSignal, initialIdx, initialShowWhen]);

  useEffect(() => {
    onDirtyChange(stepIdx !== initialIdx || showWhen !== initialShowWhen);
  }, [stepIdx, showWhen, initialIdx, initialShowWhen, onDirtyChange]);

  useEffect(() => {
    let alive = true;
    getSharedEngine()
      .then((base) => {
        if (!alive) return;
        const worldEngine = base.withWorld(RED_DWARF_WORLD, RED_DWARF_SYSTEM);
        const startJd = J2000 + WIN_START_OFFSET;
        const endJd = J2000 + WIN_END_OFFSET;
        const wins = when(worldEngine, inEclipse("red_dwarf", "crimson_moon", 1.5, 0, 0), startJd, endJd);
        const [eclipseStart, eclipseEnd] = wins[0] ?? [J2000 + 9.00955, J2000 + 9.03735];
        const curve: Array<{ jd: number; frac: number }> = [];
        const samples = 240;
        for (let i = 0; i <= samples; i++) {
          const jd = startJd + (i / samples) * (endJd - startJd);
          curve.push({
            jd,
            frac: computeSunEclipseFraction(worldEngine, "red_dwarf", jd, 1.5, 0, 0),
          });
        }
        setData({
          startJd,
          endJd,
          eclipseStart,
          eclipseEnd,
          durationMin: (eclipseEnd - eclipseStart) * 1440,
          curve,
          worldEngine,
        });
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Engine load failed");
      });
    return () => {
      alive = false;
    };
  }, []);

  const stepMin = STEP_MINUTES[stepIdx];

  const pollDots = useMemo(() => {
    if (!data) return [];
    const stepDays = stepMin / 1440;
    const pts: Array<{ jd: number; frac: number; hit: boolean }> = [];
    // Offset phase slightly by 11 min so the naive grid does not accidentally align with t0.
    for (let jd = data.startJd + 11 / 1440; jd <= data.endJd; jd += stepDays) {
      const frac = computeSunEclipseFraction(data.worldEngine, "red_dwarf", jd, 1.5, 0, 0);
      pts.push({ jd, frac, hit: frac > 0 });
    }
    return pts;
  }, [data, stepMin]);

  if (error || !data) return <ToyStatus error={error}>Computing the eclipse</ToyStatus>;

  const hits = pollDots.filter((p) => p.hit).length;
  const minutes = data.durationMin.toFixed(0);

  return (
    <Toy
      answer={
        hits === 0
          ? `Checking every ${formatStep(stepMin)} misses the ${minutes}-minute eclipse.`
          : `Checking every ${formatStep(stepMin)} catches the eclipse ${hits === 1 ? "once" : `${hits} times`} in ${pollDots.length} checks.`
      }
    >
      <Measured className="toy__stage" max={720}>
        {(W) => {
          const plotW = W - PAD_L - PAD_R;
          const plotH = H - PAD_T - PAD_B;
          const xAt = (jd: number) => PAD_L + ((jd - data.startJd) / (data.endJd - data.startJd)) * plotW;
          const yAt = (frac: number) => PAD_T + frac * (plotH - 8);
          const from = xAt(data.eclipseStart);
          const to = xAt(data.eclipseEnd);
          return (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`Light from the star over ${WIN_HOURS} hours, with a ${minutes}-minute eclipse and one check every ${formatStep(stepMin)}`}
            >
              {showWhen ? (
                <>
                  <rect x={from} y={PAD_T - 6} width={Math.max(4, to - from)} height={plotH + 6} fill="var(--ok)" fillOpacity={0.18} />
                  <text x={(from + to) / 2} y={PAD_T - 12} textAnchor="middle" className="toy__name">
                    Found by when()
                  </text>
                </>
              ) : null}
              <line x1={PAD_L} y1={PAD_T + plotH} x2={W - PAD_R} y2={PAD_T + plotH} stroke="var(--line2)" />
              <text x={PAD_L - 8} y={PAD_T + 4} textAnchor="end">100%</text>
              <text x={PAD_L - 8} y={PAD_T + plotH} textAnchor="end">0%</text>
              {[0, 3, 6, 9, 12].map((hr) => {
                const x = PAD_L + (hr / WIN_HOURS) * plotW;
                return (
                  <g key={hr}>
                    <line x1={x} y1={PAD_T + plotH} x2={x} y2={PAD_T + plotH + 5} stroke="var(--line2)" />
                    <text x={x} y={H - 10} textAnchor={hr === 0 ? "start" : hr === WIN_HOURS ? "end" : "middle"}>{hr} h</text>
                  </g>
                );
              })}
              <path
                d={data.curve.map((p, i) => `${i ? "L" : "M"}${xAt(p.jd).toFixed(1)} ${yAt(p.frac).toFixed(1)}`).join(" ")}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
              />
              {pollDots.map((p, i) => (
                <circle
                  key={i}
                  cx={xAt(p.jd)}
                  cy={yAt(p.frac)}
                  r={p.hit ? 4.5 : 3}
                  fill={p.hit ? "var(--text)" : "var(--panel)"}
                  stroke={p.hit ? "var(--text)" : "var(--faint)"}
                  strokeWidth={1.5}
                />
              ))}
            </svg>
          );
        }}
      </Measured>
      <ToyKey
        items={[
          [<line key="l" x1="2" y1="5" x2="22" y2="5" stroke="var(--accent)" strokeWidth="2" />, "Light from the star"],
          [<circle key="c" cx="12" cy="5" r="3" fill="var(--panel)" stroke="var(--faint)" strokeWidth="1.5" />, "Check in full light"],
          [<circle key="d" cx="12" cy="5" r="4" fill="var(--text)" />, "Check during the eclipse"],
        ]}
      />
      <ToyRange
        label={`Check every ${formatStep(stepMin)}`}
        name="Time between checks"
        min={0}
        max={STEP_MINUTES.length - 1}
        step={1}
        value={stepIdx}
        divisions={STEP_MINUTES.length - 1}
        major={STEP_MINUTES.length - 1}
        labels={["2 min", "12 h"]}
        aria-valuetext={formatStep(stepMin)}
        onChange={(e) => setStepIdx(Number(e.target.value))}
      />
      <label className="check">
        <input type="checkbox" checked={showWhen} onChange={(e) => setShowWhen(e.target.checked)} />
        Show the interval found by when()
      </label>
    </Toy>
  );
}
