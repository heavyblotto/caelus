import Link from "next/link";
import WorldsDemoIsland from "../worlds/WorldsDemoIsland";
import CodeBlock from "../../components/CodeBlock";
import { GAME_SAMPLE } from "../../lib/game-sample";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Caelus for game worlds",
  description:
    "Compute multi-sun skies, eclipse schedules, yearly sky climate, and deterministic world state for games. Includes a live 3D alien world pairing Caelus with Adam Sturrock's MIT-licensed AstrobotanyJS flora.",
  path: "/games",
});

type Capability = {
  id: string;
  status: string;
  title: string;
  body: string;
  calls: string[];
  href: string;
};

// What works today. Each tile names the calls, so a reader can check it.
const SHIPPED: Capability[] = [
  {
    id: "LIGHT",
    status: "v0.27",
    title: "Suns, moons, and twilight",
    body: "A single call returns the direction, apparent angular diameter, and flux weight of every sun and moon over a location. Twilight continues until every sun has set, and polar day or polar night returns an explicit named horizon state instead of NaN.",
    calls: ["sceneGeometry()", "riseSet()"],
    href: "/docs/synthetic",
  },
  {
    id: "EVENT",
    status: "v0.27",
    title: "Eclipse and twilight schedules",
    body: "Query exact start and end timestamps for eclipses, twilight stages, or visibility windows. Because the root finder checks sub-interval bounds, it catches brief events like a 90-second eclipse that would fall between fixed time steps.",
    calls: ["when()", "inEclipse()", "aboveHorizon()"],
    href: "/docs/time-queries",
  },
  {
    id: "CLIMATE",
    status: "v0.27",
    title: "Sky climate for ecology and survival",
    body: "Summarize a full year of sky conditions at a location in one record, including ground insolation, seasonal swing, photoperiod, eclipse darkening, moonlight, and tidal pull. Use these numbers to drive biome placement, dark-season survival, and coastal tides.",
    calls: ["skyClimate()"],
    href: "/docs/synthetic",
  },
  {
    id: "LINT",
    status: "v0.27",
    title: "Author-time world validation",
    body: "Validate custom star systems before shipping to catch broken parent-child hierarchies, moons inside the Roche limit or outside the Hill sphere, orbits that violate Kepler's third law, and atmospheres that cause super-refraction.",
    calls: ["diagnoseSyntheticSystem()", "validateWorldFrame()"],
    href: "/docs/synthetic",
  },
  {
    id: "SYNC",
    status: "Live",
    title: "Deterministic sky state across clients",
    body: "Every calculation depends only on the world definition and timestamp, with no network calls or hidden state. Multiplayer clients compute matching lighting, eclipses, and tides independently without syncing sky state over the wire, and CI verifies TypeScript against the Python reference.",
    calls: ["Engine.withWorld()", "chartDigest()"],
    href: "/docs/canonical",
  },
  {
    id: "FATE",
    status: "Earth sky today",
    title: "Character charts and transits",
    body: "Assign a character or item a birth timestamp and coordinates to generate a compact chart state. You can derive character traits from natal placements, relationship compatibility from synastry aspects, and daily modifiers from transits without exposing astrological terms to the player.",
    calls: ["engine.chart()", "synastryAspects()", "transitAspects()"],
    href: "/docs/charts",
  },
  {
    id: "NAV",
    status: "Earth only",
    title: "Sun and shadow navigation",
    body: "Recover observer coordinates from solar altitude sightings or local time from shadow angles in games without a minimap. These functions support Earth skies only and throw an error if called on a synthetic world.",
    calls: ["geolocate()", "chronolocate()"],
    href: "/docs/observation",
  },
  {
    id: "AGENT",
    status: "Live",
    title: "Ready for AI coding agents",
    body: "With zero runtime dependencies, an MIT license, an llms.txt guide, and an MCP server, coding agents can call verified orbital functions instead of writing ad-hoc sky math. For Earth scenes, verifyObservation() checks rendered shadows against astronomical ground truth.",
    calls: ["caelus-mcp", "verifyObservation()"],
    href: "/docs/mcp",
  },
];

// Designed, not built. Source: docs/v0.27-games-showcase-plan.md.
const PLANNED: Array<{ id: string; title: string; body: string }> = [
  {
    id: "BRIDGE",
    title: "Render bridge",
    body: "A per-frame GPU buffer of sky state interpolated between exact evaluations, with advance warnings for upcoming eclipses and twilight transitions.",
  },
  {
    id: "LUX",
    title: "Radiometry and eclipse volumes",
    body: "Illuminance, exposure, and eclipse color values for lighting pipelines, plus eclipse shadow-cone geometry for volumetric fog and clouds.",
  },
  {
    id: "ZODIAC",
    title: "Charts on invented worlds",
    body: "House cusps, custom zodiacs, and synastry calculated inside synthetic world frames so character charts work on non-Earth worlds.",
  },
  {
    id: "ENGINES",
    title: "Engine adapters and guides",
    body: "Coordinate-system conventions, starter projects, and integration guides for Godot, Unity, Unreal Engine, and Three.js.",
  },
];

const GAME_READS: Array<{ when: string; call: string; gives: string }> = [
  { when: "Every frame", call: "sceneGeometry()", gives: "Sun and moon directions, twilight stage, and eclipse state" },
  { when: "Ahead of time", call: "when(inEclipse())", gives: "Exact start and end times for eclipses and twilight" },
  { when: "Per site", call: "skyClimate()", gives: "Annual insolation, seasonal swing, photoperiod, and tides" },
  { when: "At build time", call: "diagnoseSyntheticSystem()", gives: "Validation checks for unstable orbits and invalid worlds" },
];

/**
 * Games: what Caelus does for a game. Opens on the full Worlds stage (the live
 * proof), then the table of what a game reads, an index of what works today
 * with the calls behind each entry, a runnable listing, and what is planned,
 * set apart as planned.
 */
export default function GamesPage() {
  return (
    <main>
      <div className="engine-page">
        <header className="opener">
          <h1>Sky mechanics for game worlds</h1>
          <p className="opener__lead">
            Define a star system once and query where every sun and moon sits, when the next
            eclipse starts, and how a full year of light and tides affects any location. Caelus
            computes deterministic sky state across every machine while your engine handles
            rendering.
          </p>
          <p className="status-line">
            <span className="led led--next" aria-hidden="true" />
            World frames ship in v0.27 (in development). The current release on npm and PyPI is{" "}
            {SITE.version}.
          </p>
        </header>
      </div>

      <WorldsDemoIsland embedded />

      <div className="engine-page" id="for-games">
        <section className="section">
          <h2>What your game queries and when</h2>
          <div className="sheet">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Call</th>
                    <th scope="col">Returns</th>
                  </tr>
                </thead>
                <tbody>
                  {GAME_READS.map((r) => (
                    <tr key={r.call}>
                      <th scope="row">{r.when}</th>
                      <td>
                        <code>{r.call}</code>
                      </td>
                      <td>{r.gives}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="caption">
              Table 1. The main sky queries a game runs against Caelus. Caelus provides orbital
              geometry and lighting inputs for your own renderer, weather system, or ecology
              simulation.
            </p>
          </div>
        </section>

        <section className="section">
          <h2>What Caelus computes for games</h2>
          <div className="index">
            {SHIPPED.map((c) => (
              <Link key={c.id} href={c.href} className="index__row">
                <span className="index__head">
                  <span className="index__title">{c.title}</span>
                  <em>{c.status}</em>
                </span>
                <span className="index__body">{c.body}</span>
                <span className="index__calls">{c.calls.join("  ")}</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="section">
          <h2>Defining and querying a custom world</h2>
          <div className="sheet">
            <CodeBlock lang="typescript" label="world.ts" code={GAME_SAMPLE} run />
            <p className="caption">
              Listing 1. Define a custom world, evaluate a single sky frame, compute its annual
              climate, and find upcoming eclipses. Click Run to execute the TypeScript code in
              your browser.
            </p>
          </div>
        </section>

        <section className="planned">
          <h2>Planned features</h2>
          <p>
            These features are designed for upcoming releases and are not yet available to
            install.{" "}
            <a
              href={`${SITE.repo}/blob/main/docs/v0.27-games-showcase-plan.md`}
              target="_blank"
              rel="noreferrer"
            >
              Read the roadmap
            </a>
          </p>
          <ul>
            {PLANNED.map((c) => (
              <li key={c.id}>
                <span className="led led--next" aria-hidden="true" />
                <span>
                  <strong>{c.title}.</strong> {c.body}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
