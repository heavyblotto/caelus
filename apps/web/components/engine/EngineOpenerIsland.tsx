"use client";

import Workspace from "../workspace/Workspace";

/**
 * The chart tool on Ephemeris Engine. Imported directly, not through
 * next/dynamic, so the page arrives with its first chart drawn.
 */
export default function EngineOpenerIsland() {
  return <Workspace />;
}
