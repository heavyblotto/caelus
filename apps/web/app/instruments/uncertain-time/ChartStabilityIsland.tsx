"use client";

import { useMemo } from "react";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import type { StabilityScan } from "caelus-widgets/chart-stability";
import { ChartStability } from "caelus-widgets/chart-stability-widget";
import initial from "../../../lib/instrument-defaults/uncertain-time.json";
import { WHEEL_THEME } from "../../../lib/wheelTheme";
import { renderCode } from "../toolCode";

export default function ChartStabilityIsland() {
  const engine = useMemo(() => new Engine(embeddedData), []);
  return (
    <ChartStability
      engine={engine} initial={initial as unknown as StabilityScan}
      wheelTheme={WHEEL_THEME} renderCode={renderCode}
    />
  );
}
