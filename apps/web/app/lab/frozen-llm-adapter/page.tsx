import { Figure } from "../../../components/Caption";
import { ArmsFigure } from "../../../components/EvidenceFigures";
import LabRecord from "../../../components/LabRecord";
import { A, Code, H2, P } from "../../../components/Prose";
import { interval, percent } from "../../../lib/lab-results";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Testing a Physical-Clock Adapter on a Frozen Language Model",
  description:
    "Testing whether a trained physical-clock soft-token adapter beats plain-text sky summaries on a frozen pretrained language model (EXP-012).",
  path: "/lab/frozen-llm-adapter",
  type: "article",
});

const DIR = "EXP-012-pretrained-georope-adapter";
const arm = (id: string) => percent(DIR, "metrics", "summary_by_arm", id, "ood_solstice_travel_choice_acc");
const ci = (id: string) => interval(DIR, "metrics", "summary_by_arm", id, "ood_solstice_travel_choice_ci95");

export default function Page() {
  return (
    <LabRecord
      slug="frozen-llm-adapter"
      figure={
        <Figure
          first
          number={1}
          caption="Accuracy on held-out solstice and travel prompts (960 of the 1,720 held-out prompts) using frozen Qwen/Qwen2.5-0.5B-Instruct on Apple M5 Pro MPS, with 95% Wilson confidence intervals. Arm3 beats location-aware Arm2b by 49.8 percentage points on Oslo solstices, but plain-text Arm1b still comes out ahead, triggering KILL-007."
        >
          <ArmsFigure
            label="Accuracy of six arms on a frozen language model. Fine-tuned plain-text sky facts score highest, 6.8 points above the Caelus adapter."
            keys={[
              { tone: "caelus", text: "Caelus adapter" },
              { tone: "other", text: "Other arms" },
            ]}
            rows={[
              { label: "Sky facts as text, trained", other: arm("Arm1b-LoRA-TextPrompt"), range: ci("Arm1b-LoRA-TextPrompt") },
              { label: "Caelus adapter", caelus: arm("Arm3-LoRA-Caelus-GeoAdapter"), range: ci("Arm3-LoRA-Caelus-GeoAdapter") },
              { label: "UTC and location adapter", other: arm("Arm2b-LoRA-UnixFourier+LatLon-Adapter"), range: ci("Arm2b-LoRA-UnixFourier+LatLon-Adapter") },
              { label: "Sky facts as text, untrained", other: arm("Arm1-Frozen-Caelus-TextPrompt"), range: ci("Arm1-Frozen-Caelus-TextPrompt") },
              { label: "UTC adapter", other: arm("Arm2-LoRA-UnixFourier-Adapter"), range: ci("Arm2-LoRA-UnixFourier-Adapter") },
              { label: "UTC timestamp, untrained", other: arm("Arm0-Frozen-ISO-Prompt"), range: ci("Arm0-Frozen-ISO-Prompt") },
            ]}
          />
        </Figure>
      }
      rerun={{
        label: "Re-train the 6 frozen-model arms (Apple Silicon or CUDA)",
        command: "uv run --python 3.12 --with torch --with transformers --with numpy python lab/experiments/EXP-012-pretrained-georope-adapter/train.py",
      }}
    >
      <H2 id="record">Method and results</H2>
      <P>
        After <Code>EXP-007</Code> showed that astronomical position encodings
        help a small transformer trained from scratch,{" "}
        <A
          href={`${SITE.repo}/blob/main/lab/experiments/EXP-012-pretrained-georope-adapter/README.md`}
        >
          EXP-012
        </A>{" "}
        tested whether that same physical slow-clock signal can be injected into
        a frozen pretrained LLM. We used{" "}
        <Code>Qwen/Qwen2.5-0.5B-Instruct</Code> with all 494,032,768{" "}
        <Code>bfloat16</Code> base weights strictly frozen, and attached a
        2-layer MLP adapter that projects 32-D physical features into 2
        continuous soft tokens per event. To keep parameter budgets matched,{" "}
        <Code>Arm2</Code>, <Code>Arm2b</Code>, and <Code>Arm3</Code> each train
        exactly 1,552,641 parameters (1,081,344 rank-8 LoRA weights plus 471,297
        adapter weights). We evaluated all six arms across 1,720 held-out
        prompts: 580 in-distribution controls and 1,140 out-of-distribution
        prompts spanning Oslo solstices, NYC-to-Tokyo travel, and OOD
        compaction, with zero overlapping city-days verified by SHA-256.
      </P>

      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Accuracy by arm and split">
        <table className="data-table">
          <caption className="caption">Table 1. Held-out accuracy, trainable parameters, and prefill latency by arm.</caption>
          <thead>
            <tr>
              <th scope="col">Arm (Qwen2.5-0.5B frozen base)</th>
              <th scope="col" className="r">Trained params</th>
              <th scope="col" className="r">OOD Oslo (n=640)</th>
              <th scope="col" className="r">OOD Tokyo (n=320)</th>
              <th scope="col" className="r">OOD Sol+Tok (n=960)</th>
              <th scope="col" className="r">OOD All (n=1,140)</th>
              <th scope="col" className="r">Tok / MPS</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Arm0-Frozen-ISO-Prompt</th>
              <td className="r num">0</td>
              <td className="r num">21.1% [18.1, 24.4]</td>
              <td className="r num">20.9% [16.8, 25.7]</td>
              <td className="r num">21.0% [18.6, 23.7]</td>
              <td className="r num">22.6% [20.5, 25.3]</td>
              <td className="r num">134.8 / 8.57 ms</td>
            </tr>
            <tr>
              <th scope="row">Arm1-Frozen-Caelus-TextPrompt</th>
              <td className="r num">0</td>
              <td className="r num">43.4% [39.7, 47.3]</td>
              <td className="r num">40.3% [35.1, 45.8]</td>
              <td className="r num">42.4% [39.3, 45.6]</td>
              <td className="r num">44.8% [42.1, 47.9]</td>
              <td className="r num">247.7 / 14.69 ms</td>
            </tr>
            <tr>
              <th scope="row">
                Arm1b-LoRA-TextPrompt
              </th>
              <td className="r num">
                <strong>1,081,344</strong>
              </td>
              <td className="r num">
                <strong>95.6% [93.8, 97.0]</strong>
              </td>
              <td className="r num">
                <strong>99.4% [97.8, 99.8]</strong>
              </td>
              <td className="r num">
                <strong>96.9% [95.6, 97.8]</strong>
              </td>
              <td className="r num">
                <strong>97.3% [96.3, 98.2]</strong>
              </td>
              <td className="r num">247.7 / 23.25 ms</td>
            </tr>
            <tr>
              <th scope="row">Arm2-LoRA-UnixFourier-Adapter</th>
              <td className="r num">1,552,641</td>
              <td className="r num">36.4% [32.8, 40.2]</td>
              <td className="r num">1.6% [0.7, 3.6]</td>
              <td className="r num">24.8% [22.2, 27.6]</td>
              <td className="r num">29.0% [26.9, 32.2]</td>
              <td className="r num">89.8 / 8.94 ms</td>
            </tr>
            <tr>
              <th scope="row">Arm2b-LoRA-UnixFourier+LatLon</th>
              <td className="r num">1,552,641</td>
              <td className="r num">38.1% [34.4, 42.0]</td>
              <td className="r num">79.1% [74.3, 83.2]</td>
              <td className="r num">51.8% [48.6, 54.9]</td>
              <td className="r num">53.0% [50.2, 56.0]</td>
              <td className="r num">89.8 / 9.14 ms</td>
            </tr>
            <tr>
              <th scope="row">
                Arm3-LoRA-Caelus-GeoAdapter
              </th>
              <td className="r num">1,552,641</td>
              <td className="r num">88.0% [85.2, 90.3]</td>
              <td className="r num">94.4% [91.3, 96.4]</td>
              <td className="r num">90.1% [88.1, 91.8]</td>
              <td className="r num">88.8% [86.7, 90.4]</td>
              <td className="r num">
                <strong>89.8 / 9.13 ms</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <P>
        Continuous physical slow-clock injection does transfer through 494M
        frozen weights: <Code>Arm3-LoRA-Caelus-GeoAdapter</Code> reaches{" "}
        <strong>90.1%</strong> on OOD Solstice+Travel, beating <Code>Arm2</Code>{" "}
        (24.8%) by +65.3 pp and beating location-aware{" "}
        <Code>Arm2b-LoRA-UnixFourier+LatLon</Code> (51.8% composite; 38.1% on
        Oslo Solstices) by <strong>+49.8 pp</strong> on Oslo Solstices. It also
        cuts per-event clock tokens by <strong>95.35%</strong> (2 soft tokens
        compared to 43 text tokens) and speeds up Apple MPS prefill by{" "}
        <strong>2.55x</strong> (9.13 ms compared to 23.25 ms per example).
      </P>
      <P>
        Even with those efficiency gains, plain-text{" "}
        <Code>Arm1b-LoRA-TextPrompt</Code> wins on accuracy across every split:
        it reaches <strong>96.9%</strong> on OOD Solstice+Travel,{" "}
        <strong>100.0%</strong> on OOD Compaction (CE 0.000 vs. 0.708 for{" "}
        <Code>Arm3</Code> at 81.1%), and <strong>97.3%</strong> on OOD All (CE
        0.153 vs. 0.575), while training 471,297 fewer parameters. Because{" "}
        <Code>Arm3</Code> trails <Code>Arm1b</Code> by -6.8 pp on OOD
        Solstice+Travel and -8.5 pp on OOD All, it tripped our pre-registered
        -3.0 pp kill gate (
        <A
          href={`${SITE.repo}/blob/main/lab/graveyard/KILL-007-pretrained-georope-adapter.md`}
        >
          KILL-007
        </A>
        ). On frozen pretrained backbones, explicit <Code>FACT-002</Code> text
        headers beat continuous soft-token adapters on accuracy, calibration,
        and deployment simplicity; continuous adapters only make sense under
        extreme edge token budgets or native from-scratch pretraining.
      </P>
    </LabRecord>
  );
}
