"use client";

import { useEffect, useMemo, useState } from "react";
import {
  MARS_WORLD_FRAME,
  julianDay,
  sceneGeometry,
  type Engine,
} from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyChoice, ToyRange, ToyStatus, degrees } from "./kit";

interface SitePreset {
  id: string;
  label: string;
  lat: number;
  lon: number;
  world: "earth" | "mars";
  utcOffsetHours: number;
}

const SITES: readonly SitePreset[] = [
  { id: "oslo", label: "Oslo, 59.9°N", lat: 59.9139, lon: 10.7522, world: "earth", utcOffsetHours: 1 },
  { id: "equator", label: "The equator", lat: 0, lon: 0, world: "earth", utcOffsetHours: 0 },
  { id: "tromso", label: "Tromsø, 69.6°N", lat: 69.6492, lon: 18.9553, world: "earth", utcOffsetHours: 1 },
  { id: "mars", label: "Mars, 45°N", lat: 45, lon: 0, world: "mars", utcOffsetHours: 0 },
];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const BOX = 300;
const CX = BOX / 2;
const CY = BOX / 2;
const R = 118;

function dayLabel(dayOfYear: number): string {
  const d = new Date(Date.UTC(2026, 0, dayOfYear));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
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

  if (error || !computed) return <ToyStatus error={error}>Computing the path of the Sun</ToyStatus>;

  const date = dayLabel(dayOfYear);
  const place = site.id === "equator" ? "the equator" : site.id === "mars" ? "Mars at 45°N" : site.label.split(",")[0];

  return (
    <Toy
      answer={
        computed.maxAlt <= 0
          ? `On ${date} the Sun never rises at ${place}.`
          : computed.minAlt > 0
            ? `On ${date} the Sun never sets at ${place}.`
            : `On ${date} the Sun is up for ${computed.daylightHours.toFixed(1)} hours at ${place}.`
      }
    >
      <ToyChoice legend="Location" options={SITES.map((s) => [s.id, s.label] as const)} value={siteId} onChange={setSiteId} />
      <div className="toy__split">
        <svg
          className="toy__drawing"
          viewBox={`0 0 ${BOX} ${BOX}`}
          role="img"
          aria-label={`The sky from above at ${place} on ${date}, with the path of the Sun. The edge is the horizon and the center is straight up.`}
        >
          <circle cx={CX} cy={CY} r={R} fill="var(--panel)" stroke="var(--line2)" strokeWidth={1.25} />
          <circle cx={CX} cy={CY} r={(R * 2) / 3} fill="none" stroke="var(--line)" />
          <circle cx={CX} cy={CY} r={R / 3} fill="none" stroke="var(--line)" />
          {[30, 60].map((alt) => (
            <text key={alt} x={CX + 4} y={CY - (R * (90 - alt)) / 90 + 13}>{alt}°</text>
          ))}
          <text x={CX} y={CY - R - 9} textAnchor="middle">N</text>
          <text x={CX} y={CY + R + 19} textAnchor="middle">S</text>
          <text x={CX + R + 9} y={CY + 4}>E</text>
          <text x={CX - R - 9} y={CY + 4} textAnchor="end">W</text>
          {computed.arcs.map((pts, i) => (
            <polyline key={i} points={pts} fill="none" stroke="var(--ink-ochre)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </svg>
        <dl className="toy__facts">
          <div><dt>Highest</dt><dd>{degrees(computed.maxAlt)}</dd></div>
          <div><dt>Lowest</dt><dd>{degrees(computed.minAlt)}</dd></div>
          <div><dt>Sunrise and sunset</dt><dd>{computed.sunriseNull && computed.sunsetNull ? "None on this day" : "Both on this day"}</dd></div>
        </dl>
      </div>
      <ToyRange
        label={`Date in 2026: ${date}`}
        name="Day of 2026"
        moment
        min={1}
        max={365}
        step={1}
        value={dayOfYear}
        divisions={12}
        major={3}
        labels={["Jan", "Apr", "Jul", "Oct", "Dec"]}
        aria-valuetext={date}
        onChange={(e) => setDayOfYear(Number(e.target.value))}
      />
    </Toy>
  );
}
