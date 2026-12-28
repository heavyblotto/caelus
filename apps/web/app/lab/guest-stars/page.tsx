import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import CodeBlock from "../../../components/CodeBlock";
import { A, Code, H2, H3, Lead, P } from "../../../components/Prose";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";
import GuestStarsIsland, { type GuestStarsPayload } from "./GuestStarsIsland";

export const metadata = pageMetadata({
  title: "Guest Stars: Checking Historical Sky Records",
  description:
    "Explore historical Guest Stars records (comets, novae, meteor storms, and daytime Venus sightings from 687 BCE to 1900) checked against Caelus's computed sky geometry, with an interactive sky viewer.",
  path: "/lab/guest-stars",
  type: "article",
  keywords: [
    "Guest Stars",
    "historical astronomy",
    "guest star",
    "Venus seen by day",
    "meteor storm",
    "Lyrids",
    "Perseids",
    "Leonids",
    "sky view",
    "EXP-014",
  ],
});

const GUEST_STARS = "https://guillochon.github.io/guest-stars/";
const AUTHOR_X = "https://x.com/spallingerrer";
const AUTHOR_POST = "https://x.com/spallingerrer/status/2134869977606066377";
const EXP_DIR = "lab/experiments/EXP-014-guest-stars-annals";

interface TestSummary {
  n: number;
  rate: number;
  baselineN: number;
  baselineRate: number;
  z: number;
}

interface Receipt {
  run_at: string;
  git_sha: string;
  status: string;
  metrics: Record<string, number>;
  source: { retrieved: string };
  tests: { t1: TestSummary; t2: TestSummary; t3: TestSummary; showerCounts: Record<string, number> };
}

function loadReceipt(): Receipt | null {
  for (const base of [join(process.cwd(), "..", ".."), process.cwd()]) {
    const p = join(base, EXP_DIR, "results.json");
    if (existsSync(p)) {
      // The per-record rows are large; the page only needs the head.
      const raw = readFileSync(p, "utf8");
      const cut = raw.indexOf(',\n  "rows": [');
      return JSON.parse(cut > 0 ? `${raw.slice(0, cut)}\n}` : raw) as Receipt;
    }
  }
  return null;
}

const MCP_URL = "https://www.ephemengine.com/api/mcp";
const RESULTS_RAW =
  "https://raw.githubusercontent.com/heavyblotto/caelus/main/lab/experiments/EXP-014-guest-stars-annals/results.json";

const AI_PROMPT = `You have the Caelus MCP tools (astronomical ephemeris). Help me check records from
my Guest Stars catalog (https://guillochon.github.io/guest-stars/) against the computed sky.

For each record I give you (date, place or court, what was seen, sky region if any):

1. Observer: use the recording court's coordinates (such as Luoyang 34.62N 112.45E,
   Chang'an 34.27N 108.94E, Kaifeng 34.80N 114.31E, Kaesong 37.97N 126.55E,
   Kyoto 35.01N 135.77E, Baghdad 33.31N 44.36E). Ask me if the place is unclear.
2. Dates: the tools take UTC ISO times in the proleptic Gregorian calendar. Records
   before 15 Oct 1582 are Julian, so convert first. BCE years use astronomical
   numbering with a signed 6-digit year (687 BCE = -000686). Convert local time to UT
   by subtracting longitude/15 hours. Then check the instant.utc the tool returns:
   before 1582 it is shown in the Julian calendar and must match the record's date.
   If it does not, shift the date and call again.
3. Run the check that fits the record:
   - Venus or a star "seen by day": call sky_view every hour of daylight, aimed at
     the body; consistent if it is above the horizon with nakedEye true.
   - Comet, guest star or nova in a named region: call sky_view at night with
     overlays {"constellations": true}, aimed at the region; report how high the
     region gets after dark and how far it is from the Sun.
   - First or last sighting of a planet or star: use heliacal.
   - Eclipses, conjunctions, rising and setting: use sky_events.
4. For each record, report a verdict (consistent / inconsistent / can't tell), the
   numbers behind it, and what might explain a miss (a misread date or month, a
   different court, twilight viewing). Say plainly when a check cannot decide:
   many regions are visible on most nights.

Our batch results for 3,745 records, to compare with:
${RESULTS_RAW}`;

const ONE_RECORD_SETUP = `mkdir guest-check && cd guest-check
npm init -y && npm i caelus`;

const ONE_RECORD = `import { Engine, julianDay, visibility } from "caelus";
import { embeddedData } from "caelus/data-embedded";

const engine = new Engine(embeddedData);

// Record: "Venus seen by day", Korea, 19 Mar 1032 (Julian calendar).
// Observer: Kaesong, the Goryeo capital (latitude N, longitude E).
const lat = 37.97, lon = 126.55;
const day = julianDay(1032, 3, 19, 0, 0, 0, "julian") - lon / 360; // local midnight, in UT

let best = null;
for (let h = 6; h <= 18; h += 0.5) {
  const v = visibility(engine, "venus", day + h / 24, lat, lon);
  if (v.sunAltitude > 0 && (!best || v.margin > best.margin)) best = { hour: h, ...v };
}
console.log(best.margin > 0 ? "consistent" : "not visible",
  \`margin \${best.margin.toFixed(2)} mag at \${best.hour}:00 local, Venus \${best.altitude.toFixed(0)}° up\`);`;

const ONE_RECORD_RUN = `node check.mjs
# consistent margin 0.89 mag at 15:00 local, Venus 73° up`;

const FULL_RUN = `git clone https://github.com/heavyblotto/caelus && cd caelus
npm ci && npm run build -w caelus
node lab/experiments/EXP-014-guest-stars-annals/import.mjs      # pulls the live Guest Stars page
node lab/experiments/EXP-014-guest-stars-annals/experiment.mjs  # about 2 minutes`;

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** The first meteor storm in the demo data, drawn on the server so the page opens with a sky. */
function firstRecord() {
  for (const base of [join(process.cwd(), "..", ".."), process.cwd()]) {
    const p = join(base, "apps/web/public/demos/guest-stars.json");
    if (existsSync(p)) {
      const data = JSON.parse(readFileSync(p, "utf8")) as GuestStarsPayload;
      const first = data.rows.find((r) => r.test === "T2");
      if (first) return { first, retrieved: data.source.retrieved };
    }
  }
  throw new Error("apps/web/public/demos/guest-stars.json has no meteor storm; run scripts/build-guest-stars-demo.mjs");
}

export default function GuestStarsPage() {
  const receipt = loadReceipt();
  const t = receipt?.tests;

  return (
    <main className="container page ev-guest-page">
      <header>
        <Link href="/lab" className="back-link">
          <span aria-hidden="true">←</span> Lab
        </Link>
        <h1>Guest Stars: checking historical sky records</h1>
        <Lead>
          Choose a historical record of a comet, nova, meteor storm, or daytime Venus sighting to
          inspect the sky as its original observer would have seen it.
        </Lead>
      </header>
      <GuestStarsIsland {...firstRecord()} />

      <H2 id="records">About these records</H2>
      <P>
        <A href={GUEST_STARS}>Guest Stars</A> is a historical catalog of roughly 3,700 sky
        observations recorded between 687 BCE and 1900. Compiled from Chinese, Korean, Japanese,
        Islamic, Byzantine, European, and other chronicles, it collects comets, guest stars, novae,
        meteor storms, daytime sightings of Venus, and similar events, each graded and cited. For
        every dated entry with a known court or city, Caelus sets the observer&apos;s coordinates,
        computes the sky for that date, and tests whether the sighting matches the astronomy.
      </P>
      <P>
        The sky chart displays the moment Caelus selected for each check: Venus at its best daytime
        visibility margin, a named sky region at its highest altitude after dark, or the pre-dawn
        sky for a meteor storm. It overlays constellation lines, the ecliptic, and an outline of any
        region named in the chronicle. Dates before 15 October 1582 use the Julian calendar, and
        all times are shown in local mean time.
      </P>
      <P>
        Guest Stars was compiled by <A href={AUTHOR_X}>@spallingerrer</A> on X (
        <A href={AUTHOR_POST}>announcement</A>). All records, titles, dates, sky regions, grades,
        and citations come from their catalog and are used with credit.
      </P>

      {t ? (
        <>
          <H2 id="results">Results</H2>
          <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Test results">
            <table className="data-table">
              <caption className="caption">
                Percentage of historical records that match Caelus&apos;s computed sky, compared
                against shifted-date or control baselines (EXP-014).
              </caption>
              <thead>
                <tr>
                  <th scope="col">Test</th>
                  <th scope="col" className="r">Records</th>
                  <th scope="col" className="r">Match</th>
                  <th scope="col" className="r">Baseline</th>
                  <th scope="col" className="r">z</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["T1, Venus seen by day", t.t1, "Clears the bar"],
                    ["T2, meteor storms near a shower", t.t2, "Clears the bar"],
                    ["T3, named region up after dark", t.t3, "No power: baseline ties"],
                  ] as const
                ).map(([name, r, outcome]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td className="r num" data-label="Records">{r.n}</td>
                    <td className="r num" data-label="Match">{pct(r.rate)}</td>
                    <td className="r num" data-label="Baseline">{pct(r.baselineRate)}</td>
                    <td className="r num" data-label="z">{r.z.toFixed(1)}</td>
                    <td>{outcome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      <H2 id="tests">What we tested</H2>
      <P>
        <strong>T1, Venus seen by day.</strong> For each daylight-Venus record,
        we run Caelus&apos;s <Code>visibility()</Code> model (which accounts for
        sky brightness, atmospheric extinction, and limiting magnitude) every
        half hour of daylight on the recorded day or days. A record counts as
        consistent if Venus clears the daytime visibility threshold at any hour.
        As a null baseline, we run the exact same check on those records with
        their dates shifted by 200 to 1,460 days.
      </P>
      <P>
        <strong>T2, meteor storms.</strong> For each day-dated &quot;stars fell
        like rain&quot; record, we compute the Sun&apos;s ecliptic longitude on
        the pre-dawn morning (referenced to the J2000 equinox) and compare it
        against the peaks of nine annual meteor showers. Because shower orbits
        stay nearly fixed relative to the background stars, a storm from 687 BCE
        still aligns with its shower in J2000 longitude even though its calendar
        date drifts by weeks over the centuries. Any record within {"5°"} of a
        shower peak counts as a match, compared against a control set of every
        other day-dated record from the same courts.
      </P>
      <P>
        <strong>T3, named sky region.</strong> For comets, novae, supernovae,
        and guest stars that name a sky region, we checked whether that region
        rose at least {"10°"} above the horizon while the Sun was below{" "}
        {"-6°"} on the recorded dates. Because most regions are visible at some
        point in the night on almost any date of the year, the shifted-date null
        actually scores slightly higher than the real records, so this test has
        no discriminating power. Even so, the misses are informative: most of
        them are comets within {"20°"} of the Sun that observers likely spotted
        low in twilight or by their tails.
      </P>
      <P>
        Only two of the three tests clear our pre-registered threshold (at least
        15 percentage points above the null at z {"≥"} 3), so the overall
        experiment is marked inconclusive. T2 also highlights the ancient
        Leonids of 902 to 967 landing about {"12°"} ahead of the modern peak due
        to a millennium of nodal drift in that stream, which the fixed modern
        shower table scores as a miss.
      </P>
      <P>
        You can inspect the full experiment receipt in{" "}
        <A href={`${SITE.repo}/tree/main/${EXP_DIR}`}>{EXP_DIR}</A>
        {receipt ? ` (run ${receipt.run_at.slice(0, 10)}, ${receipt.git_sha}).` : "."}{" "}
        Observing coordinates use representative capitals by culture and era
        (such as Luoyang, Chang&apos;an, Kaifeng, and Hangzhou for China, or
        Gyeongju, Kaesong, and Hanseong for Korea); records from cultures
        without a single capital site, such as Europe at large, are left
        unlocated.
      </P>
      <H2 id="run-it-yourself">Run the checks yourself</H2>
      <P>
        Caelus is open source under the MIT license. You can check Guest Stars
        records in three ways, starting with the fastest no-code option.
      </P>

      <H3>Ask your AI (no code)</H3>
      <P>
        Caelus hosts a free public MCP server that requires no account or API
        key. Add <Code>{MCP_URL}</Code> as a custom connector in your AI client
        (in Claude, open Settings, Connectors, and choose Add custom connector;
        in other MCP clients, add it as a remote MCP server). In Claude Code,
        run <Code>claude mcp add caelus -- npx caelus-mcp</Code>. Once
        connected, paste the prompt below and send it any records you want to
        verify:
      </P>
      <CodeBlock code={AI_PROMPT} lang="bash" label="Prompt" />
      <P>
        This conversational flow uses <Code>sky_view</Code>&apos;s naked-eye
        flag for daytime Venus (a lighter check than the full{" "}
        <Code>visibility()</Code> model below) and verifies named regions with
        constellation overlays. It works well for quick spot checks; if you want
        to verify the entire catalog with the full model, run the Node script
        below.
      </P>

      <H3>Check one record in Node (2 minutes)</H3>
      <P>
        You will need Node 22 or newer. Create a working folder and install
        Caelus from npm:
      </P>
      <CodeBlock code={ONE_RECORD_SETUP} lang="bash" />
      <P>
        Save the script below as <Code>check.mjs</Code> to test the 1032 Korean
        &quot;Venus seen by day&quot; sighting from Kaesong:
      </P>
      <CodeBlock code={ONE_RECORD} lang="typescript" label="check.mjs" />
      <CodeBlock code={ONE_RECORD_RUN} lang="bash" />
      <P>
        To check a different sighting, swap in its date and coordinates. Pass{" "}
        <Code>&quot;julian&quot;</Code> for dates before 15 October 1582 and{" "}
        <Code>&quot;gregorian&quot;</Code> afterward. Years use astronomical
        numbering, so 1 BCE is <Code>0</Code> and 687 BCE is <Code>-686</Code>.
      </P>

      <H3>Re-run every check on the current catalog</H3>
      <P>
        The commands below fetch the live Guest Stars catalog and run all three
        tests, the null baselines, and a sky-view scene for every dated, located
        record:
      </P>
      <CodeBlock code={FULL_RUN} lang="bash" />
      <P>
        The script writes <Code>results.json</Code> alongside itself with one
        row per record, including the test name, verdict, and computed numbers.
        If you want to test different observing sites, edit{" "}
        <Code>observerFor()</Code> in <Code>experiment.mjs</Code>. The{" "}
        <A href={`${SITE.repo}/blob/main/${EXP_DIR}/README.md`}>experiment README</A>{" "}
        documents each test and its caveats in detail.
      </P>
    </main>
  );
}
