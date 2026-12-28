"use client";

import { useEffect, useState } from "react";
import type { BlogToyInnerProps } from "../BlogToy";
import { Toy, ToyChoice } from "./kit";

interface Receipt {
  id: string;
  label: string;
  answer: string;
  note: string;
  metric: string;
  max: number;
  /** Method, score, score as printed in the receipt. The best comes first. */
  bars: ReadonlyArray<readonly [string, number, string]>;
  /** The method the experiment put forward. */
  tested: string[];
}

/**
 * Figures copied from the published receipts:
 * - lab/graveyard/KILL-005-chart-stability-step-control.md and EXP-010/results.json
 * - lab/graveyard/KILL-006-synthetic-orbit-task-space.md and EXP-011/results.json
 * - lab/graveyard/KILL-007-pretrained-georope-adapter.md and EXP-012/results.json
 * - lab/LEDGER.md and EXP-013-typed-null-envelope/results.json
 */
const RECEIPTS: readonly Receipt[] = [
  {
    id: "KILL-005",
    label: "Scheduling by chart stability",
    answer: "Querying the next twilight directly caught 100% of transitions, while chartStability caught 43.2%.",
    note: "Counting every boundary change, chartStability raised 23.8 false alarms a day. Filtering down to day/night (sect) changes caught 40.5% overall and 2.6% of civil twilights, while using 21.3 times more CPU time (238.2 ms vs. 11.2 ms per 24 hours).",
    metric: "Share of twilight transitions caught",
    max: 100,
    bars: [
      ["Next twilight from sceneGeometry", 100, "100.0%"],
      ["chartStability, every change", 43.2, "43.2%"],
      ["chartStability, day or night only", 40.5, "40.5%"],
    ],
    tested: ["chartStability, every change", "chartStability, day or night only"],
  },
  {
    id: "KILL-006",
    label: "Deadlines as orbits",
    answer: "Direct sunrise and sunset math caught every overlap, while Earth-based synthetic orbits scored 0.0255 F1.",
    note: "Placing a 6-hour task orbit at 0.397 AU put it inside Earth's orbit, so it stayed trapped near the Sun. Even without parallax, when() scored 0.9987 F1 and took 3.07 times longer (2,587 ms vs. 842 ms).",
    metric: "F1 score (out of 1) for tasks overlapping night across 787 events",
    max: 1,
    bars: [
      ["Times from riseSet", 1, "1.0000"],
      ["when() without parallax", 0.9987, "0.9987"],
      ["An orbit seen from Earth", 0.0255, "0.0255"],
    ],
    tested: ["An orbit seen from Earth"],
  },
  {
    id: "KILL-007",
    label: "A trained clock adapter",
    answer: "Plain-text sky headers beat our trained clock adapter, 97.3% to 88.8%.",
    note: "Our pre-registered floor was 3 points behind plain text, and the adapter finished 8.5 points behind while adding 471,297 parameters. It still beat calendar-and-location encoding by 49.8 points on Oslo solstices.",
    metric: "Accuracy across 1,140 out-of-distribution prompts",
    max: 100,
    bars: [
      ["Plain text with LoRA", 97.3, "97.3%"],
      ["Geo-RoPE adapter", 88.8, "88.8%"],
      ["Calendar and position encoding", 53, "53.0%"],
      ["Calendar encoding", 29, "29.0%"],
    ],
    tested: ["Geo-RoPE adapter"],
  },
  {
    id: "EXP-013",
    label: "Labeled empty answers",
    answer: "Tagging each claim and empty result lifted accuracy to 100%.",
    note: "That beat a generic instruction to abstain by 27.1 points and written rules alone by 16.7 points, adding a median of 68.5 tokens while keeping the 9B and 12B models' weights and tools unchanged.",
    metric: "Average score across 24 tasks on two local models",
    max: 100,
    bars: [
      ["Written rules and labeled answers", 100, "100.0%"],
      ["Written rules alone", 83.3, "83.3%"],
      ["A general instruction to abstain", 72.9, "72.9%"],
      ["Unlabeled JSON", 62.5, "62.5%"],
    ],
    tested: ["Written rules and labeled answers"],
  },
];

export default function KillBench({ spec, resetSignal, onDirtyChange }: BlogToyInnerProps) {
  const initialId = RECEIPTS.find((r) => r.id === spec?.initialId)?.id ?? "KILL-005";
  const [id, setId] = useState<string>(initialId);

  useEffect(() => setId(initialId), [resetSignal, initialId]);
  useEffect(() => onDirtyChange(id !== initialId), [id, initialId, onDirtyChange]);

  const item = RECEIPTS.find((r) => r.id === id) ?? RECEIPTS[0];

  return (
    <Toy answer={item.answer}>
      <ToyChoice legend="Experiment" options={RECEIPTS.map((r) => [r.id, r.label] as const)} value={id} onChange={setId} />
      <table className="toy__bars">
        <caption>{item.metric}. The method under test is highlighted in indigo.</caption>
        <tbody>
          {item.bars.map(([name, value, text]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td aria-hidden="true">
                <span
                  data-tested={item.tested.includes(name) || undefined}
                  style={{ width: `${Math.max(0.5, (value / item.max) * 100)}%` }}
                />
              </td>
              <td>{text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="toy__detail">{item.note}</p>
    </Toy>
  );
}
