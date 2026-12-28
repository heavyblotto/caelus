/**
 * The Lab experiments that have a page of their own, in the order the Lab index
 * lists them. Figures are the ones published in each experiment's results.json.
 */
export type LabExperiment = {
  /** /lab/<slug> */
  slug: string;
  id: string;
  /** Folder under lab/experiments, which holds the README, results.json, and chart.svg. */
  dir: string;
  title: string;
  question: string;
  finding: string;
  verdict: "Passed" | "Partial" | "Rejected";
};

export const LAB_EXPERIMENTS: LabExperiment[] = [
  {
    slug: "chronosense",
    id: "EXP-005",
    dir: "EXP-005-chronosense-codec-eval",
    title: "Physical and symbolic time for language models",
    question: "Which description of time does a language model read most accurately?",
    finding:
      "Across two local models, a line of physical sky facts scored 77.7%, zodiac notation 63.5%, and a plain ISO timestamp 40.8%.",
    verdict: "Passed",
  },
  {
    slug: "shadow-verification",
    id: "EXP-006",
    dir: "EXP-006-live-vlm-observation-eval",
    title: "Verifying outdoor shadows with MCP tools",
    question: "Can a model check an outdoor scene better with Caelus than by reasoning alone?",
    finding:
      "On 30 tasks and two local models, the share answered correctly rose from 33.3% without tools to 93.3% with them.",
    verdict: "Passed",
  },
  {
    slug: "geo-rope-sleep",
    id: "EXP-007",
    dir: "EXP-007-geo-rope-sleep-transformer",
    title: "Training a small transformer on physical time",
    question: "Does a transformer generalize better when its position encoding follows the sky?",
    finding:
      "The run cleared 10 of 12 bars across three seeds. The encoding passed all six of its bars, and the continual-learning half missed two.",
    verdict: "Partial",
  },
  {
    slug: "frozen-llm-adapter",
    id: "EXP-012",
    dir: "EXP-012-pretrained-georope-adapter",
    title: "A physical-clock adapter for a frozen language model",
    question: "Does the trained clock transfer to a pretrained model better than plain text does?",
    finding:
      "The adapter transferred through frozen weights, but giving the model the same facts as plain text did better, so the idea was dropped.",
    verdict: "Rejected",
  },
  {
    slug: "typed-null",
    id: "EXP-013",
    dir: "EXP-013-typed-null-envelope",
    title: "Typed-null responses from MCP tools",
    question: "Do agents make fewer false claims when a tool says why it cannot answer?",
    finding:
      "Labelled tool responses raised accuracy to 100.0% on 24 tasks and two local models, from 72.9% with a general instruction to abstain.",
    verdict: "Passed",
  },
];
