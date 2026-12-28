import Link from "next/link";
import { Figure } from "../../../components/Caption";
import { ArmsFigure } from "../../../components/EvidenceFigures";
import LabRecord from "../../../components/LabRecord";
import { A, Code, H2, P } from "../../../components/Prose";
import { percent } from "../../../lib/lab-results";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Verifying Outdoor Shadows With MCP Tools",
  description:
    "Comparing how two local language models verify outdoor shadows, spot faked scenes, and estimate time or location with and without Caelus MCP tools (EXP-006).",
  path: "/lab/shadow-verification",
  type: "article",
});

const DIR = "EXP-006-live-vlm-observation-eval";
const m = (key: string) => percent(DIR, "metrics", key);

export default function Page() {
  return (
    <LabRecord
      slug="shadow-verification"
      figure={
        <Figure
          first
          number={1}
          caption="Task pass rates (and F1 averaged over both models for spoof detection) comparing Caelus MCP tools against chain-of-thought reasoning alone across 120 live episodes on local Ollama gemma4:12b and qwen3.5:9b using the 30-task EXP-003 benchmark. Models picked the right tool in 60/60 calls (100%), with about 1.11 ms of warm latency to verify an authentic scene."
        >
          <ArmsFigure
            label="Pass rates with Caelus MCP tools compared against reasoning alone. The tools score higher on all five measures."
            join
            keys={[
              { tone: "caelus", text: "With Caelus tools" },
              { tone: "other", text: "Reasoning alone" },
            ]}
            rows={[
              { label: "All 30 tasks", caelus: m("mcp_overall_accuracy"), other: m("cot_overall_accuracy") },
              { label: "Spotting fakes (F1)", caelus: m("mcp_spoof_f1"), other: m("cot_spoof_f1") },
              { label: "Naming the false claim", caelus: m("mcp_counterfactual_recovery_rate"), other: m("cot_counterfactual_recovery_rate") },
              { label: "Estimating the time", caelus: m("mcp_chronolocate_accuracy"), other: m("cot_chronolocate_accuracy") },
              { label: "Estimating the location", caelus: m("mcp_geolocate_accuracy"), other: m("cot_geolocate_accuracy") },
            ]}
          />
        </Figure>
      }
      rerun={{
        label: "Re-run the live evaluation against local Ollama",
        command: "node lab/experiments/EXP-006-live-vlm-observation-eval/experiment.mjs --live --provider=ollama --models=gemma4:12b,qwen3.5:9b",
      }}
    >
      <H2 id="record">Method and results</H2>
      <P>
        Vision-language models cannot reliably run spherical astronomy,
        atmospheric refraction, or sloped-ground shadow geometry inside their
        weights. In{" "}
        <A
          href={`${SITE.repo}/blob/main/lab/experiments/EXP-006-live-vlm-observation-eval/README.md`}
        >
          EXP-006
        </A>
        , we tested whether giving local models direct access to Caelus MCP
        tools closes that gap. We ran the 30-task forensic benchmark from{" "}
        <Code>EXP-003</Code>, which covers authentic outdoor scenes, timezone
        shifts, hemisphere flips, opposite seasons, nighttime shadow spoofs,
        chronolocation windows, and global geolocation fixes. Both local Ollama
        models (<Code>gemma4:12b</Code> and <Code>qwen3.5:9b</Code>) ran
        deterministically at <Code>temperature = 0</Code> across 120 live
        episodes with zero API or tool errors. Each model solved every task
        twice: once using chain-of-thought reasoning alone (
        <Code>Arm1-CoT-NoTools</Code>) and once with local in-process Caelus MCP
        tools (<Code>verify_observation</Code>, <Code>chronolocate</Code>,{" "}
        <Code>geolocate</Code>, and <Code>scene_geometry</Code>).
      </P>

      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Results with and without tools">
        <table className="data-table">
          <caption className="caption">Table 1. Benchmark scores with and without Caelus MCP tools.</caption>
          <thead>
            <tr>
              <th scope="col">Metric (macro across gemma4:12b + qwen3.5:9b)</th>
              <th scope="col" className="r">Arm1: CoT-NoTools</th>
              <th scope="col" className="r">Arm2: Caelus-MCP-Tools</th>
              <th scope="col" className="r">Paired gain / 95% CI</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Overall 30-task pass rate (n = 60 pooled)</th>
              <td className="r num">33.3% [22.7, 45.9%]</td>
              <td className="r num">
                <strong>93.3% [84.1, 97.4%]</strong>
              </td>
              <td className="r num">+60.0 pp [+45.0, +75.0]</td>
            </tr>
            <tr>
              <th scope="row">Spoof-detection F1 (pooled micro, n = 28)</th>
              <td className="r num">0.7273 [0.564, 0.857]</td>
              <td className="r num">
                <strong>0.9474 [0.857, 1.000]</strong>
              </td>
              <td className="r num">+0.2201 [+0.056, +0.404]</td>
            </tr>
            <tr>
              <th scope="row">Authentic scene FPR (n = 4/model; n = 8 pooled)</th>
              <td className="r num">100.0% [67.6, 100.0%]</td>
              <td className="r num">
                <strong>0.0% [0.0, 32.4%]</strong>
              </td>
              <td className="r num">-100.0 pp (n = 4: [0, 49.0%])</td>
            </tr>
            <tr>
              <th scope="row">Counterfactual single-axis recovery (n = 12 pooled)</th>
              <td className="r num">66.7% [39.1, 86.2%]</td>
              <td className="r num">
                <strong>100.0% [75.8, 100.0%]</strong>
              </td>
              <td className="r num">+33.3 pp</td>
            </tr>
            <tr>
              <th scope="row">Chronolocation pass (&lt;= 20 min, n = 16 pooled)</th>
              <td className="r num">12.5% (857–1,987 min)</td>
              <td className="r num">
                <strong>87.5% (3.28 min)</strong>
              </td>
              <td className="r num">+75.0 pp [+43.8, +100.0]</td>
            </tr>
            <tr>
              <th scope="row">Geolocation pass (&lt;= 350 km, n = 16 pooled)</th>
              <td className="r num">12.5% (3,581–8,718 km)</td>
              <td className="r num">
                <strong>100.0% (69.7 km)</strong>
              </td>
              <td className="r num">+87.5 pp [+68.8, +100.0]</td>
            </tr>
          </tbody>
        </table>
      </div>

      <H2>Spoof F1 math, small-sample limits, and the 20-line NOAA audit</H2>
      <P>
        For spoof detection, <Code>is_spoof === true</Code> is the positive
        class across the 14 <Code>verify_observation</Code> scenes per model (10
        spoofed scenes and 4 authentic scenes), scored as{" "}
        <Code>F1 = 2 * TP / (2 * TP + FP + FN)</Code>. Pooled across both models
        (<Code>n = 28</Code>), exact <Code>TP / FP / TN / FN</Code> counts
        improve from <Code>16 / 8 / 0 / 4</Code> (<Code>F1 = 0.7273</Code>) with
        reasoning alone to <Code>18 / 0 / 8 / 2</Code> (<Code>F1 = 0.9474</Code>
        ) with Caelus MCP tools (paired <Code>B = 10,000</Code> bootstrap gain{" "}
        <Code>+0.2201 [+0.056, +0.404]</Code>, <Code>p = 0.0116</Code>; macro
        mean <Code>0.7247</Code> to <Code>0.9445</Code>). Across all 30 tasks,
        the overall pass rate rises by{" "}
        <Code>+60.0 pp [+45.0, +75.0 pp]</Code> (<Code>p &lt; 0.0001</Code>;
        task-clustered <Code>n = 30</Code>: <Code>[+40.0, +78.3 pp]</Code>).
      </P>
      <P>
        Because each live model evaluates only <Code>n = 4</Code> authentic
        scenes, the observed <Code>0/4 = 0.0%</Code> false-positive rate carries
        a wide 95% Wilson interval of <Code>[0.0%, 49.0%]</Code> per model (
        <Code>0/8 = 0.0% [0.0%, 32.4%]</Code> pooled). For tighter empirical
        bounds on the exact same <Code>verifyObservation</Code> engine,{" "}
        <Code>EXP-003</Code> tests <Code>n = 100</Code> noisy authentic global
        scenes offline and measures <Code>0/100 = 0.0% [0.0%, 3.7%]</Code>.
      </P>
      <P>
        A programmatic check of all 30 tasks shows that{" "}
        <strong>15/30 (50.0%)</strong> depend on physical calculations that a
        20-line flat-ground NOAA solar formula does not cover: <strong>13/30</strong>{" "}
        need lunar ephemeris or bright-limb zenith angles (including all{" "}
        <strong>8/8</strong> chronolocation tasks, where daily solar shadows
        repeat across a 6-day search window unless you check lunar phase) and{" "}
        <strong>3/30</strong> need sloped-ground 3D shadow projection (
        <Code>VLM-003</Code>, <Code>VLM-022</Code>, <Code>VLM-030</Code>).
        Runtime footprint also matters inside agent tool loops. Because Caelus
        runs in-process with zero runtime dependencies in Node, browsers, and
        edge workers, it verifies an authentic scene in <Code>~1.11 ms</Code>{" "}
        warm (<Code>~2.8–3.5 ms</Code> isolated all-tools median), avoiding the{" "}
        <Code>&gt;150 MB</Code> Python runtime and <Code>500–2,000 ms</Code>{" "}
        subprocess overhead of an <Code>astropy</Code> or <Code>pvlib</Code>{" "}
        sandbox.
      </P>
      <P>
        The one remaining chronolocation miss (<Code>VLM-017</Code>) comes from
        a real physical near-New-Moon ambiguity where two consecutive days both
        fit the noisy shadow measurement; the deterministic top-1 oracle misses
        the same scene, while top-2 hits 8/8. Because the exact same TypeScript
        math runs with zero dependencies in the browser, we also turned it into{" "}
        <Link href="/instruments/field-verifier">Field Verifier</Link>. You can
        drop in a local JPEG photo (EXIF GPS and timestamps stay on your
        device), drag vertical pole and cast shadow handles at 60 fps, test
        counterfactual clock or hemisphere fixes, inspect a 12x24 solar analemma
        feasibility heatmap, and compute spherical global fixes offline.
      </P>
    </LabRecord>
  );
}
