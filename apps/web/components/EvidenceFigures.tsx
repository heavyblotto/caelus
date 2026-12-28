import type { ReactNode } from "react";
import accuracy from "caelus/accuracy.json";
import { caelusDeltaT, espenakMeeus2006 } from "../lib/delta-t-history";
import { labRows } from "../lib/lab-results";
import { SOURCE_KINDS, SOURCE_SPANS } from "../lib/source-spans";

/**
 * Figures on the evidence pages, drawn on the server from data files. Labels
 * are HTML, so they keep their size at every width; only marks and lines scale.
 */

type Mark = {
  value: number;
  /** "caelus" is a filled indigo square, "other" an open ink one. */
  tone: "caelus" | "other";
  /** Interval drawn through the mark. */
  range?: [number, number];
};

export type PlotRow = { label: ReactNode; marks: Mark[]; text: string };

type DotPlotProps = {
  /** What the drawing shows, for a reader who cannot see it. The table on the page holds the values. */
  label: string;
  groups: Array<{ title?: string; rows: PlotRow[] }>;
  /** Position of a value along the track, 0 to 1. */
  scale: (value: number) => number;
  ticks: Array<{ value: number; text: string }>;
  /** A line across the plot, such as 60 arcseconds. */
  rule?: { value: number; text: string };
  /** Join the marks of a row with a line. */
  join?: boolean;
  keys: Array<{ tone: "caelus" | "other"; text: string }>;
};

const left = (x: number) => ({ left: `${(x * 100).toFixed(3)}%` });
const span = (a: number, b: number) => ({
  left: `${(Math.min(a, b) * 100).toFixed(3)}%`,
  width: `${(Math.abs(b - a) * 100).toFixed(3)}%`,
});

export function DotPlot({ label, groups, scale, ticks, rule, join, keys }: DotPlotProps) {
  return (
    <div className="ev-plot">
      <ul className="key">
        {keys.map((k) => (
          <li key={k.text}>
            <span className={`ev-mark ev-mark--${k.tone}`} aria-hidden="true" />
            {k.text}
          </li>
        ))}
      </ul>
      <div className="ev-plot__rows" role="img" aria-label={label}>
        {groups.map((g, i) => (
          <div key={g.title ?? i} className="ev-plot__group">
            {g.title ? <div className="ev-plot__title">{g.title}</div> : null}
            {g.rows.map((row, j) => {
              const xs = row.marks.map((m) => scale(m.value));
              return (
                <div key={j} className="ev-row">
                  <span className="ev-row__label">{row.label}</span>
                  <span className="ev-track">
                    {ticks.map((t) => (
                      <span key={t.value} className="ev-track__grid" style={left(scale(t.value))} />
                    ))}
                    {rule ? <span className="ev-track__rule" style={left(scale(rule.value))} /> : null}
                    {join && xs.length > 1 ? (
                      <span className="ev-track__join" style={span(Math.min(...xs), Math.max(...xs))} />
                    ) : null}
                    {row.marks.map((m, k) =>
                      m.range ? (
                        <span key={`r${k}`} className="ev-track__join" style={span(scale(m.range[0]), scale(m.range[1]))} />
                      ) : null,
                    )}
                    {row.marks.map((m, k) => (
                      <span key={k} className={`ev-mark ev-mark--${m.tone}`} style={left(scale(m.value))} />
                    ))}
                  </span>
                  <span className="ev-row__text">{row.text}</span>
                </div>
              );
            })}
          </div>
        ))}
        <div className="ev-row ev-row--axis">
          <span className="ev-track">
            {ticks.map((t) => (
              <span key={t.value} className="ev-tick" style={left(scale(t.value))}>
                {t.text}
              </span>
            ))}
            {rule ? (
              <span className="ev-tick ev-tick--rule" style={left(scale(rule.value))}>
                {rule.text}
              </span>
            ) : null}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---- Accuracy ---- */

const ACCURACY_BODIES = [
  "Sun",
  "Moon (precise tier)",
  "Moon (embedded series)",
  "Mercury",
  "Venus",
  "Mars",
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
  "Pluto",
  "Chiron",
];

/** accuracy.json names in reader's words. */
export const bodyName = (name: string) =>
  name.replace("(precise tier)", "(1920–2080)").replace("(embedded series)", "(embedded)");

export function AccuracyFigure() {
  const rows = ACCURACY_BODIES.map((name): PlotRow => {
    const row = accuracy.bodies.find((b) => b.name === name);
    if (!row) throw new Error(`accuracy.json has no row "${name}"`);
    return {
      label: bodyName(name),
      marks: [
        { value: Number(row.rms), tone: "other" },
        { value: Number(row.max), tone: "caelus" },
      ],
      text: `${row.max}″`,
    };
  });
  // 0.1 to 100 arcseconds, three decades.
  const scale = (v: number) => (Math.log10(v) + 1) / 3;
  return (
    <DotPlot
      label={`Maximum and RMS position error for ${rows.length} bodies on a logarithmic scale. Every body stays below 10 arcseconds, with 60 arcseconds marked for reference.`}
      groups={[{ rows }]}
      scale={scale}
      ticks={[0.1, 1, 10].map((value) => ({ value, text: `${value}″` }))}
      rule={{ value: 60, text: "60″" }}
      join
      keys={[
        { tone: "caelus", text: "Maximum error" },
        { tone: "other", text: "RMS error" },
      ]}
    />
  );
}

/* ---- Lab: percentages from 0 to 100 ---- */

const PERCENT_TICKS = [0, 25, 50, 75, 100].map((value) => ({ value, text: `${value}%` }));
const pct = (v: number) => v.toFixed(1);

export function LabFigure() {
  const rows = labRows().sort((a, b) => b.caelus - b.other - (a.caelus - a.other));
  const plot = (r: (typeof rows)[number]): PlotRow => ({
    label: r.measure,
    marks: [
      { value: r.other, tone: "other" },
      { value: r.caelus, tone: "caelus" },
    ],
    text: `${pct(r.caelus)} vs ${pct(r.other)}`,
  });
  const ahead = rows.filter((r) => r.caelus > r.other);
  const behind = rows.filter((r) => r.caelus <= r.other).reverse();
  return (
    <DotPlot
      label={`Caelus compared against a simpler baseline across ${rows.length} measurements. Caelus scored higher on ${ahead.length} and lower on ${behind.length}.`}
      groups={[
        { title: "Simpler method scored higher", rows: behind.map(plot) },
        { title: "Caelus scored higher", rows: ahead.map(plot) },
      ]}
      scale={(v) => v / 100}
      ticks={PERCENT_TICKS}
      join
      keys={[
        { tone: "caelus", text: "Caelus" },
        { tone: "other", text: "Simpler method" },
      ]}
    />
  );
}

/** The arms of one experiment, 0 to 100 percent, with an interval where the record has one. */
export function ArmsFigure({
  label,
  rows,
  join,
  keys = [
    { tone: "caelus", text: "With Caelus" },
    { tone: "other", text: "Without Caelus" },
  ],
}: {
  label: string;
  rows: Array<{ label: string; caelus?: number; other?: number; range?: [number, number] }>;
  join?: boolean;
  keys?: DotPlotProps["keys"];
}) {
  return (
    <DotPlot
      label={label}
      groups={[
        {
          rows: rows.map((r) => {
            const marks: Mark[] = [];
            if (r.other !== undefined) marks.push({ value: r.other, tone: "other", range: r.range });
            if (r.caelus !== undefined) marks.push({ value: r.caelus, tone: "caelus", range: r.range });
            return {
              label: r.label,
              marks,
              text:
                r.caelus !== undefined && r.other !== undefined
                  ? `${pct(r.caelus)} vs ${pct(r.other)}`
                  : `${pct((r.caelus ?? r.other) as number)}%`,
            };
          }),
        },
      ]}
      scale={(v) => Math.min(1, Math.max(0, v / 100))}
      ticks={PERCENT_TICKS}
      join={join}
      keys={keys}
    />
  );
}

/* ---- Sources ---- */

const FROM = -3003;
const TO = 3003;
const year = (y: number) => (y - FROM) / (TO - FROM);
const YEAR_TICKS = [
  { value: -3000, text: "3000 BCE" },
  { value: -1500, text: "1500 BCE" },
  { value: 0, text: "1 BCE" },
  { value: 1500, text: "1500" },
  { value: 3000, text: "3000" },
];

export function SourceSpansFigure() {
  return (
    <div className="ev-plot">
      <ul className="key">
        {(Object.keys(SOURCE_KINDS) as Array<keyof typeof SOURCE_KINDS>).map((k) => (
          <li key={k}>
            <span className={`ev-swatch ev-bar--${k}`} aria-hidden="true" />
            {SOURCE_KINDS[k]}
          </li>
        ))}
      </ul>
      <div
        className="ev-plot__rows"
        role="img"
        aria-label="Year ranges covered by each body's data source, showing full disk data above and embedded browser data below. The Sun, Moon, and planets span about 3000 BCE to AD 3000 in the full data and start at AD 1000 in the embedded data. Chiron and the asteroids span 1600 to 2484, and the Uranian points span 1800 to 2149."
      >
        <div className="ev-plot__group">
          {SOURCE_SPANS.map((row) => (
            <div key={row.label} className="ev-row ev-row--span">
              <span className="ev-row__label">{row.label}</span>
              <span className="ev-track">
                {YEAR_TICKS.map((t) => (
                  <span key={t.value} className="ev-track__grid" style={left(year(t.value))} />
                ))}
                <span className={`ev-bar ev-bar--${row.full.kind}`} style={span(year(row.full.from), year(row.full.to))} />
                {row.embedded ? (
                  <span
                    className={`ev-bar ev-bar--embedded ev-bar--${row.embedded.kind}`}
                    style={span(year(row.embedded.from), year(row.embedded.to))}
                  />
                ) : null}
              </span>
            </div>
          ))}
        </div>
        <div className="ev-row ev-row--span ev-row--axis">
          <span className="ev-track">
            {YEAR_TICKS.map((t) => (
              <span key={t.value} className="ev-tick" style={left(year(t.value))}>
                {t.text}
              </span>
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---- Delta T ---- */

const DT = { x0: 1990, x1: 2080, y0: 50, y1: 170 };
const MEASURED = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025];

export function DeltaTFigure() {
  const x = (y: number) => (y - DT.x0) / (DT.x1 - DT.x0);
  const y = (s: number) => 1 - (s - DT.y0) / (DT.y1 - DT.y0);
  const years = Array.from({ length: DT.x1 - DT.x0 + 1 }, (_, i) => DT.x0 + i);
  const path = (f: (year: number) => number) =>
    years.map((t) => `${(x(t) * 1000).toFixed(1)},${(y(f(t)) * 1000).toFixed(1)}`).join(" ");
  const oldEnd = espenakMeeus2006(DT.x1);
  const newEnd = caelusDeltaT(DT.x1);
  const top = (v: number) => `${(v * 100).toFixed(2)}%`;
  return (
    <div className="ev-plot">
      <ul className="key">
        <li>
          <span className="ev-line ev-line--new" aria-hidden="true" />
          Caelus (current)
        </li>
        <li>
          <span className="ev-line ev-line--old" aria-hidden="true" />
          2006 polynomials
        </li>
        <li>
          <span className="ev-mark ev-mark--caelus" aria-hidden="true" />
          Measured (IERS)
        </li>
      </ul>
      <div
        className="ev-graph"
        role="img"
        aria-label={`Delta T in seconds from ${DT.x0} to ${DT.x1}. Both curves match until about 2005; by ${DT.x1}, the 2006 polynomials reach ${oldEnd.toFixed(0)} seconds while Caelus reaches ${newEnd.toFixed(0)} seconds.`}
      >
        <div className="ev-graph__plot">
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
            {[60, 80, 100, 120, 140, 160].map((s) => (
              <line key={s} x1={0} x2={1000} y1={y(s) * 1000} y2={y(s) * 1000} className="ev-graph__grid" />
            ))}
            <polyline points={path(espenakMeeus2006)} className="ev-graph__old" />
            <polyline points={path(caelusDeltaT)} className="ev-graph__new" />
          </svg>
          {MEASURED.map((t) => (
            <span key={t} className="ev-mark ev-mark--caelus" style={{ ...left(x(t)), top: top(y(caelusDeltaT(t))) }} />
          ))}
          <span className="ev-graph__end" style={{ top: top(y(oldEnd)) }}>
            {oldEnd.toFixed(0)} s
          </span>
          <span className="ev-graph__end" style={{ top: top(y(newEnd)) }}>
            {newEnd.toFixed(0)} s
          </span>
          {[60, 80, 100, 120, 140, 160].map((s) => (
            <span key={s} className="ev-graph__y" style={{ top: top(y(s)) }}>
              {s === 160 ? "160 s" : s}
            </span>
          ))}
          {[1990, 2010, 2030, 2050, 2070].map((t) => (
            <span key={t} className="ev-graph__x" style={left(x(t))}>
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
