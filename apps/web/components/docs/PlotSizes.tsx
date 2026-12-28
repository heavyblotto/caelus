import type { ReactNode } from "react";

/** A plot drawn at two sizes, so its text stays readable: one for a phone, one for a wider page. */
export default function PlotSizes({ draw }: { draw: (width: number, height: number) => ReactNode }) {
  return (
    <>
      <div className="plot-wide">{draw(600, 300)}</div>
      <div className="plot-narrow">{draw(320, 260)}</div>
    </>
  );
}
