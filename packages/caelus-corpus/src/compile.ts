/**
 * Compile corpus passages into Caelus {@link InterpretationSource}s, reusing
 * the pd package's selector compiler verbatim (the validation floor the
 * proposal's content strategy leans on).
 */
import { selectorFromSpec } from "./selectors.js";
import type { InterpretationSource, Rule } from "caelus";
import type { Passage, PassageSet } from "./types.js";

export function ruleFromPassage(p: Passage): Rule {
  return {
    id: p.id,
    when: selectorFromSpec(p.when),
    text: p.text,
    weight: p.weight,
    tags: ["caelus", `family:${p.family}`, ...(p.tags ?? [])],
  };
}

/** Node cells are written once against `true_node` (mirrored to `mean_node`),
 *  and Black Moon Lilith placements once against `mean_lilith` (mirrored to
 *  `true_lilith`), so either setting fires the same text. */
function mirrorNodeRules(passages: Passage[]): Passage[] {
  const out: Passage[] = [];
  for (const p of passages) {
    out.push(p);
    const w = p.when;
    let mirrored: Passage["when"] | null = null;
    let fromTok = "true_node";
    let toTok = "mean_node";
    if (w.kind === "composite" && w.body === "true_node") {
      mirrored = { ...w, body: "mean_node" };
    } else if (w.kind === "placement" && w.body === "true_node") {
      mirrored = { ...w, body: "mean_node" };
    } else if (w.kind === "placement" && w.body === "mean_lilith") {
      mirrored = { ...w, body: "true_lilith" };
      fromTok = "mean_lilith";
      toTok = "true_lilith";
    } else if (w.kind === "aspect" && (w.a === "true_node" || w.b === "true_node")) {
      mirrored = {
        ...w,
        a: w.a === "true_node" ? "mean_node" : w.a,
        b: w.b === "true_node" ? "mean_node" : w.b,
      };
    } else if (w.kind === "aspect" && (w.a === "mean_lilith" || w.b === "mean_lilith")) {
      mirrored = {
        ...w,
        a: w.a === "mean_lilith" ? "true_lilith" : w.a,
        b: w.b === "mean_lilith" ? "true_lilith" : w.b,
      };
      fromTok = "mean_lilith";
      toTok = "true_lilith";
    } else if (w.kind === "transit" && (w.transit === "true_node" || w.natal === "true_node")) {
      mirrored = {
        ...w,
        transit: w.transit === "true_node" ? "mean_node" : w.transit,
        natal: w.natal === "true_node" ? "mean_node" : w.natal,
      };
    } else if (w.kind === "transitHouse" && w.body === "true_node") {
      mirrored = { ...w, body: "mean_node" };
    } else if (w.kind === "return" && w.body === "true_node") {
      mirrored = { ...w, body: "mean_node" };
    } else if (w.kind === "compositeAspect" && (w.a === "true_node" || w.b === "true_node")) {
      mirrored = {
        ...w,
        a: w.a === "true_node" ? "mean_node" : w.a,
        b: w.b === "true_node" ? "mean_node" : w.b,
      };
    } else if (w.kind === "synastry" && w.mode === "overlay" && w.body === "true_node") {
      mirrored = { ...w, body: "mean_node" };
    } else if (w.kind === "synastry" && w.mode === "aspect" && (w.a === "true_node" || w.b === "true_node")) {
      mirrored = {
        ...w,
        a: w.a === "true_node" ? "mean_node" : w.a,
        b: w.b === "true_node" ? "mean_node" : w.b,
      };
    }
    if (mirrored) {
      out.push({
        ...p,
        id: p.id.replaceAll(fromTok, toTok),
        when: mirrored,
        atomIds: p.atomIds.map((a) => a.replaceAll(fromTok, toTok)),
      });
    }
  }
  return out;
}

export function compileCorpusSource(set: PassageSet): InterpretationSource {
  return {
    id: set.id,
    version: set.version,
    rules: mirrorNodeRules(set.passages).map(ruleFromPassage),
  };
}
