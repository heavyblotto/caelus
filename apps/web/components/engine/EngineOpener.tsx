"use client";

import { useEffect, useMemo, useState } from "react";
import { Engine, HOUSE_SYSTEMS, fmtLon, type HouseSystem } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import { ChartWheel } from "caelus-wheel";
import LongitudeScale from "../motifs/LongitudeScale";
import { WHEEL_THEME, WHEEL_THEME_PHONE } from "../../lib/wheelTheme";

const BODIES: Array<[id: string, name: string, short: string]> = [
  ["sun", "Sun", "Su"],
  ["moon", "Moon", "Mo"],
  ["mercury", "Mercury", "Me"],
  ["venus", "Venus", "Ve"],
  ["mars", "Mars", "Ma"],
  ["jupiter", "Jupiter", "Ju"],
  ["saturn", "Saturn", "Sa"],
  ["uranus", "Uranus", "Ur"],
  ["neptune", "Neptune", "Ne"],
  ["pluto", "Pluto", "Pl"],
];

type Inputs = { when: string; place: string; house: HouseSystem };

const DEFAULTS: Inputs = { when: "2026-12-21 00:00", place: "51.4779, -0.0015", house: "placidus" };

function parse(inp: Inputs) {
  const m = inp.when.trim().match(/^(-?\d{1,4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/);
  const p = inp.place.split(",").map((v) => Number(v.trim()));
  if (!m || p.length !== 2 || !p.every(Number.isFinite)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const [lat, lon] = p;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { y, mo, d, h, mi, lat, lon };
}

const houseName = (h: string) => h.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n: number) => String(n).padStart(2, "0");
const GREENWICH = { lat: 51.4779, lon: -0.0015 };

/**
 * The Ephemeris Engine page's opener: a moment and a place go in, and the
 * chart, its positions as a table, and the call that produced both come out.
 * Everything is computed in the browser.
 */
export default function EngineOpener() {
  const [draft, setDraft] = useState<Inputs>(DEFAULTS);
  const [inputs, setInputs] = useState<Inputs>(DEFAULTS);
  const [view, setView] = useState<"wheel" | "strip">("wheel");
  // Phone only: the inputs are collapsed to a summary until Change is pressed.
  const [formOpen, setFormOpen] = useState(false);
  const engine = useMemo(() => new Engine(embeddedData), []);
  // On a phone the wheel is drawn small, so its small labels go up.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const q = parse(inputs) ?? parse(DEFAULTS)!;
  const draftOk = parse(draft) !== null;
  const chart = useMemo(
    () => engine.chart(q.y, q.mo, q.d, q.h, q.mi, 0, q.lat, q.lon, inputs.house),
    [engine, q.y, q.mo, q.d, q.h, q.mi, q.lat, q.lon, inputs.house],
  );

  const rows = BODIES.flatMap(([id, name, short]) => {
    const b = chart.bodies[id];
    return b ? [{ id, name, short, ...b }] : [];
  });
  const atGreenwich = Math.abs(q.lat - GREENWICH.lat) < 0.005 && Math.abs(q.lon - GREENWICH.lon) < 0.005;
  const summaryWhen = `${q.d} ${MONTHS[q.mo - 1]} ${q.y}, ${pad2(q.h)}:${pad2(q.mi)} UT`;
  const summaryWhere = `${atGreenwich ? "Greenwich" : `${q.lat.toFixed(2)}, ${q.lon.toFixed(2)}`} · ${houseName(inputs.house)}`;
  const stamp = `${inputs.when} UT, at ${q.lat.toFixed(4)}, ${q.lon.toFixed(4)}`;
  const listing = `import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";

const engine = new Engine(embeddedData);
const chart = engine.chart(${q.y}, ${q.mo}, ${q.d}, ${q.h}, ${q.mi}, 0,
  ${q.lat}, ${q.lon}, "${inputs.house}");`;

  return (
    <div className="engine-opener">
      <form
        className="sheet engine-form"
        data-open={formOpen}
        onSubmit={(e) => {
          e.preventDefault();
          if (draftOk) {
            setInputs(draft);
            setFormOpen(false);
          }
        }}
      >
        <div className="engine-form__summary">
          <p>
            <strong>{summaryWhen}</strong>
            <br />
            <span>{summaryWhere}</span>
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={formOpen}
            aria-controls="eo-fields"
            onClick={() => setFormOpen((v) => !v)}
          >
            Change
          </button>
        </div>
        <div id="eo-fields" className="engine-form__fields">
        <h2>Date, time, and location</h2>
        <div className="engine-field">
          <label htmlFor="eo-when">Date and time (UT)</label>
          <input
            id="eo-when"
            type="text"
            inputMode="numeric"
            value={draft.when}
            onChange={(e) => setDraft({ ...draft, when: e.target.value })}
          />
        </div>
        <div className="engine-field">
          <label htmlFor="eo-place">Latitude, longitude (east positive)</label>
          <input
            id="eo-place"
            type="text"
            value={draft.place}
            onChange={(e) => setDraft({ ...draft, place: e.target.value })}
          />
        </div>
        <div className="engine-field">
          <label htmlFor="eo-house">House system</label>
          <select
            id="eo-house"
            value={draft.house}
            onChange={(e) => setDraft({ ...draft, house: e.target.value as HouseSystem })}
          >
            {HOUSE_SYSTEMS.map((h) => (
              <option key={h} value={h}>
                {houseName(h)}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!draftOk}>
          Compute chart
        </button>
        {!draftOk ? (
          <p className="note" role="alert">
            Enter the date and time as 2026-12-21 00:00 and the location as latitude, longitude.
          </p>
        ) : null}
        <p className="engine-form__foot">
          All calculations run locally in your browser.
        </p>
        </div>
      </form>

      <div className="engine-results">
        <div className="sheet">
          <div className="row row--between row--wrap">
            <h2>Chart</h2>
            <div className="seg" role="group" aria-label="Chart view">
              <button type="button" className="seg__btn" aria-pressed={view === "wheel"} onClick={() => setView("wheel")}>
                Wheel
              </button>
              <button type="button" className="seg__btn" aria-pressed={view === "strip"} onClick={() => setView("strip")}>
                Longitude strip
              </button>
            </div>
          </div>
          <div className="well engine-figure">
            {view === "wheel" ? (
              <ChartWheel chart={chart} size={456} theme={phone ? WHEEL_THEME_PHONE : WHEEL_THEME} />
            ) : (
              <LongitudeScale
                marks={rows.map((r) => ({ id: r.id, short: r.short, lon: r.lon }))}
                label={`Ten bodies on a scale of ecliptic longitude, ${stamp}`}
              />
            )}
          </div>
          <p className="caption">
            Fig. 1. Tropical chart for {stamp}, {houseName(chart.houseSystem)} houses. Ascendant{" "}
            {fmtLon(chart.angles.asc)}, midheaven {fmtLon(chart.angles.mc)}.
            {chart.houseSystem !== inputs.house
              ? ` ${houseName(inputs.house)} houses are undefined at this latitude, so Caelus fell back to ${houseName(chart.houseSystem)}.`
              : ""}
          </p>
        </div>

        <div className="engine-pair">
          <div className="sheet">
            <h2>Positions</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Body</th>
                    <th scope="col">Position</th>
                    <th scope="col" className="r">House</th>
                    <th scope="col" className="r">
                      <span className="wide-only">Speed, </span>°/day
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{r.name}</th>
                      <td>{fmtLon(r.lon)}</td>
                      <td className="r">{r.house}</td>
                      <td className={`r${r.speed < 0 ? " now" : ""}`}>
                        {r.speed < 0 ? "−" : "+"}
                        {Math.abs(r.speed).toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="caption">
              Table 1. Planetary positions, house placements, and daily motion. Negative speeds (highlighted in red) indicate retrograde motion.
            </p>
          </div>

          <div className="sheet">
            <pre>{listing}</pre>
            <p className="caption">
              Listing 1. TypeScript code that produces the chart and table above.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
