"use client";

import { useMemo } from "react";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import type { EclipseSearch } from "caelus-widgets/eclipses";
import { Eclipses } from "caelus-widgets/eclipses-widget";
import initial from "../../../lib/instrument-defaults/eclipses.json";
import { renderCode } from "../toolCode";

export default function EclipsesIsland() {
  const engine = useMemo(() => new Engine(embeddedData), []);
  return <Eclipses engine={engine} initial={initial as unknown as EclipseSearch} renderCode={renderCode} />;
}
