import type { WheelTheme } from "caelus-wheel";

/**
 * The caelus-wheel renderers ship a fixed dark palette for standalone embeds.
 * On the site we feed them the design tokens as CSS-variable strings, so every
 * SVG colour comes from `apps/web/app/globals.css` (apps/web/DESIGN.md).
 */
export const WHEEL_PLANET_COLORS: Record<string, string> = {
  sun: "var(--wheel-planet-sun)",
  moon: "var(--wheel-planet-moon)",
  mercury: "var(--wheel-planet-mercury)",
  venus: "var(--wheel-planet-venus)",
  mars: "var(--wheel-planet-mars)",
  jupiter: "var(--wheel-planet-jupiter)",
  saturn: "var(--wheel-planet-saturn)",
  uranus: "var(--wheel-planet-uranus)",
  neptune: "var(--wheel-planet-neptune)",
  pluto: "var(--wheel-planet-pluto)",
  chiron: "var(--wheel-planet-chiron)",
  true_node: "var(--wheel-planet-true-node)",
};

export const WHEEL_THEME: Partial<WheelTheme> = {
  background: "transparent",
  ring: "var(--wheel-ring)",
  ringMinor: "var(--wheel-ring-minor, var(--wheel-ring))",
  axis: "var(--accent)",
  signText: "var(--wheel-sign)",
  planetText: "var(--text)",
  planetColors: WHEEL_PLANET_COLORS,
  labelText: "var(--wheel-label)",
  houseText: "var(--wheel-house)",
  aspectColors: {
    conjunction: "var(--wheel-aspect-conj, var(--wheel-conj))",
    sextile: "var(--wheel-aspect-sextile, #4fb09a)",
    square: "var(--wheel-aspect-square, #c0564f)",
    trine: "var(--wheel-aspect-trine, #4f8fc0)",
    opposition: "var(--wheel-aspect-opposition, #c0564f)",
  },
  horizon: "var(--wheel-horizon, var(--dim))",
  ecliptic: "var(--wheel-ecliptic, var(--warm))",
  meridian: "var(--wheel-meridian, var(--accent))",
  fontFamily: "var(--sans, system-ui, sans-serif)",
  // The minor member of each pair is dashed: sextile beside trine, opposition
  // beside square.
  aspectDashes: { conjunction: "", sextile: "4 3", square: "", trine: "", opposition: "4 3" },
  // A sheet-coloured halo keeps cusp lines from cutting through planet labels.
  halo: "var(--panel)",
};

/** The same theme for a wheel drawn at phone width: the small labels go up so
 *  they stay near 11 to 12px on screen. */
export const WHEEL_THEME_PHONE: Partial<WheelTheme> = { ...WHEEL_THEME, labelScale: 1.4 };

/**
 * Per-body line inks for AstroMap and EphemerisGraph, where lines must be told
 * apart: five inks in a fixed order, Sun to Mars and again Jupiter to Pluto
 * (apps/web/DESIGN.md). Each line is also labelled; colour is never the only
 * key.
 */
export const WHEEL_LINE_COLORS: Record<string, string> = {
  sun: "var(--line-ink-1)",
  moon: "var(--line-ink-2)",
  mercury: "var(--line-ink-3)",
  venus: "var(--line-ink-4)",
  mars: "var(--line-ink-5)",
  jupiter: "var(--line-ink-1)",
  saturn: "var(--line-ink-2)",
  uranus: "var(--line-ink-3)",
  neptune: "var(--line-ink-4)",
  pluto: "var(--line-ink-5)",
  chiron: "var(--line-ink-5)",
  true_node: "var(--line-ink-5)",
};

/**
 * Workbench-aware tokens for PlateConsole on the live site (high-contrast
 * dark/light parity instead of cream-paper ink defaults).
 */
export const WORKBENCH_CONSOLE_TOKENS = {
  rule: "var(--line2)",
  mutedInk: "var(--dim)",
  ink: "var(--text)",
  accent: "var(--warm)",
} as const;

/** The second five bodies reuse the five line inks, dashed. Extra bodies are dotted. */
export const WHEEL_LINE_DASHES: Record<string, string> = {
  jupiter: "6 4",
  saturn: "6 4",
  uranus: "6 4",
  neptune: "6 4",
  pluto: "6 4",
  chiron: "1 3",
  true_node: "1 3",
};

/** On the astro-map the dashes are taken (rising against setting), so the
 *  second five bodies are told from the first five by weight: 2px for Sun to
 *  Mars, 1px for Jupiter to Pluto and the extra bodies. */
export const WHEEL_LINE_WEIGHTS: Record<string, number> = {
  sun: 2, moon: 2, mercury: 2, venus: 2, mars: 2,
  jupiter: 1, saturn: 1, uranus: 1, neptune: 1, pluto: 1,
  chiron: 1, true_node: 1,
};

/** Two-letter marks that label each line at its end. */
export const WHEEL_LINE_MARKS: Record<string, string> = {
  sun: "Su", moon: "Mo", mercury: "Me", venus: "Ve", mars: "Ma",
  jupiter: "Ju", saturn: "Sa", uranus: "Ur", neptune: "Ne", pluto: "Pl",
  chiron: "Ch", true_node: "No",
};
