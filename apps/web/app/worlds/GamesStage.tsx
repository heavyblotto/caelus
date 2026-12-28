"use client";

import { WORLD_NAMES } from "../../lib/world-names";
import WorldStage from "./WorldStage";
import { gamesWorld, useWorld, type WorldState } from "./world-store";

const SPEEDS: Array<{ label: string; value: WorldState["speed"] }> = [
  { label: "Slow", value: 1 },
  { label: "Fast", value: 10 },
  { label: "A year", value: "year" },
];

/** The picture that opens Games: a live world with every control a viewer needs in one row. */
export default function GamesStage() {
  const speed = useWorld(gamesWorld, (s) => s.speed);
  const worldId = useWorld(gamesWorld, (s) => s.worldId);
  const world = WORLD_NAMES.find((w) => w.id === worldId) ?? WORLD_NAMES[0];

  return (
    <WorldStage
      store={gamesWorld}
      sizes="(max-width: 639px) 560px, (max-width: 1023px) 970px, 1200px"
      controls={
        <>
          <div className="seg" role="group" aria-label="Speed">
            {SPEEDS.map((o) => (
              <button
                key={o.label}
                type="button"
                className={speed === o.value ? "is-active" : undefined}
                aria-pressed={speed === o.value}
                onClick={() => gamesWorld.set({ speed: o.value, playing: true })}
              >
                {o.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void gamesWorld.driver().then((d) => d.jumpToEclipse(), () => {})}
          >
            Jump to eclipse
          </button>
        </>
      }
    >
      <p className="caption">
        {world.highlight} The plants are grown by{" "}
        <a href="https://github.com/AdamJSturrock/AstrobotanyJS" target="_blank" rel="noreferrer">
          AstrobotanyJS
        </a>
        , made by Adam Sturrock and used under the MIT license.
      </p>
    </WorldStage>
  );
}
