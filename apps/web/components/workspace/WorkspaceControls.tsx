"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HOUSE_SYSTEMS, type HouseSystem, type Zodiac } from "caelus";
import CityPicker, { type City } from "../CityPicker";
import type { KundliStyle, Share, Tradition } from "../../lib/share";
import { houseSystemName, parseIso, fmtIso, readableIso, type CompanionView, type DocKind } from "./util";

const ZODIACS: Array<[string, Zodiac]> = [
  ["Tropical", "tropical"],
  ["Sidereal (Lahiri)", "sidereal:lahiri"],
  ["Sidereal (Fagan/Bradley)", "sidereal:fagan_bradley"],
  ["Sidereal (Krishnamurti)", "sidereal:krishnamurti"],
  ["Sidereal (Raman)", "sidereal:raman"],
  ["Sidereal (Yukteshwar)", "sidereal:yukteshwar"],
  ["Sidereal (Galactic Center at 0° Sagittarius)", "sidereal:galcent_0sag"],
  ["Sidereal (True Citra)", "sidereal:true_citra"],
];

const BESIDE: Array<[CompanionView | "none", string]> = [
  ["none", "None"],
  ["sphere", "Sphere"],
  ["sky", "Sky view"],
  ["map", "Map"],
  ["ephemeris", "Ephemeris graph"],
];

/**
 * A text field that waits for a short pause before it hands its value on, so a
 * half-typed number never redraws the chart. Enter and leaving the field hand
 * it on at once.
 */
export function PausedInput({
  value,
  onCommit,
  ...input
}: { value: string; onCommit: (v: string) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur" | "onKeyDown"
>) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const commit = (v: string) => {
    window.clearTimeout(timer.current);
    if (v !== value) onCommit(v);
  };
  useEffect(() => setDraft(value), [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <input
      {...input}
      value={draft}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => commit(v), 600);
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(draft);
      }}
    />
  );
}

export interface WorkspaceControlsProps {
  summary: string;
  tradition: Tradition;
  onSwitchTradition: (t: Tradition) => void;
  kundliStyle: KundliStyle;
  setKundliStyle: (v: KundliStyle) => void;
  docKind: DocKind;
  onSwitchDocKind: (kind: DocKind) => void;
  iso: string;
  utIso: string;
  setIso: (v: string) => void;
  /** An exact UT date and time, which switches the inputs to UT. */
  setExactUt: (v: string) => void;
  lat: string;
  lon: string;
  setCoords: (lat: string, lon: string, place: string) => void;
  sys: HouseSystem;
  setSys: (v: HouseSystem) => void;
  zodiac: Zodiac;
  setZodiac: (v: Zodiac) => void;
  tzMode: "utc" | "local";
  setTzMode: (v: "utc" | "local") => void;
  place: string;
  onPickCity: (c: City) => void;
  label: string;
  setLabel: (v: string) => void;
  timeUnknown: boolean;
  setTimeUnknown: (v: boolean) => void;
  onUseNow: () => void;
  topocentric: boolean;
  setTopocentric: (v: boolean) => void;
  extras: boolean;
  setExtras: (v: boolean) => void;
  spatial: boolean;
  setSpatial: (v: boolean) => void;
  orbOverride: string;
  setOrbOverride: (v: string) => void;
  beside: CompanionView | null;
  setBeside: (v: CompanionView | null) => void;
  /** How many options differ from their defaults. */
  changed: number;
  error: string | null;
  clockNote: string | null;
  set: Share[];
  copied: "chart" | "set" | null;
  saved: boolean;
  onShare: () => void;
  onAddToSet: () => void;
  onShareSet: () => void;
  onLoadShare: (s: Share) => void;
  onRemoveFromSet: (i: number) => void;
}

/** The left column of the chart tool: when, where, and every option. */
export default function WorkspaceControls(p: WorkspaceControlsProps) {
  const id = useId();
  // Phone only: the fields are folded into one line until Change is pressed.
  const [open, setOpen] = useState(false);
  const at = parseIso(p.iso);
  const calendarYear = at && at.y > 0 && at.y <= 9999;
  const datePart = calendarYear ? fmtIso(at.y, at.mo, at.d, 0, 0).slice(0, 10) : "";
  const timePart = at ? fmtIso(1, 1, 1, at.h, at.mi).slice(-5) : "12:00";
  const form = p.docKind === "form";

  return (
    <div className="tool__inputs chart-inputs" data-open={open} role="group" aria-labelledby={`${id}-h`}>
      <div className="chart-inputs__summary">
        <p>{p.summary}</p>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          aria-expanded={open}
          aria-controls={`${id}-fields`}
          onClick={() => setOpen((v) => !v)}
        >
          Change
        </button>
      </div>

      <div className="chart-inputs__fields" id={`${id}-fields`}>
        <h2 className="tool__title" id={`${id}-h`}>{form ? "Archetypal form" : "Date and location"}</h2>

        {form ? (
          <p className="help">
            An archetypal form defines planetary placements without tying them to a specific date or location. Edit the constraints below the chart.
          </p>
        ) : (
          <>
            <div className="field">
              <label htmlFor={`${id}-city`}>City</label>
              <CityPicker id={`${id}-city`} value={p.place} onSelect={p.onPickCity} />
            </div>

            <div className="field">
              <label htmlFor={`${id}-date`}>Date</label>
              <input
                id={`${id}-date`}
                type="date"
                value={datePart}
                onChange={(e) => {
                  if (e.target.value) p.setIso(`${e.target.value}T${timePart}`);
                }}
              />
              {at && !calendarYear ? <p className="help">{readableIso(p.iso, false)}</p> : null}
            </div>

            <div className="chart-inputs__pair">
              <div className="field">
                <label htmlFor={`${id}-time`}>Time</label>
                <input
                  id={`${id}-time`}
                  type="time"
                  value={timePart}
                  disabled={p.timeUnknown}
                  onChange={(e) => {
                    if (e.target.value && at) {
                      const [h, mi] = e.target.value.split(":").map(Number);
                      p.setIso(fmtIso(at.y, at.mo, at.d, h, mi));
                    }
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor={`${id}-zone`}>Time zone</label>
                <select
                  id={`${id}-zone`}
                  value={p.tzMode}
                  disabled={p.timeUnknown}
                  onChange={(e) => p.setTzMode(e.target.value as "utc" | "local")}
                >
                  <option value="local">Local</option>
                  <option value="utc">UT</option>
                </select>
              </div>
            </div>

            <label className="chart-check">
              <input type="checkbox" checked={p.timeUnknown} onChange={(e) => p.setTimeUnknown(e.target.checked)} />
              Birth time unknown
            </label>

            {p.error ? <p className="field__error" role="alert">{p.error}</p> : null}
            {p.clockNote ? <p className="help">{p.clockNote}</p> : null}

            <button type="button" className="btn btn-secondary btn-sm" onClick={p.onUseNow}>
              Use current time
            </button>

            <details className="chart-more">
              <summary>Exact UT and coordinates</summary>
              <div className="chart-more__body">
                <div className="field">
                  <label htmlFor={`${id}-ut`}>Date and time (UT)</label>
                  <PausedInput
                    id={`${id}-ut`}
                    type="text"
                    value={p.utIso.replace("T", " ")}
                    onCommit={p.setExactUt}
                    aria-describedby={`${id}-ut-help`}
                  />
                  <p className="help" id={`${id}-ut-help`}>Use a minus sign for BCE dates (for example, -0043 is 44 BCE).</p>
                </div>
                <div className="chart-inputs__pair">
                  <div className="field">
                    <label htmlFor={`${id}-lat`}>Latitude</label>
                    <PausedInput id={`${id}-lat`} type="text" inputMode="text" value={p.lat} onCommit={(v) => p.setCoords(v, p.lon, "")} />
                  </div>
                  <div className="field">
                    <label htmlFor={`${id}-lon`}>Longitude</label>
                    <PausedInput id={`${id}-lon`} type="text" inputMode="text" value={p.lon} onCommit={(v) => p.setCoords(p.lat, v, "")} />
                  </div>
                </div>
                <p className="help">North latitude and east longitude are positive.</p>
              </div>
            </details>
          </>
        )}

        <details className="chart-more">
          <summary>
            More options{p.changed ? <span className="chart-more__count">{p.changed} changed</span> : null}
          </summary>
          <div className="chart-more__body">
            <div className="field">
              <label htmlFor={`${id}-kind`}>Chart source</label>
              <select id={`${id}-kind`} value={p.docKind} onChange={(e) => p.onSwitchDocKind(e.target.value as DocKind)}>
                <option value="birth">Date and location</option>
                <option value="form">List of placements</option>
              </select>
            </div>
            {form ? null : (
              <>
                <div className="field">
                  <label htmlFor={`${id}-trad`}>Tradition</label>
                  <select id={`${id}-trad`} value={p.tradition} onChange={(e) => p.onSwitchTradition(e.target.value as Tradition)}>
                    <option value="western">Western</option>
                    <option value="vedic">Vedic</option>
                  </select>
                </div>
                {p.tradition === "vedic" ? (
                  <div className="field">
                    <label htmlFor={`${id}-kundli`}>Kundli style</label>
                    <select id={`${id}-kundli`} value={p.kundliStyle} onChange={(e) => p.setKundliStyle(e.target.value as KundliStyle)}>
                      <option value="north">North Indian</option>
                      <option value="south">South Indian</option>
                    </select>
                  </div>
                ) : null}
                <div className="field">
                  <label htmlFor={`${id}-sys`}>House system</label>
                  <select id={`${id}-sys`} value={p.sys} onChange={(e) => p.setSys(e.target.value as HouseSystem)}>
                    {HOUSE_SYSTEMS.map((s) => <option key={s} value={s}>{houseSystemName(s)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`${id}-zod`}>Zodiac</label>
                  <select id={`${id}-zod`} value={p.zodiac} onChange={(e) => p.setZodiac(e.target.value as Zodiac)}>
                    {ZODIACS.map(([name, value]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`${id}-orb`}>Aspect orb (degrees)</label>
                  <PausedInput id={`${id}-orb`} type="text" inputMode="decimal" value={p.orbOverride} placeholder="Default per aspect" onCommit={p.setOrbOverride} />
                </div>
                <div className="field">
                  <label htmlFor={`${id}-beside`}>Side-by-side view</label>
                  <select
                    id={`${id}-beside`}
                    value={p.beside ?? "none"}
                    onChange={(e) => p.setBeside(e.target.value === "none" ? null : (e.target.value as CompanionView))}
                  >
                    {BESIDE.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </div>
                <label className="chart-check">
                  <input type="checkbox" checked={p.extras} onChange={(e) => p.setExtras(e.target.checked)} />
                  Include asteroids, Lilith, and Uranian points
                </label>
                <label className="chart-check">
                  <input type="checkbox" checked={p.topocentric} onChange={(e) => p.setTopocentric(e.target.checked)} />
                  Topocentric positions (from observer&rsquo;s location)
                </label>
                <label className="chart-check">
                  <input type="checkbox" checked={p.spatial} onChange={(e) => p.setSpatial(e.target.checked)} />
                  Use 3D spatial separation for aspects
                </label>
              </>
            )}
            <div className="field">
              <label htmlFor={`${id}-label`}>Chart label</label>
              <PausedInput id={`${id}-label`} type="text" value={p.label} onCommit={p.setLabel} />
            </div>
          </div>
        </details>

        <div className="chart-inputs__actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={p.onShare}>
            {p.copied === "chart" ? "Link copied" : "Copy link"}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={p.onAddToSet}>
            {p.saved ? "Saved" : "Save chart"}
          </button>
        </div>

        {p.set.length > 0 ? (
          <div className="chart-saved" role="group" aria-label="Saved charts">
            <ul>
              {p.set.map((s, i) => {
                const name = s.n || ("t" in s ? readableIso(s.t) : `Chart ${i + 1}`);
                return (
                  <li key={i}>
                    <button type="button" className="chart-saved__open" onClick={() => p.onLoadShare(s)}>
                      {name}
                    </button>
                    <button type="button" className="chart-saved__remove" onClick={() => p.onRemoveFromSet(i)} aria-label={`Remove ${name}`}>
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" className="btn btn-secondary btn-sm" onClick={p.onShareSet}>
              {p.copied === "set" ? "Link copied" : "Copy link to saved charts"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
