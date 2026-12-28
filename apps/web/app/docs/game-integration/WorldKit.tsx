"use client";

import { useEffect, useMemo, useState } from "react";
import { skyClimate } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import CodeBlock from "../../../components/CodeBlock";
import { DROP_IN_BRIDGE_MODULE, WORLD_DEMO_PRESETS, buildWorldEngine } from "../../../lib/astrobotany-worlds";
import { exoPlaSimSettings, planetClimateSandboxUrl, seasonsAndStarsPack } from "../../../lib/world-exports";

function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      onClick={() => {
        const done = (next: "copied" | "failed") => {
          setState(next);
          setTimeout(() => setState("idle"), 1800);
        };
        if (!navigator.clipboard) return done("failed");
        navigator.clipboard.writeText(text).then(() => done("copied"), () => done("failed"));
      }}
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : label}
    </button>
  );
}

/** One of the four demo worlds, handed to three other tools. */
function Exports() {
  const [worldId, setWorldId] = useState(WORLD_DEMO_PRESETS[0].id);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const preset = WORLD_DEMO_PRESETS.find((p) => p.id === worldId) ?? WORLD_DEMO_PRESETS[0];
  const out = useMemo(() => {
    if (!ready) return null;
    const engine = buildWorldEngine(embeddedData, preset);
    const climate = skyClimate(engine, preset.lat, preset.lon, {
      elevationM: preset.elevationM,
      bins: 24,
      samplesPerDay: 12,
    });
    return {
      sandbox: planetClimateSandboxUrl(preset, climate),
      model: exoPlaSimSettings(preset, climate),
      pack: seasonsAndStarsPack(preset, engine),
    };
  }, [ready, preset]);

  return (
    <div className="world-kit">
      <div className="chips" role="group" aria-label="World to export">
        {WORLD_DEMO_PRESETS.map((p) => (
          <button key={p.id} type="button" className="chip" aria-pressed={p.id === preset.id} onClick={() => setWorldId(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      {!out ? (
        <p className="help">Computing the exports.</p>
      ) : (
        <>
          <h3>Planet Climate Sandbox</h3>
          <p>The link carries the star, the light, the length of a day, and the tilt.</p>
          <p className="help">{out.sandbox.caveats.join(" ")}</p>
          <div className="btn-row">
            <a href={out.sandbox.url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
              Open in Planet Climate Sandbox
            </a>
          </div>

          <h3>web-exoplasim</h3>
          <p>This climate model takes its settings by hand. Copy them from the table.</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Setting</th>
                  <th scope="col">Value</th>
                  <th scope="col">Range it accepts</th>
                </tr>
              </thead>
              <tbody>
                {out.model.rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {row.label} <code>{row.key}</code>
                    </th>
                    <td>
                      {row.formattedValue}
                      {row.inRange ? null : " (out of range)"}
                    </td>
                    <td>{row.range}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {out.model.warnings.length ? <p className="note">{out.model.warnings.join(" ")}</p> : null}
          <div className="btn-row">
            <CopyButton text={out.model.copyText} label="Copy settings" />
            <a href={out.model.appUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
              Open web-exoplasim
            </a>
          </div>

          <h3>Foundry VTT calendar</h3>
          <p>
            A calendar for the Seasons &amp; Stars module, with {out.pack.summary.wholeYearDays} days in{" "}
            {out.pack.calendar.months.length} months, {out.pack.calendar.seasons.length} seasons, and a{" "}
            {out.pack.calendar.time.hoursInDay}-hour clock.{" "}
            {out.pack.summary.moonCycles.length
              ? `Its moons repeat their phases: ${out.pack.summary.moonCycles
                  .map((m) => `${m.name} every ${m.cycleCalendarDays} days`)
                  .join(", ")}.`
              : "This world has no moon."}
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => save(out.pack.filename, out.pack.json, "application/json")}
            >
              Download calendar
            </button>
            <CopyButton text={out.pack.json} label="Copy calendar" />
          </div>
          <details>
            <summary>Read the calendar file</summary>
            <CodeBlock label={out.pack.filename} lang="json" code={out.pack.json} />
          </details>
        </>
      )}
    </div>
  );
}

/** The two interactive parts of the game integration guide. */
export default function WorldKit({ part }: { part: "adapter" | "exports" }) {
  if (part === "exports") return <Exports />;
  return (
    <div className="btn-row world-kit--adapter">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => save("caelus-sky.mjs", DROP_IN_BRIDGE_MODULE, "text/javascript")}
      >
        Download caelus-sky.mjs
      </button>
    </div>
  );
}
