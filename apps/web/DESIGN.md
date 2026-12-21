# ephemengine.com design notes

Rules for the site's visual design and layout. The direction is **Tables and
curves**. Caelus adds up periodic terms and prints the answer, so the site
takes its look from the people who did that work before computers: the printers
of mathematical tables, and the builders of machines that drew a sum of waves
as one line. It replaces the earlier Workbench direction. The voice is factual
and evidence-forward (`docs/editorial-voice.md`).

The design boards are in `design/tables-and-curves/`: foundations (`Main`),
`Motifs`, `Components`, and the applied `Home` and `Engine` pages at desktop,
tablet, and phone widths.

**Status.** `apps/web/app/globals.css` carries the one stylesheet shared by
both builds: Next.js in `apps/web` and Astro in `apps/site`. The tokens, the
type, the chrome, Home, and the Ephemeris Engine opener follow these rules.
The other pages take the new tokens and shared classes but keep their
Workbench markup; the migration list at the end says what is left.

## Principles

1. **One page, one job.** Nothing appears on a page before that job is served.
   - Home orients and routes three kinds of reader (game developers,
     application developers, and astrologers).
   - Games shows what Caelus does for a game, opening on the live Worlds stage.
   - Developers shows how to install and call the engine and why its numbers
     can be trusted.
   - Ephemeris Engine is the one long page for astrology and ephemeris work:
     a chart from a moment and a place, the instruments, the Playground, and
     the capability list.
   - An instrument answers one astronomical or astrological question from a
     small input.
   - Features inventories; Docs teach; Validation, Methods, Provenance, and
     Build Notes prove.
2. **Open on a computed thing.** The first figure on every page is output from
   the engine, and its caption says what moment and place it is for.
3. **The call sits beside the result.** A figure or table has a listing near it
   that produces it. A reader can copy the call and get the same answer.
4. **Labels are captions.** There are no eyebrows, kickers, or header strips
   with an ID. Each widget is a numbered **Fig.**, **Table**, or **Listing**
   with an italic caption under it that says what it shows and what computed
   it. A caveat is a **Note.** in a marker-yellow box beside the thing it
   qualifies.
5. **Every number carries its unit and its source.** Units go in the table
   head. Counts are read from the engine at build time (`lib/facts.ts`).
6. **State the status in a plain word.** Live or Verified, with a dot beside
   it. The site describes what ships. It does not advertise work that is not
   built, and carries no "coming soon", "planned", or "not yet released" text. Placeholder data is tagged in the place it is shown.
7. **Sentence case everywhere.** Never capitals, in headings, labels, or
   buttons.

## Colour

One theme. Light is the default and no dark theme has been designed; do not
restyle the old dark palette to fill the gap.

| Name | Token | Hex | Use |
|------|-------|-----|-----|
| Ledger | `--bg` | `#EEF2EC` | page ground |
| Sheet | `--panel` | `#FCFCF9` | surfaces that hold content |
| Well | `--panel2`, `--panel-inset` | `#F4F6F1` | code, inputs, figure stages |
| Rule | `--line` | `#D5DCD3` | borders and row lines |
| Rule strong | `--line2` | `#A9B4AB` | table heads, control edges |
| Ink | `--text` | `#1C2530` | headings and data |
| Ink 2 | `--dim` | `#46505C` | prose |
| Ink 3 | `--faint` | `#5E6873` | captions and units |
| Indigo | `--accent` | `#2F4A8A` | structure |
| Vermilion | `--warm` | `#B23A22` | now |
| Marker | `--marker` | `#F6E9B0` | hovered or selected row, notes, placeholder tag |
| Moss | `--ok` | `#4F7355` | passing checks, code comments, third chart ink |

Two accents, one job each. **Indigo is structure**: links, selection, the
primary button, the computed line, planet marks. **Vermilion is now**: the
live value, the current-moment index on a scale, retrograde speeds, and the
Asc and MC labels. Neither is used for decoration.

The token names are the ones the stylesheet already used, so older rules pick
up the new palette. Per-body chart inks (`--wheel-planet-*`) stay distinct
where lines must be told apart on a map or a graph.

## Type

Three faces with fixed roles, and no others.

- **Newsreader** (`--serif`; optical size, 400 to 600, with italics). Page
  titles at weight 400 with `-0.02em` tracking; sheet headings at 500;
  long-form prose at 19px on a 1.55 line; captions in italic at 15 to 16px.
- **Source Sans 3** (`--sans`; 400 to 600). The interface, labels, and every
  number in a table, with `font-variant-numeric: tabular-nums`.
- **JetBrains Mono** (`--mono`). Code only. It no longer sets labels, headers,
  data, or badges.

`--data` and `--cond` remain as aliases (to the sans and the serif) for rules
written under Workbench.

## Shape and space

Sheets of paper on a desk, not tiles in a grid.

- Radii: 14 for a sheet (`--r-sheet`), 10 for a figure or well (`--r-fig`), 8
  for a control (`--r-ctl`), and a pill (`--r-pill`) for segmented choices
  only.
- One rule weight, 1px. A strong rule sits only under a table head.
- No shadows, gradients, or glass. The one exception is the phone menu, which
  floats: `0 8px 24px rgba(28, 37, 48, 0.16)`.
- Spacing steps of 4, 8, 12, 16, 24, 32, 48, and 64.
- A page holds 1200px (`--maxw`); the reading measure is 42rem (`--measure`).
- Touch targets are 44px.
- Motion: a figure may draw itself once on arrival. Nothing loops, and
  `prefers-reduced-motion: reduce` turns the drawing off.

## The four motifs

Each has one job.

1. **Summed line** (`components/motifs/SummedLine.tsx`). A few periodic terms
   in rule-strong grey and their sum in 2px indigo. It is the site's only
   ornament: a page opener, a section divider, a loading state. It is drawn
   from real terms (`lib/summed-line.ts`: the four largest periodic terms of
   the Moon's longitude) and its caption says so.
2. **Rosette** (`components/motifs/Rosette.tsx`). A guilloché in moss, only
   beside a verified result and on Validation and Provenance. Its lobe count
   is the release's minor number.
3. **Graduated scale** (`components/motifs/LongitudeScale.tsx`). Ticks at 5,
   10, and 30 with a vermilion index. Every range control and axis uses it,
   with a native `<input type="range">` under it for input.
4. **Printed table.** A real `<table>`: no zebra stripes, no vertical rules, a
   strong rule under the head only, units in the head, rows grouped in fives by
   extra top padding on the sixth row, and a marker-yellow row on hover.

Left out on purpose: star fields, nebula gradients, orbit rings as wallpaper,
glows, a dark default, and zodiac glyphs as decoration.

## Components

- **Navigation.** The wordmark in Newsreader, the links in Source Sans with
  the current page in weight 600 over a 2px indigo underline, the version and
  licence as plain text, and a GitHub button.
- **Buttons.** 44px high, 8px radius, weight 600. Primary is indigo and turns
  ink on hover; secondary is a sheet with a rule-strong edge.
- **Fields.** 44px high on a well ground with a rule-strong edge and a
  weight-600 label above.
- **Segmented choice.** A pill track on a well ground; the chosen option is a
  raised sheet with a rule-strong ring.
- **Tabs.** Text with a 2px indigo underline on the selected one.
- **Readings.** A large Newsreader figure over a plain label.
- **Link rows.** A list of links, each a row with a rule above and an arrow at
  the right, marker-yellow on hover.

## Breakpoints

Phone below 640px, tablet from 640 to 1023px, desktop from 1024px.

- **Phone** (gutter 16, sheet padding 20, section gap 48). Navigation is the
  wordmark and a Menu button that opens the links as a floating sheet. Page
  title 44px on Home and 40px elsewhere; lead 19px; section heading 30px. The
  install command and buttons stack full width. Tables keep their rows: a wide
  one scrolls sideways inside its sheet with the row-name column pinned.
  Listings scroll sideways and never wrap. The graduated scale drops its 5°
  ticks.
- **Tablet** (gutter 32, section gap 56). The full navigation still fits. Page
  title 64px on Home; lead 22px; section heading 40px. Audience cards become
  full-width sheets with text on the left and the figure on the right, so
  three cards never wrap to two and one.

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

## How older pages are carried

The class names are the ones the pages were written with under Workbench.
`globals.css` replaced the tokens and the mechanical rules in place (no
capitals, no label tracking, labels out of the mono face) and redefines the
shared classes in the "Tables and curves" section at its end.

Home, Games, Developers, and the Ephemeris Engine opener are written in the new
grammar (`.opener`, `.section`, `.sheet`, `.index`, `.columns`,
`.caption`). Every other page still uses `.bench` and `.tile` markup, and the
stylesheet carries it:

- A tile's header strip is shown as the caption under its sheet, and its ID is
  hidden.
- The caption is numbered by what the sheet holds: Table for a table, Listing
  for code, Fig. for a drawn figure. Numbers run per page.
- A sheet that holds only prose has no caption; its header shows the status
  word alone.
- A header that carries controls stays on top as a plain toolbar row and is
  not numbered.

## Still to do

- Give the Playground, the instruments, Features, Docs, and the evidence pages
  hand-written captions that say what computed each figure. Their numbered
  captions currently reuse the old header text.
- The instruments' own sliders (in `caelus-widgets`) do not use the graduated
  scale yet. The Worlds, Playground, and Sky view scrubbers do.
- The redefinitions at the end of `globals.css` are not yet folded into the
  rules they override. Rules for classes nothing uses were deleted.
