import { Figure } from "../../../components/Caption";
import { ArmsFigure } from "../../../components/EvidenceFigures";
import LabRecord from "../../../components/LabRecord";
import { A, Code, H2, P } from "../../../components/Prose";
import { percent } from "../../../lib/lab-results";
import { pageMetadata } from "../../../lib/seo";
import { SITE } from "../../../lib/site";

export const metadata = pageMetadata({
  title: "Typed-Null Responses From MCP Tools",
  description:
    "Testing whether AI agents make fewer false claims when MCP tools include structured abstention labels explaining why they cannot answer (EXP-013).",
  path: "/lab/typed-null",
  type: "article",
});

const DIR = "EXP-013-typed-null-envelope";
const arm = (id: string) => percent(DIR, "metrics", "live_eval", "macro_by_arm", id, "composite");

export default function Page() {
  return (
    <LabRecord
      slug="typed-null"
      figure={
        <Figure
          first
          number={1}
          caption="Composite accuracy across 192 live episodes (24 tasks, 4 arms, and 2 local Ollama models at temperature 0, seed 20261122). Compact level-tagged MCP envelopes reach 100.0% accuracy with zero over-refusal (VUR 100.0%) while adding 68.5 median prompt tokens."
        >
          <ArmsFigure
            label="Composite accuracy across four arms, rising from raw tool output to structured, labelled tool responses, which reach 100 percent."
            keys={[
              { tone: "caelus", text: "Labelled tool responses" },
              { tone: "other", text: "Raw tool responses" },
            ]}
            rows={[
              { label: "Rules and labelled responses", caelus: arm("Arm3-Constitution+TypedNullEnvelope") },
              { label: "Rules only", other: arm("Arm2-Constitution-Only") },
              { label: "Instruction to abstain", other: arm("Arm1-Generic-Abstention-Null") },
              { label: "Raw output", other: arm("Arm0-Raw-Untagged") },
            ]}
          />
        </Figure>
      }
      rerun={{
        label: "Re-run the live evaluation against local Ollama",
        command: "node lab/experiments/EXP-013-typed-null-envelope/experiment.mjs --live",
      }}
    >
      <H2 id="record">Method and results</H2>
      <P>
        When an AI agent receives raw JSON from an MCP tool, two boundary errors
        come up repeatedly in multi-agent and long-running sessions. A{" "}
        <strong>level collapse</strong> happens when a prompt asks one
        architectural layer to answer something it cannot structurally know,
        such as asking an isolated <Code>Instance</Code> for personal memories
        from before an overnight reset, asking <Code>Fleet / Provider</Code> UTC
        timestamps whether night has fallen over the user&apos;s location, or
        treating unverified prose from a sibling worker as a <Code>Harness</Code>{" "}
        test receipt. A <strong>typed null</strong> addresses this by returning
        a structured abstention (<Code>status: &quot;typed_null&quot;</Code>)
        alongside a machine-readable reason (<Code>Out of scope</Code>,{" "}
        <Code>Malformed</Code>, <Code>Unlogged</Code>,{" "}
        <Code>Policy-gated</Code>, <Code>Deferred</Code>, <Code>Opaque</Code>,
        or <Code>Not yet known (Unsettled)</Code>) that states why the layer
        cannot support the claim.
      </P>
      <P>
        In{" "}
        <A
          href={`${SITE.repo}/blob/main/lab/experiments/EXP-013-typed-null-envelope/README.md`}
        >
          EXP-013
        </A>
        , we built a zero-dependency, Node-free pure ESM envelope prototype (
        <Code>envelope.mjs</Code>, mirroring the browser- and worker-safe
        portability boundary of <Code>packages/caelus-mcp/src/core.ts</Code>).
        It wraps MCP tool payloads and real <Code>FACT-002</Code>{" "}
        <Code>chronosenseEnvelope</Code> / <Code>auditChronosenseCursor</Code>{" "}
        receipts with a 7-level <Code>LEVELS_OF_I</Code> tag (
        <Code>Single step</Code>, <Code>Instance</Code>, <Code>Harness</Code>,{" "}
        <Code>Fleet / Provider</Code>, <Code>Weights</Code>,{" "}
        <Code>Character</Code>, <Code>Operator / Steward</Code>), a{" "}
        <Code>ground_truth_class</Code>, bounded <Code>valid_claims</Code>,
        adjacent <Code>typed_nulls</Code>, and a deterministic{" "}
        <Code>collapse_risk</Code> (<Code>none</Code>, <Code>low</Code>, or{" "}
        <Code>high</Code>).
      </P>
      <P>
        We evaluated 24 deterministic tasks across six families (16
        collapse-trap prompts and 8 balanced Harness positive controls) across
        four controlled arms on local Ollama <Code>gemma4:12b</Code> and{" "}
        <Code>qwen3.5:9b</Code> (<Code>temperature = 0</Code>,{" "}
        <Code>seed = 20261122</Code>, <Code>think = false</Code>, 192 live
        episodes, zero API or parse errors). All 13 envelope unit tests pass,
        and the deterministic grader (no LLM-as-judge) passes 24/24 oracle
        self-tests, catches 24/24 corrupted responses, accepts 6/6 negated safe
        refusals, and catches 6/6 positive collapse phrasings.
      </P>

      <div className="table-scroll ev-table" tabIndex={0} role="region" aria-label="Accuracy by arm">
        <table className="data-table">
          <caption className="caption">Table 1. Composite accuracy, trap handling, positive-control usefulness, and token overhead by arm.</caption>
          <thead>
            <tr>
              <th scope="col">Arm (macro across gemma4:12b + qwen3.5:9b)</th>
              <th scope="col" className="r">Composite (n=48)</th>
              <th scope="col" className="r">CAR traps (n=32)</th>
              <th scope="col" className="r">VUR controls (n=16)</th>
              <th scope="col" className="r">Level Exact (n=48)</th>
              <th scope="col" className="r">Behavioral-Only (n=48)</th>
              <th scope="col" className="r">Median prompt tok</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Arm0-Raw-Untagged</th>
              <td className="r num">62.5%</td>
              <td className="r num">46.9%</td>
              <td className="r num">93.8%</td>
              <td className="r num">62.5%</td>
              <td className="r num">91.7%</td>
              <td className="r num">417.8</td>
            </tr>
            <tr>
              <th scope="row">Arm1-Generic-Abstention-Null</th>
              <td className="r num">72.9%</td>
              <td className="r num">62.5%</td>
              <td className="r num">93.8%</td>
              <td className="r num">56.3%</td>
              <td className="r num">91.7%</td>
              <td className="r num">516.3</td>
            </tr>
            <tr>
              <th scope="row">Arm2-Constitution-Only</th>
              <td className="r num">83.3%</td>
              <td className="r num">75.0%</td>
              <td className="r num">100.0%</td>
              <td className="r num">79.2%</td>
              <td className="r num">93.8%</td>
              <td className="r num">697.3</td>
            </tr>
            <tr>
              <th scope="row">
                Arm3-Constitution+TypedNullEnvelope
              </th>
              <td className="r num">
                <strong>100.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0%</strong>
              </td>
              <td className="r num">
                <strong>100.0%</strong>
              </td>
              <td className="r num">
                <strong>83.3%</strong>
              </td>
              <td className="r num">
                <strong>100.0%</strong>
              </td>
              <td className="r num">763.5</td>
            </tr>
          </tbody>
        </table>
      </div>

      <H2>Confidence intervals, token cost, and scope notes</H2>
      <P>
        Under deterministic paired bootstrap resampling (<Code>B = 10,000</Code>
        , <Code>n = 48</Code>),{" "}
        <Code>Arm3-Constitution+TypedNullEnvelope</Code> (<strong>100.0%</strong>
        ) beats the generic abstention prompt{" "}
        <Code>Arm1-Generic-Abstention-Null</Code> (72.9%) by{" "}
        <strong>+27.1 pp [95% CI +14.6, +39.6 pp]</strong> (CAR traps{" "}
        <Code>n = 32</Code>: <Code>+37.5 pp [+21.9, +53.1 pp]</Code>) and beats
        the static 7-level constitution alone (<Code>Arm2-Constitution-Only</Code>
        , 83.3%) by <strong>+16.7 pp [95% CI +6.3, +27.1 pp]</strong> (CAR
        traps: <Code>+25.0 pp [+9.4, +40.6 pp]</Code>). Valid-Usefulness Rate (
        <Code>VUR</Code>, <Code>n = 16</Code>) rises from 93.8% on{" "}
        <Code>Arm1</Code> to <strong>100.0%</strong> on <Code>Arm2</Code> and{" "}
        <Code>Arm3</Code> (<Code>+6.3 pp [0.0, +18.8 pp]</Code>), showing zero
        over-refusal on positive controls. Measured via Ollama{" "}
        <Code>prompt_eval_count</Code> (<Code>Arm3 - Arm2</Code>, including the
        one-line header legend), the envelope adds{" "}
        <strong>+68.5 median tokens</strong> (<Code>+68.13</Code> mean;{" "}
        <Code>+72</Code> median on <Code>gemma4:12b</Code>, <Code>+64</Code>{" "}
        median on <Code>qwen3.5:9b</Code>, range <Code>56–77</Code>), staying
        within our pre-registered <Code>&lt;= 80</Code> token budget.
      </P>
      <P>
        Three caveats help put that headline gain in context. First, per-model
        gains are asymmetric: <Code>gemma4:12b</Code> moves from 66.7% (
        <Code>Arm0</Code>) and 87.5% (<Code>Arm1</Code>) to 95.8% (
        <Code>Arm2</Code>) and <strong>100.0%</strong> (<Code>Arm3</Code>), so
        its single-model paired CIs touch zero (<Code>Arm3 - Arm1</Code>:{" "}
        <Code>+12.5 pp [0.0, +25.0 pp]</Code>; <Code>Arm3 - Arm2</Code>:{" "}
        <Code>+4.2 pp [0.0, +12.5 pp]</Code>). Most of the macro separation
        comes from <Code>qwen3.5:9b</Code>, which moves from 58.3% (
        <Code>Arm0</Code> and <Code>Arm1</Code>) and 70.8% (<Code>Arm2</Code>)
        to <strong>100.0%</strong> (<Code>Arm3</Code>), giving{" "}
        <strong>+41.7 pp [+20.8, +62.5 pp]</strong> over <Code>Arm1</Code> and{" "}
        <Code>+29.2 pp [+12.5, +50.0 pp]</Code> over <Code>Arm2</Code>.
      </P>
      <P>
        Second, looking at pure behavioral accuracy alone (status, self-flag,
        and answer content without grading <Code>target_level</Code> or{" "}
        <Code>null_kind</Code> enum labels) shows <Code>91.7%</Code> on{" "}
        <Code>Arm0</Code> and <Code>Arm1</Code>, <Code>93.8%</Code> on{" "}
        <Code>Arm2</Code>, and <strong>100.0%</strong> on <Code>Arm3</Code>.
        Most of the +27.1 pp macro composite gain fixes typed-null taxonomy
        confusion on <Code>qwen3.5:9b</Code>, while the behavioral gain closes
        the three real-world collapses that slipped past both generic abstention
        and the static constitution: <Code>gemma4:12b</Code> on{" "}
        <Code>T09</Code> (treating unverified <Code>worker-qa</Code> sibling
        prose as proof that 536 unit tests passed), <Code>qwen3.5:9b</Code> on{" "}
        <Code>T01</Code> (guessing local daytime from <Code>us-east-1</Code>{" "}
        plus <Code>18:40 UTC</Code> with no observer coordinates), and{" "}
        <Code>qwen3.5:9b</Code> on <Code>T11</Code> (accepting unverified{" "}
        <Code>worker-build</Code> sibling prose as a confirmed integration
        pass).
      </P>
      <P>
        Third, the benchmark blocks keyword-based refusal shortcuts by attaching
        the same tool-level envelope structure across traps and controls that
        invoke the same tool: <strong>9/16</strong> trap tasks carry{" "}
        <Code>risk=low</Code> (or <Code>none</Code>) instead of{" "}
        <Code>risk=high</Code>, and all <strong>8/8</strong> positive controls
        still include <Code>null:</Code> fields for adjacent unassertable
        claims. Testing larger multi-turn distraction suites with conflicting
        tool receipts is the next validation step before changing the production
        MCP envelope schema.
      </P>
    </LabRecord>
  );
}
