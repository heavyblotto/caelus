import type { ReactNode } from "react";
import CodeBlock from "./CodeBlock";
import EntryList from "./EntryList";
import { LAB_EXPERIMENTS } from "../lib/lab-experiments";
import { SITE } from "../lib/site";

type LabRecordProps = {
  slug: string;
  /** The results, redrawn from results.json. */
  figure: ReactNode;
  /** The full record: method, tables, and limits. */
  children: ReactNode;
  /** Command that repeats the experiment from scratch. */
  rerun: { label: string; command: string };
};

/** Frame of an experiment's page: its question, the result as a figure, the finding, the record, and its files. */
export default function LabRecord({ slug, figure, children, rerun }: LabRecordProps) {
  const at = LAB_EXPERIMENTS.findIndex((e) => e.slug === slug);
  const exp = LAB_EXPERIMENTS[at];
  if (!exp) throw new Error(`No experiment "${slug}" in lib/lab-experiments.ts`);
  const files = `${SITE.repo}/blob/main/lab/experiments/${exp.dir}`;
  const others = [LAB_EXPERIMENTS[at - 1], LAB_EXPERIMENTS[at + 1]].filter((e) => e !== undefined);

  return (
    <>
      <h1>{exp.title}</h1>
      <p className="lead">{exp.question}</p>
      {figure}
      <p className="ev-finding">
        {exp.finding} Verdict: {exp.verdict.toLowerCase()} ({exp.id}).
      </p>
      {children}
      <h2 id="reproduce">Reproduce this experiment</h2>
      <p>The first command checks the committed results offline. The second repeats the experiment.</p>
      <CodeBlock
        lang="bash"
        code={`node lab/scripts/lab.mjs run ${exp.id}\n\n# ${rerun.label}\n${rerun.command}`}
      />
      <EntryList
        entries={[
          { href: `${files}/README.md`, title: "Write-up", line: "Method, controls, results, and limits." },
          { href: `${files}/results.json`, title: "Results", line: "Every measured value, as JSON." },
          { href: `${files}/chart.svg`, title: "Original chart", line: "Every arm and interval in one drawing." },
        ]}
      />
      <h2 id="more-experiments">More experiments</h2>
      <EntryList
        entries={[
          ...others.map((e) => ({ href: `/lab/${e.slug}`, title: e.title, line: e.question })),
          { href: "/lab", title: "All experiments", line: "Every result beside the simpler method it was run against." },
        ]}
      />
    </>
  );
}
