/**
 * Figures, code samples, capability tiles, and package cards shown on both the
 * home page and the Ephemeris Engine page, kept in one place so the two cannot
 * drift apart.
 */
import type { ReactNode } from "react";
import type { CodeBlockTab } from "../components/CodeBlock";
import {
  FACTS,
  formatGoldenChecks,
  formatHouseSystemsProse,
  formatMcpToolsProse,
  formatMcpToolsTitle,
  formatSiderealProse,
  formatWorstNano,
} from "./facts";
import { NPM, PYPI, SITE } from "./site";

// Measured credibility figures on the first screen. Every figure links to its
// verification page or source artifact.
export const PROOF: Array<{ num: string; label: string; href: string; src: string }> = [
  { num: formatWorstNano(), label: "Nano-arcsec TS/Python delta", href: "/validation", src: "Validation" },
  { num: formatGoldenChecks(), label: "Golden checks in CI", href: "/validation", src: "Validation" },
  { num: String(FACTS.mcpTools), label: "Offline MCP tools", href: "/docs/mcp", src: "MCP setup" },
  { num: "~162 KB", label: "Engine + data, gzipped", href: "/docs/data-tiers", src: "Data tiers" },
  { num: "1000–3000", label: "AD JPL-validated span", href: "/validation", src: "JPL Horizons" },
  { num: "0 / MIT", label: "Runtime deps · MIT license", href: `${SITE.repo}/blob/main/LICENSE`, src: "LICENSE" },
];

// Multi-runtime comparison showing identical astronomical computation across
// TypeScript (runnable in the browser), Python, and MCP JSON-RPC.
export const RUNTIME_TABS: CodeBlockTab[] = [
  {
    id: "ts",
    label: "TypeScript (runnable)",
    lang: "typescript",
    fileLabel: "scene-and-chart.ts",
    run: true,
    code: `import { Engine, fmtLon, julianDay, sceneGeometry } from "caelus";
import { embeddedData } from "caelus/data-embedded";

const engine = new Engine(embeddedData);
const jd = julianDay(2026, 6, 21, 18, 0, 0);

const chart = engine.chart(2026, 6, 21, 18, 0, 0, 40.71, -74.01, "placidus");
const scene = sceneGeometry(engine, jd, 40.71, -74.01);

({
  sun: fmtLon(chart.bodies.sun.lon),
  ascendant: fmtLon(chart.angles.asc),
  sunAltDeg: Number(scene.sun.altitudeApparentDeg.toFixed(2)),
  shadowBearingDeg: Number(scene.shadow.bearingDeg.toFixed(2)),
  chronosense: scene.chronosense.line,
});`,
  },
  {
    id: "py",
    label: "Python",
    lang: "python",
    fileLabel: "chart.py",
    code: `from astroengine import Engine, julian_day

engine = Engine("full")
jd = julian_day(2026, 6, 21, 18, 0, 0)

sun_lon = engine.longitude("sun", jd)
moon_lon = engine.longitude("moon", jd)
houses = engine.houses(jd, 40.71, -74.01, "placidus")

print(f"Sun: {sun_lon:.4f} deg | Moon: {moon_lon:.4f} deg")
print(f"ASC: {houses['ascendant']:.4f} deg | MC: {houses['mc']:.4f} deg")`,
  },
  {
    id: "mcp",
    label: "MCP JSON",
    lang: "json",
    fileLabel: "verify_observation.json",
    code: `{
  "tool": "verify_observation",
  "arguments": {
    "date": "2026-06-21",
    "time": "18:00:00",
    "lat": 40.7128,
    "lon": -74.006,
    "observed": {
      "shadowBearingDeg": 15.8,
      "shadowLengthRatio": 0.32
    }
  }
}`,
  },
];

// Twelve core capabilities (3 complete rows of 4 tiles on desktop).
export const CAPABILITIES: Array<{ title: string; href: string; tag: string; desc: ReactNode }> = [
  {
    title: "Charts and houses",
    href: "/docs/charts",
    tag: "Core",
    desc: <>Calculate positions from the Sun through Pluto, Chiron, and the lunar nodes across {formatHouseSystemsProse()} house systems, the tropical zodiac, and {formatSiderealProse()} sidereal ayanamsas.</>,
  },
  {
    title: "Physical observation",
    href: "/docs/observation",
    tag: "Forensics",
    desc: <>Calculate 3D shadow vectors, twilight stages, and lunar bright-limb tilt. Verify photo metadata or work backward from sky observations to timestamps and coordinates.</>,
  },
  {
    title: "Events and eclipses",
    href: "/docs/eclipses",
    tag: "Sky",
    desc: <>Find rise, set, meridian transit, planetary stations, lunar phases, and solar or lunar eclipses with central shadow paths and local contact times.</>,
  },
  {
    title: "Sky dating",
    href: "/docs/sky-dating",
    tag: "Inverse",
    desc: <>Search multi-century ranges with <code>dateSky</code> for every date interval matching planetary sign placements, aspects, lunar phases, or visibility rules.</>,
  },
  {
    title: "Uncertain times",
    href: "/docs/uncertain-time",
    tag: "Stability",
    desc: <>Sweep an approximate birth-time window with <code>chartStability</code> to see which placements stay fixed and which signs or cusps change.</>,
  },
  {
    title: "First visibility",
    href: "/docs/heliacal",
    tag: "Heliacal",
    desc: <>Calculate heliacal risings and settings, inner-planet apparitions, and first lunar crescents with explicit atmospheric clarity bounds.</>,
  },
  {
    title: "Derived charts",
    href: "/docs/derived",
    tag: "Methods",
    desc: <>Compute solar and lunar returns, secondary progressions, solar arc directions, composite and Davison charts, harmonics, draconic transforms, dignities, and sect.</>,
  },
  {
    title: "Hellenistic time-lords",
    href: "/docs/hellenistic",
    tag: "Traditional",
    desc: <>Calculate seven sect-aware Hermetic lots, annual and monthly profections, 75-year firdaria periods, four-level zodiacal releasing, and primary directions.</>,
  },
  {
    title: "Vedic and Jyotish",
    href: "/docs/vedic",
    tag: "Sidereal",
    desc: <>Compute nakshatras with padas, Vimshottari, Yogini, and Ashtottari dashas, Parashari divisional charts (vargas), Ashtakavarga, and classical yogas.</>,
  },
  {
    title: "Interpretation and briefs",
    href: "/docs/interpretation",
    tag: "Audited",
    desc: <>Turn a chart into ranked, citable facts, match them against a rule corpus, and check LLM output against real placements with <code>auditCitations</code>.</>,
  },
  {
    title: "Synthetic orbits and digests",
    href: "/docs/synthetic",
    tag: "Portable",
    desc: <>Define custom periodic or 3D Keplerian orbits inside the sky engine, and export deterministic JSON with SHA-256 <code>chartDigest</code> hashes.</>,
  },
  {
    title: "MCP server",
    href: "/docs/mcp",
    tag: `${FACTS.mcpTools} tools`,
    desc: <>Connect <code>caelus-mcp</code> over stdio or Streamable HTTP to give Claude, Cursor, and custom agents access to {formatMcpToolsProse()} local astronomical tools.</>,
  },
];

// Six packages (2 complete rows of 3 tiles on desktop, including PyPI).
export const PACKAGES: Array<{
  registry: "npm" | "PyPI";
  name: string;
  href: string;
  desc: string;
}> = [
  {
    registry: "npm",
    name: "caelus",
    href: NPM.caelus,
    desc: "The core ephemeris, chart, physical observation, and query library with zero runtime dependencies (~162 KB gzipped with embedded data).",
  },
  {
    registry: "PyPI",
    name: "caelus-engine",
    href: PYPI.caelusEngine,
    desc: "The Python reference implementation, built with only the standard library. It generates the golden fixtures used to verify the TypeScript build in CI.",
  },
  {
    registry: "npm",
    name: "caelus-mcp",
    href: NPM.mcp,
    desc: `${formatMcpToolsTitle()} astronomical and astrology tools for AI clients over stdio and Streamable HTTP, covering charts, transits, synastry, eclipses, observation, and Vedic timing.`,
  },
  {
    registry: "npm",
    name: "caelus-birth",
    href: NPM.birth,
    desc: "Converts local birth dates, times, and coordinates to UTC using historical IANA time zone and daylight saving rules.",
  },
  {
    registry: "npm",
    name: "caelus-wheel",
    href: NPM.wheel,
    desc: "Server-safe React SVG charts: the flat ChartWheel (~4.3 KB gzipped), tilted 3D ChartSphere, AstroMap, Kundli, and EphemerisGraph.",
  },
  {
    registry: "npm",
    name: "caelus-delineations-pd",
    href: NPM.delineationsPd,
    desc: "Public-domain chart interpretations and correspondence tables for the optional interpretation layer, versioned separately from the core math.",
  },
];
