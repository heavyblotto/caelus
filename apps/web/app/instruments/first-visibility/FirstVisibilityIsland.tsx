"use client";

import { useMemo } from "react";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import type { VisibilitySearch } from "caelus-widgets/first-visibility";
import { FirstVisibility } from "caelus-widgets/first-visibility-widget";
import initial from "../../../lib/instrument-defaults/first-visibility.json";
import { renderCode } from "../toolCode";

export default function FirstVisibilityIsland() {
  const engine = useMemo(() => new Engine(embeddedData), []);
  return <FirstVisibility engine={engine} initial={initial as unknown as VisibilitySearch} renderCode={renderCode} />;
}
