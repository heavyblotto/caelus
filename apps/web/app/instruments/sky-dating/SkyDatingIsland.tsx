"use client";

import { useMemo } from "react";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import type { PackSource, SkySearch } from "caelus-widgets/sky-dating";
import { SkyDating } from "caelus-widgets/sky-dating-widget";
import initial from "../../../lib/instrument-defaults/sky-dating.json";
import { renderCode } from "../toolCode";

const PACKS: PackSource = {
  manifestUrl: "/data/packs/manifest.json",
  fetch: (url) => fetch(url),
};

export default function SkyDatingIsland() {
  const engine = useMemo(() => new Engine(embeddedData), []);
  return <SkyDating engine={engine} initial={initial as unknown as SkySearch} packs={PACKS} renderCode={renderCode} />;
}
