/**
 * The four demo worlds' names, as plain text with no imports.
 *
 * lib/astrobotany-worlds.ts is the source: it holds the same words beside the
 * orbits and the sky adapter, which bring the engine with them. Home and
 * Games draw their first picture before any of that has loaded, so the stage
 * reads the names from here. world-names.test.ts fails when the two differ; change
 * both together.
 */
export interface WorldName {
  id: string;
  label: string;
  /** The chip. */
  shortLabel: string;
  /** One sentence for the caption under the scene. */
  highlight: string;
}

export const WORLD_NAMES: readonly WorldName[] = [
  {
    id: "blue-star-seasons",
    label: "Blue star meadow",
    shortLabel: "Blue star",
    highlight:
      "A world tilted 65 degrees under a hot blue star during midsummer, when the sun never sets.",
  },
  {
    id: "red-dwarf-eclipse",
    label: "Red dwarf jungle",
    shortLabel: "Red dwarf",
    highlight:
      "A jungle planet orbiting a dim red star, where a nearby moon completely eclipses the sun for minutes at a time.",
  },
  {
    id: "ice-moon-binary",
    label: "Twin-sun ice moon",
    shortLabel: "Twin suns",
    highlight:
      "A frozen moon orbiting a gas giant, lit by a pair of gold and amber suns.",
  },
  {
    id: "copper-terminator",
    label: "Copper desert",
    shortLabel: "Tidal lock",
    highlight:
      "A tidally locked desert world that always faces its star, keeping the sun hanging low on the horizon.",
  },
];
