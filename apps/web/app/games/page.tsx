import Link from "next/link";
import CodeBlock from "../../components/CodeBlock";
import EntryList from "../../components/EntryList";
import Opener from "../../components/Opener";
import Section from "../../components/Section";
import { GAME_SAMPLE } from "../../lib/game-sample";
import { pageMetadata } from "../../lib/seo";
import GamesStage from "../worlds/GamesStage";
import WorldInside from "../worlds/WorldInside";

export const metadata = pageMetadata({
  title: "Caelus for game worlds",
  description:
    "Calculate multi-sun skies, eclipse schedules, yearly sky climate, and deterministic world state for games. Try a live 3D alien world pairing Caelus with Adam Sturrock's MIT-licensed AstrobotanyJS flora.",
  path: "/games",
});

const QUERIES: Array<{ when: string; call: string; gives: string }> = [
  { when: "Every frame", call: "sceneGeometry()", gives: "Current position, brightness, and twilight stage for every sun and moon" },
  { when: "Ahead of time", call: "when(inEclipse())", gives: "Exact start and end times for upcoming eclipses, twilight transitions, or risings" },
  { when: "Once per location", call: "skyClimate()", gives: "A full year of ground light, seasons, day length, and tidal strength" },
  { when: "At design time", call: "diagnoseSyntheticSystem()", gives: "A diagnostic report flagging unstable or physically impossible orbits before you ship" },
];

const COMPUTES: Array<{ title: string; line: string; calls: string[]; href: string; earth?: boolean }> = [
  {
    title: "Suns, moons, and twilight",
    line: "One call returns the direction, angular size, and light contribution of every sun and moon at a location. Twilight continues until every sun has set, and polar days or tidally locked skies are reported explicitly.",
    calls: ["sceneGeometry()", "riseSet()"],
    href: "/docs/synthetic",
  },
  {
    title: "Eclipse and twilight schedules",
    line: "Query when an event starts and ends instead of polling every frame. The root finder checks between sample steps, so even a 90-second eclipse is caught accurately.",
    calls: ["when()", "inEclipse()", "aboveHorizon()"],
    href: "/docs/time-queries",
  },
  {
    title: "Sky climate for flora and survival",
    line: "Summarize an entire year of sky conditions at any location: ground light, seasonal swing, day length, eclipses, moonlight, and tides. Use these metrics to place biomes or drive winter survival mechanics.",
    calls: ["skyClimate()"],
    href: "/docs/synthetic#sky-climate",
  },
  {
    title: "Orbital sanity checks",
    line: "Catch moons orbiting inside the Roche limit, orbits that violate Kepler's third law, or atmospheric settings that bend light unrealistically before players see them.",
    calls: ["diagnoseSyntheticSystem()", "validateWorldFrame()"],
    href: "/docs/synthetic#validation",
  },
  {
    title: "Deterministic skies across clients",
    line: "Because sky state depends only on the world definition and simulation timestamp, every game client computes the same sky locally with zero network sync. Canonical mode rounds values before hashing so digests match across platforms.",
    calls: ["Engine.withWorld()", "chartDigest()"],
    href: "/docs/canonical",
  },
  {
    title: "Procedural character traits and daily cycles",
    line: "Assign an NPC or item a birth timestamp and location to derive personality traits, relationship compatibility, and shifting daily modifiers from a single compact seed.",
    calls: ["engine.chart()", "synastryAspects()", "transitAspects()"],
    href: "/docs/charts",
    earth: true,
  },
  {
    title: "Wayfinding by sun and shadow",
    line: "Let players determine their coordinates from solar altitude, or estimate the time of day from shadow angles, in worlds without a minimap.",
    calls: ["geolocate()", "chronolocate()"],
    href: "/docs/observation",
    earth: true,
  },
  {
    title: "Ready-made tools for coding agents",
    line: "AI coding agents can call tested astronomical functions over MCP instead of hand-rolling orbital math, and can verify rendered shadows against real sky geometry.",
    calls: ["caelus-mcp", "verifyObservation()"],
    href: "/docs/mcp",
  },
];

const SAMPLE_LINES = GAME_SAMPLE.split("\n").length;

export default function GamesPage() {
  return (
    <main>
      <div className="landing games">
        <Opener
          layout="wide"
          title="Sky mechanics for game worlds"
          lead="Define a star system once and let Caelus calculate where every sun and moon sits at any moment. Your game engine handles the rendering."
          figure={<GamesStage />}
        />

        <Section title="What your game calls, and when" id="for-games">
          <div className="table-scroll ev-stack">
            <table>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Call</th>
                  <th scope="col">What it returns</th>
                </tr>
              </thead>
              <tbody>
                {QUERIES.map((r) => (
                  <tr key={r.call}>
                    <th scope="row">{r.when}</th>
                    <td data-label="Call">
                      <code>{r.call}</code>
                    </td>
                    <td data-label="What it returns">{r.gives}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          title="What Caelus computes for games"
          lead="Every feature below works on custom star systems you design, except the two marked for Earth's sky."
        >
          <EntryList
            columns={2}
            headingLevel={3}
            entries={COMPUTES.map((c) => ({
              href: c.href,
              title: c.title,
              meta: c.earth ? "Earth's sky only" : undefined,
              line: (
                <>
                  {c.line}
                  <span className="games-calls">
                    {c.calls.map((call) => (
                      <code key={call}>{call}</code>
                    ))}
                  </span>
                </>
              ),
            }))}
          />
        </Section>

        <Section
          title="Define a world"
          lead="Here is a red dwarf star, a planet, and a fast moon, followed by the three core queries from the table above. Click Run to compute the results right here."
        >
          <div className="games-listing">
            <input type="checkbox" id="games-listing-all" className="games-listing__switch" />
            <CodeBlock lang="typescript" label="world.ts" code={GAME_SAMPLE} run />
            <label htmlFor="games-listing-all" className="btn btn-secondary btn-sm games-listing__more">
              <span className="games-listing__show">Show all {SAMPLE_LINES} lines</span>
              <span className="games-listing__hide">Show fewer lines</span>
            </label>
          </div>
        </Section>

        <Section title="Inside this world" lead="Inspect the live 3D world shown at the top of the page, including its current sky readings, climate, and flora.">
          <WorldInside />
        </Section>

        <Section title="Go further" id="drop-in-kit">
          <EntryList
            entries={[
              {
                href: "/docs/game-integration",
                title: "Game integration guide",
                line: "Wire Caelus into your scene using our drop-in AstrobotanyJS adapter, climate model exports, and Foundry VTT calendar packs.",
              },
              {
                href: "/instruments/world-almanac",
                title: "World Almanac",
                line: "Explore the day lengths, seasons, eclipses, and annual calendar of any planet you design.",
              },
              {
                href: "/docs/synthetic",
                title: "Custom worlds guide",
                line: "Walk through every field of a star system and world frame, plus the validation rules they must pass.",
              },
            ]}
          />
        </Section>
      </div>
    </main>
  );
}
