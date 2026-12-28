"use client";

import { useEffect, useMemo, useState } from "react";
import { julianDay, skyView, visibility, type Engine } from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import { Measured } from "caelus-widgets/measured";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyChoice, ToyRange, ToyStatus, degrees, signed } from "./kit";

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
    label: "Kaesong, 1032",
    dateLabel: "19 March 1032",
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
    label: "Luoyang, 224",
    dateLabel: "4 November 224",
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
    label: "Kaesong, 1124",
    dateLabel: "29 October 1124",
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
    label: "Hanoi, 1772",
    dateLabel: "11 October 1772",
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
  return `${String(adjH).padStart(2, "0")}:${String(adjM).padStart(2, "0")}`;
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

  if (error || !computed) return <ToyStatus error={error}>Computing the historical sky</ToyStatus>;

  const { vis, view, peak } = computed;
  const isDay = vis.sunAltitude > 0;
  const above = vis.altitude > 0;
  const visible = isDay && above && vis.visible;
  const time = formatHour(hour);
  const margin = (m: number) => `${Math.abs(m).toFixed(2)} magnitudes ${m < 0 ? "too faint" : "brighter than needed"}`;

  return (
    <Toy
      answer={
        !isDay
          ? `The Sun is down at ${time}, so this is not a daylight sighting.`
          : !above
            ? `Venus is below the horizon at ${time}.`
            : `At ${time} local solar time, Venus is ${visible ? "bright enough to see in daylight" : "too faint to see in daylight"}.`
      }
      detail={
        <>
          {record.recordTitle}, {record.dateLabel}
          {record.calendar === "julian" ? " in the Julian calendar" : ""}, {record.site} ({record.source}). The
          computed sky {record.expectedVerdict === "consistent" ? "supports" : "does not support"} the record.
          {peak ? ` At its peak visibility that day (${formatHour(peak.h)}), Venus is ${margin(peak.margin)}.` : ""}
        </>
      }
    >
      <ToyChoice
        legend="Record"
        options={SIGHTINGS.map((s) => [s.id, s.label] as const)}
        value={record.id}
        onChange={(id) => {
          setRecordId(id);
          setHour((SIGHTINGS.find((s) => s.id === id) ?? SIGHTINGS[0]).defaultHour);
        }}
      />
      <Measured className="toy__stage" max={W}>
        {(width) => {
          const k = W / width;
          const horizon = view.sky.horizonY;
          return (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`The sky over ${record.site} at ${time}, facing ${view.aim.compass}: the Sun at ${degrees(vis.sunAltitude)}, Venus at ${degrees(vis.altitude)}`}
            >
              {view.overlays?.ecliptic?.map((ln, i) => (
                <polyline
                  key={i}
                  points={ln.points.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="none"
                  stroke="var(--line2)"
                  strokeWidth={1.25 * k}
                  strokeDasharray="6 5"
                />
              ))}
              {horizon !== null && horizon >= 0 && horizon <= H ? (
                <>
                  <rect x={0} y={horizon} width={W} height={H - horizon} fill="var(--line)" />
                  <line x1={0} y1={horizon} x2={W} y2={horizon} stroke="var(--line2)" strokeWidth={1.25 * k} />
                </>
              ) : null}
              {view.bodies.map((b) => {
                const star = b.id.startsWith("star:");
                if (star && isDay) return null;
                const venus = b.id === "venus";
                const sun = b.id === "sun";
                const r = (star ? 1.8 : sun ? 9 : venus ? 5.5 : 3.5) * Math.min(k, 1.6);
                const flip = b.x > W - 60 * k;
                return (
                  <g key={b.id}>
                    {venus ? (
                      <circle cx={b.x} cy={b.y} r={r * 2.4} fill="none" stroke="var(--accent)" strokeWidth={1.75 * k} strokeDasharray={visible ? undefined : `${3 * k} ${3 * k}`} />
                    ) : null}
                    <circle cx={b.x} cy={b.y} r={r} fill={sun ? "var(--ink-ochre)" : venus ? "var(--accent)" : "var(--faint)"} />
                    {star ? null : (
                      <text
                        x={b.x + (flip ? -1 : 1) * (r * (venus ? 2.4 : 1) + 6 * k)}
                        y={b.y + 4 * k}
                        textAnchor={flip ? "end" : "start"}
                        style={{ fontSize: 13 * k }}
                        className={venus || sun ? "toy__name" : undefined}
                      >
                        {b.name}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          );
        }}
      </Measured>
      <dl className="toy__facts toy__facts--row">
        <div><dt>Venus</dt><dd>{degrees(vis.altitude)} altitude, magnitude {signed(vis.magnitude, 2)}</dd></div>
        <div><dt>Sun</dt><dd>{degrees(vis.sunAltitude)} altitude</dd></div>
        <div><dt>Margin now</dt><dd>{vis.margin === null ? "Not visible (below the horizon)" : `${signed(vis.margin, 2)} magnitudes`}</dd></div>
      </dl>
      <ToyRange
        label={`Local solar time: ${time}`}
        name="Local solar time"
        moment
        min={6}
        max={18}
        step={0.25}
        value={hour}
        divisions={12}
        major={3}
        labels={["06:00", "09:00", "12:00", "15:00", "18:00"]}
        aria-valuetext={time}
        onChange={(e) => setHour(Number(e.target.value))}
      />
    </Toy>
  );
}
