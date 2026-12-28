"use client";

import { useEffect, useMemo, useState } from "react";
import {
  MARS_WORLD_FRAME,
  julianDay,
  sceneGeometry,
  type Engine,
} from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

interface SitePreset {
  id: string;
  label: string;
  lat: number;
  lon: number;
  world: "earth" | "mars";
  utcOffsetHours: number;
}

const SITES: readonly SitePreset[] = [
  { id: "oslo", label: "Oslo (59.9°N)", lat: 59.9139, lon: 10.7522, world: "earth", utcOffsetHours: 1 },
  { id: "equator", label: "Equator (0°N)", lat: 0, lon: 0, world: "earth", utcOffsetHours: 0 },
  { id: "tromso", label: "Tromsø (69.6°N)", lat: 69.6492, lon: 18.9553, world: "earth", utcOffsetHours: 1 },
  { id: "mars", label: "Mars (45°N)", lat: 45, lon: 0, world: "mars", utcOffsetHours: 0 },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const W = 680;
const H = 260;
const CX = 190;
const CY = 136;
const R = 108;

function dayLabel(dayOfYear: number): string {
  const d = new Date(Date.UTC(2026, 0, dayOfYear));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function projectDome(azDeg: number, altDeg: number): [number, number] {
  const rad = Math.max(0, 90 - Math.max(-2, altDeg)) / 90;
  const r = rad * R;
  const th = ((azDeg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(th), CY + r * Math.sin(th)];
}

export default function HorizonDial({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialSite =
    typeof spec?.site === "string" && SITES.some((s) => s.id === spec.site)
      ? spec.site
      : "oslo";
  const initialDay = Math.max(1, Math.min(365, Number(spec?.dayOfYear ?? 355))); // Dec 21

  const [siteId, setSiteId] = useState<string>(initialSite);
  const [dayOfYear, setDayOfYear] = useState<number>(initialDay);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSiteId(initialSite);
    setDayOfYear(initialDay);
  }, [resetSignal, initialSite, initialDay]);

  useEffect(() => {
    onDirtyChange(siteId !== initialSite || dayOfYear !== initialDay);
  }, [siteId, dayOfYear, initialSite, initialDay, onDirtyChange]);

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

  const site = SITES.find((s) => s.id === siteId) ?? SITES[0];

  const computed = useMemo(() => {
    if (!engine) return null;
    const worldEngine = site.world === "mars" ? engine.withWorld(MARS_WORLD_FRAME) : engine;
    const jdStart = julianDay(2026, 1, 1, 0, 0, 0, "gregorian") + (dayOfYear - 1);
    const stepCount = 48;
    const spanDays = site.world === "mars" ? 1.02749 : 1.0;

    let maxAlt = -90;
    let minAlt = 90;
    let aboveSamples = 0;
    const track: Array<{ az: number; alt: number; above: boolean }> = [];

    for (let i = 0; i <= stepCount; i++) {
      const t = jdStart + (i / stepCount) * spanDays;
      const sc = sceneGeometry(worldEngine, t, site.lat, site.lon);
      const sun = sc.suns[0] ?? sc.sun;
      const alt = sun.altitudeApparentDeg;
      const az = sun.azimuthDeg;
      if (alt > maxAlt) maxAlt = alt;
      if (alt < minAlt) minAlt = alt;
      if (alt > 0) aboveSamples += 1;
      track.push({ az, alt, above: alt > 0 });
    }

    const midday = sceneGeometry(worldEngine, jdStart + spanDays * 0.5, site.lat, site.lon);
    const rawRegime = midday.diurnal?.horizonRegime ?? midday.multiBody?.horizonRegime ?? "diurnal_cycle";
    const daylightHours = (aboveSamples / (stepCount + 1)) * (spanDays * 24);
    const regimeText =
      maxAlt <= 0
        ? "polar_night"
        : minAlt > 0
          ? "circumpolar_day"
          : rawRegime;

    // Build contiguous above-horizon arc segments.
    const arcs: string[] = [];
    let seg: string[] = [];
    for (const p of track) {
      if (p.above) {
        const [x, y] = projectDome(p.az, p.alt);
        seg.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      } else if (seg.length > 1) {
        arcs.push(seg.join(" "));
        seg = [];
      } else {
        seg = [];
      }
    }
    if (seg.length > 1) arcs.push(seg.join(" "));

    return {
      arcs,
      maxAlt,
      minAlt,
      daylightHours,
      regimeText,
      sunriseNull: midday.diurnal?.sunriseJd === null,
      sunsetNull: midday.diurnal?.sunsetJd === null,
    };
  }, [engine, site, dayOfYear]);

  if (error) {
    return (
      <p style={{ margin: 0, color: "var(--warm, #B23A22)", fontFamily: "var(--sans, sans-serif)" }}>
        Could not compute solar track: {error}
      </p>
    );
  }

  if (!computed) {
    return (
      <div
        style={{
          minHeight: "280px",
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
        Computing polar horizon dome with Caelus...
      </div>
    );
  }

  const regimeColor =
    computed.regimeText === "polar_night"
      ? "var(--warm, #B23A22)"
      : computed.regimeText === "circumpolar_day"
        ? "var(--accent, #2F4A8A)"
        : "var(--ok, #4F7355)";

  const peakAltClamped = Math.max(0, computed.maxAlt);
  const peakY = 196 - (peakAltClamped / 90) * 120;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        role="tablist"
        aria-label="Observer location or world"
        style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
      >
        {SITES.map((s) => {
          const active = s.id === site.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSiteId(s.id)}
              style={{
                minHeight: "38px",
                padding: "0 12px",
                borderRadius: "var(--r-ctl, 8px)",
                border: active
                  ? "1px solid var(--accent, #2F4A8A)"
                  : "1px solid var(--line, #D5DCD3)",
                background: active ? "var(--panel2, #F4F6F1)" : "var(--panel, #FCFCF9)",
                color: active ? "var(--text, #1C2530)" : "var(--dim, #46505C)",
                fontFamily: "var(--sans, system-ui, sans-serif)",
                fontSize: "13px",
                fontWeight: active ? 600 : 500,
                cursor: "pointer",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Solar altitude dome for ${site.label} on ${dayLabel(dayOfYear)}`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          background: "var(--panel2, #F4F6F1)",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
        }}
      >
        {/* Polar sky dome rings: horizon (0 deg), 30 deg, 60 deg */}
        <circle cx={CX} cy={CY} r={R} fill="var(--panel, #FCFCF9)" stroke="var(--line2, #A9B4AB)" strokeWidth={1.3} />
        <circle cx={CX} cy={CY} r={R * (2 / 3)} fill="none" stroke="var(--line, #D5DCD3)" strokeWidth={1} />
        <circle cx={CX} cy={CY} r={R * (1 / 3)} fill="none" stroke="var(--line, #D5DCD3)" strokeWidth={1} />
        <line x1={CX - R} y1={CY} x2={CX + R} y2={CY} stroke="var(--line, #D5DCD3)" strokeWidth={1} />
        <line x1={CX} y1={CY - R} x2={CX} y2={CY + R} stroke="var(--line, #D5DCD3)" strokeWidth={1} />

        {/* Cardinal labels */}
        <text x={CX} y={CY - R - 7} textAnchor="middle" fill="var(--faint, #5E6873)" fontSize={11} fontFamily="var(--sans, sans-serif)">N</text>
        <text x={CX} y={CY + R + 15} textAnchor="middle" fill="var(--faint, #5E6873)" fontSize={11} fontFamily="var(--sans, sans-serif)">S</text>
        <text x={CX + R + 11} y={CY + 4} textAnchor="start" fill="var(--faint, #5E6873)" fontSize={11} fontFamily="var(--sans, sans-serif)">E</text>
        <text x={CX - R - 11} y={CY + 4} textAnchor="end" fill="var(--faint, #5E6873)" fontSize={11} fontFamily="var(--sans, sans-serif)">W</text>

        {/* Sun track */}
        {computed.arcs.map((pts, i) => (
          <polyline
            key={i}
            points={pts}
            fill="none"
            stroke="var(--warm, #B23A22)"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {computed.arcs.length === 0 ? (
          <text
            x={CX}
            y={CY + 4}
            textAnchor="middle"
            fill="var(--warm, #B23A22)"
            fontSize={12.5}
            fontWeight={600}
            fontFamily="var(--sans, system-ui, sans-serif)"
          >
            Sun stays below horizon
          </text>
        ) : null}

        {/* Right-hand altitude gauge & regime readout */}
        <line x1={380} y1={40} x2={380} y2={224} stroke="var(--line, #D5DCD3)" strokeWidth={1} />

        <text x={410} y={54} fill="var(--text, #1C2530)" fontSize={15} fontWeight={600} fontFamily="var(--sans, system-ui, sans-serif)">
          {site.label} · {dayLabel(dayOfYear)}
        </text>

        <rect
          x={410}
          y={66}
          width={236}
          height={28}
          rx={14}
          fill={computed.regimeText === "polar_night" ? "var(--marker, #F6E9B0)" : "var(--panel, #FCFCF9)"}
          stroke={regimeColor}
          strokeWidth={1.2}
        />
        <text
          x={426}
          y={84}
          fill={regimeColor}
          fontSize={12.5}
          fontWeight={600}
          fontFamily="var(--sans, system-ui, sans-serif)"
        >
          Regime: {computed.regimeText}
        </text>

        {/* Noon elevation bar */}
        <line x1={410} y1={196} x2={640} y2={196} stroke="var(--line2, #A9B4AB)" strokeWidth={1.2} />
        <line x1={410} y1={136} x2={640} y2={136} stroke="var(--line, #D5DCD3)" strokeDasharray="3 4" />
        <line x1={410} y1={76} x2={640} y2={76} stroke="var(--line, #D5DCD3)" strokeOpacity={0} />
        <rect
          x={418}
          y={peakY}
          width={36}
          height={Math.max(2, 196 - peakY)}
          rx={3}
          fill={computed.maxAlt > 0 ? "var(--accent, #2F4A8A)" : "var(--warm, #B23A22)"}
          fillOpacity={0.85}
        />
        <text x={468} y={132} fill="var(--text, #1C2530)" fontSize={14} fontWeight={600} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Peak altitude: {computed.maxAlt >= 0 ? "+" : ""}{computed.maxAlt.toFixed(1)}°
        </text>
        <text x={468} y={156} fill="var(--dim, #46505C)" fontSize={13} fontFamily="var(--sans, system-ui, sans-serif)" style={{ fontVariantNumeric: "tabular-nums" }}>
          Daylight: {computed.daylightHours.toFixed(1)} h
        </text>
        <text x={468} y={180} fill="var(--faint, #5E6873)" fontSize={12} fontFamily="var(--sans, system-ui, sans-serif)">
          {computed.sunriseNull && computed.sunsetNull
            ? "riseSet(): explicit null (no crossing)"
            : `Low point: ${computed.minAlt >= 0 ? "+" : ""}${computed.minAlt.toFixed(1)}°`}
        </text>
        <text x={410} y={216} fill="var(--faint, #5E6873)" fontSize={11} fontFamily="var(--sans, system-ui, sans-serif)">
          0° horizon line · zenith at 90°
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
          <span>Day of year (2026)</span>
          <span style={{ fontWeight: 400, color: "var(--faint, #5E6873)" }}>
            {dayLabel(dayOfYear)} · {site.world === "mars" ? "MARS_WORLD_FRAME" : "Earth"}
          </span>
        </span>
        <GraduatedRange
          min={1}
          max={365}
          step={1}
          value={dayOfYear}
          divisions={12}
          major={3}
          labels={["Jan", "Apr", "Jul", "Oct", "Dec"]}
          aria-label="Day of year"
          onChange={(e) => setDayOfYear(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
