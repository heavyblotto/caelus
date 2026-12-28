import type { ReactNode } from "react";
import { Figure } from "../Caption";

/**
 * What the listing above it returns: a wheel, a table, or a timeline, with a
 * caption. Drawn on the server, with no script. `center` is for a square chart.
 */
export function DocFigure({
  caption, children, center = false,
}: {
  caption: ReactNode;
  children: ReactNode;
  center?: boolean;
}) {
  return (
    <Figure caption={caption} className={center ? "doc-figure doc-figure--center" : "doc-figure"}>
      <div className="doc-figure__body">{children}</div>
    </Figure>
  );
}
