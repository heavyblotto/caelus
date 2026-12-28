"use client";

import { useEffect, useState, type ReactNode } from "react";
import GraduatedRange from "../../components/motifs/GraduatedRange";
import { WORLD_NAMES } from "../../lib/world-names";
import { clockOf, dayFraction, latitudeOf, words, yearFraction } from "./format";
import { gamesWorld, useWorld } from "./world-store";
import type { WorldDriver } from "./driver";

const degrees = (v: number, digits = 1) => `${v.toFixed(digits).replace("-", "−")}°`;
const percent = (v: number) => `${Math.round(v * 100)}%`;
const drive = (fn: (d: WorldDriver) => void) => void gamesWorld.driver().then(fn, () => {});

/** A plain name, its value, and the field a program reads it from. */
function Readings({ rows, label }: { label: string; rows: Array<[name: string, value: ReactNode, field: string]> }) {
  return (
    <div className="table-scroll">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Reading</th>
            <th scope="col">Value</th>
            <th scope="col">Field</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value, field]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{value}</td>
              <td>
                <code>{field}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SitePanel() {
  const s = useWorld(gamesWorld, (x) => x);
  const { preset, now } = s;
  if (!preset || !now) return <p className="help">Computing this world&apos;s sky.</p>;
  const day = dayFraction(now, preset.lat);
  return (
    <div className="world-site">
      <div className="field">
        <span className="field__label">Latitude</span>
        <div className="chips" role="group" aria-label="Latitude">
          <button type="button" className="chip" aria-pressed={s.lat === null} onClick={() => gamesWorld.set({ lat: null })}>
            This world&apos;s own site
          </button>
          {[0, 35, 70].map((lat) => (
            <button
              key={lat}
              type="button"
              className="chip"
              aria-pressed={s.lat === lat}
              onClick={() => gamesWorld.set({ lat })}
            >
              {latitudeOf(lat)}
            </button>
          ))}
        </div>
        <p className="help">
          Now at {latitudeOf(preset.lat)}. A new latitude has a different year of light, so different species grow.
        </p>
      </div>
      {day === null ? (
        <div className="field">
          <span className="field__label">Time of day</span>
          <p className="help">This world keeps one face to its star, so the time of day here never changes.</p>
        </div>
      ) : (
        <label className="field">
          <span className="field__label">Time of day, {clockOf(day)}</span>
          <GraduatedRange
            moment
            divisions={24}
            major={6}
            labels={["0h", "6h", "12h", "18h", "24h"]}
            min={0}
            max={1}
            step={0.0005}
            value={day}
            onChange={(e) => {
              const f = Number(e.target.value);
              drive((d) => d.setDay(f));
            }}
          />
        </label>
      )}
      <label className="field">
        <span className="field__label">
          Time of year, day {Math.floor(yearFraction(s.jd, preset.yearDays) * preset.yearDays) + 1} of{" "}
          {Math.round(preset.yearDays)} Earth days
        </span>
        <GraduatedRange
          moment
          divisions={20}
          major={5}
          labels={["Start", "", "Middle", "", "End"]}
          min={0}
          max={1}
          step={0.001}
          value={yearFraction(s.jd, preset.yearDays)}
          onChange={(e) => {
            const f = Number(e.target.value);
            drive((d) => d.setYear(f));
          }}
        />
      </label>
      <div className="btn-row">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!s.live}
          onClick={() => gamesWorld.set({ reseed: s.reseed + 1 })}
        >
          Grow different plants
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!s.live}
          onClick={() => drive((d) => d.faceSun())}
        >
          Face the sun
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!s.live}
          onClick={() => drive((d) => d.resetView())}
        >
          Return to the opening view
        </button>
      </div>
      {s.live ? null : <p className="help">These buttons work once the world is running live.</p>}
    </div>
  );
}

function ComparePanel() {
  const sky = useWorld(gamesWorld, (s) => s.sky);
  const night = useWorld(gamesWorld, (s) => s.staticNight);
  const live = useWorld(gamesWorld, (s) => s.live);
  const choice = sky === "caelus" ? "caelus" : night ? "night" : "day";
  const options = [
    { id: "caelus", label: "Sky from Caelus" },
    { id: "day", label: "Fixed day" },
    { id: "night", label: "Fixed night" },
  ] as const;
  return (
    <>
      <p>
        AstrobotanyJS comes with one fixed sky that switches between day and night. Caelus replaces it with a sky
        that moves, so shadows turn, twilight fades, and eclipses arrive on time.
      </p>
      <div className="chips" role="group" aria-label="Sky">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="chip"
            aria-pressed={choice === o.id}
            disabled={!live}
            onClick={() => gamesWorld.set({ sky: o.id === "caelus" ? "caelus" : "static", staticNight: o.id === "night" })}
          >
            {o.label}
          </button>
        ))}
      </div>
      {live ? null : <p className="help">Run the world live to compare the two.</p>}
    </>
  );
}

function SkyPanel() {
  const { now, preset, jd, diagnosis, eclipse } = useWorld(gamesWorld, (s) => s);
  if (!now || !preset) return <p className="help">Computing this world&apos;s sky.</p>;
  const away = eclipse && eclipse.startJd > jd ? eclipse.startJd - jd : null;
  return (
    <>
      <div className="table-scroll">
        <table aria-label="Suns and moons in the sky now">
          <thead>
            <tr>
              <th scope="col">Body</th>
              <th scope="col">Height</th>
              <th scope="col">Direction</th>
              <th scope="col">Width</th>
              <th scope="col">Light</th>
            </tr>
          </thead>
          <tbody>
            {now.suns.map((b) => (
              <tr key={b.id}>
                <th scope="row">{`${words(b.id)}, a sun at ${b.effectiveTempK.toLocaleString("en-US")} K`}</th>
                <td>{degrees(b.altitudeApparentDeg)}</td>
                <td>{degrees(b.azimuthDeg)}</td>
                <td>{degrees(b.angularDiameterDeg, 2)}</td>
                <td>
                  {b.eclipseFraction > 0.01
                    ? `${percent(b.eclipseFraction)} covered`
                    : b.aboveHorizon
                      ? `Strength ${b.fluxWeight.toFixed(2)}`
                      : "Below the horizon"}
                </td>
              </tr>
            ))}
            {now.moons.map((b) => (
              <tr key={b.id}>
                <th scope="row">{`${words(b.id)}, a moon`}</th>
                <td>{degrees(b.altitudeApparentDeg)}</td>
                <td>{degrees(b.azimuthDeg)}</td>
                <td>{degrees(b.angularDiameterDeg, 2)}</td>
                <td>{b.aboveHorizon ? `${percent(b.illum)} lit` : "Below the horizon"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Readings
        label="Sky readings now"
        rows={[
          ["Light in the sky", words(now.stage), "multiBody.stage"],
          ["Kind of day", words(now.horizonRegime), "horizonRegime"],
          ["How dark it is", `Like a sun ${degrees(Math.abs(now.effectiveDepressionDeg))} ${now.effectiveDepressionDeg < 0 ? "above" : "below"} the horizon`, "effectiveDepressionDeg"],
          ["Sun covered", percent(now.eclipseFraction), "worldTopocentricSeparationDeg()"],
          [
            "Next eclipse",
            eclipse && jd > eclipse.endJd
              ? "Choose a slower speed to search for it"
              : eclipse
              ? `${away === null ? "Now" : `In ${away < 1 ? `${(away * 24).toFixed(1)} hours` : `${away.toFixed(1)} days`}`}, lasting ${Math.round(eclipse.durationMinutes)} minutes`
              : preset.eclipsePair
                ? "None in the next 18 days"
                : "This world's moons do not cross its sun",
            "when(inEclipse())",
          ],
          [
            "World definition",
            diagnosis?.valid ? "Valid, with no problems found" : `${diagnosis?.issues.length ?? 0} problems found`,
            "validateWorldFrame()",
          ],
          ["Season sent to the plants", `${now.seasonName}, ${now.season.toFixed(2)} of 4`, "setSeason()"],
          ["Glow sent to the plants", now.glowValue.toFixed(2), "world.glow.value"],
        ]}
      />
    </>
  );
}

function YearPanel() {
  const climate = useWorld(gamesWorld, (s) => s.climate);
  const siteLat = useWorld(gamesWorld, (s) => s.preset?.lat ?? 0);
  if (!climate) return <p className="help">Adding up a year of light.</p>;
  const tide = climate.tide.totalMean;
  return (
    <Readings
      label="A year of sky at this site"
      rows={[
        ["Latitude", latitudeOf(siteLat), "lat"],
        ["Light on the ground", `${climate.insolation.mean.toFixed(2)} of a sun overhead`, "insolation.mean"],
        ["Change through the year", percent(climate.insolation.seasonality), "insolation.seasonality"],
        [
          "Part of the day that is lit",
          climate.photoperiod.min === climate.photoperiod.max
            ? percent(climate.photoperiod.min)
            : `${percent(climate.photoperiod.min)} to ${percent(climate.photoperiod.max)}`,
          "photoperiod",
        ],
        ["Light lost to eclipses", `${(climate.eclipse.lossFraction * 100).toFixed(1)}%`, "eclipse.lossFraction"],
        [
          "Tide, with that of Earth's Moon as 1",
          tide >= 100 ? Math.round(tide).toLocaleString("en-US") : tide.toFixed(1),
          "tide.totalMean",
        ],
      ]}
    />
  );
}

function SpeciesPanel() {
  const grown = useWorld(gamesWorld, (s) => s.grown);
  return (
    <>
      <p>
        AstrobotanyJS supplies the plants, how they grow, and how well each suits the planet. This page adds a score
        for the sky, so dark nights favor glowing plants and strong seasons favor plants that drop their leaves. The
        two scores count equally.
      </p>
      {grown ? (
        <>
          <div className="table-scroll">
            <table aria-label="Species growing on this world">
              <thead>
                <tr>
                  <th scope="col">Plant</th>
                  <th scope="col">Latin name</th>
                  <th scope="col">Family</th>
                  <th scope="col">Suits the planet</th>
                  <th scope="col">Suits the sky</th>
                  <th scope="col">Growing here</th>
                </tr>
              </thead>
              <tbody>
                {grown.species.map((sp) => (
                  <tr key={`${sp.family}-${sp.common}`}>
                    <th scope="row">{sp.common}</th>
                    <td>
                      <em>{sp.latin}</em>
                    </td>
                    <td>{words(sp.family)}</td>
                    <td>{sp.planetFit === null ? "Not scored" : sp.planetFit.toFixed(2)}</td>
                    <td>{sp.skyFit === null ? "Not scored" : sp.skyFit.toFixed(2)}</td>
                    <td>{sp.copies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {grown.selection ? (
            <p className="help">
              These species average {grown.selection.selected.sky.toFixed(2)} for the sky, against{" "}
              {grown.selection.baseline.sky.toFixed(2)} for the same number picked without it.
            </p>
          ) : null}
        </>
      ) : (
        <p className="help">Run the world live to list what grows here.</p>
      )}
    </>
  );
}

const PANELS: Array<{ id: string; title: string; line: string; Body: () => ReactNode }> = [
  { id: "site", title: "Change the site or the time", line: "Latitude, time of day, time of year", Body: SitePanel },
  { id: "compare", title: "Compare with a fixed sky", line: "What the scene looks like without Caelus", Body: ComparePanel },
  { id: "readings", title: "The sky now", line: "Suns, moons, light, and the next eclipse", Body: SkyPanel },
  { id: "year", title: "A year at this site", line: "Light, seasons, day length, and tides", Body: YearPanel },
  { id: "species", title: "What grows here", line: "Species chosen for this planet and this sky", Body: SpeciesPanel },
];

/** The world in the stage above, opened up: each part closed until asked for. */
export default function WorldInside() {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const worldId = useWorld(gamesWorld, (s) => s.worldId);
  const preset = useWorld(gamesWorld, (s) => s.preset);
  const climate = useWorld(gamesWorld, (s) => s.climate);
  const world = WORLD_NAMES.find((w) => w.id === worldId) ?? WORLD_NAMES[0];
  const any = Object.values(open).some(Boolean);

  // The first open part loads the sky engine; the year is summed only when it is read.
  useEffect(() => {
    if (any) void gamesWorld.driver().catch(() => {});
  }, [any]);
  useEffect(() => {
    if (open.year && preset && !climate) drive((d) => void d.climate());
  }, [open.year, preset, climate]);

  return (
    <div className="world-inside">
      <p className="world-inside__now">
        <b>{world.label}.</b> {preset?.summary ?? world.highlight}
      </p>
      {PANELS.map(({ id, title, line, Body }) => (
        <details
          key={id}
          className="world-part"
          onToggle={(e) => {
            const isOpen = e.currentTarget.open;
            setOpen((o) => (Boolean(o[id]) === isOpen ? o : { ...o, [id]: isOpen }));
          }}
        >
          <summary>
            <span className="world-part__title">{title}</span>
            <span className="world-part__line">{line}</span>
          </summary>
          <div className="world-part__body">{open[id] ? <Body /> : null}</div>
        </details>
      ))}
    </div>
  );
}
