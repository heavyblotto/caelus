import { Figure } from "../../../components/Caption";
import { ArmsFigure } from "../../../components/EvidenceFigures";
import LabRecord from "../../../components/LabRecord";
import { A, Code, H2, P } from "../../../components/Prose";
import { interval, percent } from "../../../lib/lab-results";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Physical and Symbolic Time for Language Models",
  description:
    "Testing how two local language models read physical sky summaries, zodiac notation, and UTC ISO timestamps across five prompt formats (EXP-005).",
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
          caption="Composite accuracy across 200 live episodes (20 tasks, 5 arms, and 2 local Ollama models at temperature 0), shown with 95% bootstrap confidence intervals from 10,000 resamples."
        >
          <ArmsFigure
            label="Composite accuracy across five time formats. Physical sky facts score highest, followed by zodiac notation, a fixed 24-hour clock, a UTC timestamp, and no clock."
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
        that a compact physical-horizon header built from{" "}
        <Code>sceneGeometry</Code> and a canonical <Code>chartDigest</Code>{" "}
        cursor reached 100.0% local <Code>night_crossed</Code> accuracy
        (compared to 67.6% for UTC ISO strings) and 0.000 min physical sunset
        error (compared to 88.7 min MAE for a fixed 24-hour clock across
        latitudes). In{" "}
        <A
          href={`${SITE.repo}/blob/main/lab/experiments/EXP-005-chronosense-codec-eval/README.md`}
        >
          EXP-005
        </A>
        , we tested whether live language models actually benefit from those
        formats at inference time across all 20 multi-day compaction and
        high-latitude photoperiod tasks from{" "}
        <Code>EXP-001/eval_suite.jsonl</Code>.
      </P>
      <P>
        We ran the full 200-episode live sweep deterministically (
        <Code>temperature = 0</Code>) on two local Ollama models,{" "}
        <Code>gemma4:12b</Code> and <Code>qwen3.5:9b</Code>, with zero API
        errors. Every arm received an equivalent two-line legend in its system
        prompt, including the 30-degree zodiac offset table for the symbolic arm
        and <Code>sin24/cos24</Code> conventions for the synthetic 24-hour
        control.
      </P>
      <P>
        Each episode is scored deterministically using equal-weighted binary
        sub-checks (<Code>score_i = passed / total</Code> in <Code>[0, 1]</Code>
        ). The 10 compaction tasks grade <Code>night_crossed</Code>,{" "}
        <Code>fresh_tool_id</Code>, and <Code>digest_match</Code> (1/3 each),
        while the 10 photoperiod tasks grade <Code>is_day</Code>,{" "}
        <Code>twilight_stage</Code>, <Code>deadline_phase</Code>, and{" "}
        <Code>deadline_minutes_within_15m</Code> (1/4 each). Per-model accuracy
        averages across all 20 tasks, and live macro accuracy averages equally
        across both models (<Code>n = 40</Code> task-model episodes). Token
        counts are measured on each arm&apos;s system header with{" "}
        <Code>approxCl100kTokens</Code> to two decimal places across prose,
        tables, and charts.
      </P>

      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Accuracy by arm and model">
        <table className="data-table">
          <caption className="caption">Table 1. Live accuracy and header token count by arm and model.</caption>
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

      <H2>Confidence intervals, the 20-line NOAA baseline, and prompt bugs</H2>
      <P>
        With deterministic paired bootstrap resampling (<Code>B = 10,000</Code>
        ), <Code>Treatment-Caelus-Physical</Code> leads{" "}
        <Code>Arm4b-Caelus-Symbolic</Code> by{" "}
        <strong>+14.2 pp [95% CI +5.6, +22.5 pp]</strong> (
        <Code>p = 0.0004</Code>, with 19 wins, 17 ties, and 4 losses across{" "}
        <Code>n = 40</Code> episodes). That lead holds under task-clustered
        resampling as well (<Code>n = 20</Code> tasks,{" "}
        <Code>[+5.6, +22.7 pp]</Code>, <Code>p = 0.0008</Code>). Looking at each
        model on its own, <Code>qwen3.5:9b</Code> shows a clear separation of{" "}
        <Code>+16.7 pp [+6.3, +27.9 pp]</Code> (<Code>p = 0.0006</Code>), while{" "}
        <Code>gemma4:12b</Code> moves in the same direction (
        <Code>+11.7 pp</Code>, 9 wins, 9 ties, 2 losses) with a borderline
        two-sided 95% confidence interval of <Code>[-1.3, +24.2 pp]</Code> (
        <Code>p = 0.0760</Code>).
      </P>
      <P>
        We also ran an offline audit of a 20-line Spencer/NOAA solar formula (
        <Code>Control-NOAA-20line</Code>, <Code>23.00</Code> cl100k tokens)
        against Caelus across all 20 tasks. The lightweight formula scored{" "}
        <strong>66.7%</strong> overall (10/20 exact) compared to 100.0% for
        Caelus. It matched Caelus at <strong>100.0%</strong> on the 10
        photoperiod tasks (within <Code>0.29 min</Code> MAE and{" "}
        <Code>0.50 min</Code> max mid-latitude timing error), then dropped to{" "}
        <strong>33.3%</strong> on the 10 compaction tasks (
        <Code>night_crossed = 100%</Code>, <Code>0/10</Code> lunar{" "}
        <Code>fresh_tool_id</Code>, and <Code>0/10</Code> canonical{" "}
        <Code>digest_match</Code>). It also ran into <Code>2</Code> polar
        undefined-sunset tasks in Tromso and showed <Code>0.25–0.76 deg</Code>{" "}
        of low-altitude refraction error near grazing horizon angles.
      </P>
      <P>
        Reading the live transcripts also turned up two header-formatting bugs
        that offline decoders had missed. Placing <Code>sunset:Xm</Code> right
        next to <Code>due:Ym</Code> caused <Code>gemma4:12b</Code> to
        occasionally copy the sunset countdown as the task deadline, and using
        an implicit presence flag (<Code>+night</Code>) scored only 50% to 60%
        on <Code>night_crossed</Code>. We rolled both fixes straight into the{" "}
        <Code>FACT-002</Code> middleware spec by separating{" "}
        <Code>horizon_eta</Code> from <Code>deadline_eta</Code> and outputting
        an explicit <Code>night_crossed=true|false</Code> boolean.
      </P>
    </LabRecord>
  );
}
