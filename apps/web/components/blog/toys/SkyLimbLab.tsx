"use client";

import { useEffect, useMemo, useState } from "react";
import { julianDay, sceneGeometry, skyView, type Engine } from "caelus";
import { getSharedEngine } from "../../../lib/shared-engine";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyKey, ToyRange, ToyStatus, degrees } from "./kit";

// June 2026 New Moon (~2026-06-14 12:00 UTC) over New York at dusk (01:20 UTC = 21:20 EDT).
const NEW_MOON_2026_JD = julianDay(2026, 6, 14, 12, 0, 0, "gregorian");
const OBS_LAT = 40.7128;
const OBS_LON = -74.006;

const W = 680;
const H = 228;
const BOX = 300;
const MID = BOX / 2;
const MOON_R = 64;
const REACH = 100;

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
      // skyView measures from the right, counterclockwise; the drawing from the top, clockwise.
      moonBody?.brightLimbAngleDeg === undefined
        ? sc.moon.brightLimbZenithDeg ?? 270
        : (450 - moonBody.brightLimbAngleDeg) % 360;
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

  if (error || !computed) return <ToyStatus error={error}>Computing the Moon at dusk</ToyStatus>;

  // The limb angle runs clockwise from straight up; the lit half is drawn facing right.
  const turn = computed.limbAngleDeg - 90;
  const along = (deg: number): [number, number] => {
    const a = ((computed.limbAngleDeg + deg - 90) * Math.PI) / 180;
    return [MID + Math.cos(a) * REACH, MID + Math.sin(a) * REACH];
  };
  const [sx, sy] = along(0);
  const [wx, wy] = along(90);
  const day = Math.round(daysAfterNew);

  return (
    <Toy
      answer={`The lit side of the Moon points toward ${computed.limbClock}, straight toward the Sun.`}
      detail={`Day ${day}: ${computed.phaseName}, ${Math.round(computed.illum * 100)}% lit, ${computed.elong.toFixed(0)}° from the Sun.`}
    >
      <div className="toy__split">
        <svg
          className="toy__drawing"
          viewBox={`0 0 ${BOX} ${BOX}`}
          role="img"
          aria-label={`The Moon ${Math.round(computed.illum * 100)}% lit, its bright side toward ${computed.limbClock}`}
        >
          <line x1={MID} y1={26} x2={MID} y2={MID - MOON_R} stroke="var(--line2)" strokeDasharray="3 4" />
          <text x={MID} y={18} textAnchor="middle">Straight up</text>
          <circle cx={MID} cy={MID} r={MOON_R} fill="var(--line2)" />
          <g transform={`translate(${MID}, ${MID}) rotate(${turn.toFixed(1)})`}>
            <path d={litMoonPath(computed.illum, MOON_R)} fill="var(--panel)" stroke="var(--text)" strokeWidth={1.25} />
          </g>
          <line x1={MID} y1={MID} x2={wx} y2={wy} stroke="var(--faint)" strokeWidth={1.5} strokeDasharray="4 4" />
          {showSunVector ? (
            <>
              <line x1={MID} y1={MID} x2={sx} y2={sy} stroke="var(--accent)" strokeWidth={2.25} />
              <circle cx={sx} cy={sy} r={5} fill="var(--accent)" />
            </>
          ) : null}
        </svg>
        <dl className="toy__facts">
          <div><dt>Bright side</dt><dd>{computed.limbAngleDeg.toFixed(1)}° clockwise from straight up</dd></div>
          <div><dt>Moon</dt><dd>{degrees(computed.moonAlt)} altitude</dd></div>
          <div><dt>Sun</dt><dd>{degrees(computed.sunAlt)} altitude, {computed.twilight} twilight</dd></div>
          <div><dt>Sky overhead</dt><dd>{computed.zenithBrightness.toFixed(1)} mag/arcsec²</dd></div>
          <div><dt>Sky at the horizon</dt><dd>{computed.horizonBrightness.toFixed(1)} mag/arcsec²</dd></div>
        </dl>
      </div>
      <ToyKey
        items={[
          [<line key="s" x1="1" y1="5" x2="23" y2="5" stroke="var(--accent)" strokeWidth="2.25" />, "Toward the Sun"],
          [<line key="w" x1="1" y1="5" x2="23" y2="5" stroke="var(--faint)" strokeWidth="1.5" strokeDasharray="4 4" />, "Common drawing error (90° off)"],
        ]}
      />
      <ToyRange
        label={`Days after the June 2026 New Moon: day ${day} (New York, 21:20 EDT)`}
        name="Days after the new moon of June 2026"
        moment
        min={1}
        max={28}
        step={1}
        value={daysAfterNew}
        divisions={27}
        major={9}
        labels={["Day 1", "Day 10", "Day 19", "Day 28"]}
        onChange={(e) => setDaysAfterNew(Number(e.target.value))}
      />
      <label className="check">
        <input type="checkbox" checked={showSunVector} onChange={(e) => setShowSunVector(e.target.checked)} />
        Show the direction of the Sun
      </label>
    </Toy>
  );
}
