# Wave 16C Sheet — B3 Synastry Tier B Minor Aspects (`+576` cells -> `synastry-aspect: 1,584/1,584`, Corpus Total `8,191`)

Read `pipeline/voice-sheet.md` and `pipeline/writer-instructions-b3.md` first.

## Doctrine of the Four Tier B Minor Aspects in Synastry

Every entry is an **ordered, static inter-chart contact** between **YOUR** body A and **THEIR** body B (tight minor orb `~1°–2°`). Keep each of the four aspects sharply distinct in register and NEVER blur them into blunt Ptolemaic squares/oppositions or effortless trines:

1. **Semisquare (`45°`, eighth harmonic / half-square):**
   - Close-quarters, crisp interpersonal friction — minor timing snags, brisk impatience, or sharp small rubs where your habit A and their habit B catch slightly out of alignment.
   - Nudges prompt practical adjustments rather than forcing a head-on clash.
2. **Quintile (`72°`, fifth harmonic):**
   - Inventive interplay, playful originality, and willful creative spark between your A and their B.
   - Unlike a trine's passive ease, a synastry quintile wakes up when the two of you tinker, improvise, style, or solve concrete problems together — each person bringing a distinct angle that unlocks original results.
3. **Sesquiquadrate (`135°`, eighth harmonic):**
   - Persistent, off-angle agitation between your A and their B — a slanted imbalance where what you bring and what they bring resist autopilot and pull slightly out of true until both people make honest adjustments.
   - More lingering than a semisquare snag, less blunt than a full square.
4. **Biquintile (`144°`, fifth harmonic):**
   - Deliberate creative mastery, refined synthesis, and structured originality between your A and their B.
   - Where the quintile sparks invention and play, the biquintile leans toward polishing, organizing, and building a specialized shared craft or distinct rhythm that rewards steady engagement.

## Non-Negotiable B3 Synastry & Rule 9 Standards

1. **Strict Directional Asymmetry (CRITICAL — Ordered Pairs!):**
   - Every entry is **YOUR body A** to **THEIR body B**. Write from the reader's chair: what **their body B** stimulates, nudges, or challenges in **your body A**, and what **your body A** sends back toward **their body B**.
   - An essay that could be pasted unchanged into the reverse cell (`your B` to `their A`) **FAILS review**!
   - For **same-body pairs** (`your Sun` to `their Sun`, `your Moon` to `their Moon`, etc.), describe two people running the *same* faculty at a `45°`, `72°`, `135°`, or `144°` offset to each other.
2. **Strictly Static Geometry (ZERO Phase / ZERO Motion / ZERO Duration Forecasts):**
   - Synastry compares two fixed natal charts. NEVER write "applying", "separating", "building to a peak", "passing", "wearing off", "this season", "retrograde pass", or forecast longevity ("lasting grace", "over months and years", "staying power").
3. **Astronomical Accuracy Across Two Charts:**
   - **Inner-planet pairs:** Two independent birth charts CAN naturally form `45°`, `72°`, `135°`, or `144°` between `your Sun` and `their Mercury`/`Venus`, or `your Mercury` and `their Venus` — NEVER claim they are geocentric impossibilities!
   - **Slow outer-planet same-body pairs (`your Uranus/Neptune/Pluto` to `their Uranus/Neptune/Pluto`):** Because Uranus (~84y), Neptune (~165y), and Pluto (~248y) move slowly, two people whose same outer planet sits `45°`, `72°`, `135°`, or `144°` apart are separated by decades in age (different generational eras, NOT peers of the same age — e.g. mentor/mentee, parent/child, cross-generational colleagues or friends; do NOT assume a single role like parent/child, just acknowledge the cross-era perspective honestly when helpful and never call them same-age peers!).
4. **ZERO Assumed Relationship Type, Demographics, Cohabitation, or Workplace:**
   - Address the reader as `you` and the other person as `they`/`them` (**ZERO gendered pronouns**: no `he`/`she`/`his`/`her`).
   - NEVER assume romance, marriage, living together ("home base", "domestic", "breakfast", "vows"), children, bosses, or coworkers. Keep friendships, kin, creative pairs, and collaborators naturally in view via concrete everyday interactions — **AND DO NOT spam a repetitive 3–4 item relationship-type list ("in friendships, kin ties, creative pairs, or working teams") across entries!**
5. **ZERO Compatibility Verdicts & ZERO Direct Advice Imperatives:**
   - Contact is not compatibility. Never declare the bond good/bad, lasting/doomed, fated/karmic, or advise staying/leaving.
   - Descriptive present tense ONLY — ZERO imperatives ("give this...", "pair that...", "put...", "keep...", "take time to...", "try to...", "make sure...", "avoid...", "remember to...", "let...", "notice how...", "watch how...", "think of it as...").
6. **Safety & Clean Mechanics:**
   - ZERO em dashes (`—`), ZERO `BANNED_PHRASES`, ZERO clinical/therapy/trauma jargon ("trauma", "triggers", "triggered", "nervous system", "therapy", "therapist", "healing journey", "coping mechanism", "self-sabotage", "burnout", "burning out", "boundary"/"boundaries" in therapy-speak, "attachment style", "codependent", "narcissist", "diagnostic"), ZERO fatalism or karmic-debt claims.
   - Note: `true_node` rules mirror automatically to `mean_node` at compile time.

## Length, Mechanical Gates & Anti-Formula Rules (STRICT!)

- **Length band (`synastry-aspect`):** **250–650 words** (STRICT minimum **250 words**, target **290–350 words**).
- **Flesch-Kincaid grade:** `<= 12` (target 7–10).
- **Verbatim metadata:** Copy `id`, `family`, `when`, `atomIds` **100% verbatim** from your brief JSON.
- **Anti-Formula (enforced by BOTH automated lints AND independent adversarial reviewers):**
  - Mix 3-paragraph and 4-paragraph architectures across your 24 entries (never lock all 24 into one rigid template).
  - Max `2` entries sharing any opening frame AND max `2` entries sharing any closing frame (do NOT spam `"When ..."`, `"Once ..."`, or gerund/participial closers!).
  - Limit explicit degree/harmonic numbers (`45°`, `72°`, `135°`, `144°`, `eighth-harmonic`, `fifth-harmonic`) to `<= 4` entries per slice!
  - Never recycle stock metaphors ("pebble in the shoe", "five-fold spark", "slanted agitation") or repeated `"This is not a..."` / `"Rather than effortless..."` antithesis disclaimers across entries!
  - Run BOTH `node pipeline/check-slice.mjs <brief> <slice>` AND `node pipeline/check-family.mjs <slice>` before reporting done!
