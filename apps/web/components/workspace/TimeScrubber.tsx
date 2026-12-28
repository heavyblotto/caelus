"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { azAlt, fmtLon, voidOfCourse, type BodyId, type Chart, type Engine, type Zodiac } from "caelus";
import { bodyName, describeOffset, isoFromJd, speedRegime, twilightRegime } from "./util";
import GraduatedRange from "../motifs/GraduatedRange";

const SPEEDS: Array<{ id: string; label: string; daysPerTick: number }> = [
  { id: "1h", label: "1 hour / sec", daysPerTick: 1 / 24 / 4 },
  { id: "1d", label: "1 day / sec", daysPerTick: 1 / 4 },
  { id: "7d", label: "1 week / sec", daysPerTick: 7 / 4 },
  { id: "30d", label: "30 days / sec", daysPerTick: 30 / 4 },
];

const STEPS: Array<{ label: string; name: string; days: number }> = [
  { label: "−30 d", name: "Back 30 days", days: -30 },
  { label: "−1 d", name: "Back 1 day", days: -1 },
  { label: "−1 h", name: "Back 1 hour", days: -1 / 24 },
  { label: "+1 h", name: "Forward 1 hour", days: 1 / 24 },
  { label: "+1 d", name: "Forward 1 day", days: 1 },
  { label: "+30 d", name: "Forward 30 days", days: 30 },
];

const SLIDER_MIN = -365;
const SLIDER_MAX = 3650;

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (el instanceof HTMLInputElement && el.type === "range") return false;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return el.isContentEditable;
}

export default function TimeScrubber({
  engine,
  natalJd,
  targetJd,
  targetIso,
  setTargetIso,
  lat,
  lon,
  zodiac,
  chart,
  selectedBody,
}: {
  engine: Engine;
  natalJd: number;
  targetJd: number;
  targetIso: string;
  setTargetIso: (iso: string) => void;
  lat: number;
  lon: number;
  zodiac: Zodiac;
  chart: Chart | null;
  selectedBody: string | null;
}) {
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [speedId, setSpeedId] = useState("1d");
  const [reduceMotion, setReduceMotion] = useState(false);
  const sliderRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const targetJdRef = useRef(targetJd);
  targetJdRef.current = targetJd;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => {
      setReduceMotion(e.matches);
      if (e.matches) setPlaying(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const speed = SPEEDS.find((s) => s.id === speedId) ?? SPEEDS[1];

  const stepBy = useCallback((days: number) => {
    setTargetIso(isoFromJd(targetJdRef.current + days));
  }, [setTargetIso]);

  const resetToNatal = useCallback(() => {
    setPlaying(false);
    setTargetIso(isoFromJd(natalJd));
  }, [natalJd, setTargetIso]);

  // Playback loop (250ms ticks; disabled when prefers-reduced-motion is active).
  useEffect(() => {
    if (!playing || reduceMotion) return undefined;
    const id = window.setInterval(() => {
      setTargetIso(isoFromJd(targetJdRef.current + speed.daysPerTick));
    }, 250);
    return () => window.clearInterval(id);
  }, [playing, reduceMotion, speed.daysPerTick, setTargetIso]);

  // Shortcuts work only while the focus is inside this control, so Space still
  // scrolls the rest of the page.
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    if (e.key === "[" || e.key === "{") {
      e.preventDefault();
      stepBy(e.shiftKey ? -1 / 24 : -1);
    } else if (e.key === "]" || e.key === "}") {
      e.preventDefault();
      stepBy(e.shiftKey ? 1 / 24 : 1);
    } else if (e.key === " " && !reduceMotion && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      setPlaying((p) => !p);
    } else if (e.key === "0") {
      e.preventDefault();
      resetToNatal();
    }
  };

  const deltaDays = targetJd - natalJd;
  const sliderVal = Math.max(SLIDER_MIN, Math.min(SLIDER_MAX, Math.round(deltaDays)));

  // Sync CSS custom properties for range slider active-track styling (modern-web-guidance slider fallback).
  useEffect(() => {
    const el = sliderRef.current;
    if (!el) return;
    el.style.setProperty("--attr-min", String(SLIDER_MIN));
    el.style.setProperty("--attr-max", String(SLIDER_MAX));
    el.style.setProperty("--control-value", String(sliderVal));
  }, [sliderVal]);

  // Toolbar arrow-key navigation fallback when focusgroup is unsupported.
  const onToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (typeof HTMLElement !== "undefined" && "focusGroup" in HTMLElement.prototype) return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    const bar = toolbarRef.current;
    if (!bar) return;
    const btns = Array.from(bar.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
    const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (idx < 0) return;
    e.preventDefault();
    const next =
      e.key === "ArrowRight"
        ? (idx + 1) % btns.length
        : e.key === "ArrowLeft"
          ? (idx - 1 + btns.length) % btns.length
          : e.key === "Home"
            ? 0
            : btns.length - 1;
    btns[next]?.focus();
  };

  // Live telemetry at targetJd: Sun altitude + twilight regime, Moon + VOC, and focused body speed.
  const telemetry = useMemo(() => {
    try {
      const sunLon = engine.longitude("sun", targetJd, { zodiac });
      const moonLon = engine.longitude("moon", targetJd, { zodiac });
      const voc = voidOfCourse(engine, targetJd, zodiac);
      let sunAlt: number | null = null;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const sunPos = engine.position("sun", targetJd);
        const [, alt] = azAlt(engine.data, sunPos.lon, sunPos.lat, targetJd, lat, lon);
        sunAlt = alt;
      }
      const trackedId = (selectedBody && chart?.bodies[selectedBody] ? selectedBody : "moon") as BodyId;
      const pNow = engine.position(trackedId, targetJd);
      const pNext = engine.position(trackedId, targetJd + 0.25);
      let dLon = pNext.lon - pNow.lon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const dailySpeed = dLon * 4;
      return {
        sunLon,
        moonLon,
        voc,
        sunAlt,
        trackedId,
        dailySpeed,
        regime: speedRegime(dailySpeed, dailySpeed < 0),
      };
    } catch {
      return null;
    }
  }, [engine, targetJd, lat, lon, zodiac, selectedBody, chart]);

  const [datePart, timePart] = (targetIso || isoFromJd(targetJd)).split("T");
  const tracked = telemetry ? bodyName(telemetry.trackedId) : "";

  return (
    <section className="chart-time" aria-labelledby={`${id}-h`} onKeyDown={onKeyDown}>
      <div className="chart-time__head">
        <h2 className="tool__title" id={`${id}-h`}>Compare another date</h2>
        <div className="chart-inputs__pair">
          <div className="field">
            <label htmlFor={`${id}-date`}>Date (UT)</label>
            <input
              id={`${id}-date`}
              type="date"
              value={datePart}
              onChange={(e) => {
                if (e.target.value) setTargetIso(`${e.target.value}T${timePart || "12:00"}`);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-time`}>Time (UT)</label>
            <input
              id={`${id}-time`}
              type="time"
              value={timePart ?? "12:00"}
              onChange={(e) => {
                if (e.target.value && datePart) setTargetIso(`${datePart}T${e.target.value}`);
              }}
            />
          </div>
        </div>
      </div>

      <GraduatedRange
        moment
        inputRef={sliderRef}
        divisions={24}
        major={6}
        min={SLIDER_MIN}
        max={SLIDER_MAX}
        step={1}
        value={sliderVal}
        aria-label="Days from the chart"
        aria-valuetext={`${targetIso.replace("T", " ")} UT, ${describeOffset(deltaDays)}`}
        onChange={(e) => setTargetIso(isoFromJd(natalJd + Number(e.target.value)))}
      />

      <div ref={toolbarRef} className="chart-time__steps" role="toolbar" aria-label="Move the date" onKeyDown={onToolbarKeyDown}>
        {STEPS.map((s) => (
          <button key={s.label} type="button" className="btn btn-secondary btn-sm" aria-label={s.name} onClick={() => stepBy(s.days)}>
            {s.label}
          </button>
        ))}
        <button type="button" className="btn btn-secondary btn-sm" onClick={resetToNatal}>Reset to chart date</button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setPlaying(false);
            setTargetIso(new Date().toISOString().slice(0, 16));
          }}
        >
          Today
        </button>
        {reduceMotion ? null : (
          <button type="button" className="btn btn-secondary btn-sm chart-time__play" onClick={() => setPlaying((p) => !p)}>
            {playing ? "Pause" : "Play"}
          </button>
        )}
      </div>
      {reduceMotion ? null : (
        <div className="field chart-time__speed">
          <label htmlFor={`${id}-speed`}>Speed</label>
          <select id={`${id}-speed`} value={speedId} onChange={(e) => setSpeedId(e.target.value)}>
            {SPEEDS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      )}

      {telemetry ? (
        <p className="chart-readout">
          {describeOffset(deltaDays)}
          {telemetry.sunAlt != null
            ? `: local ${twilightRegime(telemetry.sunAlt)} with the Sun at ${telemetry.sunAlt.toFixed(1)}° altitude`
            : ""}
          . The Moon is at {fmtLon(telemetry.moonLon).trim()}{telemetry.voc.isVoid ? " (void of course)" : ""}. {tracked} is moving{" "}
          {Math.abs(telemetry.dailySpeed).toFixed(2)}° per day ({telemetry.regime}).
        </p>
      ) : null}
      <p className="help">
        Keyboard shortcuts (when focused here): <kbd>[</kbd> and <kbd>]</kbd> step by one day (hold Shift for one hour),{" "}
        <kbd>Space</kbd> toggles playback, and <kbd>0</kbd> resets to the chart date.
      </p>
    </section>
  );
}
