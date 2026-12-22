/**
 * Single source of truth for site-wide constants and link sets used by the
 * header, footer, and metadata. Keeping the version here avoids drift across
 * the header tag, footer, and OpenGraph copy.
 */
export {
  FACTS,
  MCP_TOOL_COUNT,
  formatGoldenChecks,
  formatWorstNano,
  formatWorstNanoProse,
  formatMcpToolsProse,
  formatMcpToolsTitle,
  formatHouseSystemsProse,
  formatSiderealProse,
} from "./facts";

export const SITE = {
  name: "Caelus",
  version: "0.27.0",
  url: "https://www.ephemengine.com",
  title: "Caelus · A sky engine for games, apps, and astrology",
  tagline: "A deterministic sky engine for games, apps, and astrology.",
  shortDescription:
    "MIT-licensed TypeScript ephemeris and astrology library with charts, events, timing techniques, Vedic calculations, and an MCP server, verified against JPL Horizons and Swiss Ephemeris.",
  repo: "https://github.com/heavyblotto/caelus",
  starter: "https://github.com/heavyblotto/caelus-starter",
  x: "https://x.com/vibecodemogul",
  xHandle: "@vibecodemogul",
  description:
    "Caelus is an MIT-licensed TypeScript ephemeris and astrology library verified against JPL Horizons and Swiss Ephemeris. Compute planetary positions, house cusps, events, Hellenistic timing techniques, Vedic calculations, and structured chart facts in the browser, on the edge, in Node.js, or through MCP without external ephemeris files.",
} as const;

export const NPM = {
  caelus: "https://www.npmjs.com/package/caelus",
  mcp: "https://www.npmjs.com/package/caelus-mcp",
  birth: "https://www.npmjs.com/package/caelus-birth",
  wheel: "https://www.npmjs.com/package/caelus-wheel",
  delineationsPd: "https://www.npmjs.com/package/caelus-delineations-pd",
} as const;

export const PYPI = {
  caelusEngine: "https://pypi.org/project/caelus-engine/",
} as const;

export type NavItem = { href: string; label: string };

/**
 * Primary navigation: Home, then one tab for each kind of reader the home page
 * addresses, then Docs. Features and Lab are reached from the footer and from
 * the pages that cite them.
 */
export const NAV: NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/games", label: "Games" },
  { href: "/developers", label: "Developers" },
  { href: "/ephemeris-engine", label: "Ephemeris Engine" },
  { href: "/blog", label: "Blog" },
  { href: "/docs", label: "Docs" },
];

export type FooterColumn = { title: string; links: Array<NavItem & { external?: boolean }> };

export type DocsGroup = { title: string; items: NavItem[] };

/** Sidebar for the /docs section. */
export const DOCS_NAV: DocsGroup[] = [
  {
    title: "Getting Started",
    items: [
      { href: "/docs", label: "Overview" },
      { href: "/docs/quickstart", label: "Quickstart" },
      { href: "/docs/charts", label: "Computing Charts" },
      { href: "/docs/cookbook", label: "Common Tasks" },
    ],
  },
  {
    title: "Guides",
    items: [
      { href: "/docs/architecture", label: "Architecture" },
      { href: "/docs/houses-and-zodiacs", label: "Houses & Zodiacs" },
      { href: "/docs/derived", label: "Derived Charts" },
      { href: "/docs/hellenistic", label: "Hellenistic Time-Lords" },
      { href: "/docs/vedic", label: "Vedic & Jyotish" },
      { href: "/docs/data-tiers", label: "Data Tiers" },
      { href: "/docs/recipes", label: "Recipes" },
      { href: "/docs/astrocartography", label: "Astrocartography" },
      { href: "/docs/eclipses", label: "Eclipses" },
      { href: "/docs/sky-events", label: "Rise, Set & Sky Events" },
      { href: "/docs/time-queries", label: "Time Queries" },
      { href: "/docs/electional", label: "Electional Search" },
      { href: "/docs/visualizations", label: "Visualizations" },
      { href: "/docs/synthetic", label: "Synthetic Ephemeris" },
      { href: "/docs/sky-dating", label: "Sky Dating" },
      { href: "/docs/heliacal", label: "First & Last Visibility" },
      { href: "/docs/observation", label: "Physical Observation" },
      { href: "/docs/chronosense", label: "Chronosense Middleware" },
      { href: "/docs/uncertain-time", label: "Uncertain Times" },
      { href: "/docs/minted-bodies", label: "Minted Bodies" },
      { href: "/docs/deep-time", label: "Deep Time" },
      { href: "/docs/canonical", label: "Canonical Mode" },
      { href: "/docs/interpretation", label: "Interpretation Layer" },
      { href: "/docs/provenance", label: "Chart Provenance" },
      { href: "/docs/corpus", label: "Building a Corpus" },
    ],
  },
  {
    title: "Integrations",
    items: [{ href: "/docs/mcp", label: "MCP Setup" }],
  },
  {
    title: "Reference",
    items: [
      { href: "/docs/api", label: "API Reference" },
      { href: "/docs/edge-cases", label: "Edge Cases & Stability" },
      { href: "/changelog", label: "Changelog" },
    ],
  },
];

export const FOOTER: FooterColumn[] = [
  {
    title: "Packages",
    links: [
      { href: NPM.caelus, label: "caelus", external: true },
      { href: NPM.mcp, label: "caelus-mcp", external: true },
      { href: NPM.birth, label: "caelus-birth", external: true },
      { href: NPM.wheel, label: "caelus-wheel", external: true },
      { href: NPM.delineationsPd, label: "caelus-delineations-pd", external: true },
      { href: PYPI.caelusEngine, label: "caelus-engine (PyPI)", external: true },
    ],
  },
  {
    title: "Documentation",
    links: [
      { href: "/docs", label: "Docs home" },
      { href: "/features", label: "Features" },
      { href: "/docs/api", label: "API reference" },
      { href: "/docs/quickstart", label: "Quickstart" },
      { href: "/docs/mcp", label: "MCP setup" },
      { href: "/llms.txt", label: "llms.txt", external: true },
    ],
  },
  {
    title: "Evidence",
    links: [
      { href: "/validation", label: "Validation" },
      { href: "/lab", label: "Lab Notes" },
      { href: "/provenance", label: "Provenance" },
      { href: "/notes", label: "Build Notes" },
      { href: "/methods", label: "Methods" },
      { href: "/how-it-was-built", label: "How it was built" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: SITE.repo, label: "GitHub", external: true },
      { href: SITE.x, label: "X (@vibecodemogul)", external: true },
      { href: SITE.starter, label: "Starter template", external: true },
      { href: `${SITE.repo}/blob/main/ROADMAP.md`, label: "Roadmap", external: true },
      { href: "/blog", label: "Blog" },
      { href: "/blog/rss.xml", label: "RSS feed" },
      { href: "/changelog", label: "Changelog" },
      { href: "/api/chart?lat=27.94&lon=-82.46", label: "REST API", external: true },
      { href: "/api/mcp", label: "MCP endpoint", external: true },
    ],
  },
];
