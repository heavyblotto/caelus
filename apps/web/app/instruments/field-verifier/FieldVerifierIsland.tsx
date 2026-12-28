"use client";

import { useMemo } from "react";
import { Engine } from "caelus";
import { embeddedData } from "caelus/data-embedded";
import type { FieldVerifierResult } from "caelus-widgets/field-verifier";
import { FieldVerifier } from "caelus-widgets/field-verifier-widget";
import initial from "../../../lib/instrument-defaults/field-verifier.json";
import { renderCode } from "../toolCode";

export default function FieldVerifierIsland() {
  const engine = useMemo(() => new Engine(embeddedData), []);
  return <FieldVerifier engine={engine} initial={initial as unknown as FieldVerifierResult} renderCode={renderCode} />;
}
