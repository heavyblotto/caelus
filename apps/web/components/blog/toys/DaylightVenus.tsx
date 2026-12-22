"use client";

import { useEffect, useMemo, useState } from "react";
import { julianDay, skyView, visibility, type Engine } from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import GraduatedRange from "../../motifs/GraduatedRange";
import type { BlogToyInnerProps } from "../BlogToy";

interface SightingRecord {
  id: string;
  label: string;
  dateLabel: string;
  year: number;
  month: number;
  day: number;
  calendar: "julian" | "gregorian";
  site: string;
  lat: number;
  lon: number;
  defaultHour: number;
  expectedVerdict: "consistent" | "inconsistent";
  source: string;
  recordTitle: string;
}

/**
 * Curated 4-record slice verified against
 * lab/experiments/EXP-014-guest-stars-annals/{records,results}.json.
 */
const SIGHTINGS: readonly SightingRecord[] = [
  {
    id: "kaesong-1032",
    label: "1032 · Kaesong",
    dateLabel: "19 Mar 1032 (Julian)",
    year: 1032,
    month: 3,
    day: 19,
    calendar: "julian",
    site: "Kaesong, Korea",
    lat: 37.97,
    lon: 126.55,
    defaultHour: 15,
    expectedVerdict: "consistent",
    source: "Goryeosa 5; Goryeosa 47",
    recordTitle: "Venus seen by day",
  },
  {
    id: "luoyang-224",
    label: "224 · Luoyang",
    dateLabel: "4 Nov 224 (Julian)",
    year: 224,
    month: 11,
    day: 4,
    calendar: "julian",
    site: "Luoyang, China",
    lat: 34.62,
    lon: 112.45,
    defaultHour: 17,
    expectedVerdict: "consistent",
    source: "Sanguozhi 2; Samguk sagi 24",
    recordTitle: "Venus seen by day",
  },
  {
    id: "kaesong-1124",
    label: "1124 · Kaesong",
    dateLabel: "29 Oct 1124 (Julian)",
    year: 1124,
    month: 10,
    day: 29,
    calendar: "julian",
    site: "Kaesong, Korea",
    lat: 37.97,
    lon: 126.55,
    defaultHour: 15,
    expectedVerdict: "inconsistent",
    source: "Goryeosa 47",
    recordTitle: "Venus crossed the sky by day",
  },
  {
    id: "hanoi-1772",
    label: "1772 · Hanoi",
    dateLabel: "11 Oct 1772 (Gregorian)",
    year: 1772,
    month: 10,
    day: 11,
    calendar: "gregorian",
    site: "Thang Long (Hanoi), Vietnam",
    lat: 21.03,
    lon: 105.85,
    defaultHour: 6,
    expectedVerdict: "consistent",
    source: "Dai Viet su ky toan thu",
    recordTitle: "Venus seen by day",
  },
];

const W = 720;
const H = 310;

function formatHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  const adjH = mm === 60 ? hh + 1 : hh;
  const adjM = mm === 60 ? 0 : mm;
  return `${String(adjH).padStart(2, "0")}:${String(adjM).padStart(2, "0")} local`;
}

export default function DaylightVenus({
  spec,
  resetSignal,
  onDirtyChange,
}: BlogToyInnerProps) {
  const initialId =
    typeof spec?.initialId === "string" && SIGHTINGS.some((s) => s.id === spec.initialId)
      ? spec.initialId
      : "kaesong-1032";
  const initialRecord = SIGHTINGS.find((s) => s.id === initialId) ?? SIGHTINGS[0];

  const [recordId, setRecordId] = useState<string>(initialRecord.id);
  const [hour, setHour] = useState<number>(initialRecord.defaultHour);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRecordId(initialRecord.id);
    setHour(initialRecord.defaultHour);
  }, [resetSignal, initialRecord.id, initialRecord.defaultHour]);

  const record = SIGHTINGS.find((s) => s.id === recordId) ?? SIGHTINGS[0];

  useEffect(() => {
    onDirtyChange(recordId !== initialRecord.id || hour !== initialRecord.defaultHour);
  }, [recordId, hour, initialRecord.id, initialRecord.defaultHour, onDirtyChange]);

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
    const day0 =
      julianDay(record.year, record.month, record.day, 0, 0, 0, record.calendar) -
      record.lon / 360;
    const jd = day0 + hour / 24;
    const vis = visibility(engine, "venus", jd, record.lat, record.lon);

    const aimAlt = Math.max(12, Math.min(58, vis.altitude > 0 ? vis.altitude * 0.65 + 10 : 22));
    const aimAz = vis.altitude > -10 ? vis.azimuth : 180;
    const view = skyView(
      engine,
      jd,
      {
        observer: { lat: record.lat, lonEast: record.lon },
        aim: { azimuth: aimAz, altitude: aimAlt },
        lens: "ultrawide",
        image: { width: W, height: H },
      },
      {
        overlays: { ecliptic: true },
        maxStarMag: 3.5,
        maxStars: 120,
      },
    );

    const samples: Array<{ h: number; margin: number | null; sunAlt: number }> = [];
    for (let h = 6; h <= 18; h += 0.5) {
      const sv = visibility(engine, "venus", day0 + h / 24, record.lat, record.lon);
      samples.push({ h, margin: sv.margin, sunAlt: sv.sunAltitude });
    }
    const peak = samples.reduce<{ h: number; margin: number } | null>((best, s) => {
      if (s.sunAlt <= 0 || s.margin === null) return best;
      if (!best || s.margin > best.margin) return { h: s.h, margin: s.margin };
      return best;
    }, null);

    return { vis, view, peak };
  }, [engine, record, hour]);

  if (error) {
    return (
      <p style={{ margin: 0, color: "var(--warm, #B23A22)", fontFamily: "var(--sans, sans-serif)" }}>
        Could not load sky view: {error}
      </p>
    );
  }

  if (!computed) {
    return (
      <div
        style={{
          minHeight: "300px",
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
        Loading historical ephemeris data...
      </div>
    );
  }

  const { vis, view, peak } = computed;
  const isDay = vis.sunAltitude > 0;
  const above = vis.altitude > 0;
  const isVisibleNow = isDay && above && vis.visible;
  const marginText =
    vis.margin === null
      ? "Below horizon"
      : `${vis.margin > 0 ? "+" : ""}${vis.margin.toFixed(2)} mag`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        role="tablist"
        aria-label="Historical daylight Venus records"
        style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
      >
        {SIGHTINGS.map((s) => {
          const active = s.id === record.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setRecordId(s.id);
                setHour(s.defaultHour);
              }}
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

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px 14px",
          fontFamily: "var(--sans, system-ui, sans-serif)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <div style={{ fontSize: "14px", color: "var(--dim, #46505C)" }}>
          <strong style={{ color: "var(--text, #1C2530)", fontWeight: 600 }}>
            {record.dateLabel}
          </strong>{" "}
          · {record.site} · {formatHour(hour)}
        </div>
        <span
          style={{
            padding: "3px 10px",
            borderRadius: "var(--r-pill, 999px)",
            background: isVisibleNow ? "var(--panel2, #F4F6F1)" : "var(--marker, #F6E9B0)",
            border: `1px solid ${isVisibleNow ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)"}`,
            color: isVisibleNow ? "var(--ok, #4F7355)" : "var(--warm, #B23A22)",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {isVisibleNow
            ? `Visible in daylight (${marginText})`
            : !isDay
              ? "Night or twilight"
              : !above
                ? "Venus below horizon"
                : `Not visible (${marginText})`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Sky over ${record.site} on ${record.dateLabel} at ${formatHour(hour)}`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          border: "1px solid var(--line, #D5DCD3)",
          borderRadius: "var(--r-fig, 10px)",
          background: isDay ? "var(--panel, #FCFCF9)" : "var(--panel2, #F4F6F1)",
        }}
      >
        {view.overlays?.ecliptic?.map((ln, i) => (
          <polyline
            key={`e${i}`}
            points={ln.points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke="var(--warm, #B23A22)"
            strokeOpacity={0.45}
            strokeWidth={1.3}
            strokeDasharray="6 5"
          />
        ))}

        {view.sky.horizonY !== null && view.sky.horizonY >= 0 && view.sky.horizonY <= H ? (
          <g>
            <rect
              x={0}
              y={view.sky.horizonY}
              width={W}
              height={H - view.sky.horizonY}
              fill="var(--bg, #EEF2EC)"
              fillOpacity={0.92}
            />
            <line
              x1={0}
              y1={view.sky.horizonY}
              x2={W}
              y2={view.sky.horizonY}
              stroke="var(--line2, #A9B4AB)"
              strokeWidth={1.4}
              strokeDasharray="8 6"
            />
          </g>
        ) : null}

        {view.bodies.map((b) => {
          const isStar = b.id.startsWith("star:");
          if (isStar && isDay) return null;
          const isVenus = b.id === "venus";
          const isSun = b.id === "sun";
          const r = isStar ? 1.8 : isSun ? 9 : isVenus ? 5.5 : 3.5;
          const color = isSun
            ? "var(--warm, #B23A22)"
            : isVenus
              ? "var(--accent, #2F4A8A)"
              : "var(--dim, #46505C)";
          return (
            <g key={b.id}>
              {isVenus ? (
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={14}
                  fill="none"
                  stroke={isVisibleNow ? "var(--ok, #4F7355)" : "var(--accent, #2F4A8A)"}
                  strokeWidth={1.8}
                  strokeDasharray={isVisibleNow ? undefined : "3 3"}
                />
              ) : null}
              <circle cx={b.x} cy={b.y} r={r} fill={color} fillOpacity={isStar ? 0.45 : 0.92} />
              {!isStar ? (
                <text
                  x={b.x + r + 8}
                  y={b.y + 4}
                  fill="var(--text, #1C2530)"
                  fontSize={12.5}
                  fontWeight={isVenus || isSun ? 600 : 400}
                  fontFamily="var(--sans, system-ui, sans-serif)"
                >
                  {b.name}
                </text>
              ) : null}
            </g>
          );
        })}

        <text
          x={14}
          y={22}
          fill="var(--faint, #5E6873)"
          fontSize={11.5}
          fontFamily="var(--sans, system-ui, sans-serif)"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {`Aim ${view.aim.compass} ${view.aim.azimuthDeg}° · Sun ${vis.sunAltitude.toFixed(1)}° · Venus ${vis.altitude.toFixed(1)}° (mag ${vis.magnitude.toFixed(2)})`}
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
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <span>Local solar hour</span>
          <span style={{ fontWeight: 400, color: "var(--faint, #5E6873)" }}>
            {peak
              ? `Best daylight margin: ${peak.margin > 0 ? "+" : ""}${peak.margin.toFixed(2)} mag at ${formatHour(peak.h)}`
              : "No daylight peak"}
            {" · "}
            {record.expectedVerdict === "consistent" ? "Record consistent" : "Record inconsistent"}
          </span>
        </span>
        <GraduatedRange
          min={6}
          max={18}
          step={0.25}
          value={hour}
          divisions={12}
          major={3}
          labels={["06:00", "09:00", "12:00", "15:00", "18:00"]}
          aria-label="Local solar hour"
          onChange={(e) => setHour(Number(e.target.value))}
        />
      </label>
    </div>
  );
}
