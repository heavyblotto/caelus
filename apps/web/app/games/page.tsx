import Link from "next/link";
import WorldsDemoIsland from "../worlds/WorldsDemoIsland";
import CodeBlock from "../../components/CodeBlock";
import PageClose from "../../components/PageClose";
import { GAME_SAMPLE } from "../../lib/game-sample";
import { SITE } from "../../lib/site";
import { pageMetadata } from "../../lib/seo";

export const metadata = pageMetadata({
  title: "Caelus for games: a sky that drives the world",
  description:
    "What Caelus does for a game: multi-sun skies, eclipses found ahead of time, sky climate for ecology, world validation, deterministic state, and characters with charts. With a live alien world pairing Caelus with Adam Sturrock's MIT AstrobotanyJS flora.",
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
    body: "One call returns the direction, apparent size, and light share of every sun and moon over a site. Twilight lasts until every sun is down, and a world with no sunrise reports that as a named state, never as a broken number.",
    calls: ["sceneGeometry()", "riseSet()"],
    href: "/docs/synthetic",
  },
  {
    id: "EVENT",
    status: "v0.27",
    title: "Eclipses and windows, ahead of time",
    body: "Ask when an eclipse, a twilight, or a body above the horizon begins and ends, and get exact times back. The search does not skip an event that starts and ends between two samples, so a 90-second eclipse is found.",
    calls: ["when()", "inEclipse()", "aboveHorizon()"],
    href: "/docs/time-queries",
  },
  {
    id: "CLIMATE",
    status: "v0.27",
    title: "Sky climate for ecology and survival",
    body: "A year of one site's sky in one record: light on the ground, seasonal swing, day length, light lost to eclipses, moonlit nights, and tide. It is the input for what grows where, how long the dark season is, and when the sea is high.",
    calls: ["skyClimate()"],
    href: "/docs/synthetic",
  },
  {
    id: "LINT",
    status: "v0.27",
    title: "World validation while authoring",
    body: "A star system is checked before it ships: broken hierarchies, moons inside the Roche limit or outside the Hill sphere, orbits that break Kepler's third law, and atmospheres that trap light.",
    calls: ["diagnoseSyntheticSystem()", "validateWorldFrame()"],
    href: "/docs/synthetic",
  },
  {
    id: "SYNC",
    status: "Live",
    title: "The same sky on every client",
    body: "Every result is a function of the world definition and a timestamp, with no network and no hidden state. Clients agree on light, eclipses, and tides without syncing any of it. The TypeScript and Python engines are pinned to each other in CI.",
    calls: ["Engine.withWorld()", "chartDigest()"],
    href: "/docs/canonical",
  },
  {
    id: "FATE",
    status: "Earth sky today",
    title: "Characters with charts",
    body: "Give a character or an object a birth instant and a place, and its chart is a few numbers of state. Temperament can come from the chart, chemistry between two characters from their synastry, and good and bad days from transits. None of it has to be shown as astrology.",
    calls: ["engine.chart()", "synastryAspects()", "transitAspects()"],
    href: "/docs/charts",
  },
  {
    id: "NAV",
    status: "Earth only",
    title: "Navigation by sun and shadow",
    body: "Recover a place from sun sightings or a time from a shadow, for games that take away the minimap. These functions work on Earth's sky and refuse an invented world.",
    calls: ["geolocate()", "chronolocate()"],
    href: "/docs/observation",
  },
  {
    id: "AGENT",
    status: "Live",
    title: "A kernel for AI-built engines",
    body: "No dependencies, an MIT licence, an llms.txt, and an MCP server, so a coding agent calls verified sky maths instead of writing its own. On Earth, a rendered shadow can be checked against the real one.",
    calls: ["caelus-mcp", "verifyObservation()"],
    href: "/docs/mcp",
  },
];

// Designed, not built. Source: docs/v0.27-games-showcase-plan.md.
const PLANNED: Array<{ id: string; title: string; body: string }> = [
  {
    id: "BRIDGE",
    title: "Render bridge",
    body: "A per-frame buffer of sky state for the GPU, interpolated between exact evaluations, with advance warning of eclipses and twilight changes.",
  },
  {
    id: "LUX",
    title: "Radiometry and eclipse volumes",
    body: "Illuminance, exposure, and eclipse colour for lighting, and the shadow cone of an eclipse as geometry for fog and clouds.",
  },
  {
    id: "ZODIAC",
    title: "Charts on invented worlds",
    body: "Houses, a custom zodiac, and synastry computed for a world frame, so characters with charts work off Earth too.",
  },
  {
    id: "ENGINES",
    title: "Engine adapters and guides",
    body: "Coordinate conventions and starter projects for Godot, Unity, Unreal, and Three.js, and a set of guides written for game developers.",
  },
];

const GAME_READS: Array<{ when: string; call: string; gives: string }> = [
  { when: "Every frame", call: "sceneGeometry()", gives: "Sun and moon directions, twilight stage, eclipse state" },
  { when: "Ahead of time", call: "when(inEclipse())", gives: "Exact start and end of every eclipse or twilight" },
  { when: "Per site", call: "skyClimate()", gives: "A year of light, seasons, nights, and tides" },
  { when: "While authoring", call: "diagnoseSyntheticSystem()", gives: "Broken orbits and impossible worlds, before they ship" },
];

/**
 * Games: what Caelus does for a game. Opens on the full Worlds stage (the live
 * proof), then lists what works today with the calls behind it, then what is
 * planned, labelled as planned.
 */
export default function GamesPage() {
  return (
    <main>
      <div className="bench">
        <header className="head">
          <div>
            <span className="lab">
              <span className="led led--next" aria-hidden="true" />
              For game developers · world frames are v0.27, not yet on npm
            </span>
            <h1>A sky that drives the world</h1>
          </div>
          <div className="stack--sm">
            <p>
              Define a star system once. Caelus returns where every sun and moon stands, when the
              next eclipse starts, and what a year of that sky does to one place, the same on every
              machine. Your engine draws it. The stage below is the proof: four invented worlds
              whose light, eclipses, seasons, and plant life all follow from their orbits.
            </p>
            <div className="row row--wrap">
              <a href="#for-games" className="btn btn-primary btn-sm">
                What Caelus does for a game &darr;
              </a>
              <Link href="/docs/synthetic" className="btn btn-secondary btn-sm">
                Synthetic guide
              </Link>
              <a
                href={`${SITE.repo}/blob/main/docs/v0.27-world-frame-spec.md`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-sm"
              >
                World frame spec
              </a>
            </div>
          </div>
        </header>
      </div>

      <WorldsDemoIsland embedded />

      <div className="bench" id="for-games">
        <div className="band">
          <span className="band__kicker">GAME</span>
          <h2>What Caelus does for a game</h2>
          <p>Each tile names the calls behind it and says where it works today.</p>
        </div>
        {SHIPPED.map((c) => (
          <Link key={c.id} href={c.href} className="tile s3">
            <div className="tile__h">
              <b>{c.id}</b>
              <span>{c.status}</span>
            </div>
            <div className="tile__b stack--sm">
              <h3>{c.title}</h3>
              <p>{c.body}</p>
              <div className="row row--wrap">
                {c.calls.map((fn) => (
                  <span key={fn} className="badge badge--accent mono">
                    {fn}
                  </span>
                ))}
              </div>
            </div>
          </Link>
        ))}

        <div className="band">
          <span className="band__kicker">CODE</span>
          <h2>One definition, every question</h2>
          <p>A world, a frame of its sky, a year of its climate, and its eclipses, in one runnable example.</p>
        </div>
        <section className="tile s7">
          <div className="tile__h">
            <b>CODE</b>
            <span>world.ts</span>
            <i><span className="led led--live" aria-hidden />Runnable in browser</i>
          </div>
          <div className="tile__b">
            <CodeBlock lang="typescript" label="world.ts" code={GAME_SAMPLE} run />
          </div>
        </section>
        <section className="tile s5">
          <div className="tile__h">
            <b>LOOP</b>
            <span>What a game reads, and how often</span>
          </div>
          <div className="tile__b stack">
            <h3>Caelus computes, your engine draws</h3>
            <p>
              Caelus is the source of truth for the sky and the forcing it puts on a world. It is
              not a renderer, a weather model, or an ecology simulator. The stage on this page
              is drawn by Three.js and AstrobotanyJS; the plant selection is example code on
              this site, not part of the package.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Call</th>
                    <th>Returns</th>
                  </tr>
                </thead>
                <tbody>
                  {GAME_READS.map((r) => (
                    <tr key={r.call}>
                      <td>{r.when}</td>
                      <td className="mono">{r.call}</td>
                      <td>{r.gives}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="dim small">
              World frames are on the <code>v0.27</code> branch. The release on npm and PyPI
              is {SITE.version}, which has the Earth sky and flat synthetic systems.
            </p>
          </div>
        </section>

        <div className="band">
          <span className="band__kicker">NEXT</span>
          <h2>Planned</h2>
          <p>Designed and not yet built. Nothing in this row can be installed today.</p>
          <div className="band__meta">
            <a
              href={`${SITE.repo}/blob/main/docs/v0.27-games-showcase-plan.md`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary btn-sm"
            >
              Read the plan
            </a>
          </div>
        </div>
        {PLANNED.map((c) => (
          <section key={c.id} className="tile s3">
            <div className="tile__h">
              <b>{c.id}</b>
              <span>Planned</span>
              <i><span className="led led--next" aria-hidden />Not built</i>
            </div>
            <div className="tile__b stack--sm">
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </div>
          </section>
        ))}

        <div className="tile s12">
          <div className="tile__b">
            <PageClose
              title="Build a world with Caelus"
              secondaryHref="/docs/synthetic"
              secondaryLabel="Synthetic ephemeris guide"
            />
          </div>
        </div>
      </div>
    </main>
  );
}
