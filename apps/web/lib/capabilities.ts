/**
 * The one list of what Caelus does. Home, Features, the Docs index and sidebar,
 * the footer, and the instrument gallery all read it, so they show the same six
 * groups in the same order.
 *
 * Every guide, instrument, and capability belongs to exactly one group here;
 * capabilities.test.ts fails when a guide or an instrument has no group. To add
 * a guide, add its page and one entry to `guides`.
 *
 * Plain data with no JSX, so client components, tests, and the Astro build can
 * import it. Counts are read from lib/facts.ts.
 */
import { FACTS, formatCountProse, formatHouseSystemsProse, formatSiderealProse } from "./facts";

export type GuideLink = {
  href: string;
  /** Name in the sidebar and in lists. */
  label: string;
  /** One line for an index row: what the guide lets you do. */
  line: string;
};

export type Capability = {
  title: string;
  /** One sentence on what it returns. */
  line: string;
  /** Guide that teaches it. */
  guide: string;
  /** Instrument that shows it working, when there is one. */
  instrument?: string;
};

export type CapabilityGroupId =
  | "charts"
  | "events"
  | "finding-times"
  | "observation"
  | "worlds"
  | "output";

export type CapabilityGroup = {
  /** Also the section id on Features: /features#charts. */
  id: CapabilityGroupId;
  title: string;
  question: string;
  /** What goes in the group, as one line. */
  summary: string;
  /** Where to try it: the chart tool, an instrument, or a demo. */
  tools: Array<{ href: string; label: string }>;
  /** Pages from lib/instruments.ts that belong here, in display order. */
  instruments: string[];
  guides: GuideLink[];
  capabilities: Capability[];
};

const PLAYGROUND = "/ephemeris-engine#playground";

const houses = formatHouseSystemsProse();
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const CAPABILITY_GROUPS: CapabilityGroup[] = [
  {
    id: "charts",
    title: "Charts",
    question: "Where is every planet, star, and house cusp right now?",
    summary:
      "Planetary positions, fixed stars, asteroids, houses, zodiacs, aspects, derived charts, Hellenistic and Vedic techniques, and astrocartography.",
    tools: [{ href: PLAYGROUND, label: "Ephemeris Engine" }],
    instruments: [],
    guides: [
      {
        href: "/docs/houses-and-zodiacs",
        label: "Houses and zodiacs",
        line: `Compare ${houses} house systems, tropical and sidereal zodiacs, and how high-latitude fallbacks work.`,
      },
      {
        href: "/docs/derived",
        label: "Derived charts",
        line: "Compute solar and lunar returns, progressions, solar arcs, composites, harmonics, dignities, and sect.",
      },
      {
        href: "/docs/hellenistic",
        label: "Hellenistic time-lords",
        line: "Calculate Hermetic lots, profections, firdaria, zodiacal releasing, and primary directions.",
      },
      {
        href: "/docs/vedic",
        label: "Vedic and Jyotish",
        line: "Work with nakshatras, dashas, divisional charts, and classical yogas.",
      },
      {
        href: "/docs/astrocartography",
        label: "Astrocartography",
        line: "Plot where each planet rises, sets, or culminates, and score locations along those lines.",
      },
      {
        href: "/docs/minted-bodies",
        label: "Minted bodies",
        line: "Fit any numbered asteroid to JPL Horizons and load it with a verified error bound.",
      },
    ],
    capabilities: [
      {
        title: "Planetary positions",
        line: `${capitalise(formatCountProse(FACTS.defaultBodies))} bodies in the default chart, returned in ecliptic and equatorial coordinates, either geocentric or topocentric for an observer on the ground.`,
        guide: "/docs/charts",
      },
      {
        title: "Fixed stars",
        line: "A built-in catalog of 319 stars, adjusted for proper motion and precession on the requested date.",
        guide: "/docs/charts",
      },
      {
        title: "Asteroids and extra points",
        line: "Ceres, Pallas, Juno, Vesta, Pholus, mean and true Lilith, the Uranian points, and any numbered asteroid you fit yourself.",
        guide: "/docs/minted-bodies",
      },
      {
        title: "Houses and angles",
        line: `${capitalise(houses)} house systems with the Ascendant, Midheaven, vertex, and east point, plus an explicit whole-sign fallback above the polar circles.`,
        guide: "/docs/houses-and-zodiacs",
      },
      {
        title: "Zodiacs",
        line: `Tropical zodiac support alongside ${formatSiderealProse()} sidereal ayanamsas.`,
        guide: "/docs/houses-and-zodiacs",
      },
      {
        title: "Aspects and patterns",
        line: "Major and minor aspects with custom orbs, plus T-squares, grand trines, grand crosses, yods, kites, and stelliums.",
        guide: "/docs/charts",
      },
      {
        title: "Derived charts and dignities",
        line: "Returns, progressions, solar arcs, composite and Davison charts, harmonics, antiscia, essential dignities, and sect.",
        guide: "/docs/derived",
      },
      {
        title: "Hellenistic time-lords",
        line: "Seven sect-aware Hermetic lots, annual and monthly profections, firdaria, four-level zodiacal releasing, and primary directions.",
        guide: "/docs/hellenistic",
      },
      {
        title: "Vedic and Jyotish",
        line: "Nakshatras, Vimshottari, Yogini, and Ashtottari dashas, divisional charts, Ashtakavarga, and classical yogas.",
        guide: "/docs/vedic",
      },
      {
        title: "Astrocartography",
        line: "Rising, setting, and culminating lines for every body, plus location scoring along each line.",
        guide: "/docs/astrocartography",
      },
    ],
  },
  {
    id: "events",
    title: "Events",
    question: "When do eclipses, stations, and risings happen?",
    summary:
      "Rise and set times, Moon phases, planetary stations, sign crossings, eclipses, and first and last visibility.",
    tools: [
      { href: "/instruments/eclipses", label: "Eclipses" },
      { href: "/instruments/first-visibility", label: "First Visibility" },
    ],
    instruments: ["/instruments/eclipses", "/instruments/first-visibility"],
    guides: [
      {
        href: "/docs/sky-events",
        label: "Rise, set, and sky events",
        line: "Compute rise, set, and transit times, Moon phases, planetary stations, and degree crossings.",
      },
      {
        href: "/docs/eclipses",
        label: "Eclipses",
        line: "Search for solar and lunar eclipses, trace the central path, and calculate local contact times.",
      },
      {
        href: "/docs/heliacal",
        label: "First and last visibility",
        line: "Calculate heliacal risings and settings, inner-planet apparitions, and first lunar crescents.",
      },
    ],
    capabilities: [
      {
        title: "Rise, set, and transit",
        line: "Rise, set, and meridian transit times for any body and location, plus Gauquelin sectors and parans.",
        guide: "/docs/sky-events",
      },
      {
        title: "Phases, stations, and crossings",
        line: "Lunar phases, planetary stations, sign ingresses, and exact degree crossings.",
        guide: "/docs/sky-events",
      },
      {
        title: "Eclipses",
        line: "Solar and lunar eclipses with central paths, local magnitude, obscuration, and contact times.",
        guide: "/docs/eclipses",
        instrument: "/instruments/eclipses",
      },
      {
        title: "First and last visibility",
        line: "Find when a star, planet, or the Moon disappears into the Sun's glare and returns, reported as a date window that accounts for atmospheric clarity.",
        guide: "/docs/heliacal",
        instrument: "/instruments/first-visibility",
      },
    ],
  },
  {
    id: "finding-times",
    title: "Finding times",
    question: "Which dates and times match a sky condition?",
    summary: "Time queries, sky dating, electional search, and uncertain birth-time analysis.",
    tools: [
      { href: "/instruments/uncertain-time", label: "Uncertain Time" },
      { href: "/instruments/sky-dating", label: "Sky Dating" },
    ],
    instruments: ["/instruments/uncertain-time", "/instruments/sky-dating"],
    guides: [
      {
        href: "/docs/time-queries",
        label: "Time queries",
        line: "Describe a sky condition with when() to find every time interval where it holds.",
      },
      {
        href: "/docs/sky-dating",
        label: "Sky dating",
        line: "Find dates that match a recorded set of placements, aspects, lunar phases, or visibility events.",
      },
      {
        href: "/docs/electional",
        label: "Electional search",
        line: "Score candidate times across a date range and pull out the highest-ranked windows.",
      },
      {
        href: "/docs/uncertain-time",
        label: "Uncertain times",
        line: "Sweep across an approximate birth time to see which placements stay fixed and when others shift.",
      },
    ],
    capabilities: [
      {
        title: "Time queries",
        line: "Combine sky conditions with allOf, anyOf, and notOf to get exact start and end timestamps.",
        guide: "/docs/time-queries",
      },
      {
        title: "Sky dating",
        line: "Find every date range that matches a set of placements, and see how many candidates each condition filtered out.",
        guide: "/docs/sky-dating",
        instrument: "/instruments/sky-dating",
      },
      {
        title: "Electional search",
        line: "Rank candidate windows by applying aspects, solar phase, planetary hours, void-of-course Moon, and house placement.",
        guide: "/docs/electional",
      },
      {
        title: "Uncertain birth times",
        line: "See which signs, houses, and aspects stay stable across an uncertainty window, and the exact time when each changing factor flips.",
        guide: "/docs/uncertain-time",
        instrument: "/instruments/uncertain-time",
      },
    ],
  },
  {
    id: "observation",
    title: "Observation",
    question: "What does the sky look like from the ground?",
    summary:
      "Shadows, twilight stages, camera sky views, and verifying the time and location of a photo.",
    tools: [
      { href: "/instruments/field-verifier", label: "Field Verifier" },
      { href: "/lab/guest-stars", label: "Guest Stars demo" },
    ],
    instruments: ["/instruments/field-verifier"],
    guides: [
      {
        href: "/docs/observation",
        label: "Physical observation",
        line: "Calculate shadows and scene geometry, verify a claimed time and location, or solve for them from observations.",
      },
      {
        href: "/docs/chronosense",
        label: "Chronosense middleware",
        line: "Pass local sky and lighting context into an AI agent and flag stale readings in its responses.",
      },
    ],
    capabilities: [
      {
        title: "Shadows and light",
        line: "Sun and Moon altitude and azimuth, shadow angles on flat or sloped ground, twilight stage, and lunar tilt.",
        guide: "/docs/observation",
      },
      {
        title: "Verifying a time and location",
        line: "Compare observed shadows and lighting against a stated timestamp, or solve for the times and locations that match.",
        guide: "/docs/observation",
        instrument: "/instruments/field-verifier",
      },
      {
        title: "Sky view",
        line: "Compute what appears inside a camera's field of view, including planets, stars, Moon phase, twilight, and the Milky Way.",
        guide: "/docs/visualizations",
      },
      {
        title: "Sky state for agents",
        line: "Generate a compact summary of local time and lighting for an LLM prompt, with automatic checks for stale context.",
        guide: "/docs/chronosense",
      },
    ],
  },
  {
    id: "worlds",
    title: "Worlds",
    question: "How do you model a custom star system or alien sky?",
    summary:
      "Custom suns and moons, surface lighting, eclipses, yearly sky climate, almanacs, tides, and game exports.",
    tools: [
      { href: "/instruments/world-almanac", label: "World Almanac" },
      { href: "/games", label: "Worlds stage" },
    ],
    instruments: ["/instruments/world-almanac"],
    guides: [
      {
        href: "/docs/synthetic",
        label: "Custom worlds",
        line: "Define custom suns, moons, and planets with your own orbits and query their sky from the surface.",
      },
      {
        href: "/docs/game-integration",
        label: "Game integration",
        line: "Drive a game scene from Caelus and export yearly sky climate data for external tools.",
      },
    ],
    capabilities: [
      {
        title: "World frames",
        line: "Define suns, moons, and planets on periodic or Keplerian orbits, viewed from the surface of any custom world.",
        guide: "/docs/synthetic",
      },
      {
        title: "World light and eclipses",
        line: "Calculate lighting, twilight stages, and eclipses from any location on your custom world at any time.",
        guide: "/docs/synthetic",
      },
      {
        title: "Sky climate",
        line: "Summarize a full year of sky conditions at a location: day length, dark hours, seasons, and eclipse frequency.",
        guide: "/docs/synthetic",
        instrument: "/instruments/world-almanac",
      },
      {
        title: "World almanac",
        line: "Generate daily sunrise, sunset, and eclipse schedules across a custom planet's year.",
        guide: "/docs/synthetic",
        instrument: "/instruments/world-almanac",
      },
      {
        title: "Tides",
        line: "Compute equilibrium tide curves driven by every moon and sun in your system.",
        guide: "/docs/synthetic",
        instrument: "/instruments/world-almanac",
      },
      {
        title: "Exports for game tools",
        line: "Export climate tables for spreadsheets and game engines, plus a drop-in adapter for live 3D scenes.",
        guide: "/docs/game-integration",
      },
    ],
  },
  {
    id: "output",
    title: "Output",
    question: "How do you draw, explain, or verify a chart?",
    summary:
      "SVG wheels, maps, graphs, structured chart facts, cited readings, a delineation corpus, and canonical JSON with digests.",
    tools: [],
    instruments: [],
    guides: [
      {
        href: "/docs/visualizations",
        label: "Visualizations",
        line: "Render chart wheels, celestial spheres, kundlis, astrocartography maps, graphic ephemerides, and sky views as SVG.",
      },
      {
        href: "/docs/interpretation",
        label: "Interpretation layer",
        line: "Convert a chart into ranked facts with stable IDs and verify that written readings cite only those facts.",
      },
      {
        href: "/docs/corpus",
        label: "Building a corpus",
        line: "Author interpretive passages, match them to chart facts, and validate the whole collection.",
      },
      {
        href: "/docs/provenance",
        label: "Chart origin",
        line: "Tag whether a chart is observed, forecast, mythic, or synthetic, along with its time and location source.",
      },
      {
        href: "/docs/canonical",
        label: "Canonical mode",
        line: "Produce identical JSON output across machines and identify each chart by its SHA-256 digest.",
      },
    ],
    capabilities: [
      {
        title: "Wheels, maps, and graphs",
        line: "Render chart wheels, bi-wheels, celestial spheres, kundlis, astrocartography maps, and graphic ephemerides as server-safe SVG.",
        guide: "/docs/visualizations",
      },
      {
        title: "Chart facts",
        line: "Extract a chart as ranked structured facts, each with an ID that downstream text can cite.",
        guide: "/docs/interpretation",
      },
      {
        title: "Cited readings",
        line: "Run an automated audit that flags any statement referencing a placement the engine did not compute.",
        guide: "/docs/interpretation",
      },
      {
        title: "Corpus and public-domain delineations",
        line: "Manage passage records, rule extractors, validation checks, and an optional package of public-domain texts.",
        guide: "/docs/corpus",
      },
      {
        title: "Chart origin",
        line: "Attach structured metadata labeling whether a chart is observed, forecast, mythic, or synthetic.",
        guide: "/docs/provenance",
      },
      {
        title: "Canonical JSON and digests",
        line: "Quantize chart values to a fixed integer grid with a SHA-256 digest and boundary warnings near sign or house cusps.",
        guide: "/docs/canonical",
      },
    ],
  },
];

/** Ways to run Caelus. These are not capabilities; Developers owns them. */
export const RUNTIMES: Array<{ title: string; href: string; line: string }> = [
  { title: "TypeScript", href: "/docs/quickstart", line: "Run the caelus package in browsers, edge workers, and Node.js with zero runtime dependencies." },
  { title: "Python", href: "/developers", line: "Use caelus-engine, the Python reference implementation built with the standard library." },
  { title: "MCP", href: "/docs/mcp", line: `Connect ${FACTS.mcpTools} astronomical and astrological tools to AI clients over stdio or Streamable HTTP.` },
  { title: "REST", href: "/api/chart?lat=27.94&lon=-82.46", line: "Query a single HTTP endpoint that returns a chart as JSON." },
  { title: "Data tiers", href: "/docs/data-tiers", line: "Use embedded data for modern dates, or load optional binary packs for multi-millennium spans." },
];

export type DocsNavGroup = {
  id: string;
  title: string;
  /** Present on the six capability groups. */
  question?: string;
  items: GuideLink[];
};

const START: DocsNavGroup = {
  id: "start",
  title: "Start",
  items: [
    { href: "/docs", label: "Overview", line: "Browse all guides and find the right starting point for your task." },
    { href: "/docs/quickstart", label: "Quickstart", line: "Install Caelus and compute your first chart in a couple of minutes." },
    { href: "/docs/charts", label: "Computing charts", line: "Understand the Chart object (bodies, angles, cusps, and aspects) and how dates and locations are parsed." },
    { href: "/docs/cookbook", label: "Common tasks", line: "Copy-and-paste recipes for placements, dignities, ingresses, Moon phases, and local times." },
    { href: "/docs/recipes", label: "Worked examples", line: "End-to-end programs combining transits, time queries, similarity search, and SVG drawing." },
    { href: "/docs/mcp", label: "MCP setup", line: "Connect Caelus tools to Claude, Cursor, and other MCP clients." },
    { href: "/docs/api", label: "API reference", line: "Look up every exported function, class, and TypeScript type." },
  ],
};

const REFERENCE: DocsNavGroup = {
  id: "reference",
  title: "Reference",
  items: [
    { href: "/docs/architecture", label: "Architecture", line: "See how the TypeScript packages and Python reference engine fit together." },
    { href: "/docs/data-tiers", label: "Data tiers", line: "Compare embedded and loadable data packs, their bundle sizes, and the date ranges each covers." },
    { href: "/docs/deep-time", label: "Deep time", line: "Work with dates before AD 1000 using deep data packs, Julian calendar dates, and clock uncertainty." },
    { href: "/docs/edge-cases", label: "Edge cases and stability", line: "Review date-range boundaries, polar house fallbacks, civil-time edge cases, and versioning." },
    { href: "/changelog", label: "Changelog", line: "Read release notes and changes for every version." },
  ],
};

const EVIDENCE: DocsNavGroup = {
  id: "evidence",
  title: "Evidence",
  items: [
    { href: "/features", label: "Features", line: "Browse everything Caelus computes, grouped by task, alongside a library comparison." },
    { href: "/validation", label: "Accuracy", line: "Review measured errors for every body and how they are verified." },
    { href: "/provenance", label: "Sources and licensing", line: "Check where the astronomical data comes from and what the MIT license allows." },
    { href: "/how-it-was-built", label: "How it was built", line: "Read how Caelus was built with AI agents under human review, including bugs caught in testing." },
    { href: "/lab", label: "Lab", line: "Browse empirical experiments and ablations, including approaches that lost to the baseline." },
  ],
};

/** The Docs sidebar and index, in order. */
export const DOCS_GROUPS: DocsNavGroup[] = [
  START,
  ...CAPABILITY_GROUPS.map(({ id, title, question, guides }) => ({ id, title, question, items: guides })),
  REFERENCE,
  EVIDENCE,
];

/** The docs group that holds a page. A child page (an API symbol, an experiment) belongs with its parent. */
export function docsGroupOf(pathname: string): DocsNavGroup | undefined {
  const exact = DOCS_GROUPS.find((g) => g.items.some((i) => i.href === pathname));
  return (
    exact ??
    DOCS_GROUPS.find((g) => g.items.some((i) => i.href !== "/docs" && pathname.startsWith(`${i.href}/`)))
  );
}

/** The pages before and after this one in sidebar order, for previous and next links. */
export function docsNeighbours(pathname: string): { previous?: GuideLink; next?: GuideLink } {
  const pages = DOCS_GROUPS.flatMap((g) => g.items);
  const at = pages.findIndex((p) => p.href === pathname);
  return at === -1 ? {} : { previous: pages[at - 1], next: pages[at + 1] };
}

/** Where one guide covers several chart features, the section that covers each one. */
export const CHART_SECTIONS: Record<string, string> = {
  "Planetary positions": "/docs/charts#returned-chart-structure",
  "Fixed stars": "/docs/api/Class.Engine#fixedstar",
  Zodiacs: "/docs/houses-and-zodiacs#tropical-and-sidereal-zodiacs",
};
