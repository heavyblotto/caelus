# EXP-014: Guest Stars Annals Checked Against the Caelus Sky

Input: the dated sky records of [Guest Stars](https://guillochon.github.io/guest-stars/),
an annal of comets, guest stars, novae, supernovae, meteor storms, daylight
Venus and other portents from 687 BCE to 1900, compiled from Chinese, Korean,
Japanese, Vietnamese, Islamic, Byzantine, European and other sources. Each
record there is dated, graded and cited. Caelus uses those records as input,
places each observer at the recording court, and asks whether the record
could have happened. The per-record skies are drawn on the site at
[/lab/guest-stars](https://www.ephemengine.com/lab/guest-stars).

Credit: Guest Stars is by [@spallingerrer](https://x.com/spallingerrer) on X
([announcement](https://x.com/spallingerrer/status/2134869977606066377)). The records, titles, dates, sky regions, grades
and citations in `records.json` are theirs. The snapshot keeps only those fields; each
record's full text and reasoning stay on the Guest Stars page.

## Tests and null baselines

| Test | Records | Caelus question | Null baseline |
|---|---|---|---|
| T1 Venus seen by day | 159 | Does `visibility()` put Venus above the daylight limit at some half hour of daylight on the recorded day(s) from the recording court? | Same records moved 200 to 1,460 days (2 seeded draws each) |
| T2 Meteor storms | 69 | Is the Sun's J2000 ecliptic longitude on the pre-dawn morning within 5 deg of one of 9 annual shower peaks (IMO list)? | Every other day-dated, located record (n = 1,113): same calendars and weather seasons |
| T3 Named sky region | 450 | Was the record's named region at least 10 deg up with the Sun below -6 deg on the recorded date(s)? | Same records moved 45 to 320 days (2 seeded draws each) |

Success bar (pre-registered in `manifest.json`): each test beats its null by at
least 15 percentage points at pooled two-proportion z >= 3.

## Result: INCONCLUSIVE (2 of 3)

| Test | Records | Null | z | Bar |
|---|---|---|---|---|
| T1 Venus by day | 85.5% | 44.0% | 8.65 | cleared |
| T2 Meteor storms | 42.0% | 21.4% | 3.98 | cleared |
| T3 Named region | 90.2% | 92.1% | -1.17 | not cleared (null ties) |

- **T1.** The recorded days for daylight Venus are the days when Caelus says
  Venus could be seen in daylight, about twice as often as random days. Most
  misses are within 0.5 mag of the limit (for example 163 Dec 27 at -0.04,
  1123 Jul 21 at -0.01), about the precision of a sky-brightness model; three
  have Venus under 10 deg from the Sun, which no model rescues.
- **T2.** Storm dates cluster on known showers in the J2000 frame across 2,500
  years: 687 BCE Mar 23 (Chunqiu) falls 0.5 deg from the modern Lyrid peak;
  830 to 1862 Perseid nights sit within 1.5 deg. Matches: Perseids 10, Lyrids
  5, eta Aquariids 5, Leonids 4, Orionids 2, Geminids, Draconids, Ursids 1
  each. The October storms of 902 to 967 land about 12 deg before the modern
  Leonid peak: that is the regression of the Leonid node over a millennium,
  which a fixed modern table counts as a miss, so 42% understates the match.
- **T3.** No power: the named regions (mostly northern Chinese asterisms) stand
  above 10 deg in a dark sky on almost any date, so moved dates score as well
  as recorded ones. Of the 44 misses, most are comets within 20 deg of the Sun,
  seen low in twilight or by their tails. They are leads for misdated or
  misplaced records, not failures of the annal.

## Assumptions

- Calendar: Julian before 15 October 1582, Gregorian after. Guest Stars writes
  687 BCE as -687 (no year zero); the experiment converts to astronomical years.
- Observers: one representative court or city per culture and era (China:
  Qufu, Chang'an, Luoyang, Kaifeng, Hangzhou, Nanjing, Beijing; Korea:
  Gyeongju, Kaesong, Hanseong; Japan: Nara, Kyoto, Tokyo; plus Baghdad,
  Constantinople, Rome, Paris, London and others). Cultures with no single
  site (Europe at large, the Americas) are not located.
- Region coordinates are Guest Stars' J2000 RA/Dec, precessed to date with
  `precessEcliptic`.
- Computed (unrecorded) events and records dated only to a year or a season
  are not tested.

## Files

- `import.mjs`: one-off snapshot of the Guest Stars page into `records.json`
  (network; not part of the run).
- `records.json`: 3,745 records, the experiment input.
- `experiment.mjs`: the three tests, nulls and per-record sky scenes; offline,
  seeded, imports `packages/caelus/dist`.
- `results.json`: receipt; `rows` holds one line per dated, located record with
  its check, verdict and sky-view scene.

## How to run

```bash
npm run build -w caelus
node lab/scripts/lab.mjs run EXP-014-guest-stars-annals
node scripts/build-guest-stars-demo.mjs   # apps/web/public/demos/guest-stars.json
```
