"use client";

import { useId, useMemo, useState } from "react";
import type { Engine } from "caelus";
import { deriveRetro } from "caelus-widgets/retrograde-scrub";
import { RetrogradeScrub } from "caelus-widgets/retrograde-scrub-widget";
import { WHEEL_THEME_PLOT } from "../../../lib/wheelTheme";
import { bodyName, type PlaygroundChartParams } from "../util";

const RETRO_BODIES = [
  "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune",
] as const;

export default function RetrogradeSlot({
  engine, params,
}: { engine: Engine; params: PlaygroundChartParams }) {
  const [body, setBody] = useState<string>("mercury");
  const id = useId();
  const scene = useMemo(() => {
    try {
      return deriveRetro(engine, { ...params, body });
    } catch {
      return null;
    }
  }, [engine, params, body]);

  return (
    <div className="lens lens--stack">
      <div className="field chart-short">
        <label htmlFor={id}>Planet</label>
        <select id={id} value={body} onChange={(e) => setBody(e.target.value)}>
          {RETRO_BODIES.map((b) => (
            <option key={b} value={b}>{bodyName(b)}</option>
          ))}
        </select>
      </div>
      {scene ? (
        <RetrogradeScrub key={`${body}-${scene.jdUt}`} scene={scene} size={880} theme={WHEEL_THEME_PLOT} />
      ) : (
        <p>{bodyName(body)} does not form a retrograde loop near this date.</p>
      )}
    </div>
  );
}
