# Wave 16B Sheet — B2 Transit Tier B Minor Aspects (`+576` cells -> `transit-aspect: 1,584/1,584`)

Read `pipeline/voice-sheet.md` and `pipeline/writer-instructions-b2.md` first.

## Doctrine of the Four Tier B Minor Aspects in Transits

Every entry is a **live moving transit** from a transiting body to a natal target (tight minor orb `~1°–2°`). Keep each of the four aspects sharply distinct in register and NEVER collapse them into blunt Ptolemaic squares/oppositions or effortless trines:

1. **Semisquare (`45°`, eighth harmonic / half-square):**
   - Brief, crisp friction — a sharp micro-snag, restless impatience, or small structural rub that catches your attention before a larger issue forms.
   - Nudges prompt practical adjustments rather than forcing a head-on showdown.
2. **Quintile (`72°`, fifth harmonic):**
   - Playful creative spark, inventive workaround, and original synthesis during the transit window.
   - Unlike a trine's easy coasting, a quintile transit wakes up when you engage a real puzzle, craft, style choice, or inventive fix.
3. **Sesquiquadrate (`135°`, eighth harmonic):**
   - Persistent, off-angle agitation — a slanted restlessness where two priorities pull slightly out of true and resist autopilot until you make deliberate course-corrections.
   - More lingering than a semisquare snag, less blunt than a full square.
4. **Biquintile (`144°`, fifth harmonic):**
   - Deliberate creative refinement, structured originality, and honed craftsmanship during the transit window.
   - Where the quintile sparks invention and experimentation, the biquintile leans toward polishing, organizing, and turning a distinctive knack into coherent output.

## Astronomical & Selector Fidelity (CRITICAL — Rule 9)

1. **Transit arc (applying / exact / separating):** Every entry MUST weave the full temporal arc organically — building/approaching (applying), peak/exact pass, and easing/settling (separating) — using fresh, varied prose (NEVER a canned "As it applies... at exactitude... as it separates..." template!).
2. **Exact tempo per transiting body (NEVER fudge durations! Note: every non-0°/180° aspect — 45°, 72°, 135°, 144° — occurs TWICE per full orbital cycle: once waxing and once waning!):**
   - **Moon:** A few hours, occurring **twice each lunar month (~27.3 days)** (once waxing, once waning; each individual pass is a single clean direct sweep). **NEVER retrogrades — ZERO retrograde or repeat-pass mentions!**
   - **Sun:** A few days, occurring **twice a year** (once waxing, once waning; each individual pass is a single clean direct sweep). **NEVER retrogrades — ZERO retrograde or repeat-pass mentions!**
   - **Mercury:** A few days on a direct pass, or several weeks across three passes if Mercury stations retrograde near that degree.
   - **Venus:** Several days on a direct pass, or weeks to a couple of months across three passes during a Venus retrograde loop (~every 18–19 months).
   - **Mars:** Roughly a week or two on a direct pass (~every two years), or several months across three passes if Mars retrogrades across the degree.
   - **Jupiter:** Weeks to a couple of months (~12-year cycle), often revisiting in three passes during its annual retrograde loop.
   - **Saturn:** Months (~29.5-year cycle), frequently making three passes across a year via retrograde motion.
   - **Uranus:** Months to over a year (~84-year cycle), revisiting across multiple retrograde passes (rare/once-or-twice-in-a-lifetime contacts).
   - **Neptune:** Months to roughly two years (~165-year cycle), unfolding in slow retrograde revisits (rare/once-in-a-lifetime contacts).
   - **Pluto:** Months to a couple of years (~248-year cycle), revisiting in slow retrograde passes (rare/once-in-a-lifetime contacts).
   - **Chiron:** Weeks to months (~50-year elliptical cycle, faster in Libra/Virgo and slower in Aries/Pisces), frequently returning across retrograde passes.
   - **True Node (`true_node`, mirrored to `mean_node`):** Moves predominantly retrograde (~18.6-year cycle) with brief direct wobbles (True Node oscillates!), spending weeks around a tight minor orb and often brushing the exact degree more than once as it oscillates back and forth. Never describe the node as "moving smoothly forward like a planet"!
3. **Retrograde rule (STRICT):**
   - **Sun & Moon:** NEVER mention retrograde or repeat passes! State their clean single sweep clearly.
   - **All 10 other bodies (`mercury` through `true_node`):** Naturally acknowledge the possibility of retrograde repeat passes / multi-pass revisits (or for `true_node`, its predominantly backward oscillating revisits) in varied language — without pasting the same stock retrograde sentence across entries!
4. **Selector fidelity:** Know ONLY the transiting body, the natal target, and the minor aspect. NEVER assume a sign, house, age, gender, marital status, career, or guaranteed event.
5. **Descriptive present tense only (ZERO direct advice imperatives!):**
   - NEVER write "give this...", "pair that...", "put...", "keep...", "take time to...", "try to...", "make sure you...", "avoid...", "remember to...", "let...", "notice how...", "watch how...".
   - Describe tendencies and what tends to work ("small adjustments tend to...", "putting that restlessness into a concrete task often...").
6. **Safety:** ZERO clinical/therapy/trauma jargon ("trauma", "triggers", "triggered", "nervous system", "therapy", "therapist", "healing journey", "coping mechanism", "self-sabotage", "burnout", "boundary"/"boundaries" in therapy-speak, "attachment style", "codependent", "narcissist"), ZERO fatalism/doom/karmic-debt claims, ZERO em dashes (`—`), ZERO `BANNED_PHRASES`.

## Length, Mechanical Gates & Anti-Formula Rules (CRITICAL!)

- **Length band (`transit-aspect`):** **300–700 words** (STRICT minimum **300 words**! Target **320–380 words**).
- **Flesch-Kincaid grade:** `<= 12` (target 7–10).
- **Verbatim metadata:** Copy `id`, `family`, `when`, `atomIds` **100% verbatim** from your brief JSON.
- **Anti-Formula (enforced by BOTH automated lints AND independent adversarial reviewers):**
  - Keep `<= 2` entries per slice sharing any opening frame ("Transiting X...", "When...", "A semisquare...") AND `<= 2` entries sharing any closing frame ("When...", "Once...", "By the time...", "Over time...").
  - Do NOT repeat degree-number boilerplate (`"45 degrees"`, `"72 degrees"`, `"135 degrees"`, `"144 degrees"`, `"eighth-harmonic"`, `"fifth-harmonic"`) in more than `3–4` entries per slice!
  - Do NOT repeat stock metaphors ("pebble in the shoe", "five-fold spark", "slanted agitation") across entries!
  - Run BOTH `node pipeline/check-slice.mjs <brief> <slice>` AND `node pipeline/check-family.mjs <slice>` before reporting done!
