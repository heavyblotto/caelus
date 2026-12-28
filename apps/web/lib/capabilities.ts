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
    question: "What is where at this moment?",
    summary:
      "Positions, stars, asteroids, houses, zodiacs, aspects, derived charts, Hellenistic and Vedic techniques, and astrocartography.",
    tools: [{ href: PLAYGROUND, label: "Ephemeris Engine" }],
    instruments: [],
    guides: [
      {
        href: "/docs/houses-and-zodiacs",
        label: "Houses and zodiacs",
        line: `Compare ${houses} house systems, tropical and sidereal zodiacs, and the fallbacks at high latitudes.`,
      },
      {
        href: "/docs/derived",
        label: "Derived charts",
        line: "Compute returns, progressions, solar arcs, composites, harmonics, dignities, and sect.",
      },
      {
        href: "/docs/hellenistic",
        label: "Hellenistic time-lords",
        line: "Calculate lots, profections, firdaria, zodiacal releasing, and primary directions.",
      },
      {
        href: "/docs/vedic",
        label: "Vedic and Jyotish",
        line: "Work with nakshatras, dashas, divisional charts, and classical yogas.",
      },
      {
        href: "/docs/astrocartography",
        label: "Astrocartography",
        line: "Draw the lines where each planet rises, sets, or culminates, and score places against them.",
      },
      {
        href: "/docs/minted-bodies",
        label: "Minted bodies",
        line: "Fit any numbered asteroid to JPL Horizons and load it with its error certificate.",
      },
    ],
    capabilities: [
      {
        title: "Planetary positions",
        line: `${capitalise(formatCountProse(FACTS.defaultBodies))} bodies in the default chart, in ecliptic and equatorial coordinates, geocentric or from a place on the ground.`,
        guide: "/docs/charts",
      },
      {
        title: "Fixed stars",
        line: "A catalog of 319 stars, with proper motion and precession applied for the date.",
        guide: "/docs/charts",
      },
      {
        title: "Asteroids and extra points",
        line: "Ceres, Pallas, Juno, Vesta, Pholus, mean and true Lilith, the Uranian points, and any numbered asteroid you mint.",
        guide: "/docs/minted-bodies",
      },
      {
        title: "Houses and angles",
        line: `${capitalise(houses)} house systems with Ascendant, Midheaven, vertex, and east point, and an explicit fallback above the polar circles.`,
        guide: "/docs/houses-and-zodiacs",
      },
      {
        title: "Zodiacs",
        line: `The tropical zodiac and ${formatSiderealProse()} sidereal ayanamsas.`,
        guide: "/docs/houses-and-zodiacs",
      },
      {
        title: "Aspects and patterns",
        line: "Major and minor aspects with your own orbs, plus T-squares, grand trines, grand crosses, yods, kites, and stelliums.",
        guide: "/docs/charts",
      },
      {
        title: "Derived charts and dignities",
        line: "Returns, progressions, solar arcs, composite and Davison charts, harmonics, antiscia, dignities, and sect.",
        guide: "/docs/derived",
      },
      {
        title: "Hellenistic time-lords",
        line: "Seven sect-aware lots, profections, firdaria, four-level zodiacal releasing, and primary directions.",
        guide: "/docs/hellenistic",
      },
      {
        title: "Vedic and Jyotish",
        line: "Nakshatras, Vimshottari, Yogini, and Ashtottari dashas, divisional charts, Ashtakavarga, and yogas.",
        guide: "/docs/vedic",
      },
      {
        title: "Astrocartography",
        line: "Rising, setting, and culminating lines for every body, and a score for any location against them.",
        guide: "/docs/astrocartography",
      },
    ],
  },
  {
    id: "events",
    title: "Events",
    question: "When does it happen?",
    summary:
      "Rise and set, Moon phases, stations, crossings, eclipses, and first and last visibility.",
    tools: [
      { href: "/instruments/eclipses", label: "Eclipses" },
      { href: "/instruments/first-visibility", label: "First Visibility" },
    ],
    instruments: ["/instruments/eclipses", "/instruments/first-visibility"],
    guides: [
      {
        href: "/docs/sky-events",
        label: "Rise, set, and sky events",
        line: "Compute rise, set, and transit times, Moon phases, stations, and degree crossings.",
      },
      {
        href: "/docs/eclipses",
        label: "Eclipses",
        line: "Search solar and lunar eclipses, map the central path, and compute contact times for a place.",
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
        line: "Times for any body and place, with Gauquelin sectors and parans.",
        guide: "/docs/sky-events",
      },
      {
        title: "Phases, stations, and crossings",
        line: "Lunar phases, planetary stations, sign ingresses, and degree crossings.",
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
        line: "The dates a star, planet, or the Moon vanishes into the Sun's glare and returns, as a window that reflects air clarity.",
        guide: "/docs/heliacal",
        instrument: "/instruments/first-visibility",
      },
    ],
  },
  {
    id: "finding-times",
    title: "Finding times",
    question: "Which moments fit?",
    summary: "Time queries, sky dating, electional search, and uncertain birth times.",
    tools: [
      { href: "/instruments/uncertain-time", label: "Uncertain Time" },
      { href: "/instruments/sky-dating", label: "Sky Dating" },
    ],
    instruments: ["/instruments/uncertain-time", "/instruments/sky-dating"],
    guides: [
      {
        href: "/docs/time-queries",
        label: "Time queries",
        line: "Describe a sky condition with when() and get every interval in which it holds.",
      },
      {
        href: "/docs/sky-dating",
        label: "Sky dating",
        line: "Find the dates that match recorded placements, aspects, phases, or visibility.",
      },
      {
        href: "/docs/electional",
        label: "Electional search",
        line: "Score candidate moments across a date range and keep the best windows.",
      },
      {
        href: "/docs/uncertain-time",
        label: "Uncertain times",
        line: "Sweep an approximate birth time to see which placements hold and when others change.",
      },
    ],
    capabilities: [
      {
        title: "Time queries",
        line: "Combine conditions with allOf, anyOf, and notOf and get exact start and end times.",
        guide: "/docs/time-queries",
      },
      {
        title: "Sky dating",
        line: "Every date range that matches a set of placements, with a count of what each condition ruled out.",
        guide: "/docs/sky-dating",
        instrument: "/instruments/sky-dating",
      },
      {
        title: "Electional search",
        line: "Ranked windows scored on applying aspects, solar phase, planetary hours, void-of-course Moon, and house placement.",
        guide: "/docs/electional",
      },
      {
        title: "Uncertain birth times",
        line: "Which signs, houses, and aspects hold across the whole window, and the time at which each of the others changes.",
        guide: "/docs/uncertain-time",
        instrument: "/instruments/uncertain-time",
      },
    ],
  },
  {
    id: "observation",
    title: "Observation",
    question: "What would you see from here?",
    summary:
      "Shadows, twilight, the sky view, and checking the time and place a photo claims.",
    tools: [
      { href: "/instruments/field-verifier", label: "Field Verifier" },
      { href: "/lab/guest-stars", label: "Guest Stars demo" },
    ],
    instruments: ["/instruments/field-verifier"],
    guides: [
      {
        href: "/docs/observation",
        label: "Physical observation",
        line: "Compute shadows and scene geometry, check a claimed time and place, or solve for them.",
      },
      {
        href: "/docs/chronosense",
        label: "Chronosense middleware",
        line: "Give an AI agent the state of the sky at its location and audit what it writes back.",
      },
    ],
    capabilities: [
      {
        title: "Shadows and light",
        line: "Sun and Moon altitude and direction, shadows on flat or sloped ground, twilight stage, and the tilt of the Moon.",
        guide: "/docs/observation",
      },
      {
        title: "Checking a claimed time and place",
        line: "Compare observed shadows and light with a stated timestamp, or solve for the matching times or locations.",
        guide: "/docs/observation",
        instrument: "/instruments/field-verifier",
      },
      {
        title: "Sky view",
        line: "What stands in a camera's frame: bodies, stars, Moon phase, twilight, and the Milky Way.",
        guide: "/docs/visualizations",
      },
      {
        title: "Sky state for agents",
        line: "A compact line of physical time and light for a model's context, with an audit of stale readings.",
        guide: "/docs/chronosense",
      },
    ],
  },
  {
    id: "worlds",
    title: "Worlds",
    question: "What if the sky were different?",
    summary:
      "Custom suns and moons, their light, eclipses, sky climate, almanac, tides, and exports.",
    tools: [
      { href: "/instruments/world-almanac", label: "World Almanac" },
      { href: "/games", label: "Worlds stage" },
    ],
    instruments: ["/instruments/world-almanac"],
    guides: [
      {
        href: "/docs/synthetic",
        label: "Custom worlds",
        line: "Define suns, moons, and planets with your own orbits and query their sky.",
      },
      {
        href: "/docs/game-integration",
        label: "Game integration",
        line: "Drive a game scene from Caelus and export a world's climate for your own tools.",
      },
    ],
    capabilities: [
      {
        title: "World frames",
        line: "Suns, moons, and planets on periodic or Keplerian orbits, seen from the ground of a world you define.",
        guide: "/docs/synthetic",
      },
      {
        title: "World light and eclipses",
        line: "Light levels, twilight, and eclipses from any site on the world, at any time.",
        guide: "/docs/synthetic",
      },
      {
        title: "Sky climate",
        line: "A year of light at a site as a few summary numbers: day length, dark time, seasons, and eclipses.",
        guide: "/docs/synthetic",
        instrument: "/instruments/world-almanac",
      },
      {
        title: "World almanac",
        line: "Sunrise, sunset, and eclipse windows for each day of a world's year.",
        guide: "/docs/synthetic",
        instrument: "/instruments/world-almanac",
      },
      {
        title: "Tides",
        line: "Equilibrium tide curves from every moon and sun in the system.",
        guide: "/docs/synthetic",
        instrument: "/instruments/world-almanac",
      },
      {
        title: "Exports for game tools",
        line: "Climate tables for spreadsheets and engines, and an adapter for a running scene.",
        guide: "/docs/game-integration",
      },
    ],
  },
  {
    id: "output",
    title: "Output",
    question: "How do I use the answer?",
    summary:
      "Wheels, maps, graphs, chart facts, cited readings, a corpus, and canonical JSON with digests.",
    tools: [],
    instruments: [],
    guides: [
      {
        href: "/docs/visualizations",
        label: "Visualizations",
        line: "Render wheels, spheres, kundlis, maps, graphic ephemerides, and sky views as SVG.",
      },
      {
        href: "/docs/interpretation",
        label: "Interpretation layer",
        line: "Turn a chart into ranked facts and check that a written reading cites only those facts.",
      },
      {
        href: "/docs/corpus",
        label: "Building a corpus",
        line: "Write interpretive passages, match them to chart facts, and validate the set.",
      },
      {
        href: "/docs/provenance",
        label: "Chart origin",
        line: "Record whether a chart is observed, forecast, mythic, or invented, and where it is set.",
      },
      {
        href: "/docs/canonical",
        label: "Canonical mode",
        line: "Emit the same bytes on every machine and identify a chart by its SHA-256 digest.",
      },
    ],
    capabilities: [
      {
        title: "Wheels, maps, and graphs",
        line: "Chart wheel, bi-wheel, celestial sphere, kundlis, astrocartography map, and graphic ephemeris as server-safe SVG.",
        guide: "/docs/visualizations",
      },
      {
        title: "Chart facts",
        line: "A chart as ranked facts, each with an id that a reading can cite.",
        guide: "/docs/interpretation",
      },
      {
        title: "Cited readings",
        line: "An audit that finds any statement citing a placement the engine did not compute.",
        guide: "/docs/interpretation",
      },
      {
        title: "Corpus and public-domain delineations",
        line: "Passage records, rule extractors, validation checks, and an optional package of public-domain texts.",
        guide: "/docs/corpus",
      },
      {
        title: "Chart origin",
        line: "Labels that say whether a chart is observed, forecast, mythic, or synthetic.",
        guide: "/docs/provenance",
      },
      {
        title: "Canonical JSON and digests",
        line: "Integer-quantized output with a SHA-256 digest and a warning near a sign or house boundary.",
        guide: "/docs/canonical",
      },
    ],
  },
];

/** Ways to run Caelus. These are not capabilities; Developers owns them. */
export const RUNTIMES: Array<{ title: string; href: string; line: string }> = [
  { title: "TypeScript", href: "/docs/quickstart", line: "The caelus package in browsers, edge workers, and Node.js, with no runtime dependencies." },
  { title: "Python", href: "/developers", line: "The caelus-engine reference implementation, written with the standard library alone." },
  { title: "MCP", href: "/docs/mcp", line: `${FACTS.mcpTools} tools for AI clients over stdio or Streamable HTTP.` },
  { title: "REST", href: "/api/chart?lat=27.94&lon=-82.46", line: "One endpoint that returns a chart as JSON." },
  { title: "Data tiers", href: "/docs/data-tiers", line: "Embedded data for modern dates, with loadable packs for longer spans." },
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
    { href: "/docs", label: "Overview", line: "Find the guide for a task." },
    { href: "/docs/quickstart", label: "Quickstart", line: "Install Caelus and compute your first chart." },
    { href: "/docs/charts", label: "Computing charts", line: "Read the Chart object: bodies, angles, cusps, and aspects, and how times are handled." },
    { href: "/docs/cookbook", label: "Common tasks", line: "Short listings for placements, dignities, ingresses, phases, and local times." },
    { href: "/docs/recipes", label: "Worked examples", line: "Longer programs that combine transits, time queries, similarity search, and drawing." },
    { href: "/docs/mcp", label: "MCP setup", line: "Connect the local tools to Claude, Cursor, and other clients." },
    { href: "/docs/api", label: "API reference", line: "Every exported function, class, and type." },
  ],
};

const REFERENCE: DocsNavGroup = {
  id: "reference",
  title: "Reference",
  items: [
    { href: "/docs/architecture", label: "Architecture", line: "How the packages and the Python reference fit together." },
    { href: "/docs/data-tiers", label: "Data tiers", line: "Embedded and loadable data, their sizes, and the dates each one covers." },
    { href: "/docs/deep-time", label: "Deep time", line: "Work before AD 1000 with deep data packs, Julian dates, and clock uncertainty." },
    { href: "/docs/edge-cases", label: "Edge cases and stability", line: "Date ranges, polar fallbacks, civil-time edge cases, and the versioning policy." },
    { href: "/changelog", label: "Changelog", line: "Changes by release." },
  ],
};

const EVIDENCE: DocsNavGroup = {
  id: "evidence",
  title: "Evidence",
  items: [
    { href: "/features", label: "Features", line: "Everything Caelus does, by group, and a comparison of libraries." },
    { href: "/validation", label: "Accuracy", line: "The measured errors and how they were measured." },
    { href: "/provenance", label: "Sources and licensing", line: "Where the numbers come from and what you may do with them." },
    { href: "/how-it-was-built", label: "How it was built", line: "The build story, including the bugs." },
    { href: "/lab", label: "Lab", line: "The experiments, including the failures." },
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
