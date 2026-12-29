# Wave 8 Sheet — Tier A Minor Aspects (`semisextile` 30° & `quincunx` 150°) in B2 Transits & B3 Composite

Read `pipeline/voice-sheet.md` plus `pipeline/writer-instructions-b2.md` (for B2) or `pipeline/writer-instructions-b3.md` (for B3) first.

## Doctrine of the Two Tier A Minors

- **Semisextile (30°, adjacent signs):** Two bodies sit one sign apart with no shared element or modality. It is subtle, low-volume, neighborly friction: small gears that do not mesh automatically, minor timing offsets, modest adjustments, quiet reminders at the margin of a routine. It rarely causes dramatic crises; it works through small trade-offs, brief translation beats, and incremental tuning.
- **Quincunx / Inconjunct (150°, five signs apart):** Two bodies sit in unrelated signs with no shared element, modality, or polarity, placing each in the other's blind spot. It is awkward, persistent, asymmetrical adjustment: two real priorities that cannot easily occupy the same hour or obey the same rulebook. Neither side beats the other cleanly; the work is creative course-correction, pragmatic compromise, and letting both agendas have turns instead of forcing a neat merger.

## Anti-Formula & Anti-Echo Rules (CRITICAL for Parallel Writers)

`lintCorpus` gates hard on `near-duplicate-sentence`, `formula-cluster`, `skeleton`, `shared-sentence`, and `cross-family-echo`. Because multiple writers work in parallel on minor aspects, **avoid recycled stock templates**:

1. **Vary how you explain the 30° / 150° geometry.** Do NOT repeat the same stock line across entries ("sits five signs apart with no shared element", "places X in Y's blind spot", "share no common element or modality", "two unrelated signs", "neither side can see the other"). Some entries can state the lived phenomenon first and touch the angle lightly; others can frame it through rhythm, timing, scale, or contrast.
2. **Vary your openings and closings across every entry in your slice.** Never start more than 2 entries with the same grammatical frame ("Transiting X...", "Composite X...", "When...", "With..."). Never close more than 2 entries with the same parting cadence ("Over time...", "In the end...", "Step by step...").
3. **B2 `transit-aspect` (300–700 words, target 330–430 words):**
   - Second person, present tense, descriptive (NO direct advice imperatives like "take a breath", "schedule a break", "make sure you...", "try to..."; describe tendencies: "you tend to notice", "small adjustments work better when...").
   - **Arc rule (Voice-sheet Rule 9):** Address applying (buildup/anticipation), exact (peak), and separating (settling) organically in varied language — never with a canned "as it applies... at the exact pass... as it separates..." formula.
   - **Retrograde re-hits:** For EVERY transiting body EXCEPT `sun` and `moon` (neither Sun nor Moon retrogrades!), address the possibility of retrograde repeat passes (up to three passes, revisit/second look/final adjustment). For `sun` and `moon`, state their clean, quick, non-retrograding pass (Sun: annual, brief days; Moon: monthly, brief hours — never mention retrograde re-hits for Sun or Moon!).
   - **Tempo fidelity:** Moon (hours, monthly), Sun/Mercury/Venus (days to a few weeks, yearly), Mars (a couple of weeks, roughly every two years), Jupiter (weeks to months, ~12-year cycle), Saturn (months, ~29-year cycle), Uranus/Neptune/Pluto/Chiron (months to a year or more, rare or once-in-a-lifetime passes). Never claim exact calendar dates, age, sign, or house.
   - **Distinct minor register:** Keep semisextile transits subtle, low-key, nudging; keep quincunx transits awkward, off-angle, requiring recalibration rather than head-on confrontation (do NOT write them like squares or oppositions!).
4. **B3 `composite-aspect` (200–500 words, target 260–360 words):**
   - **Composite voice:** The subject is the bond itself ("this relationship", "the two of you", "what you build together", "the pairing"). Still include "you" / "your" naturally ("the two of you", "your shared rhythm") because `lintPassage` enforces second-person presence!
   - **NO phase / NO motion:** A midpoint composite is static. Never write "applying", "separating", "building to a peak", "tightening", "passing", or "wearing off".
   - **NO assumed relationship type:** Never assume romance, marriage, cohabitation, exclusivity, or children; keep friendships, kin, creative pairs, and colleagues in view. Never use gendered pronouns.
   - **NO compatibility verdicts:** Contact is not compatibility; never claim a bond is doomed, incompatible, destined, or advise staying/leaving.
   - **NO direct advice imperatives:** Stay descriptive present tense.
5. **Hard Mechanical Gates (Checked by `check-slice.mjs` and `check-family.mjs`):**
   - ZERO em dashes (`—` or `&mdash;`) anywhere. Use commas, parentheses, or periods.
   - ZERO `BANNED_PHRASES` from `src/lint.ts`.
   - Flesch-Kincaid grade `<= 12` (plain speech, target grade 7–10).
   - Keep `id`, `family`, `when`, `atomIds` **100% verbatim** from the brief JSON.
