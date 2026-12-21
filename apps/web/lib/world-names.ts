/**
 * The four demo worlds' names, as plain text with no imports.
 *
 * lib/astrobotany-worlds.ts is the source: it holds the same words beside the
 * orbits and the sky adapter, which bring the engine with them. The home page
 * draws its world tile before any of that has loaded, so the tile's shell reads
 * the names from here. world-names.test.ts fails when the two differ; change
 * both together.
 */
export interface WorldName {
  id: string;
  label: string;
  shortLabel: string;
  highlight: string;
}

export const WORLD_NAMES: readonly WorldName[] = [
  {
    id: "red-dwarf-eclipse",
    label: "Red dwarf jungle · Fast-moon eclipse",
    shortLabel: "Red dwarf eclipse",
    highlight: "Grazing eclipse + auto bioluminescence",
  },
  {
    id: "ice-moon-binary",
    label: "Ice moon · Circumbinary twin suns",
    shortLabel: "Twin-sun ice moon",
    highlight: "3-level DAG + dual lights + frost glint",
  },
  {
    id: "blue-star-seasons",
    label: "Blue star meadow · 65 deg obliquity",
    shortLabel: "65 deg seasons",
    highlight: "Photoperiod drives setSeason(0..4)",
  },
  {
    id: "copper-terminator",
    label: "Copper desert · Tidally locked libration",
    shortLabel: "Tidal terminator",
    highlight: "Typed-null horizonRegime + libration",
  },
];
