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
  if (!preset || !now) return <p className="help">Calculating this world&apos;s sky...</p>;
  const day = dayFraction(now, preset.lat);
  return (
    <div className="world-site">
      <div className="field">
        <span className="field__label">Latitude</span>
        <div className="chips" role="group" aria-label="Latitude">
          <button type="button" className="chip" aria-pressed={s.lat === null} onClick={() => gamesWorld.set({ lat: null })}>
            Default site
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
          Currently at {latitudeOf(preset.lat)}. Changing the latitude alters the annual sunlight cycle, so different
          plant species thrive here.
        </p>
      </div>
      {day === null ? (
        <div className="field">
          <span className="field__label">Local time</span>
          <p className="help">This world is tidally locked to its star, so the sun stays in roughly the same part of the sky.</p>
        </div>
      ) : (
        <label className="field">
          <span className="field__label">Local time: {clockOf(day)}</span>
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
          Time of year: day {Math.floor(yearFraction(s.jd, preset.yearDays) * preset.yearDays) + 1} of{" "}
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
          Regenerate plants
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
          Reset camera
        </button>
      </div>
      {s.live ? null : <p className="help">Start the live simulation above to use these controls.</p>}
    </div>
  );
}

function ComparePanel() {
  const sky = useWorld(gamesWorld, (s) => s.sky);
  const night = useWorld(gamesWorld, (s) => s.staticNight);
  const live = useWorld(gamesWorld, (s) => s.live);
  const choice = sky === "caelus" ? "caelus" : night ? "night" : "day";
  const options = [
    { id: "caelus", label: "Caelus live sky" },
    { id: "day", label: "Static day" },
    { id: "night", label: "Static night" },
  ] as const;
  return (
    <>
      <p>
        AstrobotanyJS includes a static sky that toggles between day and night. Caelus replaces it with a live orbital
        sky, so shadows move, twilight transitions gradually, and eclipses happen on schedule.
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
      {live ? null : <p className="help">Start the live simulation above to compare skies.</p>}
    </>
  );
}

function SkyPanel() {
  const { now, preset, jd, diagnosis, eclipse } = useWorld(gamesWorld, (s) => s);
  if (!now || !preset) return <p className="help">Calculating this world&apos;s sky...</p>;
  const away = eclipse && eclipse.startJd > jd ? eclipse.startJd - jd : null;
  return (
    <>
      <div className="table-scroll">
        <table aria-label="Suns and moons currently in the sky">
          <thead>
            <tr>
              <th scope="col">Body</th>
              <th scope="col">Altitude</th>
              <th scope="col">Azimuth</th>
              <th scope="col">Apparent width</th>
              <th scope="col">Lighting</th>
            </tr>
          </thead>
          <tbody>
            {now.suns.map((b) => (
              <tr key={b.id}>
                <th scope="row">{`${words(b.id)} (sun, ${b.effectiveTempK.toLocaleString("en-US")} K)`}</th>
                <td>{degrees(b.altitudeApparentDeg)}</td>
                <td>{degrees(b.azimuthDeg)}</td>
                <td>{degrees(b.angularDiameterDeg, 2)}</td>
                <td>
                  {b.eclipseFraction > 0.01
                    ? `${percent(b.eclipseFraction)} eclipsed`
                    : b.aboveHorizon
                      ? `Flux weight ${b.fluxWeight.toFixed(2)}`
                      : "Below horizon"}
                </td>
              </tr>
            ))}
            {now.moons.map((b) => (
              <tr key={b.id}>
                <th scope="row">{`${words(b.id)} (moon)`}</th>
                <td>{degrees(b.altitudeApparentDeg)}</td>
                <td>{degrees(b.azimuthDeg)}</td>
                <td>{degrees(b.angularDiameterDeg, 2)}</td>
                <td>{b.aboveHorizon ? `${percent(b.illum)} illuminated` : "Below horizon"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Readings
        label="Current sky readings"
        rows={[
          ["Lighting stage", words(now.stage), "multiBody.stage"],
          ["Daylight regime", words(now.horizonRegime), "horizonRegime"],
          ["Sky brightness", `Equivalent to a sun ${degrees(Math.abs(now.effectiveDepressionDeg))} ${now.effectiveDepressionDeg < 0 ? "above" : "below"} the horizon`, "effectiveDepressionDeg"],
          ["Eclipse coverage", percent(now.eclipseFraction), "worldTopocentricSeparationDeg()"],
          [
            "Next eclipse",
            eclipse && jd > eclipse.endJd
              ? "Switch to a slower speed to look up the next eclipse"
              : eclipse
              ? `${away === null ? "In progress" : `In ${away < 1 ? `${(away * 24).toFixed(1)} hours` : `${away.toFixed(1)} days`}`}, lasting ${Math.round(eclipse.durationMinutes)} minutes`
              : preset.eclipsePair
                ? "None in the next 18 days"
                : "No eclipses (this world's moons do not cross its sun)",
            "when(inEclipse())",
          ],
          [
            "Physics validation",
            diagnosis?.valid ? "Passed (no orbital issues)" : `${diagnosis?.issues.length ?? 0} issues found`,
            "validateWorldFrame()",
          ],
          ["Plant season", `${now.seasonName} (${now.season.toFixed(2)} of 4)`, "setSeason()"],
          ["Plant bioluminescence", now.glowValue.toFixed(2), "world.glow.value"],
        ]}
      />
    </>
  );
}

function YearPanel() {
  const climate = useWorld(gamesWorld, (s) => s.climate);
  const siteLat = useWorld(gamesWorld, (s) => s.preset?.lat ?? 0);
  if (!climate) return <p className="help">Calculating a full year of sky climate...</p>;
  const tide = climate.tide.totalMean;
  return (
    <Readings
      label="Yearly sky climate at this site"
      rows={[
        ["Latitude", latitudeOf(siteLat), "lat"],
        ["Average ground light", `${climate.insolation.mean.toFixed(2)} of an overhead sun`, "insolation.mean"],
        ["Seasonal swing", percent(climate.insolation.seasonality), "insolation.seasonality"],
        [
          "Daylight share",
          climate.photoperiod.min === climate.photoperiod.max
            ? percent(climate.photoperiod.min)
            : `${percent(climate.photoperiod.min)} to ${percent(climate.photoperiod.max)}`,
          "photoperiod",
        ],
        ["Light lost to eclipses", `${(climate.eclipse.lossFraction * 100).toFixed(1)}%`, "eclipse.lossFraction"],
        [
          "Tidal strength (Earth's Moon = 1)",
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
        AstrobotanyJS defines the plant species, their growth behavior, and how well each adapts to the planet. Caelus
        adds a sky fitness score, so dark nights favor bioluminescent flora and strong seasons favor deciduous plants.
        Both scores carry equal weight.
      </p>
      {grown ? (
        <>
          <div className="table-scroll">
            <table aria-label="Plant species growing on this world">
              <thead>
                <tr>
                  <th scope="col">Plant</th>
                  <th scope="col">Latin name</th>
                  <th scope="col">Family</th>
                  <th scope="col">Planet fit</th>
                  <th scope="col">Sky fit</th>
                  <th scope="col">Count</th>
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
              These species average {grown.selection.selected.sky.toFixed(2)} for sky fit, compared with{" "}
              {grown.selection.baseline.sky.toFixed(2)} for the same number of species chosen without sky scoring.
            </p>
          ) : null}
        </>
      ) : (
        <p className="help">Start the live simulation above to see which plant species grow here.</p>
      )}
    </>
  );
}

const PANELS: Array<{ id: string; title: string; line: string; Body: () => ReactNode }> = [
  { id: "site", title: "Location and time", line: "Adjust latitude, time of day, and time of year", Body: SitePanel },
  { id: "compare", title: "Compare against a static sky", line: "See how the scene looks with and without Caelus", Body: ComparePanel },
  { id: "readings", title: "Live sky readings", line: "Current suns, moons, lighting, and next eclipse", Body: SkyPanel },
  { id: "year", title: "Yearly sky climate", line: "Annual sunlight, seasons, day length, and tides", Body: YearPanel },
  { id: "species", title: "Local plant species", line: "Flora selected for this planet and its sky", Body: SpeciesPanel },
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
