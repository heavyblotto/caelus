# Wave 16A Sheet — B3 Composite Tier B Minor Aspects (`+264` cells -> `composite-aspect: 726/726`)

Read `pipeline/voice-sheet.md` and `pipeline/writer-instructions-b3.md` first.

## Doctrine of the Four Tier B Minor Aspects in a Midpoint Composite

A midpoint composite describes the **relationship itself** as a shared third figure — static geometry, never a moving transit. Keep each of the four Tier B minor aspects sharply distinct in register and never blur them into Ptolemaic squares or trines:

1. **Semisquare (`45°`, eighth harmonic / half-square):**
   - Sharp, close-quarters internal friction inside the bond — small structural snags, restless impatience, and recurring micro-tension whenever two shared instincts sit slightly out of alignment.
   - Tight orb (`~1°–2°`); rarely forces a dramatic rupture on its own, instead nudging the pair to tune practical habits before minor irritation accumulates.
2. **Quintile (`72°`, fifth harmonic, `360° / 5`):**
   - Inventive shared craft, playful originality, and willful creative synthesis between two people.
   - Unlike a composite trine's effortless coasting, a composite quintile wakes up when the pair builds, styles, solves, or improvises something concrete together — distinctive shared flair, clever inside methods, or original joint problem-solving.
3. **Sesquiquadrate (`135°`, eighth harmonic, `square + semisquare`):**
   - Off-angle, persistent agitation inside the bond — a slanted imbalance where two shared drives pull slightly out of true and resist autopilot.
   - Less blunt than a composite square, more lingering than a quick snag; invites candid habit adjustments and honest course-corrections so sideways irritation does not calcify.
4. **Biquintile (`144°`, fifth harmonic, `2 × 72°`):**
   - Deliberate shared mastery, refined synthesis, and structured originality in what two people produce or maintain together.
   - Where the quintile sparks invention and play, the biquintile leans toward honing, organizing, and sustaining a signature joint rhythm or specialized shared craft.

## Non-Negotiable B3 Composite & Rule 9 Standards

1. **Composite voice:** The subject is the bond itself ("this relationship", "the two of you", "what you build together", "the pairing"). Always include natural second-person pronouns (`you` / `your`, e.g. "the two of you", "your shared rhythm") because `lintPassage` enforces second-person presence!
2. **Strictly static (ZERO phase / ZERO motion):** A midpoint composite has no speed and does not move. NEVER write "applying", "separating", "building to a peak", "tightening", "passing", "wearing off", "this season", or "retrograde".
3. **ZERO assumed relationship type or demographics:** Never assume romance, marriage, cohabitation, exclusivity, age, or children; keep friendships, kin, creative pairs, and collaborators naturally in view (without spamming a repetitive 4-item list!). Zero gendered pronouns (`he`/`she`/`his`/`her`).
4. **ZERO compatibility verdicts:** Contact is not compatibility. Never declare the bond lasting, doomed, fated, incompatible, or advise staying or leaving.
5. **Descriptive present tense only (ZERO direct advice imperatives):** Never write "take time to", "try to", "make sure you", "give yourself", "avoid...", "remember to", "schedule a...". Describe tendencies and what tends to work.
6. **Chiron & North Node safety:** Zero clinical/therapy/trauma jargon ("trauma", "triggers", "triggered", "nervous system", "therapy", "therapist", "healing journey", "coping mechanism", "self-sabotage", "burnout", "boundary"/"boundaries" in therapy-speak, "attachment style", "codependent", "narcissist"); zero fatalism or karmic-debt claims. Note `true_node` rules mirror automatically to `mean_node` at compile time.
7. **Midpoint composite astronomical accuracy (inner-planet pairs):** Unlike a single natal chart, a midpoint composite averages two independent birth charts, so composite Sun–Mercury, Sun–Venus, and Mercury–Venus CAN naturally form ANY angle (`45°`, `72°`, `135°`, `144°`) — do NOT claim they are geocentric impossibilities!
8. **Length & Mechanical Gates:**
   - `composite-aspect` band: **200–500 words** (STRICT minimum **200**, target **260–330 words**).
   - ZERO em dashes (`—`), ZERO `BANNED_PHRASES`, Flesch-Kincaid grade `<= 12` (target 7–10).
   - Copy `id`, `family`, `when`, `atomIds` **100% verbatim** from your brief JSON.

## Anti-Formula & Anti-Echo (CRITICAL across 12 parallel writers + 462 existing `composite-aspect` essays!)

- `lintCorpus` runs `lintFormulaClusters`, `lintNearDuplicateSentences`, `lintSkeletons`, `lintSharedSentences`, `lintDuplication`, AND `lintCrossFamilyEchoes` across ALL `726` `composite-aspect` essays and the entire `7,039`-essay corpus!
- **DO NOT** reuse stock harmonic cliches ("pebble in the shoe", "five-fold creative spark", "eighth-harmonic friction", "fifth-harmonic gift", "forty-five-degree tension", "slanted agitation") across entries!
- **DO NOT** open more than 2 entries with the same grammatical frame ("Composite X...", "A semisquare between...", "When the two of you...", "In this bond...").
- **DO NOT** close more than 2 entries with the same parting cadence ("Over time...", "Step by step...", "When both of you...").
- Run BOTH `node pipeline/check-slice.mjs <brief> <slice>` AND `node pipeline/check-family.mjs <slice>` before reporting done!
