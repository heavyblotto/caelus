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
  accuracy: `${bound("Sun–Saturn")} for the Sun and Mercury to Saturn; the Moon and outer planets are listed per body`,
  coverage: `${FACTS.houseSystems} house systems, Chiron, nodes`,
  runtime: "browser, edge, Node, and Python; ~162 KB gzipped with its embedded data",
};

export const RIVAL_ROWS: LibraryRow[] = [
  {
    name: "Swiss Ephemeris (sweph, WASM ports)",
    href: "https://www.astro.com/swisseph/swephinfo_e.htm",
    license: "AGPL-3.0 / 700 CHF",
    accuracy: "0.001″",
    coverage: "houses, Chiron, nodes",
    runtime: "native Node or 250 KB–1.7 MB WASM, plus data files",
  },
  {
    name: "astronomy-engine",
    href: "https://github.com/cosinekitty/astronomy",
    license: "MIT",
    accuracy: "±60″",
    coverage: "no houses, Chiron, or nodes",
    runtime: "browser and edge, 41 KB gzipped",
  },
  {
    name: "astronomia",
    href: "https://www.npmjs.com/package/astronomia",
    license: "MIT",
    accuracy: "sub-arcsecond planets",
    coverage: "no astrology layer",
    runtime: "48 KB gzipped plus VSOP data",
  },
  {
    name: "ephemeris (Moshier port)",
    href: "https://www.npmjs.com/package/ephemeris",
    license: "GPL-3.0",
    accuracy: "<0.1″ planets, ~3″ Moon",
    coverage: "no houses",
    runtime: "235 KB minified, stale since ~2020",
  },
  {
    name: "celestine",
    href: "https://github.com/Anonyfox/celestine",
    license: "MIT",
    accuracy: "sub-arcsecond (claimed)",
    coverage: "houses (7 systems), Chiron, nodes",
    runtime: "59 KB gzipped, v0.2.x since Jan 2026",
  },
  {
    name: "Skyfield",
    href: "https://rhodesmill.org/skyfield/",
    license: "MIT",
    accuracy: "milliarcsecond (JPL)",
    coverage: "no astrology layer",
    runtime: "Python only, 32 MB–3.1 GB BSP files",
  },
];

/** The paragraph that stood under the table, for the Features page. */
export const CLOSEST_MATCH =
  "Among MIT-licensed JavaScript libraries, celestine (v0.2.1, January 2026) is the closest match because it also calculates houses, Chiron, and lunar nodes without external data files. Caelus differs by publishing a full error table for each body, by providing an MCP server and an edge API, and by supporting " +
  `${FACTS.houseSystems} house systems to celestine's seven.`;
