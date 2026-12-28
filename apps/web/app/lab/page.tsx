import EntryList from "../../components/EntryList";
import { Figure } from "../../components/Caption";
import CodeBlock from "../../components/CodeBlock";
import { LabFigure } from "../../components/EvidenceFigures";
import { A, Code, H2, Lead, P } from "../../components/Prose";
import { labRows } from "../../lib/lab-results";
import { pageMetadata } from "../../lib/seo";
import { SITE } from "../../lib/site";

export const metadata = pageMetadata({
  title: "Lab",
  description:
    "Thirteen experiments that test Caelus against simpler methods, with the losses included: time for language models, shadow verification, position encodings, tool responses, and historical sky records.",
  path: "/lab",
  type: "article",
  keywords: [
    "Caelus Lab",
    "Geo-RoPE",
    "SLEEP continual learning",
    "chronosense",
    "shadow verification",
    "ephemeris benchmarks",
    "MCP tool use",
    "EXP-012",
    "EXP-013",
    "LEVELS_OF_I",
    "typed null",
  ],
});

export default function LabPage() {
  const experiments = labRows().filter((r) => !r.extra);
  return (
    <>
      <h1>Lab</h1>
      <Lead>
        Each experiment tests Caelus outside astrology against a simpler method. Losses are published
        too.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            Score of Caelus and of the strongest simpler method it was run against, from 0 to 100%, read
            from each experiment&apos;s <Code>results.json</Code>. Two experiments have two rows,
            because one part won and one lost.
          </>
        }
      >
        <LabFigure />
      </Figure>

      <H2 id="experiments">Experiments</H2>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Experiments">
        <table className="data-table">
          <caption className="caption">Table 1. Every experiment, its first measurement in Fig. 1, and its verdict.</caption>
          <thead>
            <tr>
              <th scope="col">Question</th>
              <th scope="col" className="r">Caelus</th>
              <th scope="col">Baseline</th>
              <th scope="col">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {experiments.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <A href={r.href}>{r.question}</A> <span className="ev-id">{r.id}</span>
                </th>
                <td className="r num" data-label="Caelus">{r.caelus.toFixed(1)}%</td>
                <td data-label="Baseline">
                  <span className="num">{r.other.toFixed(1)}%</span>
                  <span className="ev-method">{r.baseline}</span>
                </td>
                <td data-label="Verdict">{r.verdict}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2 id="how-an-experiment-is-judged">How an experiment is judged</H2>
      <P>
        The rule is called <strong>Caelus&apos;s Razor</strong>, and it is set out in{" "}
        <A href={`${SITE.repo}/blob/main/lab/CHARTER.md`}>lab/CHARTER.md</A>. Before any code is
        written, an experiment declares a hypothesis that can fail, the simplest baseline that does
        not use an ephemeris (including a 20-line NOAA solar formula wherever solar geometry is
        tested), a numeric success bar, and the result that would end it. When the baseline ties or
        wins, the idea moves to <Code>lab/graveyard/</Code> with its numbers.
      </P>
      <P>
        Physical sky facts (the Sun&apos;s altitude, twilight depth, day length, lunar elongation, and cast
        shadows) and traditional zodiac notation are tested as separate arms, because they
        are different questions. The first twelve experiments were designed, run, and written up by
        Gemini 4 Neon as an isolated group of agents, audited by read-only verifier agents, and
        reviewed by the repository owner. None of them changed the core engine.
      </P>

      <H2 id="rejected-hypotheses">Seven rejected hypotheses</H2>
      <P>
        Each is archived in <A href={`${SITE.repo}/tree/main/lab/graveyard`}>lab/graveyard/</A> with
        the narrow conditions for trying it again.
      </P>
      <details className="ev-details">
        <summary>Show what failed and by how much</summary>
        <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Rejected hypotheses">
          <table className="data-table">
            <caption className="caption">Table 2. Rejected ideas and the measured failure of each.</caption>
            <thead>
              <tr>
                <th scope="col">Record</th>
                <th scope="col">Rejected idea</th>
                <th scope="col">Measured failure</th>
              </tr>
            </thead>
            <tbody>
            <tr>
              <th scope="row">KILL-001</th>
              <td>Secret-asteroid spacetime TOTP</td>
              <td>
                Strictly dominated by <Code>HMAC-SHA256</Code> (256-bit security
                versus ~89 bits with zero pack files or quantization boundary
                desync).
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-002</th>
              <td>Synastry swarm role routing</td>
              <td>
                Broken by the 1-week cohort trap (<Code>r = 0.911</Code> shared
                outer-planet similarity); <Code>sha256(agentId || taskId)</Code>{" "}
                is uniform.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-003</th>
              <td>Retrograde and ZR daemon maintenance</td>
              <td>
                Wrong timescales (21-day planetary retrogrades) and wrong
                trigger signal; maintenance belongs on drift or local human
                night.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-004</th>
              <td>Void-of-course freezes and parans sharding</td>
              <td>
                14-hour operational lockouts harm reliability, and distributed
                systems shard by longitude latency rather than co-latitude
                bands.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-005</th>
              <td>
                Adaptive step-size via <Code>chartStability</Code> (EXP-010)
              </td>
              <td>
                Unfiltered flips fired 23.8 phantom zodiac alarms per day;
                sect-only caught 40.5% of cliffs in 183.4 ms/day, beaten 21x by
                direct <Code>sceneGeometry.diurnal.minutesToNextTwilight</Code>{" "}
                (100.0% catch, 0.00 min error, 8.7 ms/day).
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-006</th>
              <td>Synthetic orbital task-space deadlines (EXP-011)</td>
              <td>
                <Code>registerSyntheticSystem</Code> places periodic bodies
                heliocentrically at Kepler <Code>a = P^(2/3)</Code> AU,
                collapsing event F1 to 0.0255 from Earth parallax; direct{" "}
                <Code>riseSet(&quot;sun&quot;)</Code> plus modulo hits F1 =
                1.0000 and runs 3.0x faster than parallax-free{" "}
                <Code>when()</Code>.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-007</th>
              <td>
                Pretrained frozen Geo-RoPE soft-token adapter (EXP-012)
              </td>
              <td>
                <Code>Arm3-LoRA-Caelus-GeoAdapter</Code> reached 90.1% OOD
                Solstice+Travel (+49.8 pp over location-aware{" "}
                <Code>Arm2b</Code> on Oslo Solstices, -95.35% clock tokens,
                2.55x faster MPS prefill), yet plain-text{" "}
                <Code>Arm1b-LoRA-TextPrompt</Code> scored 96.9% OOD
                Solstice+Travel and 97.3% OOD All with 471,297 fewer trainable
                parameters, breaching the -3.0 pp kill gate.
              </td>
            </tr>
            </tbody>
          </table>
        </div>
      </details>

      <H2 id="reproduce">Reproduce the experiments</H2>
      <P>
        All receipts, transcripts, and training logs are in <Code>lab/</Code> in the repository. The
        first twelve experiments verify offline, with no network calls or API keys.
      </P>
      <CodeBlock
        lang="bash"
        code={`# Re-verify the experiments, then check schemas and hygiene
node lab/scripts/lab.mjs run all
node lab/scripts/lab.mjs check`}
      />
      <EntryList
        entries={[
          { href: `${SITE.repo}/blob/main/lab/LEDGER.md`, title: "Lab ledger", line: "Every experiment and feature track with its status." },
          { href: "/lab/guest-stars", title: "Guest Stars demo", line: "Pick a historical record and see its sky, from 687 BCE to 1900." },
          { href: "/instruments/field-verifier", title: "Field Verifier", line: "Check a shadow against a claimed time and place." },
        ]}
      />
    </>
  );
}
