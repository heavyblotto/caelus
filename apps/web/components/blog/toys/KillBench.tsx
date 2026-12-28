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
    answer: "Asking for the next twilight caught every change. Chart stability caught 43.2%.",
    note: "Counting every change, chart stability raised 23.8 false alarms a day. Counting only the change between day and night charts, it caught 40.5% overall and 2.6% of civil twilights, and used 21.3 times the processor time: 238.2 against 11.2 ms for each 24 hours.",
    metric: "Share of twilight changes caught",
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
    answer: "Sunrise and sunset times found every clash. An orbit seen from Earth scored 0.0255.",
    note: "The orbit method put a task that repeats every six hours 0.397 AU from the Sun, inside Earth's orbit, so it never passed behind the Sun. Without parallax, when() scored 0.9987 and took 3.07 times as long: 2,587 against 842 ms.",
    metric: "F1 score, out of 1, for tasks that fall at night, over 787 events",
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
    answer: "Plain text beat the trained adapter, 97.3% to 88.8%.",
    note: "The limit set in advance was 3 points behind plain text. The adapter finished 8.5 points behind, with 471,297 extra parameters. It did beat the calendar and position encoding by 49.8 points on the solstices in Oslo.",
    metric: "Correct answers to 1,140 prompts unlike the training set",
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
    answer: "Labeling each claim and each empty answer raised the score to 100%.",
    note: "That is 27.1 points above a general instruction to abstain and 16.7 above written rules alone, for 68.5 more tokens at the median. The 9B and 12B models kept the same weights and tools.",
    metric: "Average score over 24 tasks on each of two models",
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
        <caption>{item.metric}. The method being tested is in indigo.</caption>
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
