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
    question: "Which time format can a language model read most accurately?",
    finding:
      "Across two local language models, a compact summary of physical sky facts scored 77.7%, traditional zodiac notation scored 63.5%, and a plain UTC ISO timestamp scored 40.8%.",
    verdict: "Passed",
  },
  {
    slug: "shadow-verification",
    id: "EXP-006",
    dir: "EXP-006-live-vlm-observation-eval",
    title: "Verifying outdoor shadows with MCP tools",
    question: "Do Caelus MCP tools help a language model verify outdoor shadows better than reasoning alone?",
    finding:
      "Across 30 forensic tasks and two local models, overall accuracy rose from 33.3% with chain-of-thought reasoning alone to 93.3% when the models could call Caelus tools.",
    verdict: "Passed",
  },
  {
    slug: "geo-rope-sleep",
    id: "EXP-007",
    dir: "EXP-007-geo-rope-sleep-transformer",
    title: "Training a small transformer on physical time",
    question: "Does a small transformer generalize better across seasons and cities with an astronomical position encoding?",
    finding:
      "The experiment cleared 10 of 12 pre-registered checks across three random seeds. The astronomical position encoding passed all six of its tests, while the continual-learning replay half missed two.",
    verdict: "Partial",
  },
  {
    slug: "frozen-llm-adapter",
    id: "EXP-012",
    dir: "EXP-012-pretrained-georope-adapter",
    title: "Testing a physical-clock adapter on a frozen language model",
    question: "Does a trained soft-token clock adapter beat plain text on a frozen language model?",
    finding:
      "The adapter transferred physical time through frozen weights, but passing the same sky facts as plain text scored higher with fewer trainable parameters, so we retired the adapter approach.",
    verdict: "Rejected",
  },
  {
    slug: "typed-null",
    id: "EXP-013",
    dir: "EXP-013-typed-null-envelope",
    title: "Typed-null responses from MCP tools",
    question: "Do AI agents make fewer false claims when MCP tools explain why they cannot answer?",
    finding:
      "Adding structured abstention labels to tool responses raised accuracy from 72.9% (with a generic prompt to abstain) to 100.0% across 24 tasks and two local models.",
    verdict: "Passed",
  },
];
