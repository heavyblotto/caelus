"use client";

import { type Chart } from "caelus";
import { MultiWheel, type WheelRing } from "caelus-wheel";
import { Measured } from "caelus-widgets/measured";
import { wheelThemeAt } from "../lib/wheelTheme";

export interface SynContact { aBody: string; bBody: string; aspect: string; orb: number }

/** Two or three charts around one zodiac, with the aspects between the inner and the outer one. */
export default function BiWheel({
  inner, outer, mid, contacts, size = 360, innerLabel = "A", outerLabel = "B", midLabel = "mid",
}: {
  inner: Chart;
  outer: Chart;
  mid?: Chart;
  contacts: SynContact[];
  size?: number;
  innerLabel?: string;
  outerLabel?: string;
  midLabel?: string;
}) {
  const rings: WheelRing[] = [
    { chart: inner, label: innerLabel, color: "var(--text)" },
    ...(mid ? [{ chart: mid, label: midLabel, color: "var(--ok)" }] : []),
    { chart: outer, label: outerLabel, color: "var(--accent)" },
  ];
  return (
    <Measured max={size}>
      {(width) => (
        <MultiWheel
          rings={rings}
          size={width}
          theme={wheelThemeAt(width, "multi")}
          labels="active"
          contacts={contacts.map((c) => ({
            a: { ring: 0, body: c.aBody }, b: { ring: rings.length - 1, body: c.bBody }, aspect: c.aspect, orb: c.orb,
          }))}
        />
      )}
    </Measured>
  );
}
