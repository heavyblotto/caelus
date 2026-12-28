"use client";

import { useMemo, useState } from "react";
import { type Chart, type Engine } from "caelus";
import { PLAYGROUND_PRESETS, type PlaygroundPreset } from "./presets";
import { jdFromIso } from "./util";

const SHOWN = 6;

/** A chart as a small drawing: the horizon, the aspects, and a dot for each body. */
function ChartThumb({ chart }: { chart: Chart }) {
  const at = (lon: number, r: number) => {
    const a = ((lon - chart.angles.asc + 180) * Math.PI) / 180;
    return [(28 + r * Math.cos(a)).toFixed(1), (28 - r * Math.sin(a)).toFixed(1)];
  };
  const bodies = Object.entries(chart.bodies).filter(([b]) => b !== "mean_node");
  let web = "";
  for (const a of chart.aspects) {
    const [pa, pb] = [chart.bodies[a.a], chart.bodies[a.b]];
    if (pa && pb && a.aspect !== "conjunction") web += `M${at(pa.lon, 19).join(" ")}L${at(pb.lon, 19).join(" ")}`;
  }
  return (
    <svg className="chart-thumb" width={56} height={56} viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="27" className="chart-thumb__ring" />
      <circle cx="28" cy="28" r="19" className="chart-thumb__ring" />
      <path d={web} className="chart-thumb__web" />
      <path d="M1 28H9M47 28H55" className="chart-thumb__axis" />
      {bodies.map(([b, p]) => {
        const [x, y] = at(p!.lon, 23);
        return <circle key={b} cx={x} cy={y} r="2" className="chart-thumb__body" />;
      })}
    </svg>
  );
}

export default function Examples({
  engine,
  active,
  onSelect,
}: {
  engine: Engine;
  active: string | null;
  onSelect: (p: PlaygroundPreset) => void;
}) {
  const [all, setAll] = useState(false);
  const charts = useMemo(
    () =>
      PLAYGROUND_PRESETS.map((p) => ({
        preset: p,
        chart: engine.chartAt(jdFromIso(p.iso), Number(p.lat), Number(p.lon), { houseSystem: p.sys, zodiac: p.zodiac }),
      })),
    // The drawings never change, so an engine rebuilt with more data does not redraw them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const rest = charts.length - SHOWN;
  return (
    <div className="chart-examples">
      <h2 className="tool__title">Example charts</h2>
      <ul>
        {(all ? charts : charts.slice(0, SHOWN)).map(({ preset, chart }) => (
          <li key={preset.id}>
            <button type="button" aria-pressed={active === preset.id} onClick={() => onSelect(preset)}>
              <ChartThumb chart={chart} />
              <span>
                <strong>{preset.label}</strong>
                <span>{preset.summary}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {all ? null : (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAll(true)}>
          Show {rest} more examples
        </button>
      )}
    </div>
  );
}
