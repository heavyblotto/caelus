/**
 * caelus-widgets - a figure drawn at the width it is given.
 *
 * An SVG scaled down by its host scales its text down with it. Drawing the
 * figure at its real width keeps the text at the size that was asked for.
 */
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

/** Draw `children(width)` at the holder's own width, up to `max`. The server
 *  render and the first browser render use `max`. */
export function Measured({ max, children, className }: {
  max: number; children: (width: number) => ReactNode; className?: string;
}): ReactElement {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(max);
  useEffect(() => {
    const el = holder.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = (): void => {
      const w = Math.floor(Math.min(max, el.clientWidth));
      if (w > 0) setWidth(w);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [max]);
  return <div ref={holder} className={className} style={{ minWidth: 0 }}>{children(width)}</div>;
}
