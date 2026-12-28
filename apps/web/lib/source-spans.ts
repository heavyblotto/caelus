/**
 * Which source supplies each body, and over which years, for the figure on
 * Sources and licensing. Years are astronomical (−2998 is 2999 BCE).
 *
 * The spans are the engine's own, as engineCapabilities() reports them for the
 * full data on disk and for the embedded data. source-spans.test.ts compares
 * every row with that function, so the figure cannot drift from the packs.
 */
export type SourceKind = "horizons" | "series" | "elements";

export type SpanRow = {
  label: string;
  /** Engine body ids the row stands for; all of them share its spans. */
  bodies: string[];
  /** Full data, loaded from disk or on demand. */
  full: { kind: SourceKind; from: number; to: number };
  /** Embedded data for browsers and edge workers, when the body is in it. */
  embedded?: { kind: SourceKind; from: number; to: number };
};

export const SOURCE_KINDS: Record<SourceKind, string> = {
  horizons: "Fit to JPL Horizons",
  series: "Published series",
  elements: "Orbital elements",
};

const series = { kind: "series", from: 1000, to: 3000 } as const;
const jpl = (from: number, to: number) => ({ kind: "horizons", from, to }) as const;

export const SOURCE_SPANS: SpanRow[] = [
  { label: "Sun", bodies: ["sun"], full: jpl(-2998, 3000), embedded: series },
  { label: "Moon", bodies: ["moon"], full: jpl(-2998, 3000), embedded: series },
  { label: "Mercury", bodies: ["mercury"], full: jpl(-2998, 3000), embedded: series },
  { label: "Venus", bodies: ["venus"], full: jpl(-2998, 3000), embedded: series },
  { label: "Mars", bodies: ["mars"], full: jpl(-2998, 3000), embedded: series },
  { label: "Jupiter", bodies: ["jupiter"], full: jpl(-3000, 3000), embedded: series },
  { label: "Saturn", bodies: ["saturn"], full: jpl(-3003, 3000), embedded: series },
  { label: "Uranus", bodies: ["uranus"], full: jpl(-2999, 3000), embedded: series },
  { label: "Neptune", bodies: ["neptune"], full: jpl(-2999, 3000), embedded: series },
  {
    label: "Pluto",
    bodies: ["pluto"],
    full: jpl(-2999, 3000),
    embedded: { kind: "series", from: 1885, to: 2099 },
  },
  { label: "Chiron", bodies: ["chiron"], full: jpl(1600, 2484), embedded: jpl(1600, 2484) },
  {
    label: "Asteroids",
    bodies: ["ceres", "pallas", "juno", "vesta", "pholus"],
    full: jpl(1600, 2484),
  },
  {
    label: "Uranian points",
    bodies: ["cupido", "hades", "zeus", "kronos", "apollon", "admetos", "vulkanus", "poseidon"],
    full: { kind: "elements", from: 1800, to: 2149 },
  },
];
