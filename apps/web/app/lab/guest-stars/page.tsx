import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { A, Code, H2, P } from "../../../components/Prose";
import PageClose from "../../../components/PageClose";
import PageHero from "../../../components/PageHero";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";
import GuestStarsIsland from "./GuestStarsIsland";

export const metadata = pageMetadata({
  title: "Guest Stars, Checked Against the Sky",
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

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function StatCell({ label, t, note }: { label: string; t: TestSummary; note: string }) {
  return (
    <div className="stat-cell">
      <span className="stat__label">{label}</span>
      <span className="stat__num">{pct(t.rate)}</span>
      <span className="stat__src">
        of {t.n} records vs {pct(t.baselineRate)} null · z {t.z.toFixed(1)} · {note}
      </span>
    </div>
  );
}

export default function GuestStarsPage() {
  const receipt = loadReceipt();
  const t = receipt?.tests;

  return (
    <main className="container page">
      <PageHero eyebrow="Caelus R&D Lab · EXP-014" title="Guest Stars, checked against the sky">
        <P>
          <A href={GUEST_STARS}>Guest Stars</A> is an annal of the sky from 687 BCE
          to 1900: about 3,700 comets, guest stars, novae, meteor storms, daylight
          sightings of Venus and other portents, gathered from Chinese, Korean,
          Japanese, Islamic, Byzantine, European and other records, each graded
          and cited. Here Caelus takes those records as input. For each dated
          record with a known court or city, Caelus places the observer,
          computes the sky for the recorded date, asks whether the record could
          have happened, and draws that sky so you can look.
        </P>
        <P dim>
          Guest Stars is by <A href={AUTHOR_X}>@spallingerrer</A> on X{" "}
          (<A href={AUTHOR_POST}>announcement</A>). The records, titles, dates,
          sky regions, grades and citations are theirs, used with credit. Open{" "}
          <A href={GUEST_STARS}>the Guest Stars timeline</A> for the full text of
          each record and its sources.
          {receipt ? ` Snapshot retrieved ${receipt.source.retrieved}.` : ""}
        </P>
      </PageHero>

      {t ? (
        <div className="stat-grid lab-summary-grid" aria-label="EXP-014 test results">
          <StatCell label="T1 Venus seen by day" t={t.t1} note="clears the bar" />
          <StatCell label="T2 Meteor storms near a shower" t={t.t2} note="clears the bar" />
          <StatCell label="T3 Named region up after dark" t={t.t3} note="no power: null ties" />
        </div>
      ) : null}

      <H2>Explore the records</H2>
      <P>
        Pick a record to redraw its sky: the observer at the recording court, the
        instant Caelus picked (Venus at its best daylight margin, a named region
        at its highest after dark, the pre-dawn sky of a meteor storm), with
        constellation figures, the ecliptic and the region the record names
        outlined. Dates before 15 October 1582 are Julian; times are local mean
        time.
      </P>
      <GuestStarsIsland />

      <H2>What was tested</H2>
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
      <P dim>
        Receipt: <A href={`${SITE.repo}/tree/main/${EXP_DIR}`}>{EXP_DIR}</A>
        {receipt ? ` (run ${receipt.run_at.slice(0, 10)}, ${receipt.git_sha}).` : "."}{" "}
        Observing sites are representative capitals per culture and era (for
        example Luoyang, Chang&apos;an, Kaifeng and Hangzhou for China; Gyeongju,
        Kaesong and Hanseong for Korea); records from cultures with no single
        site, such as Europe at large, are not located.
      </P>

      <PageClose />
    </main>
  );
}
