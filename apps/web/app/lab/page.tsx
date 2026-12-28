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
    "Thirteen experiments testing Caelus against simpler baselines across language model timing, shadow verification, transformer position encodings, MCP tool responses, and historical sky records, including the ideas that failed.",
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
        Caelus Lab is where we test astronomical and sky-geometry ideas outside traditional
        astrology. Every experiment compares Caelus against a simpler baseline, and we publish the
        results whether Caelus wins or loses.
      </Lead>
      <Figure
        first
        number={1}
        caption={
          <>
            Accuracy of Caelus compared against the strongest simpler baseline in each experiment
            (0 to 100%, loaded directly from each experiment&apos;s <Code>results.json</Code>). Two
            experiments appear twice because one part of the test passed while another part came up
            short.
          </>
        }
      >
        <LabFigure />
      </Figure>

      <H2 id="experiments">Experiments</H2>
      <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Experiments">
        <table className="data-table">
          <caption className="caption">Table 1. All thirteen Lab experiments, their primary scores from Figure 1, and their final verdicts.</caption>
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

      <H2 id="how-an-experiment-is-judged">How we judge an experiment</H2>
      <P>
        Every experiment follows a pre-registration rule called <strong>Caelus&apos;s Razor</strong>,
        documented in <A href={`${SITE.repo}/blob/main/lab/CHARTER.md`}>lab/CHARTER.md</A>. Before
        writing any experiment code, we define a falsifiable hypothesis, the simplest non-ephemeris
        baseline we can build (including a 20-line NOAA solar formula whenever solar geometry is
        involved), a numeric pass threshold, and a clear stop condition. If the simpler baseline ties
        or wins, we retire the idea and archive its full numbers in <Code>lab/graveyard/</Code>.
      </P>
      <P>
        We also test physical sky measurements (solar altitude, twilight stage, day length, lunar
        elongation, and cast shadows) separately from traditional zodiac notation, because they ask
        different questions. An isolated group of Gemini 4 Neon agents designed, ran, and wrote up
        the first twelve experiments, read-only verifier agents audited the results, and the
        repository owner reviewed every write-up. None of these experiments modified the core
        ephemeris engine.
      </P>

      <H2 id="rejected-hypotheses">Seven rejected hypotheses</H2>
      <P>
        Here are the seven ideas that did not beat their baselines. Each one is archived in{" "}
        <A href={`${SITE.repo}/tree/main/lab/graveyard`}>lab/graveyard/</A> along with the narrow
        conditions under which it might be worth revisiting.
      </P>
      <details className="ev-details">
        <summary>View all seven rejected ideas and their results</summary>
        <div className="table-scroll ev-stack" tabIndex={0} role="region" aria-label="Rejected hypotheses">
          <table className="data-table">
            <caption className="caption">Table 2. Rejected ideas and why each one missed its target.</caption>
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
                Outperformed by <Code>HMAC-SHA256</Code>, which gives 256-bit
                security versus ~89 bits and avoids pack files or quantization
                boundary drift.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-002</th>
              <td>Synastry swarm role routing</td>
              <td>
                Fails on the 1-week cohort trap (<Code>r = 0.911</Code> shared
                outer-planet similarity across nearby timestamps), whereas{" "}
                <Code>sha256(agentId || taskId)</Code> distributes uniformly.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-003</th>
              <td>Retrograde and ZR daemon maintenance</td>
              <td>
                Uses the wrong timescales (21-day planetary retrogrades) and the
                wrong trigger signal; maintenance schedules belong on measured
                drift or local nighttime windows.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-004</th>
              <td>Void-of-course freezes and parans sharding</td>
              <td>
                14-hour operational lockouts hurt reliability, and distributed
                systems need sharding by longitude latency rather than
                co-latitude bands.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-005</th>
              <td>
                Adaptive step-size via <Code>chartStability</Code> (EXP-010)
              </td>
              <td>
                Unfiltered flips fired 23.8 false zodiac alarms per day.
                Filtering to sect changes alone caught 40.5% of cliffs in 183.4
                ms/day, while querying{" "}
                <Code>sceneGeometry.diurnal.minutesToNextTwilight</Code>{" "}
                directly caught 100.0% with 0.00 min error in 8.7 ms/day (21x
                faster).
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-006</th>
              <td>Synthetic orbital task-space deadlines (EXP-011)</td>
              <td>
                <Code>registerSyntheticSystem</Code> places periodic bodies
                heliocentrically at Kepler distance <Code>a = P^(2/3)</Code> AU,
                so Earth parallax drops event F1 to 0.0255. Combining direct{" "}
                <Code>riseSet(&quot;sun&quot;)</Code> calls with modulo math
                hits F1 = 1.0000 and runs 3.0x faster than parallax-free{" "}
                <Code>when()</Code>.
              </td>
            </tr>
            <tr>
              <th scope="row">KILL-007</th>
              <td>
                Pretrained frozen Geo-RoPE soft-token adapter (EXP-012)
              </td>
              <td>
                <Code>Arm3-LoRA-Caelus-GeoAdapter</Code> reached 90.1% on OOD
                Solstice+Travel (+49.8 pp over location-aware{" "}
                <Code>Arm2b</Code> on Oslo Solstices, cutting clock tokens by
                95.35% and speeding up MPS prefill by 2.55x), yet plain-text{" "}
                <Code>Arm1b-LoRA-TextPrompt</Code> scored 96.9% on OOD
                Solstice+Travel and 97.3% on OOD All with 471,297 fewer
                trainable parameters, crossing the -3.0 pp kill gate.
              </td>
            </tr>
            </tbody>
          </table>
        </div>
      </details>

      <H2 id="reproduce">Reproduce the experiments</H2>
      <P>
        Every experiment&apos;s receipts, model transcripts, and training logs live under{" "}
        <Code>lab/</Code> in the repository. You can verify the first twelve experiments completely
        offline, with no network calls or API keys.
      </P>
      <CodeBlock
        lang="bash"
        code={`# Re-verify the experiments, then check schemas and hygiene
node lab/scripts/lab.mjs run all
node lab/scripts/lab.mjs check`}
      />
      <EntryList
        entries={[
          { href: `${SITE.repo}/blob/main/lab/LEDGER.md`, title: "Lab ledger", line: "Status and history of every Lab experiment and feature track." },
          { href: "/lab/guest-stars", title: "Guest Stars demo", line: "Browse historical sky records from 687 BCE to 1900 and inspect the computed sky for each one." },
          { href: "/instruments/field-verifier", title: "Field Verifier", line: "Test an outdoor photo's shadow geometry against its claimed time and location." },
        ]}
      />
    </>
  );
}
