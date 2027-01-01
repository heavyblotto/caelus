# Corpus rebuild: handoff brief

Status: ready to start. No essay has been changed. Bulk writing follows a
pilot the owner has seen.

## Decisions from the project owner

1. **Full coverage.** Every combination gets content. The corpus serves an AI
   system as well as people, so an omitted cell is an architecture fault. A
   cell with little to say still says that little.
2. **Treat all existing content as invalid** until it is checked against real
   sources. This includes the original essays.
3. **Keep the voice of the first batch** (the 4,054 essays added in commit
   `1b5cb19`). It is the model for tone, not for astrological content.
4. **Write against real sources, by plan.** No ad hoc writing from a model's
   memory. Learn from sources; never copy their text.
5. **The research is the AI's job.** Do not ask the owner to supply, list or
   scan books. Use the web and the public-domain collection in the repo.
6. **Gaps are the opportunity.** Where no source covers a combination, derive
   its meaning with AI, statistics and data. A gap is never a reason to stop,
   omit a cell, or hand work back to the owner.
7. **The goal is writing astrology.** Research and derivation serve that.

## What the review found

- All 8,191 essays were written by AI writers told to silently "recall" the
  canon (`pipeline/writer-instructions.md`). Essays cite no sources.
- The 4,137 essays added 2026-12-29 (commits `d1b74b7`, `905ae00`, `18ccff2`,
  `e12e16a`) are much weaker: clipped filler, stock adjectives (clear, sharp,
  fresh, craft), life-area checklists, and muddled sentences. In a random
  sample of 100 sentences, about 15 were muddled, against about 4 of 50 in
  the original batch. These are one reader's judgments.
- Good voice examples: `natal:aspect:sun:square:saturn`,
  `synastry:saturn:square:sun`, and the degree symbols, lots, and stars.
- Habits of the first batch to drop: "not X but Y" and its variants (about
  41% of essays), and closing aphorisms.
- Likely causes (inference): one-paragraph doctrine for each minor aspect,
  a fixed minimum length, large banned-wording lists, and lints that reward
  different wording without testing meaning.
- Nine natal minor-aspect cells cannot occur in a geocentric chart, and some
  solar-arc and progression cells exceed a human lifespan. See
  `pipeline/wave-14-tier-b-minors.md` and `pipeline/wave-13-solar-arcs.md`.
- The semantic-echo report covers only 3,656 essays.

## Proposed approach (not yet approved)

1. **Coverage map.** Compare the grid in `src/grid.ts` with every fact the
   engine can emit. The grid's 100% is measured against itself, so look for
   facts that have no cell. Mark impossible cells as such.
2. **Source survey.** For each family and technique, list which works treat
   it, how directly, and where they disagree. Start with
   `packages/caelus-delineations-pd`, then the web.
3. **Derivation method for the gaps.** Build sourced meanings for the parts
   (bodies, angles, signs, houses, techniques) and explicit rules for
   combining them, so the same inputs always give the same meaning. Use
   language data from astrological writing to find which themes attach to
   each part and which separate one combination from its neighbors. Test the
   method by deriving well-documented combinations without looking at their
   sources, then comparing. These statistics describe what astrologers say;
   they are not evidence that an effect is real.
4. **Evidence record per cell, before prose.** Suggested fields: core
   meaning, sources with page references, disagreements, what separates this
   cell from its neighbors, and a basis label: `direct` (a source treats this
   exact combination), `derived` (combined from sourced parts), or `thin`.
   The AI system can read this record directly.
5. **Prose from the record.** Length follows the material. Every sentence
   must survive restatement in plain words.
6. **Pilot first.** About 20 cells from well-documented to thin, reviewed by
   the owner before any scaling.

## Open questions

- Which traditions carry most weight when they disagree? Propose an answer
  from the research.
- Does the AI system read the record, the prose, or both?

## Where to start

Do steps 1 to 3, then write the pilot and show it to the owner. Make routine
decisions without asking.
