/**
 * The graduated scale: printed ticks (minor and major) with an index at the
 * present value. One grammar for every range control and axis.
 *
 * - `GraduatedRange` is the control: an SVG tick row over a native
 *   `<input type="range">`, which keeps keyboard, touch, and screen-reader
 *   behaviour.
 * - `GraduatedAxis` is the same tick row under a fluid HTML timeline, where
 *   positions are fractions of the plot's width.
 * - `scaleTicks` gives the two tick paths for an axis drawn inside an SVG
 *   figure.
 *
 * The class names are the ones a host stylesheet may already style
 * (`.grad-range`, `.grad-range__minor`, `.grad-range__major`,
 * `.grad-range__index`). Every mark also carries its own presentation
 * attributes, so the scale reads with no stylesheet at all.
 */
import type {
  CSSProperties, InputHTMLAttributes, ReactElement, ReactNode, Ref,
} from "react";

/** Ink for the ticks, the index, and the labels, with standalone fallbacks. */
export const SCALE_INK = {
  tick: "var(--text, currentColor)",
  index: "var(--warm, #B23A22)",
  label: "var(--dim, #46505C)",
} as const;

const VIEW_W = 580;
const X0 = 10;
const SPAN = 560;
const n1 = (v: number): string => v.toFixed(1);

export interface GraduatedRangeProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Number of minor steps across the range (used when `minorStep` is not given). */
  divisions?: number;
  /** Every `major`-th minor step is a long tick. */
  major?: number;
  /** Minor step in the control's own units, counted from `min`. Overrides `divisions`. */
  minorStep?: number;
  /** Major step in the control's own units; a multiple of `minorStep`. */
  majorStep?: number;
  /** Text under the long ticks, first to last. */
  labels?: string[];
  /** Text under a long tick, from its value. Used when `labels` is not given. */
  formatLabel?: (value: number) => string;
  inputRef?: Ref<HTMLInputElement>;
}

/** Where the ticks of a range fall: fractions in [0, 1], and which are long. */
export function rangeTicks(
  min: number, max: number,
  opts: { divisions?: number; major?: number; minorStep?: number; majorStep?: number },
): Array<{ frac: number; value: number; major: boolean }> {
  const out: Array<{ frac: number; value: number; major: boolean }> = [];
  const span = max - min;
  if (!(span > 0)) return [{ frac: 0, value: min, major: true }];
  if (opts.minorStep && opts.minorStep > 0) {
    const every = Math.max(1, Math.round((opts.majorStep ?? opts.minorStep) / opts.minorStep));
    const count = Math.min(400, Math.floor(span / opts.minorStep + 1e-9));
    for (let i = 0; i <= count; i++) {
      const value = min + i * opts.minorStep;
      out.push({ frac: (value - min) / span, value, major: i % every === 0 });
    }
    return out;
  }
  const divisions = Math.max(1, Math.round(opts.divisions ?? 24));
  const every = Math.max(1, Math.round(opts.major ?? 6));
  for (let i = 0; i <= divisions; i++) {
    out.push({ frac: i / divisions, value: min + (i / divisions) * span, major: i % every === 0 });
  }
  return out;
}

export function GraduatedRange({
  divisions, major, minorStep, majorStep, labels, formatLabel,
  className, inputRef, style, ...input
}: GraduatedRangeProps): ReactElement {
  const min = Number(input.min ?? 0);
  const max = Number(input.max ?? 100);
  const value = Number(input.value ?? input.defaultValue ?? min);
  const frac = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const X = (f: number): number => X0 + f * SPAN;
  const ticks = rangeTicks(min, max, { divisions, major, minorStep, majorStep });
  let minor = "";
  let long = `M${X0} 6H${X0 + SPAN}`;
  for (const t of ticks) {
    const seg = `M${n1(X(t.frac))} 6v${t.major ? 16 : 8}`;
    if (t.major) long += seg;
    else minor += seg;
  }
  const majors = ticks.filter((t) => t.major);
  const texts = majors
    .map((t, i) => ({ x: X(t.frac), text: labels ? labels[i] : formatLabel?.(t.value) }))
    .filter((t): t is { x: number; text: string } => typeof t.text === "string" && t.text !== "");
  const ix = X(frac);
  return (
    <span
      className={`grad-range${className ? ` ${className}` : ""}`}
      style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: "1 1 12rem", ...style }}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${texts.length > 0 ? 48 : 34}`} aria-hidden="true"
        style={{ display: "block", width: "100%", height: "auto" }}
      >
        <path className="grad-range__minor" d={minor} stroke={SCALE_INK.tick} strokeWidth={1} fill="none" />
        <path className="grad-range__major" d={long} stroke={SCALE_INK.tick} strokeWidth={1} fill="none" />
        {texts.map((t, i) => (
          <text key={i} x={n1(t.x)} y={45} textAnchor="middle" fontSize={11} fill={SCALE_INK.label}>
            {t.text}
          </text>
        ))}
        <path className="grad-range__index" d={`M${n1(ix)} 24l-5 8h10z`} fill={SCALE_INK.index} />
      </svg>
      <input type="range" ref={inputRef} {...input} style={{ width: "100%" }} />
    </span>
  );
}

/** The two tick paths of a scale drawn inside an SVG figure. Ticks run from
 *  the baseline `at` by `long` or `short` units along the other axis (a
 *  negative length runs the other way). */
export function scaleTicks(
  marks: { major: number[]; minor?: number[] },
  opts: { at: number; long?: number; short?: number; vertical?: boolean },
): { major: string; minor: string } {
  const long = opts.long ?? 8;
  const short = opts.short ?? 4;
  const seg = (p: number, len: number): string =>
    opts.vertical ? `M${n1(opts.at)} ${n1(p)}h${len}` : `M${n1(p)} ${n1(opts.at)}v${len}`;
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.05;
  const minors = (marks.minor ?? []).filter((m) => !marks.major.some((M) => near(M, m)));
  return {
    major: marks.major.map((p) => seg(p, long)).join(""),
    minor: minors.map((p) => seg(p, short)).join(""),
  };
}

/** The tick paths of a figure's scale as SVG elements, in the scale's ink. */
export function ScaleTickMarks({ marks, at, long, short, vertical, index }: {
  marks: { major: number[]; minor?: number[] };
  at: number;
  long?: number;
  short?: number;
  vertical?: boolean;
  /** Position of the index along the scale, when the figure has a present value. */
  index?: number | null;
}): ReactElement {
  const d = scaleTicks(marks, { at, long, short, vertical });
  const len = long ?? 8;
  return (
    <g className="grad-scale" data-scale="graduated">
      {d.minor && <path className="grad-range__minor" d={d.minor} stroke={SCALE_INK.tick} strokeWidth={1} fill="none" />}
      <path className="grad-range__major" d={d.major} stroke={SCALE_INK.tick} strokeWidth={1} fill="none" />
      {index != null && !vertical && (
        <path
          className="grad-range__index"
          d={`M${n1(index)} ${n1(at + len + (len < 0 ? -1 : 1))}l-4 ${len < 0 ? -6 : 6}h8z`}
          fill={SCALE_INK.index}
        />
      )}
    </g>
  );
}

const AXIS_H = 12;

export interface GraduatedAxisProps {
  /** Long ticks, as fractions of the width in [0, 1]. */
  major: number[];
  /** Short ticks, as fractions of the width in [0, 1]. */
  minor?: number[];
  /** The present value, as a fraction of the width; draws the index. */
  index?: number | null;
  className?: string;
  style?: CSSProperties;
  /** The labels, positioned by the caller under the long ticks. */
  children?: ReactNode;
}

/** The graduated scale as a fluid axis under an HTML timeline. The ticks
 *  stretch with the plot and keep a 1px stroke; the labels are the caller's. */
export function GraduatedAxis({
  major, minor, index, className, style, children,
}: GraduatedAxisProps): ReactElement {
  const inside = (f: number): boolean => f >= -1e-6 && f <= 1 + 1e-6;
  const X = (f: number): string => n1(Math.min(1, Math.max(0, f)) * 1000);
  const majors = major.filter(inside);
  const minors = (minor ?? []).filter(inside)
    .filter((m) => !majors.some((M) => Math.abs(M - m) < 5e-4));
  const long = `M0 0.5H1000${majors.map((f) => `M${X(f)} 0v10`).join("")}`;
  const short = minors.map((f) => `M${X(f)} 0v5`).join("");
  return (
    <div
      className={`grad-axis${className ? ` ${className}` : ""}`}
      data-scale="graduated"
      style={{ position: "relative", ...style }}
    >
      <svg
        viewBox={`0 0 1000 ${AXIS_H}`} preserveAspectRatio="none" aria-hidden="true"
        style={{ display: "block", width: "100%", height: `${AXIS_H}px`, overflow: "visible" }}
      >
        {short && (
          <path
            className="grad-range__minor" d={short} vectorEffect="non-scaling-stroke"
            stroke={SCALE_INK.tick} strokeWidth={1} fill="none"
          />
        )}
        <path
          className="grad-range__major" d={long} vectorEffect="non-scaling-stroke"
          stroke={SCALE_INK.tick} strokeWidth={1} fill="none"
        />
      </svg>
      {index != null && inside(index) && (
        <svg
          viewBox="0 0 10 8" width={10} height={8} aria-hidden="true"
          style={{
            position: "absolute", top: `${AXIS_H - 1}px`,
            left: `${Number((Math.min(1, Math.max(0, index)) * 100).toFixed(3))}%`,
            marginLeft: "-5px", display: "block", pointerEvents: "none",
          }}
        >
          <path className="grad-range__index" d="M5 0l-5 8h10z" fill={SCALE_INK.index} />
        </svg>
      )}
      {children}
    </div>
  );
}
