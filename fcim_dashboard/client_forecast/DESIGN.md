---
name: "Vault returns dashboard"
description: "Ink on paper, ruled like print: type, alignment and hairline rules carry the structure, and one colour-blind-safe pair marks ahead and behind."
colors:
  paper: "#fcfcfa"
  ink: "#1b1b1b"
  ink-2: "#4f4f4c"
  ink-3: "#686864"
  hair: "#d6d6d0"
  hair-2: "#ebebe6"
  field: "#ffffff"
  field-line: "#a9a9a2"
  hover: "#f0f0ea"
  objective-line: "#77776f"
  now-rule: "#9a9a93"
  ahead: "#0a62a0"
  behind: "#ad4400"
  ahead-fill: "rgba(10, 98, 160, 0.15)"
  behind-fill: "rgba(173, 68, 0, 0.15)"
typography:
  headline:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.012em"
    fontFeature: '"tnum" 1, "lnum" 1'
  title:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
    fontFeature: '"tnum" 1, "lnum" 1'
  title-sm:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 600
    fontFeature: '"tnum" 1, "lnum" 1'
  body:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: '"tnum" 1, "lnum" 1'
  data:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: '"tnum" 1, "lnum" 1'
  data-strong:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: '"tnum" 1, "lnum" 1'
  label:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
    fontFeature: '"tnum" 1, "lnum" 1'
  note:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: '"tnum" 1, "lnum" 1'
  chart:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "11px"
    fontWeight: 400
    fontFeature: '"tnum" 1, "lnum" 1'
  mono:
    fontFamily: '"Cascadia Mono", Consolas, "SFMono-Regular", Menlo, monospace'
    fontSize: "0.9em"
rounded:
  control: "2px"
spacing:
  gutter: "clamp(1rem, 3vw, 2.5rem)"
  content-max: "82rem"
  section: "3.5rem"
  block: "1.75rem"
  rule-gap: "0.6rem"
  cell: "0.75rem"
components:
  button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0.35rem 0.8rem"
    height: "2.25rem"
  button-hover:
    backgroundColor: "{colors.hover}"
  button-active:
    backgroundColor: "{colors.hair-2}"
  button-selected:
    typography: "{typography.data-strong}"
  button-disabled:
    textColor: "{colors.ink-3}"
  segmented-option:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    padding: "0.3rem 0.8rem"
    height: "2.25rem"
  segmented-option-hover:
    backgroundColor: "{colors.hover}"
  segmented-option-selected:
    typography: "{typography.data-strong}"
  select:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.5rem"
    height: "2.25rem"
  input-number:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0.25rem 0.4rem"
    height: "2.25rem"
    width: "7.5ch"
  input-number-disabled:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
  table-head:
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    padding: "0.45rem 0.75rem 0.45rem 0"
  table-row-head:
    textColor: "{colors.ink}"
    typography: "{typography.data-strong}"
    padding: "0.45rem 0.75rem 0.45rem 0"
  table-cell:
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    padding: "0.45rem 0.75rem 0.45rem 0"
  status-ahead:
    textColor: "{colors.ahead}"
  status-behind:
    textColor: "{colors.behind}"
  section-heading:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    padding: "0.6rem 0 0"
  skip-link:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    padding: "0.5rem 0.75rem"
---

# Design System: Vault returns dashboard

## Overview

**Creative North Star: "The Ruled Ledger"**

A ledger page set for print and read on screen. A paper-white ground, near-black ink and a strict ladder of horizontal rules do all the structural work. There are no cards, panels, shadows, gradients or ornaments, so everything on the page is a figure, the words that explain a figure, or a rule that groups figures. The world it borrows from is Tufte's data-ink and Swiss print: one text column, one sans-serif family, tabular numerals, small multiples on a shared scale, and labels set directly on the lines they name.

The density is that of a working document. Tables are compact (14px figures, 0.45rem row padding) and sections breathe (3.5rem apart, each under a 2px ink rule). Colour is almost absent: ink and its greys carry the page, and a single colour-blind-safe pair, ahead blue and behind vermillion, appears only where something is ahead of or behind its objective, always with a sign or a word as well, so the page survives black-and-white printing. Interaction stays quiet: outlined controls, a selected state made of semibold text and an ink underline, a 2px ink focus outline, 120ms hover fills, and one crosshair linked across every chart.

This is an unconfirmed builder direction. It comes from the builder's note at the top of the page source; it was not chosen with the user, and he has not confirmed it. Everything below records what the build actually does, not what was planned. The builder's note also refuses hero metrics, eyebrow labels, section numbers, sparklines, icon cards and modals; the build has none of them, but those refusals are unconfirmed too. Known open items from the finish review are listed at the end of Do's and Don'ts; they are unresolved, not doctrine.

**Key Characteristics:**
- Ink on paper; greys set the hierarchy; colour is reserved for ahead and behind.
- Structure from rules, alignment and type: a 2px ink rule over each section, 1px rules within, no boxes around content.
- One system sans with tabular lining numerals everywhere; emphasis by weight, never by size or colour.
- Hand-drawn SVG small multiples on one shared scale, with direct labels, range-frame axes, a now rule and dashed forecasts.
- Square forms; only controls take a 2px corner.
- Built to print: A4 landscape, legible in black and white.

## Colors

Ink on paper: a near-black ink, two text greys, a paper ground and five quiet greys and whites for rules, fields and hover, plus a status pair that does nothing but mark ahead and behind.

### Primary
- **Press Ink** (#1b1b1b, `ink`): All primary text and figures; the 2px section rules and the 1px rules under column heads and over totals; the outlines of buttons and segmented options; the return line, return dot and crosshair in charts; the selected-state and invalid-state underlines; the checkbox tint. It is also the focus colour (the focus token is an alias of this ink, not a separate colour) and the one inverse fill, the skip link.

### Secondary
The status pair, chosen to stay distinct for colour-blind readers, and never used alone.
- **Ahead Blue** (#0a62a0, `ahead`): Excess figures that are ahead of objective, and the word "ahead" set in an ahead band on a chart. About 6.3:1 on paper.
- **Behind Vermillion** (#ad4400, `behind`): Excess figures that are behind objective, the word "behind" in a behind band, and the ● that flags a forecast falling short. About 5.7:1 on paper.
- **Ahead Wash** (rgba(10, 98, 160, 0.15), `ahead-fill`): The chart band between the return and objective lines where return is ahead, and its legend swatch. Ahead Blue text on it holds 5:1.
- **Behind Wash** (rgba(173, 68, 0, 0.15), `behind-fill`): The band where return is behind, and its legend swatch. Behind Vermillion text on it holds 4.5:1.

### Neutral
- **Proof Paper** (#fcfcfa, `paper`): The page ground; also the backing for sticky table heads and sticky first columns, the fill inside the objective crosshair dot, and the text of the skip link. Print swaps it for pure white.
- **Graphite** (#4f4f4c, `ink-2`): Secondary text, about 8:1 on paper: the as-at line, ledes, notes, column heads and their unit lines, objective wording, control labels, finding facts and effect lines, the warnings list, method text, readouts, legends, the ᵖ and ᶠ marks, linked (read-only) figures, and chart axis numbers, axes and ticks.
- **Margin Grey** (#686864, `ink-3`): Tertiary text, over 5:1 on paper: the footer, "n/a" and "none" placeholders, disabled button text, and the "forecast" label at the now rule.
- **Hairline** (#d6d6d0, `hair`): Light structural rules: between data-check findings, above the footer, the reference row of a forecast grid, the zero line in charts, the code-block border and the disabled button outline.
- **Faint Rule** (#ebebe6, `hair-2`): The rule between rows in every data table, and the pressed fill of a button. At about 1.2:1 on paper it is the faintest mark on the page; whether it is too light is an open item.
- **Field White** (#ffffff, `field`): The ground of selects, number inputs and the code block, one step brighter than the paper so fields read as places to type.
- **Field Edge** (#a9a9a2, `field-line`): The 1px border of selects and number inputs at rest; hover darkens it to Graphite. At about 2.4:1 against the field it sits below the 3:1 non-text contrast guideline (noted while documenting; an open item, not a model for new boundaries).
- **Hover Wash** (#f0f0ea, `hover`): The hover fill of buttons and segmented options.
- **Objective Grey** (#77776f, `objective-line`): The objective line in every chart, at 1.1px under the ink return line; mid-way between Margin Grey and Field Edge, so it reads as the reference the return is measured against.
- **Now Grey** (#9a9a93, `now-rule`): The 1px now rule at the latest month, where history ends and the dashed forecast begins; lighter than the objective line so it marks a moment without competing with either line.

### Named Rules
**The Ink-Carries-the-Page Rule.** Ink and its greys do all the structural and textual work. Ahead Blue and Behind Vermillion appear only where a figure, band or flag is ahead of or behind its objective: never on links, headings, buttons, selection, focus, errors or decoration.

**The Sign-and-Word Rule.** Status colour never travels alone. Every coloured figure carries its sign (+, or a true minus −) and, wherever the column has room, the word "ahead" or "behind"; a zero reads "level", in ink. Each band is named on a chart or keyed in the legend with swatch and word, and the falls-short dot has a written key. The page reads the same printed in black and white.

## Typography

**Body Font:** Segoe UI, the system UI face on the team's Windows machines (with system-ui, -apple-system, Helvetica Neue, Arial, sans-serif). One family sets every role; there is no separate display face.
**Label/Mono Font:** Cascadia Mono (with Consolas, SFMono-Regular, Menlo, monospace) at 0.9em, only for folder names and commands, in the empty state and the method notes.

**Character:** A plain workhorse sans used the way Swiss print uses a single grotesque: one family, few sizes, two weights (400 and 600), and numerals that line up in columns.

### Hierarchy
- **Headline** (600, 1.625rem / 26px, line-height 1.15, letter-spacing −0.012em): The page title only, balanced across lines.
- **Title** (600, 1.0625rem / 17px, line-height 1.3): Section heads, always on a 2px ink rule, balanced across lines.
- **Title small** (600, 0.9375rem / 15px): Chart heads, data-check finding titles (line-height 1.35), method subheads and the warnings head.
- **Body** (400, 0.9375rem / 15px, line-height 1.5): Running text: the as-at line and section ledes, stopped at 75ch.
- **Data** (400, 0.875rem / 14px, line-height 1.5): Table figures, buttons and fields (buttons at line-height 1.2), legends, method text and disclosure links.
- **Data strong** (600, 0.875rem / 14px, line-height 1.5): Row heads, total rows and the selected option.
- **Label** (600, 0.8125rem / 13px, line-height 1.3): Column heads, in Graphite, bottom-aligned on their 1px ink rule.
- **Note** (400, 0.8125rem / 13px, line-height 1.5): Units under column heads, notes under tables (stopped at 90ch), objective wording beside chart heads, chart readouts, finding facts, the footer, and the "ahead" or "behind" word beside a figure.
- **Chart** (400, 11px; 600 for direct labels): All SVG text: axis numbers, years, the line and band labels, and the "forecast" label.

### Named Rules
**The Tabular Figures Rule.** Every figure is set in tabular lining numerals (declared once, on the body), right-aligned in its column, with a true minus (−) for negatives and an explicit + on a positive excess. Number inputs are right-aligned tabular figures too, so an edited figure sits where a printed one would.

**The Weight-for-Emphasis Rule.** Inside text and tables, emphasis is semibold at the same size: row heads, totals, the readout's month, the selected option, a chart's direct labels. Nothing is italic, and no figure is enlarged to make a point.

**Open item, not a rule.** The four small steps (13, 14, 15 and 17px) sit too close together to read as distinct levels; the finish review left this unresolved. Don't add steps between them or signal a new level with a 1px change; reach for weight or Graphite instead.

## Layout

One text column, at most 82rem wide and centred in the window, with fluid side gutters (clamp(1rem, 3vw, 2.5rem)) shared by the masthead, main content and footer, so all three left edges align. The masthead puts the title and as-at line on the left and the actions on the right (wrapping beneath them when narrow), and closes with a 2px ink rule laid out as its own full-width row, so it spans exactly the text column, like the section rules.

Sections stack 3.5rem apart, the first 1.75rem under the masthead rule. Each opens with its heading 0.6rem below a 2px ink rule; the first section's head drops its own rule, because the masthead rule already sits above it. Where a section has controls, its head is a wrapping row with the heading on the left and the controls bottom-aligned on the right (gaps 0.75rem by 2rem). Two or more controls travel as one group that wraps within itself (gaps 0.6rem by 1.75rem), as the standings section's Month select and franking switch do. Inside a section, tables and their notes sit 0.75rem from the text they belong to, and secondary blocks (the data-check findings, the refresh warnings) start 1.75rem below what precedes them. Prose ledes stop at 75ch, method paragraphs at 72ch, and small-print notes, legends and warnings at 90ch.

Tables sit in a horizontally scrolling wrapper 0.75rem below the text above them, so the page itself never scrolls sideways; at present they span the full column width. Data-check findings are two-column rows: a title column of 12–18rem and a flexible body, 2rem apart. The method section is two equal columns, 3rem apart. Charts are a small-multiples grid of three equal columns (2rem row gap, 2.25rem column gap), two at 1100px and below, one at 720px and below. Where subgrid is supported, each chart spans three shared rows (head, readout, plot), so the plots in a row start at the same height. There is no shared inner column grid across these blocks: each sets its own columns.

At 720px and below, the masthead's top padding drops from 2.25rem to 1.5rem and sections close to 2.75rem apart; findings, method and charts go to one column; the first column of every table sticks to the left on a paper ground while the figures scroll beside it; and the standings table folds the objective wording and the funds-under-management figure under the client code, so return, objective and excess fit at 375px without scrolling.

Print is A4 landscape with 12mm margins and a 10pt body. The paper turns pure white; actions, the skip link, controls, disclosures and screen-only hints disappear, and print-only text stands in where a control carried meaning (a heading states the month its hidden selector had chosen). Number inputs print as plain figures and links lose their underline. Charts stay three across with a 1.25rem gap; headings stay with what follows them; findings, charts and table rows don't split; and chosen sections start on a new page. There is no running page header or footer yet.

### Named Rules
**The Single Column Rule.** Everything hangs from one left edge: masthead, section rules, tables, charts and footer share the same column and gutter. No block is centred within the column, and none breaks out of it.

## Elevation & Depth

The page is flat: one plane of paper, with no drop shadows, layered surfaces, overlays or modals. Depth is never simulated. Hierarchy comes from the weight of rules (2px ink, then 1px ink, then 1px grey hairlines) and from ink density (Press Ink, then Graphite, then Margin Grey). Sticky table heads and sticky first columns stay on the same plane, backed by the paper colour rather than lifted by a shadow, and detail opens in place under a disclosure link rather than in a floating layer.

### Shadow Vocabulary
- **Selected underline** (`box-shadow: inset 0 -2px 0 var(--ink)`): The selected segmented option or preset, together with semibold text. It sits inside the control's bottom edge, on the page plane.
- **Invalid underline** (`box-shadow: inset 0 -2px 0 var(--ink)`, with the border turned to ink): A number input holding an out-of-range or non-numeric entry. It is ink, not a status colour; leaving the field restores the last accepted figure.

### Named Rules
**The Flat Page Rule.** Nothing floats. The only box-shadow in the system is the inset 2px ink underline above; it marks state inside a control and is never used for elevation, glow or focus.

## Shapes

Square, ruled and thin. Rules are horizontal and come in three weights: 2px ink under the masthead and over each section, spanning the text column; 1px ink under column heads, over totals and group breaks, and over the refresh warnings; and 1px grey hairlines between findings and above the footer, with the faintest hairline between table rows. Controls are the only outlined shapes on the page besides the empty state's code block: 1px outlines (ink for buttons and segmented options, Field Edge for fields) with a 2px corner, enough to read as something to press and never a pill. Joined segmented options share their dividing borders, and only the group's outer corners are softened. Everything else is square, including the code block, chart plots and legend swatches. Charts use a range frame: the y-axis line spans only the range of that chart's own data, the x baseline runs the width of the plot with 4px year ticks below it, and the now rule is a single 1px vertical.

### Named Rules
**The Rules-Not-Boxes Rule.** Divide with a horizontal rule, never with a box, tint or card. A heavier rule means a bigger division: 2px ink for sections, 1px ink inside a table or section, 1px grey hairline between peers.

**The Square Page Rule.** Only controls take a corner radius, and it is 2px. Rules, tables, plots and blocks keep square corners.

## Components

### Buttons
Outlined, light and literal, like boxes on a printed form.
- **Shape:** square with a softened corner (2px); 1px ink outline; at least 2.25rem tall; padding 0.35rem 0.8rem; 14px text at line-height 1.2.
- **Default:** no fill on paper, ink text. Download links styled as buttons share the look exactly.
- **Hover / Active / Focus:** Hover Wash fill on hover and Faint Rule fill while pressed, with a 120ms ease-out background transition (removed under reduced motion). Focus is the 2px ink outline, 2px out.
- **Disabled:** Margin Grey text, Hairline outline, no fill, not-allowed cursor.
- **Selected (preset options):** semibold text plus the selected underline; a hidden semibold copy of the label reserves the width. The label in Graphite leads the group.
- **Open item:** in the masthead, the three boxed buttons read heavier than the data beneath them. That weight is unresolved; don't add to it.

### Segmented control
A run of joined outlined options for switching a view, sitting at the right of its section head. It serves two jobs: the chart range, and the "ESS franking credits: Included / Excluded" switch beside the standings Month select, which a Graphite label names as a group. The switch appears only when the data holds franking figures, and in print the notes under each table state the basis it had chosen.
- **Style:** 1px ink outlines with shared dividers and 2px outer corners; at least 2.25rem tall; padding 0.3rem 0.8rem; 14px ink text.
- **States:** Hover Wash on hover (120ms background and colour transition); focus is the 2px ink outline; the selected option (pressed) takes semibold text and the selected underline, never a fill.

### Inputs / Fields
- **Style:** Field White ground, 1px Field Edge border, 2px corner, at least 2.25rem tall, 14px ink text. Selects pad 0.3rem 0.5rem, with their label inline to the left in Graphite, 0.5rem away. Number inputs are 7.5ch wide, pad 0.25rem 0.4rem, right-aligned in tabular figures, with no spinner arrows; in tables the row head labels them. Checkboxes are native, 1rem square, tinted ink, with their label to the right in ink.
- **Hover / Focus:** the border darkens to Graphite on hover; focus is the 2px ink outline, 2px out.
- **Error:** ink border plus the invalid underline, never a colour; leaving the field restores the last accepted figure.
- **Disabled (linked figures):** no border and no fill, Graphite text, so a derived figure reads as printed rather than editable. In print, number inputs lose their border, fill and padding and read as plain figures.

### Navigation
There is no navigation bar or table of contents; the page reads top to bottom. The only navigation element is the skip link: an ink box with paper text (padding 0.5rem 0.75rem), parked above the window until focused, then dropped in at the gutter.

### Ruled data table
The signature surface: figures in columns, divided by rules alone.
- **Grid:** collapsed borders; 14px tabular figures right-aligned and baseline-aligned; text columns left-aligned. Cells pad 0.45rem 0.75rem 0.45rem 0, with no left padding and no right padding on the last column, so a table's outer edges sit on the column edges.
- **Heads:** 13px semibold Graphite, bottom-aligned, with the unit on a regular-weight line beneath (for example "% a year"), closed by a 1px ink rule.
- **Rows:** Faint Rule between rows; row heads semibold ink. Totals are semibold with a 1px ink rule above and none below. Reference rows drop to Graphite at regular weight under a Hairline.
- **Status cells:** the figure and word in their status colour, the word at 13px (see the Sign-and-Word Rule). Forecast grids show the signed figure without the word.
- **Marks:** a provisional figure carries a small semibold Graphite ᵖ (a 0.72em superscript) with a visually hidden "(provisional)"; a return that includes franking credits carries ᶠ in the same style with a visually hidden "(including franking credits)", and a note under the table explains each mark used. A forecast that falls short carries a ● in Behind Vermillion. All three marks take no width in a table cell and hang into the column gap, so marked and unmarked figures stay aligned. Placeholders ("n/a", "none") are Margin Grey.
- **Narrow:** the first column sticks while the rest scrolls (see Layout).

### Section head
- A 17px semibold heading 0.6rem under a 2px ink rule. A control may sit on the right, bottom-aligned with the heading. A Graphite lede follows, 0.6rem below, stopped at 75ch.

### Data-check finding
- A two-column row on a 1px Hairline, with the last row closed by one too. On the left, a 15px semibold title over a 13px Graphite facts line whose items are joined by middle dots; on the right, the explanation at 75ch and an effect line in Graphite.
- Detail opens in place: an underlined disclosure link (1px underline, thickening to 2px on hover) reveals a table in a scroller up to 22rem tall, with a sticky paper-backed head. Findings go to one column at 720px and below.

### Small-multiple chart
One figure per client, repeated in the grid on a shared scale.
- **Head and readout:** the client name (15px semibold) with its objective wording beside it (13px Graphite). Where a chart's return includes franking credits, a second Graphite line under the head says so, naming the month the series starts when that falls inside the range shown. Below, a readout line (13px Graphite, the month in semibold ink, items joined by middle dots, status in colour with sign and word) that reserves two lines of height.
- **Plot:** hand-drawn inline SVG as wide as its column (at least 240px), with its height 0.55 of the width, held between 170 and 250px; plot margins 34px left, 10px right, 18px top, 24px bottom. The return line is ink at 1.6px, drawn over the objective line, a mid grey (#77776f) at 1.1px; up to the latest month the area between them is shaded with Ahead Wash or Behind Wash, split exactly where the lines cross. A 1px grey (#9a9a93) now rule marks the latest month and is labelled "forecast" in Margin Grey on the first chart; after it both lines continue dashed (4 3), unshaded. A Hairline zero line appears when the scale crosses zero. All text is 11px Graphite.
- **Crosshair:** pointing at any chart, or using the arrow keys on a focused chart (Shift steps a year; Home and End go to the first and last month; Escape returns to the latest month), marks the same month on every chart at once: a 1px ink vertical, an ink dot on the return (3px radius) and a paper dot ringed in dark grey (#5d5d56) on the objective (3.2px radius), with every readout following. A focused chart's outline sits 6px out.
- **Legend:** above the grid, 14px Graphite. It keys only what no chart could name in place, pairing a 24 by 10px line sample or a 14 by 10px swatch with words, then gives a note on units, the shared scale and the forecast.

### Named Rules
**The Quiet Selection Rule.** A selected option takes semibold text and the 2px inset ink underline, never a solid fill, so the ink stays on the data. A hidden semibold copy of each label reserves its width, so choosing an option never nudges its neighbours.

**The Shared Scale Rule.** Every small multiple uses one x-range and one y-scale, so clients compare directly. The scale hugs the combined data with a little padding (the larger of 0.15 points and 4% of the range) rather than rounding out to whole steps, so the lines fill the height; ticks step by 0.5, 1, 2, 5, 10, 20 or 50, at most six to a chart. Each chart's own y-axis line still spans only its own data, as a range frame.

**The Name-It-Once Rule.** The return line, the objective line and the ahead and behind bands are each labelled directly once, on the first chart with room, in their own colour and weight. A band's word is placed only where the band gives at least 13px of clearance across the word's width; anything left unplaced is keyed in the legend instead, still pairing swatch and word.

## Do's and Don'ts

### Do:
- **Do** set every figure in tabular lining numerals, right-aligned, with a true minus (−) and an explicit + on a positive excess.
- **Do** pair Ahead Blue (#0a62a0) and Behind Vermillion (#ad4400) with a sign and, wherever the column has room, the word; key any band that can't be named in place.
- **Do** open each section with a 17px semibold heading on a 2px ink rule, and divide inside it with 1px rules only.
- **Do** mark selection with semibold text and the inset 2px ink underline, reserving the semibold width so neighbours never move.
- **Do** keep focus a 2px ink outline offset 2px (6px around a chart) on every interactive element.
- **Do** put each column's unit on a regular-weight line under its head, not in the cells.
- **Do** draw charts as hand-made SVG small multiples on one shared scale, with range-frame axes, direct labels, a now rule with dashed forecasts after it, and one crosshair linked across them all.
- **Do** check every change in A4 landscape black-and-white print: controls hidden, paper white, status still readable from signs and words.

### Don't:
- **Don't** use drop shadows, glows, gradients or layered surfaces; the inset 2px ink underline for selected and invalid states is the only shadow.
- **Don't** put content in cards, tinted panels or boxes; controls and the empty state's code block are the only bordered boxes.
- **Don't** use Ahead Blue or Behind Vermillion for links, headings, buttons, selection, focus or decoration.
- **Don't** colour an invalid field vermillion; errors are shown in ink, because vermillion means behind objective.
- **Don't** round corners anywhere but controls, and never past 2px; no pills.
- **Don't** mark a selection with a solid fill or reversed-out colours.
- **Don't** enlarge a figure to make a point, or add hero metrics, eyebrow labels, section numbers, sparklines, icon cards or modals (the builder's refusals: the build has none, and the user has not confirmed them).
- **Don't** bring in a chart library or a CDN; charts are drawn in the page's own SVG with the page's own tokens.
- **Don't** add type sizes between the existing steps, or signal a new level with a 1px size change.

### Known open items
Raised by the independent finish review and deliberately left unresolved. They describe the build as it stands; none of them is a rule to copy.
- The 13, 14, 15 and 17px type steps read as near-identical levels.
- There is no shared inner grid; findings, tables, method and charts each set their own columns.
- Y-axis numbers repeat on every small multiple.
- Dashed forecast lines are drawn at the same stroke weight as the history.
- A chart heading that wraps to two lines pushes blank lines into the neighbouring headings of its row.
- The wide standings table leaves large gaps between its columns.
- The Faint Rule between table rows may be too light on paper.
- Print has no page header or footer.
- The boxed masthead buttons read heavier than the data.

### Noted while documenting
- Field Edge is about 2.4:1 against the field, below the 3:1 guideline for the boundary of a control.
- The footer's hairline spans the footer's padded box, so it runs into the gutters, unlike the masthead and section rules, which span the text column.
- A finding's call to check is a bare `<strong>`, so it renders at the browser's bold (700) rather than semibold; the stylesheet's `.finding .flag` rule (600) is never applied to it.
