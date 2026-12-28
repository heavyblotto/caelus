import { Figure } from "../../../components/Caption";
import { ArmsFigure } from "../../../components/EvidenceFigures";
import LabRecord from "../../../components/LabRecord";
import { A, Code, H2, P } from "../../../components/Prose";
import { percent } from "../../../lib/lab-results";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Training a Small Transformer on Physical Time",
  description: "A three-seed training study of position encodings that follow the sky, with continual learning during sleep (EXP-007).",
  path: "/lab/geo-rope-sleep",
  type: "article",
});

const DIR = "EXP-007-geo-rope-sleep-transformer";
const enc = (id: string) => percent(DIR, "metrics", "part_a_by_encoder", id, "mean", "task3_ood_composite_acc");
const encSd = (id: string): [number, number] => {
  const sd = percent(DIR, "metrics", "part_a_by_encoder", id, "std", "task3_ood_composite_acc");
  return [enc(id) - sd, enc(id) + sd];
};
const kept = (id: string) => percent(DIR, "metrics", "part_b_summary_by_arm", id, "final_mean_retention_c1_c5");
const keptSd = (id: string): [number, number] => {
  const sd = percent(DIR, "metrics", "part_b_summary_by_arm", id, "final_mean_retention_c1_c5_std");
  return [Math.max(0, kept(id) - sd), Math.min(100, kept(id) + sd)];
};

export default function Page() {
  return (
    <LabRecord
      slug="geo-rope-sleep"
      figure={
        <Figure
          first
          number={1}
          caption="Accuracy on held-out seasons and places (T3-OOD composite) for five parameter-matched encoders of 1,427,136 parameters, as the mean of 3 seeds with one standard deviation, on 4,840 held-out sequences per seed."
        >
          <ArmsFigure
            label="Accuracy of five position encodings on held-out seasons and places. The Caelus encoding is highest, 3.6 points above a 20-line solar formula."
            rows={[
              { label: "Geo-RoPE (Caelus)", caelus: enc("Hybrid-Dual-Geo-RoPE"), range: encSd("Hybrid-Dual-Geo-RoPE") },
              { label: "20-line solar formula", other: enc("Hybrid-NOAA20-RoPE"), range: encSd("Hybrid-NOAA20-RoPE") },
              { label: "UTC periods and location", other: enc("Hybrid-Unix-Fourier+LatLon"), range: encSd("Hybrid-Unix-Fourier+LatLon") },
              { label: "UTC periods", other: enc("Hybrid-Unix-Fourier-RoPE"), range: encSd("Hybrid-Unix-Fourier-RoPE") },
              { label: "Standard RoPE", other: enc("Standard-RoPE"), range: encSd("Standard-RoPE") },
            ]}
          />
        </Figure>
      }
      rerun={{
        label: "Re-train the 5 encoders and 6 SLEEP arms on 3 seeds (Apple Silicon or CUDA)",
        command: "uv run --python 3.12 --with torch --with numpy python lab/experiments/EXP-007-geo-rope-sleep-transformer/train.py",
      }}
    >
      <H2 id="record">Method and results</H2>
      <P>
        During a 2-second forward pass, Earth rotates by only 0.00836 degrees,
        so astronomical phase alone collapses on intra-turn token ordering (
        <Code>EXP-004</Code>). Standard token-index RoPE has the opposite flaw
        because it resets to <Code>m = 0</Code> when a serialized context wakes
        after an overnight sleep, erasing elapsed physical time. In{" "}
        <A
          href={`${SITE.repo}/blob/main/lab/experiments/EXP-007-geo-rope-sleep-transformer/README.md`}
        >
          EXP-007
        </A>
        , we split each 64-dimensional attention head into 32 fast token-step
        RoPE dimensions and 32 slow physical dimensions rotated by Caelus&apos;s
        geocentric torus (<Code>GAST</Code>, <Code>ASC</Code>, refracted solar
        altitude and trend, photoperiod-warped planetary hour, lunar longitude,
        Sun-Moon elongation, and solar longitude from{" "}
        <Code>python/astroengine/</Code>). We then paired that backbone with
        Google Research&apos;s{" "}
        <A href="https://research.google/blog/the-sleep-framework-a-new-way-for-llms-to-retain-knowledge-in-continual-learning/">
          SLEEP continual learning method
        </A>{" "}
        (frozen core weights plus offline rank-16 LoRA consolidation via replay).
      </P>
      <P>
        Across <strong>3 independent seeds</strong> (<Code>20261122</Code>,{" "}
        <Code>20261123</Code>, <Code>20261124</Code>) on Apple M5 Pro MPS, we
        trained five parameter-matched causal transformers (identical{" "}
        <strong>1,427,136</strong> parameters, 4 layers,{" "}
        <Code>d_model = 192</Code>, 3 heads, 1,960 AdamW steps on 13,400
        sequences; SHA-256 verified zero day overlap between Spring/Autumn
        training and held-out Oslo winter solstice, Oslo summer solstice, and
        NYC-to-Tokyo travel splits). Only the <Code>(T, 32)</Code> slow-clock
        rotation tensor differed between encoders. Across both parts,{" "}
        <Code>EXP-007</Code> clears <strong>10/12</strong> Razor bars: Part A
        is <strong>PROVED (6/6)</strong>, while Part B is{" "}
        <strong>PARTIAL / INCONCLUSIVE (4/6)</strong>.
      </P>

      <H2 id="part-a">Part A: five-encoder RoPE ablation</H2>
      <P>
        Values are the mean of 3 seeds, plus or minus one standard deviation, for models of 1,427,136
        parameters. Part A is PROVED (6/6).
      </P>
      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Accuracy by task and encoder">
        <table className="data-table">
          <caption className="caption">Table 1. Accuracy by task and encoder.</caption>
          <thead>
            <tr>
              <th scope="col">Held-out task (4,840 seq/seed x 3 seeds)</th>
              <th scope="col" className="r">Std-RoPE</th>
              <th scope="col" className="r">Unix-Fourier</th>
              <th scope="col" className="r">Unix+LatLon</th>
              <th scope="col" className="r">NOAA20</th>
              <th scope="col" className="r">Geo-RoPE (Caelus)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">T1: Intra-turn 2s register tracking</th>
              <td className="r num">81.3 ± 3.1%</td>
              <td className="r num">
                <strong>84.1 ± 6.9%</strong>
              </td>
              <td className="r num">77.6 ± 1.8%</td>
              <td className="r num">79.2 ± 4.3%</td>
              <td className="r num">82.5 ± 12.1%</td>
            </tr>
            <tr>
              <th scope="row">T2: Post-sleep reset (m = 0)</th>
              <td className="r num">33.4 ± 1.1%</td>
              <td className="r num">99.8 ± 0.3%</td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">T3-ID: Spring/autumn control</th>
              <td className="r num">25.5 ± 2.1%</td>
              <td className="r num">70.9 ± 2.5%</td>
              <td className="r num">79.8 ± 3.6%</td>
              <td className="r num">88.0 ± 1.3%</td>
              <td className="r num">
                <strong>88.7 ± 3.4%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">T3-OOD: Oslo Solstices (4 slices)</th>
              <td className="r num">24.9 ± 1.7%</td>
              <td className="r num">51.1 ± 9.9%</td>
              <td className="r num">36.0 ± 2.6%</td>
              <td className="r num">78.7 ± 1.2%</td>
              <td className="r num">
                <strong>83.2 ± 1.1%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">T3-OOD: NYC to Tokyo travel (2 slices)</th>
              <td className="r num">26.4 ± 1.2%</td>
              <td className="r num">8.8 ± 0.6%</td>
              <td className="r num">89.0 ± 1.9%</td>
              <td className="r num">91.2 ± 1.8%</td>
              <td className="r num">
                <strong>93.1 ± 0.3%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">
                T3-OOD Composite (Solstices + Tokyo)
              </th>
              <td className="r num">25.4 ± 1.4%</td>
              <td className="r num">37.0 ± 6.7%</td>
              <td className="r num">53.7 ± 2.3%</td>
              <td className="r num">82.9 ± 1.4%</td>
              <td className="r num">
                <strong>86.5 ± 0.6%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">T4a-OOD: 30-day same-UTC</th>
              <td className="r num">20.0 ± 1.6%</td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0 ± 0.0%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">
                T4b-OOD: 52-week annual wrap
              </th>
              <td className="r num">21.0 ± 2.4%</td>
              <td className="r num">81.2 ± 1.5%</td>
              <td className="r num">83.1 ± 3.9%</td>
              <td className="r num">80.0 ± 2.4%</td>
              <td className="r num">
                <strong>98.4 ± 1.3%</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <P>
        Eliminating the location gap with <Code>Hybrid-Unix-Fourier+LatLon</Code>{" "}
        (feeding exact <Code>(lat, lon)</Code> and local mean solar time{" "}
        <Code>UTC + lon/15</Code>) rescues Tokyo travel from 8.8% to 89.0%, yet
        still collapses to <strong>36.0 ± 2.6%</strong> on Oslo Winter and
        Summer solstices, trailing <Code>Hybrid-Dual-Geo-RoPE</Code> (
        <strong>83.2 ± 1.1%</strong>) by <strong>+47.2 pp</strong>. The
        20-line solar baseline (<Code>Hybrid-NOAA20-RoPE</Code>) closes most of
        the solar photoperiod gap (<Code>82.9 ± 1.4%</Code> vs.{" "}
        <Code>86.5 ± 0.6%</Code> on <Code>T3-OOD</Code>), then aliases on{" "}
        <Code>T4b</Code> 52-week annual wrap (<Code>80.0 ± 2.4%</Code> vs.{" "}
        <strong>98.4 ± 1.3%</strong>, <strong>+18.4 pp</strong> from
        Caelus&apos;s incommensurate 27.32d / 29.53d lunar torus).
      </P>

      <H2 id="part-b">Part B: six-arm Google SLEEP continual replay</H2>
      <P>
        Values are the mean of 3 seeds, plus or minus one standard deviation, with a replay buffer of
        B = 250. Part B is PARTIAL (4/6).
      </P>
      <P>
        All five SLEEP arms freeze the 1,427,136 core weights and train matched
        rank-16 LoRA adapters (193,536 trainable parameters) across five
        sequential Wake-to-Sleep regimes (Oslo Autumn Day, Dusk, Night, Oslo
        Winter Shift, and Tokyo Travel). Retention is mean held-out accuracy
        across Cycles C1–C5 in percent (<Code>%</Code>), whereas forgetting
        delta measures accuracy loss in percentage points (<Code>pp</Code>):{" "}
        <Code>
          mean over c = 1..4 of max(0, pre_sleep_acc(c) - post_sleep_acc(c))
        </Code>{" "}
        (defined as <Code>max_{"{t >= c}"} acc(t, c) - acc(5, c)</Code> clamped
        at zero).
      </P>
      <Figure
        number={2}
        caption="Retention after five Wake-to-Sleep cycles for six consolidation arms, as the mean of 3 seeds with one standard deviation."
      >
        <ArmsFigure
          label="Retention of six consolidation arms. The 20-line solar formula keeps the most, ahead of random replay and the Caelus arm."
          rows={[
            { label: "Solar formula, sorted replay", other: kept("SLEEP-NOAA20-Stratified"), range: keptSd("SLEEP-NOAA20-Stratified") },
            { label: "Caelus, random replay", caelus: kept("SLEEP-Reservoir-Random"), range: keptSd("SLEEP-Reservoir-Random") },
            { label: "Caelus, sorted replay", caelus: kept("SLEEP-Caelus-Circadian-Stratified"), range: keptSd("SLEEP-Caelus-Circadian-Stratified") },
            { label: "UTC periods, newest kept", other: kept("SLEEP-Fixed24h-LRU"), range: keptSd("SLEEP-Fixed24h-LRU") },
            { label: "Caelus, newest kept", caelus: kept("Diag-SLEEP-GeoRoPE-LRU"), range: keptSd("Diag-SLEEP-GeoRoPE-LRU") },
            { label: "Caelus, no protection", caelus: kept("Naive-Online-FT"), range: keptSd("Naive-Online-FT") },
          ]}
        />
      </Figure>

      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Retention and forgetting by consolidation arm">
        <table className="data-table">
          <caption className="caption">Table 2. Retention and forgetting by consolidation arm.</caption>
          <thead>
            <tr>
              <th scope="col">Consolidation arm (B = 250 buffer)</th>
              <th scope="col">Backbone / replay</th>
              <th scope="col" className="r">Final C1–C5 retention</th>
              <th scope="col" className="r">Forgetting delta</th>
              <th scope="col" className="r">Nocturnal gate</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">
                SLEEP-NOAA20-Stratified
              </th>
              <td>NOAA20-RoPE / NOAA20 strat</td>
              <td className="r num">
                <strong>86.3 ± 7.9%</strong>
              </td>
              <td className="r num">
                <strong>9.0 ± 6.4 pp</strong>
              </td>
              <td className="r num">
                <strong>100.0%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">SLEEP-Reservoir-Random</th>
              <td>Geo-RoPE / Vitter Alg R</td>
              <td className="r num">68.4 ± 25.0%</td>
              <td className="r num">9.6 ± 14.3 pp</td>
              <td className="r num">70.5% (if UTC gate)</td>
            </tr>
            <tr>
              <th scope="row">SLEEP-Caelus-Circadian-Stratified</th>
              <td>Geo-RoPE / Caelus strat</td>
              <td className="r num">65.5 ± 13.1%</td>
              <td className="r num">11.1 ± 18.0 pp</td>
              <td className="r num">
                <strong>100.0%</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">SLEEP-Fixed24h-LRU</th>
              <td>Unix-Fourier / LRU</td>
              <td className="r num">41.3 ± 2.3%</td>
              <td className="r num">62.1 ± 8.0 pp</td>
              <td className="r num">70.5% (0% Tokyo)</td>
            </tr>
            <tr>
              <th scope="row">Diag-SLEEP-GeoRoPE-LRU (causal control)</th>
              <td>Geo-RoPE / LRU</td>
              <td className="r num">37.3 ± 2.4%</td>
              <td className="r num">56.6 ± 8.1 pp</td>
              <td className="r num">100.0%</td>
            </tr>
            <tr>
              <th scope="row">Naive-Online-FT</th>
              <td>Geo-RoPE / unfrozen FT</td>
              <td className="r num">20.0 ± 0.0%</td>
              <td className="r num">90.4 ± 5.3 pp</td>
              <td className="r num">n/a</td>
            </tr>
          </tbody>
        </table>
      </div>

      <P>
        Three causal findings emerged from expanding Part B to 3 seeds and 6
        arms. First, <Code>Diag-SLEEP-GeoRoPE-LRU</Code> (37.3% retention, 56.6
        pp forgetting) performs no better than <Code>SLEEP-Fixed24h-LRU</Code>{" "}
        (41.3%, 62.1 pp), confirming that the replay buffer policy drives
        continual retention rather than the Geo-RoPE backbone weights. Second,{" "}
        <strong>
          <Code>SLEEP-NOAA20-Stratified</Code> (86.3 ± 7.9%, 9.0 ± 6.4 pp
          forgetting) outperformed <Code>SLEEP-Caelus-Circadian-Stratified</Code>{" "}
          (65.5 ± 13.1%, 11.1 ± 18.0 pp forgetting)
        </strong>{" "}
        despite identical buffer counts because Caelus&apos;s six high-frequency
        lunar rotary planes (rotating up to 104 deg/day) shift phase between
        10-day wake windows and 11-day-later evaluation windows, raising
        small-sample LoRA sleep loss (<Code>0.21–0.64</Code> vs.{" "}
        <Code>0.009–0.028</Code> for solar-only NOAA20). Lunar planes help
        multi-month annual disambiguation (<Code>T4b: +18.4 pp</Code>), whereas
        solar-only stratification fits cyclic diurnal LoRA consolidation more
        cleanly. Third, on equal-volume cycles (125 episodes per cycle),{" "}
        <Code>SLEEP-Reservoir-Random</Code> (68.4 ± 25.0%, 9.6 ± 14.3 pp
        forgetting) matched Caelus&apos;s mean retention with nearly 2x the
        seed-to-seed variance (<Code> ± 25.0 pp</Code> vs.{" "}
        <Code> ± 13.1 pp</Code>) and without local-horizon nocturnal sleep-gate
        safety.
      </P>
    </LabRecord>
  );
}
