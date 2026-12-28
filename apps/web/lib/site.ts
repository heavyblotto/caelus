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
import { DOCS_GROUPS } from "./capabilities";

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
 * Primary navigation: Home, then one item for each kind of reader the home page
 * addresses, then Blog and Docs.
 */
export const NAV: NavItem[] = [
  { href: "/", label: "Home" },
  { href: "/games", label: "Games" },
  { href: "/developers", label: "Developers" },
  { href: "/ephemeris-engine", label: "Ephemeris Engine" },
  { href: "/blog", label: "Blog" },
  { href: "/docs", label: "Docs" },
];

/** Sections with no navigation item of their own, and the item that owns each. */
const NAV_OWNERS: Array<[section: string, owner: string]> = [
  ["/instruments", "/ephemeris-engine"],
  ["/features", "/docs"],
  ["/validation", "/docs"],
  ["/provenance", "/docs"],
  ["/how-it-was-built", "/docs"],
  ["/lab", "/docs"],
  ["/changelog", "/docs"],
];

/** The navigation item to mark as current on a page, if there is one. */
export function navOwner(pathname: string): string | undefined {
  const within = (section: string) => pathname === section || pathname.startsWith(`${section}/`);
  if (pathname === "/") return "/";
  return (
    NAV_OWNERS.find(([section]) => within(section))?.[1] ??
    NAV.find((item) => item.href !== "/" && within(item.href))?.href
  );
}

export type FooterColumn = { title: string; links: Array<NavItem & { external?: boolean }> };

export type DocsGroup = { id: string; title: string; question?: string; items: NavItem[] };

/** Sidebar for the docs shell: Start, the six capability groups, Reference, Evidence. */
export const DOCS_NAV: DocsGroup[] = DOCS_GROUPS;

/** Footer links to docs pages take their names from the one list. */
function docsLinks(hrefs: string[]): NavItem[] {
  const pages = DOCS_GROUPS.flatMap((g) => g.items);
  return hrefs.map((href) => {
    const page = pages.find((p) => p.href === href);
    if (!page) throw new Error(`Footer link ${href} is not in lib/capabilities.ts`);
    return { href, label: page.label };
  });
}

export const FOOTER: FooterColumn[] = [
  {
    title: "Use it",
    links: [
      { href: "/games", label: "Games" },
      { href: "/developers", label: "Developers" },
      { href: "/ephemeris-engine", label: "Ephemeris Engine" },
      { href: "/instruments", label: "Instruments" },
      { href: "/features", label: "Features" },
    ],
  },
  {
    title: "Docs",
    links: [
      { href: "/docs", label: "All guides" },
      ...docsLinks(["/docs/quickstart", "/docs/recipes", "/docs/mcp", "/docs/api"]),
      { href: "/api/chart?lat=27.94&lon=-82.46", label: "REST endpoint", external: true },
      { href: "/api/mcp", label: "MCP endpoint", external: true },
      { href: "/llms.txt", label: "llms.txt", external: true },
    ],
  },
  {
    title: "Evidence",
    links: docsLinks(["/validation", "/provenance", "/how-it-was-built", "/lab"]),
  },
  {
    title: "Project",
    links: [
      { href: SITE.repo, label: "GitHub", external: true },
      { href: SITE.starter, label: "Starter template", external: true },
      { href: `${SITE.repo}/blob/main/ROADMAP.md`, label: "Roadmap", external: true },
      { href: "/changelog", label: "Changelog" },
      { href: "/blog", label: "Blog" },
      { href: "/blog/rss.xml", label: "RSS feed", external: true },
      { href: SITE.x, label: "X (@vibecodemogul)", external: true },
    ],
  },
];
