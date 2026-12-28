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
    "Compute multi-sun skies, eclipse schedules, yearly sky climate, and deterministic world state for games. Includes a live 3D alien world pairing Caelus with Adam Sturrock's MIT-licensed AstrobotanyJS flora.",
  path: "/games",
});

const QUERIES: Array<{ when: string; call: string; gives: string }> = [
  { when: "Every frame", call: "sceneGeometry()", gives: "Where each sun and moon is, how much light it gives, and the stage of twilight" },
  { when: "Ahead of time", call: "when(inEclipse())", gives: "The exact start and end of the next eclipse, twilight, or rising" },
  { when: "Once for each place", call: "skyClimate()", gives: "A year of light, seasons, day length, and tides" },
  { when: "While you build", call: "diagnoseSyntheticSystem()", gives: "A list of orbits that could not exist, before you ship them" },
];

const COMPUTES: Array<{ title: string; line: string; calls: string[]; href: string; earth?: boolean }> = [
  {
    title: "Suns, moons, and twilight",
    line: "One call gives the direction, size, and light of every sun and moon over a place. Twilight lasts until every sun has set, and a day that never ends is reported as one.",
    calls: ["sceneGeometry()", "riseSet()"],
    href: "/docs/synthetic",
  },
  {
    title: "Eclipse and twilight schedules",
    line: "Ask when something starts and ends instead of testing every frame. The search checks between steps, so it finds an eclipse that lasts 90 seconds.",
    calls: ["when()", "inEclipse()", "aboveHorizon()"],
    href: "/docs/time-queries",
  },
  {
    title: "Climate for plants and survival",
    line: "Sum up a year of sky at a place: light on the ground, seasons, day length, eclipses, moonlight, and tides. Use the numbers to place biomes or make winters hard.",
    calls: ["skyClimate()"],
    href: "/docs/synthetic#sky-climate",
  },
  {
    title: "Checks on the world you wrote",
    line: "Find a moon too close to its planet, an orbit that breaks Kepler's third law, or air that bends light too far.",
    calls: ["diagnoseSyntheticSystem()", "validateWorldFrame()"],
    href: "/docs/synthetic#validation",
  },
  {
    title: "The same sky for every player",
    line: "The sky depends only on the world and the time, so each client works it out alone with nothing to send. Compare digests after rounding, because raw floating-point bits can differ between platforms.",
    calls: ["Engine.withWorld()", "chartDigest()"],
    href: "/docs/canonical",
  },
  {
    title: "Character traits and daily change",
    line: "Give a character or an object a moment and place of birth, and draw its temperament, how it gets on with others, and what shifts day to day from one hidden state. Players see behavior and never the source.",
    calls: ["engine.chart()", "synastryAspects()", "transitAspects()"],
    href: "/docs/charts",
    earth: true,
  },
  {
    title: "Finding the way by sun and shadow",
    line: "Recover a place from the height of the sun, or the time from the angle of a shadow, in a game with no map.",
    calls: ["geolocate()", "chronolocate()"],
    href: "/docs/observation",
    earth: true,
  },
  {
    title: "Tools for coding agents",
    line: "An agent can call tested functions through the MCP server instead of writing its own orbit math, and can check a rendered shadow against the real sky.",
    calls: ["caelus-mcp", "verifyObservation()"],
    href: "/docs/mcp",
  },
];

const SAMPLE_LINES = GAME_SAMPLE.split("\n").length;

/**
 * Games: the live world first, then what a game asks for and when, what the
 * engine computes, a world definition to run, the world above opened up, and
 * where to go next.
 */
export default function GamesPage() {
  return (
    <main>
      <div className="landing games">
        <Opener
          layout="wide"
          title="Sky mechanics for game worlds"
          lead="Define a star system once, and Caelus tells your game where every sun and moon stands at any time. Your own engine draws the result."
          figure={<GamesStage />}
        />

        <Section title="What your game asks for, and when" id="for-games">
          <div className="table-scroll ev-stack">
            <table>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Call</th>
                  <th scope="col">What comes back</th>
                </tr>
              </thead>
              <tbody>
                {QUERIES.map((r) => (
                  <tr key={r.call}>
                    <th scope="row">{r.when}</th>
                    <td data-label="Call">
                      <code>{r.call}</code>
                    </td>
                    <td data-label="What comes back">{r.gives}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          title="What Caelus computes for games"
          lead="Everything here works on a world you invent, except the two marked for Earth."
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
          lead="A red star, a planet, and a fast moon, then the three questions from the table above. Press Run to compute the answers here."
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

        <Section title="Inside this world" lead="The world in the picture at the top of the page, opened up.">
          <WorldInside />
        </Section>

        <Section title="Go further" id="drop-in-kit">
          <EntryList
            entries={[
              {
                href: "/docs/game-integration",
                title: "Game integration guide",
                line: "Connect Caelus to your scene, with a ready adapter for AstrobotanyJS and exports for climate models and Foundry VTT.",
              },
              {
                href: "/instruments/world-almanac",
                title: "World Almanac",
                line: "Work out the days, seasons, eclipses, and calendar of a planet you design.",
              },
              {
                href: "/docs/synthetic",
                title: "Custom worlds guide",
                line: "Every field of a star system and a world, with the checks it must pass.",
              },
            ]}
          />
        </Section>
      </div>
    </main>
  );
}
