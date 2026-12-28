import { Figure } from "../../../components/Caption";
import { ArmsFigure } from "../../../components/EvidenceFigures";
import LabRecord from "../../../components/LabRecord";
import { A, Code, H2, P } from "../../../components/Prose";
import { interval, percent } from "../../../lib/lab-results";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Physical and Symbolic Time for Language Models",
  description: "A five-arm test of how two local language models read physical sky facts, zodiac notation, and ISO timestamps (EXP-005).",
  path: "/lab/chronosense",
  type: "article",
});

const DIR = "EXP-005-chronosense-codec-eval";
const arm = (id: string) => percent(DIR, "metrics", "live_eval", "macro_by_arm", id, "mean_score");
const ci = (id: string) => interval(DIR, "metrics", "live_eval", "macro_by_arm", id, "ci95_episode_bootstrap");

export default function Page() {
  return (
    <LabRecord
      slug="chronosense"
      figure={
        <Figure
          first
          number={1}
          caption="Composite accuracy across 200 live episodes (20 tasks, 5 arms, 2 local Ollama models at temperature 0), with bootstrap 95% confidence intervals from 10,000 resamples."
        >
          <ArmsFigure
            label="Composite accuracy of five time formats. Physical sky facts score highest, then zodiac notation, a fixed 24-hour clock, a UTC timestamp, and no clock."
            rows={[
              { label: "Physical sky facts", caelus: arm("Treatment-Caelus-Physical"), range: ci("Treatment-Caelus-Physical") },
              { label: "Zodiac notation", caelus: arm("Arm4b-Caelus-Symbolic"), range: ci("Arm4b-Caelus-Symbolic") },
              { label: "Fixed 24-hour clock", other: arm("Control-Synthetic"), range: ci("Control-Synthetic") },
              { label: "UTC timestamp", other: arm("Control-ISO"), range: ci("Control-ISO") },
              { label: "No clock", other: arm("Baseline-None"), range: ci("Baseline-None") },
            ]}
          />
        </Figure>
      }
      rerun={{
        label: "Re-run the live evaluation against local Ollama",
        command: "node lab/experiments/EXP-005-chronosense-codec-eval/experiment.mjs --live --provider=ollama --models=gemma4:12b,qwen3.5:9b",
      }}
    >
      <H2 id="record">Method and results</H2>
      <P>
        In <Code>EXP-001</Code>, a deterministic 1,200-turn simulation showed
        that a compact physical-horizon envelope backed by{" "}
        <Code>sceneGeometry</Code> and a canonical <Code>chartDigest</Code>{" "}
        cursor reached 100.0% local <Code>night_crossed</Code> accuracy (versus
        67.6% for UTC ISO strings) and 0.000 min physical sunset error (versus
        88.7 min MAE for a fixed 24-hour clock across latitudes). In{" "}
        <A
          href={`${SITE.repo}/blob/main/lab/experiments/EXP-005-chronosense-codec-eval/README.md`}
        >
          EXP-005
        </A>
        , we tested how live language models read those tokens at inference time
        across all 20 multi-day compaction and high-latitude photoperiod
        episodes from <Code>EXP-001/eval_suite.jsonl</Code>. The complete
        200-episode live sweep ran deterministically (<Code>temperature = 0</Code>
        ) on local Ollama <Code>gemma4:12b</Code> and <Code>qwen3.5:9b</Code>{" "}
        with zero API errors. Every arm received a symmetric two-line legend in
        its system prompt, including the 30-degree zodiac offset table for the
        symbolic arm and <Code>sin24/cos24</Code> conventions for the synthetic
        24-hour control.
      </P>
      <P>
        Each episode is graded deterministically by equal-weighted binary
        sub-checks (<Code>score_i = passed / total</Code> in <Code>[0, 1]</Code>
        ): the 10 compaction tasks grade <Code>night_crossed</Code>,{" "}
        <Code>fresh_tool_id</Code>, and <Code>digest_match</Code> (1/3 each),
        while the 10 photoperiod tasks grade <Code>is_day</Code>,{" "}
        <Code>twilight_stage</Code>, <Code>deadline_phase</Code>, and{" "}
        <Code>deadline_minutes_within_15m</Code> (1/4 each). Per-model composite
        accuracy averages across all 20 tasks, and live macro accuracy averages
        equally across both models (<Code>n = 40</Code> task-model episodes).
        Token counts use <Code>approxCl100kTokens</Code> over each arm&apos;s
        system header to two decimals across prose, tables, and charts.
      </P>

      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Accuracy by arm and model">
        <table className="data-table">
          <caption className="caption">Table 1. Accuracy by arm and model.</caption>
          <thead>
            <tr>
              <th scope="col">Arm</th>
              <th scope="col" className="r">cl100k tok</th>
              <th scope="col" className="r">gemma4:12b</th>
              <th scope="col" className="r">qwen3.5:9b</th>
              <th scope="col" className="r">Live macro [95% CI]</th>
              <th scope="col" className="r">Delta vs. Physical</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">
                Treatment-Caelus-Physical
              </th>
              <td className="r num">45.75</td>
              <td className="r num">75.4%</td>
              <td className="r num">80.0%</td>
              <td className="r num">
                <strong>77.7% [71.0, 83.5%]</strong>
              </td>
              <td className="r num">baseline</td>
            </tr>
            <tr>
              <th scope="row">Arm4b-Caelus-Symbolic</th>
              <td className="r num">36.75</td>
              <td className="r num">63.8%</td>
              <td className="r num">63.3%</td>
              <td className="r num">63.5% [55.8, 70.6%]</td>
              <td className="r num">-14.2 pp</td>
            </tr>
            <tr>
              <th scope="row">Control-Synthetic (fixed 24h)</th>
              <td className="r num">26.00</td>
              <td className="r num">46.7%</td>
              <td className="r num">43.8%</td>
              <td className="r num">45.2% [34.8, 55.6%]</td>
              <td className="r num">-32.5 pp</td>
            </tr>
            <tr>
              <th scope="row">Control-ISO (passive UTC)</th>
              <td className="r num">15.00</td>
              <td className="r num">38.8%</td>
              <td className="r num">42.9%</td>
              <td className="r num">40.8% [33.5, 47.9%]</td>
              <td className="r num">-36.9 pp</td>
            </tr>
            <tr>
              <th scope="row">Baseline-None</th>
              <td className="r num">0.00</td>
              <td className="r num">28.8%</td>
              <td className="r num">32.5%</td>
              <td className="r num">30.6% [23.3, 37.7%]</td>
              <td className="r num">-47.1 pp</td>
            </tr>
          </tbody>
        </table>
      </div>

      <H2>Paired bootstrap CIs, NOAA-20line baseline, and transcript bugs</H2>
      <P>
        Under deterministic <Code>B = 10,000</Code> paired bootstrap resampling,{" "}
        <Code>Treatment-Caelus-Physical</Code> separates from{" "}
        <Code>Arm4b-Caelus-Symbolic</Code> by{" "}
        <strong>+14.2 pp [95% CI +5.6, +22.5 pp]</strong> (
        <Code>p = 0.0004</Code>, 19 wins, 17 ties, 4 losses across{" "}
        <Code>n = 40</Code> episodes) and stays above zero under task-clustered
        resampling (<Code>n = 20</Code> tasks, <Code>[+5.6, +22.7 pp]</Code>,{" "}
        <Code>p = 0.0008</Code>). By model, <Code>qwen3.5:9b</Code> separates
        cleanly at <Code>+16.7 pp [+6.3, +27.9 pp]</Code> (
        <Code>p = 0.0006</Code>), while <Code>gemma4:12b</Code> alone moves in
        the same direction (<Code>+11.7 pp</Code>, 9W/9T/2L) with a borderline
        two-sided 95% CI of <Code>[-1.3, +24.2 pp]</Code> (
        <Code>p = 0.0760</Code>).
      </P>
      <P>
        We also audited an offline 20-line Spencer/NOAA solar formula (
        <Code>Control-NOAA-20line</Code>, <Code>23.00</Code> cl100k tokens)
        against Caelus across all 20 tasks. It scored <strong>66.7%</strong>{" "}
        across all 20 tasks (10/20 exact) versus 100.0% for Caelus: it tied
        Caelus at <strong>100.0%</strong> on the 10-task photoperiod slice
        (within <Code>0.29 min</Code> MAE and <Code>0.50 min</Code> max
        mid-latitude timing error), then dropped to <strong>33.3%</strong> on
        the 10-task compaction slice (<Code>night_crossed = 100%</Code>,{" "}
        <Code>0/10</Code> lunar <Code>fresh_tool_id</Code>, <Code>0/10</Code>{" "}
        canonical <Code>digest_match</Code>), hit <Code>2</Code> Tromso polar
        undefined-sunset tasks, and carried <Code>0.25–0.76 deg</Code>{" "}
        low-altitude refraction error near grazing horizon angles.
      </P>
      <P>
        Live transcripts also exposed two header formatting flaws that offline
        decoders missed. Placing <Code>sunset:Xm</Code> next to{" "}
        <Code>due:Ym</Code> caused <Code>gemma4:12b</Code> to occasionally copy
        the sunset countdown as the task deadline, and an implicit presence flag
        (<Code>+night</Code>) scored only 50% to 60% on{" "}
        <Code>night_crossed</Code>. Both fixes shipped directly into the{" "}
        <Code>FACT-002</Code> middleware spec by separating{" "}
        <Code>horizon_eta</Code> from <Code>deadline_eta</Code> and emitting an
        explicit <Code>night_crossed=true|false</Code> boolean.
      </P>
    </LabRecord>
  );
}
