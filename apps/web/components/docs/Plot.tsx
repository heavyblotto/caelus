import type { ReactNode } from "react";

/** Positions are fractions of the drawing, 0 to 1, from the left and from the top. */
export type PlotTick = {
  at: number;
  text: string;
  /** Left out on a phone, where the labels would touch. */
  wide?: boolean;
};

export type PlotMark = {
  x: number;
  y: number;
  text?: ReactNode;
  /** Side of the point the text stands on. */
  side?: "above" | "below" | "left" | "right";
  /** Omit the dot, for a label that names a line or an area. */
  dot?: boolean;
  tone?: "accent" | "warm" | "ochre" | "ink";
  wide?: boolean;
};

type PlotProps = {
  /** What the drawing shows, for a reader who cannot see it. */
  label: string;
  /** Width over height, on a desktop and on a phone. */
  ratio?: string;
  x?: PlotTick[];
  y?: PlotTick[];
  marks?: PlotMark[];
  /** Lines and areas in a 1000 by 1000 square, stretched to the drawing. */
  children: ReactNode;
  /** Lines only, for a small panel. */
  bare?: boolean;
};

const pct = (v: number) => `${(v * 100).toFixed(2)}%`;

/**
 * A plot whose lines stretch with its width and whose text does not. Labels are
 * HTML set over the drawing, so they stay at 14px on a phone.
 */
export default function Plot({ label, ratio, x = [], y = [], marks = [], children, bare }: PlotProps) {
  const lines = (
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
      {children}
    </svg>
  );
  if (bare) {
    return (
      <div className="plot plot--bare" aria-hidden="true">
        {lines}
      </div>
    );
  }
  return (
    <div className="plot" role="img" aria-label={label} style={ratio ? { aspectRatio: ratio } : undefined}>
      <div className="plot__area">
        {lines}
        {marks.map((m, i) => (
          <span
            key={i}
            className={`plot__mark plot__mark--${m.side ?? "right"}${m.wide ? " plot__wide" : ""}`}
            data-tone={m.tone ?? "ink"}
            style={{ left: pct(m.x), top: pct(m.y) }}
          >
            {m.dot === false ? null : <i />}
            {m.text ? <b>{m.text}</b> : null}
          </span>
        ))}
      </div>
      {y.map((t) => (
        <span key={t.at} className={`plot__y${t.wide ? " plot__wide" : ""}`} style={{ "--at": t.at } as React.CSSProperties}>
          {t.text}
        </span>
      ))}
      {x.map((t) => (
        <span key={t.at} className={`plot__x${t.wide ? " plot__wide" : ""}`} style={{ "--at": t.at } as React.CSSProperties}>
          {t.text}
        </span>
      ))}
    </div>
  );
}

/** Points in plot fractions as an SVG path, broken where `gap` says so. */
export function path(points: Array<[number, number]>, gap?: (a: [number, number], b: [number, number]) => boolean): string {
  let d = "";
  points.forEach((p, i) => {
    const jump = i === 0 || gap?.(points[i - 1], p);
    d += `${jump ? "M" : "L"}${(p[0] * 1000).toFixed(1)} ${(p[1] * 1000).toFixed(1)}`;
  });
  return d;
}

/** Straight rules across the drawing: vertical at `xs`, horizontal at `ys`. */
export function Rules({ xs = [], ys = [] }: { xs?: number[]; ys?: number[] }) {
  const d =
    xs.map((v) => `M${(v * 1000).toFixed(1)} 0V1000`).join("") + ys.map((v) => `M0 ${(v * 1000).toFixed(1)}H1000`).join("");
  return <path className="plot__rule" d={d} />;
}
