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
import { Measured } from "caelus-widgets/measured";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyChoice, ToyKey, ToyRange, ToyStatus, signed } from "./kit";

// Exact Sun 0 deg Aries crossing: 2026-03-20 14:45:54 UTC.
const EQUINOX_2026_JD = 2461120.1152128736;
const OBS_LAT = 40.7128;
const OBS_LON = -74.006;

const H = 104;
const SPAN_ARCSEC = 0.6;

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

  if (error || !computed) return <ToyStatus error={error}>Computing the 2026 equinox</ToyStatus>;

  const raw = mode === "raw";
  const digits = raw ? computed.hex : computed.digest;
  const reference = raw ? computed.baseHex : computed.baseDigest;
  const changed = raw ? computed.hexChanged : computed.digestChanged;
  const thing = raw ? "raw number" : "digest of the rounded chart";
  const when =
    Math.abs(offsetSec) < 0.001
      ? "At the equinox"
      : `${Math.abs(offsetSec).toFixed(2)} s ${offsetSec < 0 ? "before" : "after"} the equinox`;

  return (
    <Toy
      answer={
        changed === 0
          ? `The ${thing} is the same as 0.10 s before the equinox.`
          : `${changed} of the 16 digits of the ${thing} ${changed === 1 ? "has" : "have"} changed.`
      }
      detail={
        raw
          ? `The Sun is at ${computed.rawLon.toFixed(9)}°, stored as the 16 hexadecimal digits below.`
          : `Rounded to the arcsecond, the Sun is at ${computed.canonSigned}″ from 0° Aries, with ${computed.sunRemText.replace("-", "−")} milliarcseconds left over${computed.sunFlag ? ". nearBoundary() reports that it is close to a rounding edge" : ""}.`
      }
    >
      <ToyChoice
        legend="Compare"
        options={[["raw", "The raw number"], ["canonical", "The rounded chart"]]}
        value={mode}
        onChange={setMode}
      />
      <div className="toy__stage">
        <Measured max={720}>
          {(W) => {
            const x = (arcsec: number) =>
              W / 2 + Math.max(-1, Math.min(1, arcsec / SPAN_ARCSEC)) * (W / 2 - 24);
            return (
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${when}, the Sun is ${signed(computed.signedArcsec, 3)} arcseconds from 0° Aries`}>
                <rect x={x(-0.5)} y={32} width={x(0.5) - x(-0.5)} height={40} fill="var(--accent)" fillOpacity={0.12} />
                <line x1={16} y1={72} x2={W - 16} y2={72} stroke="var(--line2)" />
                <line x1={W / 2} y1={26} x2={W / 2} y2={78} stroke="var(--text)" strokeWidth={1.5} />
                <text x={W / 2 - 10} y={18} textAnchor="end" className="toy__name">Pisces</text>
                <text x={W / 2 + 10} y={18} className="toy__name">Aries</text>
                {[-0.5, -0.25, 0, 0.25, 0.5].map((a) => (
                  <g key={a}>
                    <line x1={x(a)} y1={72} x2={x(a)} y2={78} stroke="var(--line2)" />
                    <text x={x(a)} y={94} textAnchor="middle">{a === 0 ? "0″" : `${signed(a, 2)}″`}</text>
                  </g>
                ))}
                <circle cx={x(computed.canonSigned)} cy={52} r={7} fill="var(--panel)" stroke="var(--accent)" strokeWidth={2} />
                <circle cx={x(computed.signedArcsec)} cy={52} r={3.5} fill="var(--text)" />
              </svg>
            );
          }}
        </Measured>
        <div className="toy__digits" role="img" aria-label={`Digits ${digits}, ${changed} changed`}>
          {Array.from(digits).map((d, i) => (
            <code key={i} data-changed={d !== reference[i] || undefined}>{d}</code>
          ))}
        </div>
      </div>
      <ToyKey
        items={[
          [<circle key="r" cx="12" cy="5" r="3.5" fill="var(--text)" />, "The Sun, unrounded"],
          [<circle key="c" cx="12" cy="5" r="4" fill="var(--panel)" stroke="var(--accent)" strokeWidth="2" />, "The Sun, rounded"],
          [<rect key="b" x="1" y="0" width="22" height="10" fill="var(--accent)" fillOpacity="0.16" />, "Rounds to 0″"],
        ]}
      />
      <ToyRange
        label={when}
        name="Seconds before or after the March 2026 equinox"
        moment
        min={-5}
        max={5}
        step={0.05}
        value={offsetSec}
        divisions={20}
        major={5}
        labels={["−5 s", "−2.5 s", "0 s", "+2.5 s", "+5 s"]}
        aria-valuetext={when}
        onChange={(e) => setOffsetSec(Number(e.target.value))}
      />
    </Toy>
  );
}
