# Wave 14 Sheet — B1 Tier B Minor Aspects (`+264` cells -> `aspect: 976/976`)

Read `pipeline/voice-sheet.md` and `pipeline/writer-instructions.md` first.

## Doctrine of the Four Tier B Minor Aspects

These are static **natal** aspects (NOT transits — never write "applying", "separating", "passing", "wearing off", or "this season"). Keep each of the four aspects sharply distinct in register and never blur them into Ptolemaic squares or trines:

1. **Semisquare (`45°`, eighth harmonic / half-square):**
   - Sharp, close-quarters internal friction — a pebble in the shoe rather than a head-on wall.
   - Produces restless urgency, minor structural snags, and persistent small irritations that nudge you to fix what feels slightly off before pressure builds.
   - Tight orb (`~1°–2°`); lived as crisp, recurring micro-tension that rewards prompt practical tuning.
2. **Quintile (`72°`, fifth harmonic, `360° / 5`):**
   - Inventive craft, playful originality, and willful creative synthesis.
   - Unlike a trine's easy coasting, a quintile carries an active urge to *make*, style, arrange, or solve something in a signature way.
   - Talent wakes up when given a concrete problem, tool, medium, or room to experiment; can show up as quirky fascination, clever workarounds, or unmistakable personal flair.
3. **Sesquiquadrate (`135°`, eighth harmonic, `square + semisquare` / `3 × 45°`):**
   - Off-angle, persistent agitation — a slanted, chronic imbalance where two instincts pull slightly out of true and refuse to settle on autopilot.
   - Less blunt than a square, more lingering than a passing snag; asks for deliberate habit adjustments and honest course-corrections so sideways irritation does not accumulate.
4. **Biquintile (`144°`, fifth harmonic, `2 × 72°`):**
   - Deliberate creative mastery, refined synthesis, and structured originality.
   - Where the quintile sparks invention and play, the biquintile leans toward honing, organizing, and expressing a specialized gift or distinctive perspective in the world — weaving two different faculties into a repeatable craft.

## Astronomical & Selector Fidelity (CRITICAL — Rule 9)

1. **Natal static voice:** Every entry is a lifelong natal configuration. Never describe motion, transit phases, or temporary windows.
2. **Selector fidelity:** Know ONLY the two bodies and the aspect — NEVER claim a sign, house, gender, era, age, or guaranteed life event (no assumed marriage, kids, job title, or diagnosis).
3. **Geocentric elongation honesty (Inner-Planet Pairs):**
   - `sun:semisquare:venus` (`45°`): **Occurs naturally** in real geocentric Earth charts (Venus reaches ~45°–48° max elongation from the Sun).
   - `mercury:semisquare:venus` (`45°`) and `mercury:quintile:venus` (`72°`): **Occur naturally** in real geocentric Earth charts (Mercury–Venus max separation reaches ~76°).
   - **The 9 non-geocentric inner pairs:**
     - `sun:{semisquare,quintile,sesquiquadrate,biquintile}:mercury` (Sun–Mercury max geocentric elongation ~28°)
     - `sun:{quintile,sesquiquadrate,biquintile}:venus` (Sun–Venus max geocentric elongation ~48°)
     - `mercury:{sesquiquadrate,biquintile}:venus` (Mercury–Venus max geocentric elongation ~76°)
     - **NEVER claim these 9 angles occur in a standard Earth geocentric sky!** Acknowledge briefly and honestly in plain English (one crisp clause, e.g., that from Earth's orbit this angle appears in heliocentric, harmonic, midpoint, or non-geocentric chart work rather than a standard geocentric sky) and deliver the full symbolic delineation of the pair cleanly.
4. **Chiron & North Node:** Keep Chiron grounded in core symbolism (old sore spots, hard-won craft, mentoring others) without therapy/trauma buzzwords; keep North Node grounded in growth direction, appetite, and unfamiliar stretch without fatalistic karma claims. Note that `true_node` rules mirror automatically to `mean_node` at compile time.
5. **Outer-to-outer generational pairs (`uranus`/`neptune`/`pluto` with each other):** Acknowledge lightly when helpful that a slow outer-planet minor aspect is shared by a cohort born across the same stretch of years and turns personal when the rest of the chart links into it — without repeating a stock cohort-disclaimer formula!

## Non-Negotiable Gates

1. **Length band (`aspect`):** **300–700 words** (STRICT minimum **300 words**! Target **320–375 words**).
2. **Second person, present tense, descriptive (ZERO direct advice imperatives!):** Never write "take time to", "try to", "make sure you", "give yourself", "avoid...", "remember to", "let yourself". Describe tendencies and what tends to work.
3. **Safety:** Zero fatalism, zero doom, zero karmic debt claims, zero clinical/therapy/trauma jargon ("trauma", "triggers", "triggered", "nervous system", "therapy", "therapist", "healing journey", "coping mechanism", "self-sabotage", "burnout", "boundary"/"boundaries" in therapy-speak), zero medical/financial/legal directives.
4. **Hard Mechanical Gates:** ZERO em dashes (`—`), ZERO `BANNED_PHRASES`, Flesch-Kincaid grade `<= 12` (target 7–10). Copy `id`, `family`, `when`, `atomIds` **100% verbatim** from your brief JSON.
5. **Anti-Formula & Anti-Echo (CRITICAL across 12 parallel writers + 712 existing `aspect` essays + `natal` cross-family scope!):**
   - `lintCorpus` runs `lintFormulaClusters`, `lintNearDuplicateSentences`, `lintSkeletons`, `lintSharedSentences`, `lintDuplication`, AND `lintCrossFamilyEchoes` across ALL `976` `aspect` essays and all natal families!
   - **DO NOT** open or close entries with a repeated template ("A semisquare between X and Y...", "Over time...", "When X and Y work together...").
   - **DO NOT** recycle stock harmonic definitions ("five-fold creative spark", "pebble in your shoe", "forty-five-degree friction", "eighth-harmonic pressure", "fifth-harmonic gift") across entries! Vary how you name and depict the angle in every essay.
   - Run BOTH `check-slice.mjs` AND `check-family.mjs` before reporting done!
