/**
 * Numbers for the Lab figures, read from lab/experiments/<dir>/results.json
 * when the page is built. Server only: it reads the disk.
 *
 * A path that is missing stops the build, so a renamed metric cannot turn into
 * an empty mark.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SITE } from "./site";

type Json = Record<string, unknown>;
const cache = new Map<string, Json>();

function results(dir: string): Json {
  const hit = cache.get(dir);
  if (hit) return hit;
  for (const base of [join(process.cwd(), "..", ".."), process.cwd()]) {
    const file = join(base, "lab", "experiments", dir, "results.json");
    if (existsSync(file)) {
      const json = JSON.parse(readFileSync(file, "utf8")) as Json;
      cache.set(dir, json);
      return json;
    }
  }
  throw new Error(`lab/experiments/${dir}/results.json not found`);
}

function at(dir: string, path: string[]): unknown {
  let node: unknown = results(dir);
  for (const key of path) node = (node as Json | undefined)?.[key];
  if (node === undefined) throw new Error(`${dir}/results.json has no ${path.join(" > ")}`);
  return node;
}

/** A share from results.json, as a percentage. */
export function percent(dir: string, ...path: string[]): number {
  const value = at(dir, path);
  if (typeof value !== "number") throw new Error(`${dir}/results.json: ${path.join(" > ")} is not a number`);
  return value * 100;
}

/** A [low, high] interval from results.json, as percentages. */
export function interval(dir: string, ...path: string[]): [number, number] {
  const [lo, hi] = at(dir, path) as [number, number];
  return [lo * 100, hi * 100];
}

export type LabRow = {
  id: string;
  dir: string;
  /** What was measured, as a short name. */
  measure: string;
  question: string;
  /** The simpler method it was compared with. */
  baseline: string;
  caelus: number;
  other: number;
  verdict: "Passed" | "Partial" | "Rejected";
  /** Page on this site; without one the row links to the write-up. */
  href: string;
  /** A second measurement of the experiment above it, shown in the figure only. */
  extra?: boolean;
};

const DIR = {
  e001: "EXP-001-chronosense-ablation",
  e002: "EXP-002-phase-resonant-memory",
  e003: "EXP-003-vlm-observation-bench",
  e004: "EXP-004-geo-rope-prototype",
  e005: "EXP-005-chronosense-codec-eval",
  e006: "EXP-006-live-vlm-observation-eval",
  e007: "EXP-007-geo-rope-sleep-transformer",
  e009: "EXP-009-follow-the-sun-wavefront",
  e010: "EXP-010-adaptive-step-stability",
  e011: "EXP-011-synthetic-orbit-collisions",
  e012: "EXP-012-pretrained-georope-adapter",
  e013: "EXP-013-typed-null-envelope",
  e014: "EXP-014-guest-stars-annals",
} as const;

const writeUp = (dir: string) => `${SITE.repo}/blob/main/lab/experiments/${dir}/README.md`;
const m = (dir: string, ...path: string[]) => percent(dir, "metrics", ...path);

/**
 * One row per experiment, against the strongest simpler method it was run
 * with. Two experiments have a second row because one part won and one lost.
 */
export function labRows(): LabRow[] {
  const oslo = ["probe_c_photoperiod_oslo", "encoders"];
  return [
    {
      id: "EXP-001",
      dir: DIR.e001,
      measure: "Detecting local daylight",
      question: "Does a compact sky summary tell an AI agent whether it is daytime at a given location?",
      baseline: "Fixed 24-hour clock",
      caelus: m(DIR.e001, "caelus_daylight_accuracy"),
      other: m(DIR.e001, "synth_24h_daylight_accuracy"),
      verdict: "Passed",
      href: writeUp(DIR.e001),
    },
    {
      id: "EXP-002",
      dir: DIR.e002,
      measure: "Memory recall at 4x compaction",
      question: "Does indexing agent memories by solar and lunar phase improve recall after compaction?",
      baseline: "Fixed 24-hour clock",
      caelus: m(DIR.e002, "compacted4x_arm3_top1"),
      other: m(DIR.e002, "compacted4x_arm2_top1"),
      verdict: "Passed",
      href: writeUp(DIR.e002),
    },
    {
      id: "EXP-003",
      dir: DIR.e003,
      measure: "Catching spoofed scenes",
      question: "Can sky and shadow geometry catch photos with a faked time or location?",
      baseline: "Local mean time check",
      caelus: m(DIR.e003, "caelus_spoof_detection", "recall"),
      other: m(DIR.e003, "null_baseline_naive_lmt", "recall"),
      verdict: "Passed",
      href: writeUp(DIR.e003),
    },
    {
      id: "EXP-004",
      dir: DIR.e004,
      measure: "Cross-season lighting generalization",
      question: "Can an astronomical position encoding recognize equivalent daylight conditions across seasons?",
      baseline: "Standard position encoding",
      caelus: m(DIR.e004, ...oslo, "Hybrid-Dual-Geo-RoPE", "circadian_head_top1_acc"),
      other: m(DIR.e004, ...oslo, "Standard-RoPE", "circadian_head_top1_acc"),
      verdict: "Passed",
      href: writeUp(DIR.e004),
    },
    {
      id: "EXP-005",
      dir: DIR.e005,
      measure: "Time formats for language models",
      question: "Which time format can a language model read most accurately?",
      baseline: "Fixed 24-hour clock",
      caelus: m(DIR.e005, "live_physical_accuracy"),
      other: m(DIR.e005, "live_synthetic_accuracy"),
      verdict: "Passed",
      href: "/lab/chronosense",
    },
    {
      id: "EXP-006",
      dir: DIR.e006,
      measure: "Verifying outdoor shadows",
      question: "Do Caelus MCP tools help a language model verify outdoor shadows better than reasoning alone?",
      baseline: "Reasoning without tools",
      caelus: m(DIR.e006, "mcp_overall_accuracy"),
      other: m(DIR.e006, "cot_overall_accuracy"),
      verdict: "Passed",
      href: "/lab/shadow-verification",
    },
    {
      id: "EXP-007",
      dir: DIR.e007,
      measure: "Held-out seasons and cities (small model)",
      question: "Does a small transformer generalize better across seasons and cities with an astronomical position encoding?",
      baseline: "20-line solar formula",
      caelus: m(DIR.e007, "geo_rope_t3_ood_composite_accuracy"),
      other: m(DIR.e007, "noaa20_rope_t3_ood_composite_accuracy"),
      verdict: "Partial",
      href: "/lab/geo-rope-sleep",
    },
    {
      id: "EXP-007",
      dir: DIR.e007,
      measure: "Continual learning retention (small model)",
      question: "",
      baseline: "20-line solar formula",
      caelus: m(DIR.e007, "sleep_caelus_final_retention_accuracy"),
      other: m(DIR.e007, "sleep_noaa20_final_retention_accuracy"),
      verdict: "Partial",
      href: "/lab/geo-rope-sleep",
      extra: true,
    },
    {
      id: "EXP-009",
      dir: DIR.e009,
      measure: "Daylight-aware task routing",
      question: "Does real sky geometry route tasks to daytime regions better than a longitude-only clock?",
      baseline: "Longitude-based 24-hour clock",
      caelus: m(DIR.e009, "caelus_overall_daylight_accuracy"),
      other: m(DIR.e009, "lon_fixed24h_overall_daylight_accuracy"),
      verdict: "Passed",
      href: writeUp(DIR.e009),
    },
    {
      id: "EXP-010",
      dir: DIR.e010,
      measure: "Adaptive wake scheduling",
      question: "Can astrological chart stability reliably schedule when an agent wakes up?",
      baseline: "Direct next-twilight query",
      caelus: m(DIR.e010, "arm3_all_cliff_catch_rate"),
      other: m(DIR.e010, "arm4_all_cliff_catch_rate"),
      verdict: "Rejected",
      href: writeUp(DIR.e010),
    },
    {
      id: "EXP-011",
      dir: DIR.e011,
      measure: "Synthetic orbit scheduling (F1)",
      question: "Can synthetic planetary orbits work as a scheduler for recurring deadlines?",
      baseline: "Sunset times and modulo math",
      caelus: m(DIR.e011, "arm1_synthetic_engine_event_f1"),
      other: m(DIR.e011, "arm3_direct_riseset_event_f1"),
      verdict: "Rejected",
      href: writeUp(DIR.e011),
    },
    {
      id: "EXP-012",
      dir: DIR.e012,
      measure: "Frozen LLM clock adapter",
      question: "Does a trained soft-token clock adapter beat plain text on a frozen language model?",
      baseline: "Plain-text sky summary",
      caelus: m(DIR.e012, "arm3_ood_solstice_travel_acc"),
      other: m(DIR.e012, "arm1b_ood_solstice_travel_acc"),
      verdict: "Rejected",
      href: "/lab/frozen-llm-adapter",
    },
    {
      id: "EXP-013",
      dir: DIR.e013,
      measure: "Structured tool abstention",
      question: "Do AI agents make fewer false claims when MCP tools explain why they cannot answer?",
      baseline: "Prompt-only abstention rules",
      caelus: m(DIR.e013, "macro_arm3_composite"),
      other: m(DIR.e013, "macro_arm2_composite"),
      verdict: "Passed",
      href: "/lab/typed-null",
    },
    {
      id: "EXP-014",
      dir: DIR.e014,
      measure: "Historical daylight Venus sightings",
      question: "Do historical astronomy records match the computed sky on their recorded dates?",
      baseline: "Same records on shifted dates",
      caelus: percent(DIR.e014, "tests", "t1", "rate"),
      other: percent(DIR.e014, "tests", "t1", "baselineRate"),
      verdict: "Partial",
      href: "/lab/guest-stars",
    },
    {
      id: "EXP-014",
      dir: DIR.e014,
      measure: "Historical named sky regions",
      question: "",
      baseline: "Same records on shifted dates",
      caelus: percent(DIR.e014, "tests", "t3", "rate"),
      other: percent(DIR.e014, "tests", "t3", "baselineRate"),
      verdict: "Partial",
      href: "/lab/guest-stars",
      extra: true,
    },
  ];
}
