# ephemengine.com design notes

Rules for the site's visual design and layout. The direction is **Tables and
curves**. Caelus adds up periodic terms and prints the answer, so the site
takes its look from the people who did that work before computers: the printers
of mathematical tables, and the builders of machines that drew a sum of waves
as one line. The voice is factual and evidence-forward
(`docs/editorial-voice.md`).

The default surface is the paper: **the page is the ground, and a white sheet is
for something you use.** The plan behind these rules is
`design/site-plan-2026-12-27.md`; the original boards are in
`design/tables-and-curves/`.

## Principles

1. **Show the answer first, then how to change it, then how it was made.** That
   order applies to a landing page, an instrument, a guide, and an evidence
   page.
2. **One page, one job.** Home shows what Caelus is and sends you to the right
   door. Games shows what a game gets and which call returns it. Developers
   gets it installed and shows why the numbers can be trusted. Ephemeris Engine
   computes and explores a chart. Instruments helps you pick a tool, and each
   instrument answers one question from a small input. Features lists
   everything by group. Docs finds the guide for a task. Accuracy, Sources and
   licensing, How it was built, and Lab are the evidence.
3. **One list of categories.** Charts, Events, Finding times, Observation,
   Worlds, and Output, in that order everywhere. `lib/capabilities.ts` holds
   them; no page keeps its own list.
4. **Open on a computed thing, on the first screen.** The positions are under
   "The first screen" and `scripts/check-fold.mjs` measures them.
5. **The call sits beside the result.** A reader can copy the call and get the
   same answer.
6. **Every number carries its unit and its source.** Units go in the table head,
   or in the cell when rows differ. Counts are read from the engine at build
   time (`lib/facts.ts`).
7. **Describe what ships.** No "coming soon", "planned", or "not yet released"
   text. Placeholder data is tagged where it is shown.
8. **Sentence case everywhere**, in headings, labels, and buttons.

## The first screen

`components/Opener.tsx` has two layouts:

- **Split.** Words in 5 columns (about 464px), figure in 7 (about 688px), both
  starting at the same height. Home, Developers, and Blog.
- **Wide.** Title left, lead right, figure full width beneath. Games, Ephemeris
  Engine, Features, and Instruments.

On a tablet and a phone both become title, lead, figure, then buttons.

| Page | Desktop, 1440 x 900 | Phone, 390 x 844 |
|------|---------------------|------------------|
| Landing, docs index, and evidence | figure starts by 300px, 400px of it visible | by 420px, 240px visible |
| Instrument | by 340px, 400px visible | by 420px, 240px visible |

A smaller figure must be visible whole. On Developers the listing counts as the
figure. The summed line never counts. The figure is marked `data-figure`.

A finished first picture is in the page before scripts run, at its final size.
Scripts bring it to life in place.

## Colour

One theme. Light is the default and no dark theme has been designed; do not
restyle the old dark palette to fill the gap.

| Name | Token | Hex | Use |
|------|-------|-----|-----|
| Ledger | `--bg` | `#EEF2EC` | page ground |
| Sheet | `--panel` | `#FCFCF9` | tools, clickable cards, the docs reading surface |
| Well | `--panel2`, `--panel-inset` | `#F4F6F1` | code, inputs, figure stages |
| Rule | `--line` | `#D5DCD3` | borders and row lines |
| Rule strong | `--line2` | `#A9B4AB` | table heads |
| Edge | `--edge` | `#7D8A81` | borders of controls, at 3:1 or more |
| Ink | `--text` | `#1C2530` | headings and data |
| Ink 2 | `--dim` | `#46505C` | prose |
| Ink 3 | `--faint` | `#5E6873` | captions and units |
| Indigo | `--accent` | `#2F4A8A` | structure |
| Vermilion | `--warm` | `#B23A22` | now |
| Marker | `--marker` | `#F6E9B0` | hovered row, a Note, placeholder tag |
| Moss | `--ok` | `#4F7355` | passing checks, code comments, third chart ink |

Two accents, one job each. **Indigo is structure**: links, selection, the
primary button, the computed line, planet marks. **Vermilion is now**: the
live value, the current-moment index on a scale, retrograde speeds, and the
Asc and MC labels. Counts, glyphs, and bars are ink. Neither accent is used for
decoration. An error has a word and an icon as well as a colour.

The token names are the ones the stylesheet already used, so older rules pick
up the new palette. Per-body chart inks (`--wheel-planet-*`) stay distinct
where lines must be told apart on a map or a graph.

## Type

Three faces with fixed roles, and no others: **Newsreader** (`--serif`) for
titles, prose, and captions; **Source Sans 3** (`--sans`) for the interface and
every number in a table, with tabular figures; **JetBrains Mono** (`--mono`) for
code only.

| Style | Token | Desktop | Below 1024px | Face |
|-------|-------|---------|--------------|------|
| Landing title | `--type-landing` | 56/60 | 48/52, phone 38/42 | Newsreader 400, -0.02em |
| Page title | `--type-page` | 44/48 | 40/44, phone 34/38 | Newsreader 400, -0.02em |
| Section | `--type-section` | 34/40 | 28/34 | Newsreader 400; also large result numbers |
| Entry | `--type-entry` | 22/28 | 21/27 | Newsreader 500; card, tool, and sub-section titles |
| Lead | `--type-lead` | 20/30 | 18/27 | Newsreader 400; one paragraph, 30 words at most |
| Prose | `--type-prose` | 18/29 | 18/28 | Newsreader 400; docs, essays, evidence |
| Interface | `--type-ui` | 16/24 | 16/24 | Source Sans 3, 400 or 600 |
| Small | `--type-small` | 14/20 | 14/20 | Source Sans 3; units, hints, field labels |
| Caption | `--type-caption` | 15/21 | 15/21 | Newsreader italic; captions only |
| Code | `--type-code` | 14/22 | 14/22 | JetBrains Mono |

Each token has a matching line height, such as `--type-lead-lh`. Nothing in HTML
goes below 14px, inline code included. Text inside a drawing never renders below 11px on screen: show
fewer labels rather than smaller ones, and move scale labels to HTML.

## Space and shape

- Four layout gaps: `--gap-group` 12 inside a group, `--gap-block` 24 between
  blocks, `--gap-lead` 32 under a section's introduction, and `--gap-section` 96
  between sections (64 below 1024px).
- The title starts 32px below the navigation, 16px on a phone. Title to lead is
  16, lead to buttons 24. A heading carries no margin of its own.
- Sheet padding is 24, 16 on a phone (`--sheet-pad`).
- Two corners: 14 for a sheet (`--r-sheet`) and 8 for everything inside it
  (`--r-in`). A pill is for segmented choices and preset chips only.
- One rule weight, 1px. A strong rule sits only under a table head.
- No shadows, gradients, or glass. The one exception is the phone menu, which
  floats: `0 8px 24px rgba(28, 37, 48, 0.16)`.
- A page holds 1200px (`--maxw`); the reading measure is 42rem (`--measure`).
- Two breakpoints, 640 and 1024: phone, tablet, desktop. A tool responds to its
  own width, so it works in an essay and on a full page.
- Touch targets are 44px on a phone or tablet, text buttons included.
- Motion: a figure may draw itself once on arrival. Nothing loops, and
  `prefers-reduced-motion: reduce` turns the drawing off.

## Containers

| Container | Use | Rule |
|-----------|-----|------|
| **Opener** | title, lead, figure, actions | one per landing page |
| **Section** | heading, lead, content | on the ground, no box |
| **Tool** | anything the reader operates | one sheet, square regions inside, divided by 1px rules |
| **Figure** | a drawing, table, or listing with its caption | on the ground; a listing keeps its well |
| **Entry list** | links with a name, one line, and an optional thumbnail | ruled rows, no boxes |

- No bordered card inside a sheet. Wells for code, inputs, and drawing stages
  are fine.
- Docs and evidence pages keep one large sheet as a reading surface.
- Home's three audience cards and the instrument gallery are sheets, because the
  whole card is something you click.
- Large numbers sit on the ground without boxes (`.numbers`).

## Captions, keys, help, and notes

- **Caption.** One written sentence: what is shown, for what moment and place,
  and which call computed it. If nobody can write that sentence, the block is
  not a figure and gets a heading instead. Number captions (Fig., Table,
  Listing) only on docs, essays, and evidence pages, where the text refers to
  them.
- **Key.** Chart symbols, plain, beside the figure.
- **Help.** Small text under its field.
- **Note.** Marker yellow, and only for something that could make the answer
  wrong. One per tool view.

There are no eyebrows, kickers, header strips, or ID labels.

## Controls

| Control | Means |
|---------|-------|
| Button | does something; one filled button per tool |
| Preset chip | loads a complete worked example |
| Segmented choice | picks one of two to five modes |
| Select | picks from a longer list |
| Tab | switches the view of one result |
| Scale | sets a value on a graduated range, with one track |
| Link | goes somewhere, including to a moment |

- A button is 44px high with an 8px corner. Primary is indigo and turns ink on
  hover; secondary is a sheet with an `--edge` border. Buttons follow the figure
  on a phone, side by side when they fit.
- A field has a weight-600 label above, a 16px value, and an `--edge` border.
- A scale fills in indigo. A vermilion index appears only when it marks a moment
  in time. A native `<input type="range">` takes the input.
- The navigation marks the page's own item, or the item that owns the page:
  Ephemeris Engine for the instruments; Docs for Features, the evidence pages,
  Lab, and the changelog (`navOwner` in `lib/site.ts`).

## Behaviour

Taken from Apple's Human Interface Guidelines and a list of common interface
mistakes, December 2026. We use their advice on behaviour, not Apple's look.

- **Everything pressable reacts to the press**: slightly darker and 1px lower.
- **Selecting never moves anything.** A selected item changes colour, border, or
  ground, and keeps its text weight and size.
- **The address remembers what is open**: inputs, view, tab, and filter. Birth
  details go after the `#`, which is never sent to a server.
- **An error sits under its field**, says what to enter, and is the field's
  description for a screen reader. The last good result stays on screen.
- **Long results start short.** Show the most used rows, then one button that
  says how many there are in all.
- **Move or fold an explanation; do not delete it.** Say each fact once.
- **A tooltip is never the only place a fact appears.** A phone has no hover.
- **Logos** are fine for TypeScript, Python, npm, and GitHub. Name NASA and JPL
  in words, so nothing looks like an endorsement.

Left out on purpose: Apple's fonts, glass, and system colours; charts forced
into straight lines, since our curves are the computed shapes; and prose set to
the full page width.

## Tables

A real `<table>` with `scope` on its headers: no zebra stripes, no vertical
rules, a strong rule under the head only, rows grouped in fives by extra top
padding on the sixth row, and a marker-yellow row on hover. On a phone a numeric
table keeps its rows and scrolls sideways with the name column pinned, reachable
by keyboard, with a fade at the cut edge. A wordy table becomes stacked rows.
Listings scroll sideways and never wrap.

## The four motifs

1. **Summed line** (`components/motifs/SummedLine.tsx`). A few periodic terms in
   grey and their sum in 2px indigo, drawn from real terms
   (`lib/summed-line.ts`). A divider and a loading state only; it does not open
   a page.
2. **Rosette** (`components/motifs/Rosette.tsx`). A guilloche in moss, only
   beside a verified result. Its lobe count is the release's minor number.
3. **Graduated scale** (`components/motifs/LongitudeScale.tsx`). Ticks at 5, 10,
   and 30. Every range control and axis uses it.
4. **Printed table**, as above.

Left out on purpose: star fields, nebula gradients, orbit rings as wallpaper,
glows, a dark default, and zodiac glyphs as decoration.

## Rendered 3D scenes

A rendered scene may show its own sky. It opens in daylight, has no text over it
except one opaque status label, and puts credits and diagnostics in the caption.
The World Almanac globe may keep space behind it, without star specks. A scene
ignores the wheel and touch until it is clicked, and lets go on Escape or when
the pointer leaves. It opens as a still with a *Run it live* button, on every device: building a scene
holds the page up, for many seconds in Safari.

## Chart inks

- Where a body is a labelled mark (wheel, longitude scale) it is indigo. The
  label identifies it.
- Where lines must be told apart (ephemeris graph, astro-map) there are five
  inks in a fixed order: indigo, moss, ochre `#A8791F`, plum `#7A4B78`, slate
  `#5E6873`. Sun to Mars use them solid and Jupiter to Pluto use them again,
  dashed `6 4`. Extra bodies take slate, dotted. Each line is labelled at its
  end; a colour legend is never the only key.
- On the astro-map the dashes are taken (they tell a setting or IC line from a
  rising or MC line), so the second five are told from the first five by
  weight: Sun to Mars at 2px, Jupiter to Pluto at 1px, every line labelled at
  its end with the body's two-letter mark. No dots.
- No body line is vermilion.
- Aspect lines: trine and sextile indigo, square and opposition plum,
  conjunction slate. The minor member of each pair (sextile, opposition) is
  dashed.
- Planet labels on the wheel carry a sheet-coloured halo so cusp lines do not
  cut through them, and on a phone the small labels are scaled up
  (`WHEEL_THEME_PHONE`).

## Stylesheets

Both builds, `apps/web` (Next) and `apps/site` (Astro), import the same files in
the same order:

| File | Cascade layer | Holds |
|------|---------------|-------|
| `app/globals.css` | `legacy` | the older rules; nothing new goes here |
| `app/styles/base.css` | `base` | tokens and rules on plain elements |
| `app/styles/components.css` | `components` | the containers and controls above |
| `app/styles/home.css`, `games.css`, `engine.css`, `instruments.css`, `reference.css`, `evidence.css` | none | one part of the site each |

A later layer wins whatever the specificity, and a rule in no layer wins over
all of them, so a page file can adjust a component with one class. Page files
apply to the whole site, so start each selector with a class of that page.
Rules in `globals.css` are deleted as the pages that use them are rewritten;
`.tile`, `.bench`, and `.head` go with the last of them.
