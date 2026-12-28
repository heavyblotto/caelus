/**
 * How Caelus compares with other ephemeris libraries: the rows that used to
 * stand on Sources and licensing. The one table that shows them is
 * /features#compare; other pages link to it.
 *
 * Plain data with no JSX, so the Next and Astro builds and tests can import it.
 * Rival figures are each project's own published ones. Caelus figures are read
 * from packages/caelus/accuracy.json.
 */
import accuracy from "caelus/accuracy.json";
import { FACTS } from "./facts";

export type LibraryRow = {
  name: string;
  href: string;
  license: string;
  /** Published accuracy, with its unit. */
  accuracy: string;
  /** What it computes. */
  coverage: string;
  /** Where it runs and what it weighs. */
  runtime: string;
};

/** When the rival figures were read, for the sentence beside the table. */
export const COMPARISON_REVIEWED = "between February and June 2026";

const bound = (label: string) => accuracy.summary.find((s) => s.label === label)?.bound ?? "";

export const CAELUS_ROW: LibraryRow = {
  name: "Caelus",
  href: "/validation",
  license: "MIT",
  accuracy: `${bound("Sun–Saturn")} for the Sun and Mercury through Saturn; Moon and outer planets listed per body`,
  coverage: `${FACTS.houseSystems} house systems, Chiron, nodes`,
  runtime: "Browser, edge, Node.js, and Python; ~162 KB gzipped with embedded data",
};

export const RIVAL_ROWS: LibraryRow[] = [
  {
    name: "Swiss Ephemeris (sweph, WASM ports)",
    href: "https://www.astro.com/swisseph/swephinfo_e.htm",
    license: "AGPL-3.0 / 700 CHF",
    accuracy: "0.001″",
    coverage: "Houses, Chiron, nodes",
    runtime: "Native Node.js or 250 KB–1.7 MB WASM, plus data files",
  },
  {
    name: "astronomy-engine",
    href: "https://github.com/cosinekitty/astronomy",
    license: "MIT",
    accuracy: "±60″",
    coverage: "No houses, Chiron, or nodes",
    runtime: "Browser and edge, 41 KB gzipped",
  },
  {
    name: "astronomia",
    href: "https://www.npmjs.com/package/astronomia",
    license: "MIT",
    accuracy: "Sub-arcsecond planets",
    coverage: "No astrology layer",
    runtime: "48 KB gzipped plus VSOP data",
  },
  {
    name: "ephemeris (Moshier port)",
    href: "https://www.npmjs.com/package/ephemeris",
    license: "GPL-3.0",
    accuracy: "<0.1″ planets, ~3″ Moon",
    coverage: "No houses",
    runtime: "235 KB minified, last updated around 2020",
  },
  {
    name: "celestine",
    href: "https://github.com/Anonyfox/celestine",
    license: "MIT",
    accuracy: "Sub-arcsecond (claimed)",
    coverage: "Houses (7 systems), Chiron, nodes",
    runtime: "59 KB gzipped, v0.2.x since Jan 2026",
  },
  {
    name: "Skyfield",
    href: "https://rhodesmill.org/skyfield/",
    license: "MIT",
    accuracy: "Milliarcsecond (JPL)",
    coverage: "No astrology layer",
    runtime: "Python only, 32 MB–3.1 GB BSP files",
  },
];

/** Summary comparison paragraph used alongside library comparison tables. */
export const CLOSEST_MATCH =
  "Among MIT-licensed JavaScript libraries, celestine (v0.2.1, January 2026) is the closest match because it also calculates houses, Chiron, and lunar nodes without external data files. Caelus adds a published per-body error table, an MCP server, an edge API, and support for " +
  `${FACTS.houseSystems} house systems compared with celestine's seven.`;
