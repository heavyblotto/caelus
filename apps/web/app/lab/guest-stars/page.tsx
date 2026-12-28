import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import CodeBlock from "../../../components/CodeBlock";
import { A, Code, H2, H3, Lead, P } from "../../../components/Prose";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";
import GuestStarsIsland, { type GuestStarsPayload } from "./GuestStarsIsland";

export const metadata = pageMetadata({
  title: "Guest Stars, checked against the sky",
  description:
    "Caelus checks the dated records of Guest Stars (comets, novae, meteor storms, Venus by day, 687 BCE to 1900) against computed sky geometry, beats a moved-date null on Venus-by-day and meteor-storm records, and redraws each record's sky in the sky view.",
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

1. Observer: use the recording court's coordinates (for example Luoyang 34.62N 112.45E,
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
        <h1>Guest Stars, checked against the sky</h1>
        <Lead>
          Pick a historical record of a comet, a nova, a meteor storm, or Venus by day, and Caelus
          draws the sky its observer saw.
        </Lead>
      </header>
      <GuestStarsIsland {...firstRecord()} />

      <H2 id="records">What the records are</H2>
      <P>
        <A href={GUEST_STARS}>Guest Stars</A> is an annal of the sky from 687 BCE to 1900: about 3,700
        comets, guest stars, novae, meteor storms, daylight sightings of Venus and other portents,
        gathered from Chinese, Korean, Japanese, Islamic, Byzantine, European and other records, each
        graded and cited. For each dated record with a known court or city, Caelus places the
        observer, computes the sky for the recorded date, and asks whether the record could have
        happened.
      </P>
      <P>
        The drawing uses the instant Caelus picked: Venus at its best daylight margin, a named region
        at its highest after dark, or the pre-dawn sky of a meteor storm. It shows constellation
        figures, the ecliptic, and an outline of the region the record names. Dates before 15 October
        1582 are Julian, and times are local mean time.
      </P>
      <P>
        Guest Stars is by <A href={AUTHOR_X}>@spallingerrer</A> on X (
        <A href={AUTHOR_POST}>announcement</A>). The records, titles, dates, sky regions, grades and
        citations are theirs, used with credit.
      </P>

      {t ? (
        <>
          <H2 id="results">Results</H2>
          <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Test results">
            <table className="data-table">
              <caption className="caption">
                Share of records that match the computed sky, against the same check on moved dates or
                other records (EXP-014).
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
                    ["T3, named region up after dark", t.t3, "No power: the baseline ties"],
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

      <H2 id="tests">What was tested</H2>
      <P>
        <strong>T1, Venus seen by day.</strong> For each daylight-Venus record,
        Caelus&apos;s <Code>visibility()</Code> model (sky brightness, extinction,
        limiting magnitude) is run every half hour of daylight on the recorded
        day or days. A record is consistent when Venus clears the daylight limit
        at some hour. Null: the same records moved 200 to 1,460 days.
      </P>
      <P>
        <strong>T2, meteor storms.</strong> For each day-dated &quot;stars fell
        like rain&quot; record, the Sun&apos;s ecliptic longitude on the pre-dawn
        morning, referred to the J2000 equinox, is compared with the peaks of
        nine annual showers. Shower orbits stay nearly fixed against the stars,
        so a storm from 687 BCE should still land near its shower in this frame;
        a calendar date would drift by weeks. Within {"5°"} counts as a match.
        Control: every other day-dated record from the same courts.
      </P>
      <P>
        <strong>T3, named sky region.</strong> For comets, novae, supernovae and
        guest stars that name a region, was that region at least {"10°"} up with
        the Sun below {"-6°"} on the recorded dates? It almost always was,
        recorded date or not (the null scores higher than the records), so this
        test has no power. Its misses are still useful: most are comets within
        {" 20°"} of the Sun, seen low in twilight or by their tails.
      </P>
      <P>
        Two of three tests clear the pre-registered bar (at least 15 points over
        the null at z {"≥"} 3), so the experiment stands as inconclusive. T2 also
        shows the ancient Leonids of 902 to 967 about {"12°"} before the modern
        peak, the drift of that stream&apos;s node over a millennium, which the
        fixed modern table counts as a miss.
      </P>
      <P>
        Receipt: <A href={`${SITE.repo}/tree/main/${EXP_DIR}`}>{EXP_DIR}</A>
        {receipt ? ` (run ${receipt.run_at.slice(0, 10)}, ${receipt.git_sha}).` : "."}{" "}
        Observing sites are representative capitals per culture and era (for
        example Luoyang, Chang&apos;an, Kaifeng and Hangzhou for China; Gyeongju,
        Kaesong and Hanseong for Korea); records from cultures with no single
        site, such as Europe at large, are not located.
      </P>
      <H2 id="run-it-yourself">Run the checks yourself</H2>
      <P>
        Caelus is open source (MIT). Three ways to check Guest Stars records
        with it, from easiest to most complete.
      </P>

      <H3>Ask your AI (no code)</H3>
      <P>
        Caelus runs a free public MCP server; no account or key is needed. Add{" "}
        <Code>{MCP_URL}</Code> as a custom connector in your AI app (in Claude:
        Settings, Connectors, Add custom connector; in other MCP clients, add it
        as a remote MCP server). In Claude Code, run{" "}
        <Code>claude mcp add caelus -- npx caelus-mcp</Code>. Then paste this
        prompt and give it the records you want checked:
      </P>
      <CodeBlock code={AI_PROMPT} lang="bash" label="Prompt" />
      <P>
        The AI path uses <Code>sky_view</Code>&apos;s naked-eye flag for daylight
        Venus, a simpler test than the <Code>visibility()</Code> model below, and
        checks named regions through constellation overlays. Good for spot checks;
        re-run every check for the whole catalog.
      </P>

      <H3>Check one record in Node (2 minutes)</H3>
      <P>Needs Node 22. Make a folder and install Caelus from npm:</P>
      <CodeBlock code={ONE_RECORD_SETUP} lang="bash" />
      <P>
        Save this as <Code>check.mjs</Code>. It checks the 1032 Korean
        &quot;Venus seen by day&quot; record from Kaesong:
      </P>
      <CodeBlock code={ONE_RECORD} lang="typescript" label="check.mjs" />
      <CodeBlock code={ONE_RECORD_RUN} lang="bash" />
      <P>
        To check another record, change the date and coordinates. Use{" "}
        <Code>&quot;julian&quot;</Code> for dates before 15 October 1582 and{" "}
        <Code>&quot;gregorian&quot;</Code> after. Years are astronomical, so
        1 BCE is <Code>0</Code> and 687 BCE is <Code>-686</Code>.
      </P>

      <H3>Re-run every check on the current catalog</H3>
      <P>
        This pulls the live Guest Stars page and runs all three tests, the nulls,
        and a sky-view scene for every dated, located record:
      </P>
      <CodeBlock code={FULL_RUN} lang="bash" />
      <P>
        Results land in <Code>results.json</Code> next to the script: one row
        per record with its test, verdict and the numbers behind it. To try
        other observing sites, edit <Code>observerFor()</Code> in{" "}
        <Code>experiment.mjs</Code>. The{" "}
        <A href={`${SITE.repo}/blob/main/${EXP_DIR}/README.md`}>experiment README</A>{" "}
        explains each test and its caveats.
      </P>
    </main>
  );
}
