"use client";

import { useState } from "react";
import WorldStage from "../../app/worlds/WorldStage";
import { WorldStore, useWorld } from "../../app/worlds/world-store";
import { WORLD_NAMES } from "../../lib/world-names";

/**
 * The picture that opens the site: one live invented world, with the others a
 * click away. Games has the same stage with every control.
 */
export default function WorldsMiniIsland() {
  const [store] = useState(() => new WorldStore());
  const worldId = useWorld(store, (s) => s.worldId);
  const world = WORLD_NAMES.find((w) => w.id === worldId) ?? WORLD_NAMES[0];
  return (
    <WorldStage store={store} sizes="(max-width: 639px) 560px, (max-width: 1023px) 960px, 1040px">
      <p className="caption home-world__caption">
        {world.highlight} Caelus computes its sky with <code>sceneGeometry</code>, and{" "}
        <a href="https://github.com/AdamJSturrock/AstrobotanyJS" target="_blank" rel="noreferrer">
          AstrobotanyJS
        </a>{" "}
        by Adam Sturrock grows the plants.
      </p>
    </WorldStage>
  );
}
