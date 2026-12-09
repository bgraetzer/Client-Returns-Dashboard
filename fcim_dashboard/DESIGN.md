---
name: FCIM + VIF returns dashboard
description: An exceptions-first investment front sheet in VFMC navy and white, with one colour pair kept for net alpha ahead and behind.
colors:
  paper: "#ffffff"
  canvas: "#f5f8fc"
  ink: "#003366"
  ink-2: "#515254"
  ink-3: "#6d6e71"
  hair: "#bfbfbf"
  hair-2: "#e5e5e5"
  field: "#ffffff"
  field-line: "#9a9b9e"
  hover: "#eef4fa"
  blue: "#0098dd"
  sky: "#53b7e8"
  mist: "#badaf3"
  ahead: "#0072bc"
  behind: "#ac1f23"
  ahead-bar: "#0098dd"
  behind-bar: "#d22627"
  ahead-fill: "rgba(0, 152, 221, 0.22)"
  behind-fill: "rgba(210, 38, 39, 0.18)"
  watch: "#a97c00"
  on-navy: "#ffffff"
  on-navy-2: "#c9d6e6"
  on-navy-ahead: "#53b7e8"
  on-navy-behind: "#ff9a9c"
  benchmark: "#6d6e71"
  even: "#8c8d90"
  fam-equities: "#33829f"
  fam-real: "#55995c"
  fam-alternatives: "#624d63"
  fam-defensive: "#9e7c16"
  fam-cash: "#8a7c56"
  fam-overlay: "#083747"
  fam-vif: "#6d6e71"
typography:
  hero-figure:
    fontFamily: 'Raleway, Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "clamp(2.1rem, 1.2rem + 1.5vw, 3rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  headline:
    fontFamily: 'Raleway, Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "1.3125rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  title:
    fontFamily: 'Raleway, Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "1.3rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  tile-figure:
    fontFamily: 'Raleway, Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "1.45rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  rank:
    fontFamily: 'Raleway, Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "1.35rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "normal"
    fontFeature: '"lnum" 1'
  panel-title:
    fontFamily: 'Raleway, Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  statement-lead:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.42
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  statement:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  body:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  data:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  label:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  note:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  chart:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  mono:
    fontFamily: '"Cascadia Mono", Consolas, "SFMono-Regular", Menlo, monospace'
    fontSize: "0.9em"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  control: "2px"
  tip: "3px"
  card: "4px"
  pill: "999px"
spacing:
  gutter: "clamp(1rem, 3vw, 2.5rem)"
  content-max: "82rem"
  overview-max: "120rem"
  rail: "clamp(21rem, 21.25vw, 25.5rem)"
  panel-gap: "0.75rem"
  section: "3.5rem"
  block: "1.5rem"
  cell: "0.45rem"
  overview-cell: "0.26rem"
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
    textColor: "{colors.ink}"
  button-on-navy:
    backgroundColor: "transparent"
    textColor: "{colors.on-navy}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0.25rem 0.7rem"
    height: "2rem"
  segmented-option:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.8rem"
  select:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0.3rem 0.5rem"
  masthead:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-navy}"
    typography: "{typography.headline}"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.on-navy-2}"
    typography: "{typography.body}"
    padding: "0.3rem 0 0.5rem"
    height: "2.6rem"
  tab-selected:
    textColor: "{colors.on-navy}"
  trust-pill:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.note}"
    rounded: "{rounded.pill}"
    padding: "0.1rem 0.7rem"
    height: "1.9rem"
  overview-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "0.7rem 0.9rem 0.75rem"
  overview-tile:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.tile-figure}"
    rounded: "{rounded.card}"
    padding: "0.55rem 0.8rem 0.6rem"
  hero-figure:
    textColor: "{colors.ink}"
    typography: "{typography.hero-figure}"
  hero-figure-ahead:
    textColor: "{colors.ahead}"
  hero-figure-behind:
    textColor: "{colors.behind}"
  decisions-rail:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-navy}"
    typography: "{typography.data}"
    rounded: "{rounded.card}"
    padding: "0.75rem 0.95rem 0.8rem"
  decision-rank:
    textColor: "{colors.sky}"
    typography: "{typography.rank}"
  tooltip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-navy}"
    typography: "{typography.note}"
    rounded: "{rounded.tip}"
    padding: "0.45rem 0.6rem"
  tooltip-on-navy:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  table-head:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
  table-cell:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    padding: "0.45rem 0.75rem 0.45rem 0"
  link-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    padding: "0"
  expander:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    height: "1.5rem"
    width: "1.5rem"
  figure-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    rounded: "{rounded.control}"
    padding: "0.1rem 0.25rem"
  figure-detail:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-2}"
    padding: "0.1rem 1rem 1rem 1.5rem"
  status-ahead:
    textColor: "{colors.ahead}"
    typography: "{typography.data}"
  status-behind:
    textColor: "{colors.behind}"
    typography: "{typography.data}"
  section-heading:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
  skip-link:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.data}"
---

# Design System: FCIM + VIF returns dashboard

## Overview

**Creative North Star: "The Committee Front Sheet"**

The dashboard opens on one landscape page that an investment committee can read in a minute. It says how far ahead of its benchmark the fund is after fees, where that came from, what its external managers added, what it cost in fees and risk, how close its managers sit to their concentration limits, where each asset class sits in its IRMP range, and the three decisions worth making. Exceptions come first: the big figure, the red and blue marks and the watch list point at what needs a decision, and everything that is on track stays quiet. Every figure ties to the Vault, and every panel opens the tab that holds its detail.

The page wears VFMC's colours. A full-width navy bar carries the title, the tabs and the page's actions. On the front page, white panels sit on a pale blue-grey canvas with hairlines inside them; the three decisions sit on navy in a rail down the right. VFMC blue means net alpha ahead of the benchmark and VFMC red means behind, and each always comes with a sign or a word. The other ten tabs keep the working-report form of earlier versions: white paper, navy ink, section rules and compact tables, now in the same VFMC colours. Charts are hand-built SVG with direct labels. Motion is kept to a short flash on a panel reached from the front page, a quick fade as a statement's figures change, and, on the Managers and MCRF tabs, a turning chevron and a smooth scroll to a chosen manager or group.

This is an unconfirmed builder direction. Ben asked for VFMC colours and styles; the specific choices below were made during the build without him, and he has not confirmed them. Everything below records what the build does.

**Key Characteristics:**
- One screen at 1920 by 1080, full screen or in a maximised browser, and one A4 landscape sheet in print, for the whole front page.
- VFMC navy carries the frame: the app bar, the decisions rail, the tooltips and the ink. VFMC blue and red carry net alpha, and nothing else carries them.
- Exceptions first. A red diamond, an amber ring or a red bar marks what needs attention; in-line figures stay grey or navy.
- Every figure has a tooltip with its source and basis, and every panel drills through to the tab that explains it.
- Panels are white cards on the canvas on the front page only. The other tabs divide with rules, not boxes.
- One chosen month drives every figure, chart mark and sentence. Fees, the asset mix and the decisions rest on the last official month at or before it, never on a provisional estimate.
- Hand-built SVG charts on shared scales, with direct labels and no chart library, web font or script from the web.

## Colors

VFMC's navy, blue, sky and red on white, with greys for structure and quiet family hues for asset classes. The palette follows VFMC's Corporate Style Guide (March 2026) and its dashboard theme: Dark Navy for ink, VFMC Blue for what is ahead, the two style-guide reds for what is behind, the theme's pale blue-grey for the canvas, and the secondary palette for the asset class families. Contrast figures are against white unless stated.

### Primary
- **VFMC Navy** (`ink`): the app bar, the decisions rail, the tooltips, all body text and figures, return lines, section rules and the chosen-month marks. About 12.6:1 on white and 11.8:1 on the canvas.

### Secondary
- **Ahead Blue** (`ahead`): text for net alpha ahead of the benchmark: figures, band words and the hero figure when ahead. About 5.1:1.
- **Behind Red** (`behind`): text for net alpha behind the benchmark. About 7.1:1.
- **VFMC Blue** (`blue`, and `ahead-bar` for marks): bars and bullets for net alpha ahead, the chosen tab's rule, the focus ring, the drill flash and the "information" dot in the watch list. About 3.2:1, so it marks shapes and never sets small text.
- **VFMC Red** (`behind-bar`): bars and bullets for net alpha behind, a class outside its IRMP range, and the "act" diamond. About 5.2:1.
- **Ahead Wash** (`ahead-fill`, 22% blue) and **Behind Wash** (`behind-fill`, 18% red): the shaded gap between a return line and its benchmark.

### Tertiary
- **VFMC Sky** (`sky`): the decision ranks and the range bars on the navy rail, and the left square of the brand mark. About 5.6:1 on navy.
- **VFMC Mist** (`mist`): an asset class's IRMP range band in the class table.
- **Watch Amber** (`watch`): a class near the edge of its range, the "watch" ring and the trust pill's warning dot. About 3.8:1, so it marks shapes only.
- **On-navy tones** (`on-navy`, `on-navy-2`, `on-navy-ahead`, `on-navy-behind`): white for titles, a pale blue-grey for secondary text (about 8.6:1 on navy), sky for ahead and a light coral for behind (about 6.2:1 on navy), used on the rail and inside tooltips.

### Neutral
- **Paper White** (`paper`): panels, tiles, and the page ground on every tab but the front page.
- **Canvas** (`canvas`): the front page's ground behind its panels, and a table row's hover there.
- **Graphite** (`ink-2`): secondary text, column heads, notes and SVG text. About 7.8:1.
- **Margin Grey** (`ink-3`): sources, quiet "as at" marks, the "other" family and disabled text. About 5.1:1 on white and 4.8:1 on the canvas.
- **Hairline** (`hair`) and **Faint Rule** (`hair-2`): rules between peers, table rows and card edges.
- **Field White** (`field`) and **Field Edge** (`field-line`): select fields.
- **Hover Wash** (`hover`): hover fill, the current table row, and the chosen window's column in the risk scorecard.
- **Benchmark Grey** (`benchmark`) and **Level Grey** (`even`): benchmark lines and bars, "in line" marks and the "note" square; on the Fees and Portfolio tabs, the fees line and the strategic mix.
- **Family hues**: Equities (`fam-equities`, teal), Real assets (`fam-real`, green), Alternatives (`fam-alternatives`, plum), Defensive (`fam-defensive`, ochre), Cash (`fam-cash`, khaki), Overlay (`fam-overlay`, deep teal) and VIF (`fam-vif`, grey). A class outside these families takes Margin Grey.

### On the other tabs
No tab adds a colour.
- **Risk:** the rolling lines and correlation dots are navy and its greys, told apart by weight, dash and fill. Asset classes keep their family hues. Net alpha's fall below its high is drawn in Behind Red over Behind Wash, as net alpha behind; the return's fall is Faint Rule.
- **Fees:** the running totals are alpha before fees in dashed Graphite, fees in Benchmark Grey and net alpha in navy. A fee is a cost, not a gap to a benchmark, so fee figures stay navy. A fee verdict takes the pair only when its evidence is moderate or strong, and its words always say which way.
- **Managers:** value added and net alpha take the pair with a sign, and fees stay navy. In the running totals external managers are navy lines, VFMC strategies dashed Graphite and implementation thin Margin Grey. On the maps each dot is a manager within one asset class, in that class's family hue; in the risk table a manager that spans several classes is Margin Grey. Only the ends of a verdict take the pair, "Adding value" in blue and "Costing value" in red; every other word stays in ink. A fee band says what a fee costs for the risk, not whether it was earned, so no band takes a colour, and the fee map names its two corners in Margin Grey.
- **Portfolio:** the frontier within this review's limits is navy and the frontier anywhere in the ranges is dashed Margin Grey. Today's mix is a white dot in a 2px navy ring, the suggested mix is solid navy and the strategic mix is Level Grey.
- **MCRF tabs:** use of a limit is navy, Watch Amber from the share that calls for a qualitative assessment and VFMC Red over the limit, in bars, figures and map cells alike, with the shape marks beside the words. A limit is a navy rule, the assessment share a Watch Amber tick and the limit a score moves it to a dashed Graphite rule. In the history charts the lines are navy, Equities teal, Real green, Alternatives plum, Defensive ochre and Margin Grey, never VFMC Blue; their names on white use darker shades of the teal (`#2a6d85`), green (`#3f7745`) and ochre (`#7a5f10`) so they read at 4.5:1. The map tints run Canvas, a Mist tint, a Watch Amber tint and Behind Wash.
- **Insights:** a decision's expected worth is Ahead Blue, with a +, only when it adds value; otherwise it is navy.
- **Risk ex-ante:** forecasts are not alpha, so nothing takes the pair. The portfolio is navy; SAA weights with our holdings is dashed Graphite, the SAA benchmark Benchmark Grey, the raw portfolio dotted Margin Grey and realised figures from Risk ex-post dashed Margin Grey. Days before detail starts are a Canvas band, and a large one-day move is a small Margin Grey triangle above the plot. Heat tables (kinds of risk, correlations) are navy tints, with offsets on Canvas. Use of the MCRF team limit follows the MCRF tabs. In Ties and sources, "Ties" is Margin Grey, "Rebuilt" semibold Graphite and "Check" bold Watch Amber; a stale correlation is Watch Amber.

### Named Rules
**The Net-Alpha-Owns-the-Pair Rule.** Blue and red mark net alpha and its parts, and a class outside its range; red alone also marks a limit exceeded on the limits tabs. Never links, headings, buttons or decoration. VFMC Blue also draws the chosen tab's rule, the focus ring, the drill flash and the underline beneath a chosen window or asset class name on the Managers and MCRF Ext Asset Class tabs, which are brand marks, not figures.

**The Sign-and-Word Rule.** Ahead Blue and Behind Red are only about 1.4:1 apart, so colour never travels alone. Every coloured figure carries its sign (+, or a true minus −) or a word such as "ahead", "behind" or "in line".

**The Shape-Too Rule.** A mark that says how urgent something is has a shape as well as a colour: act is a red diamond, watch an amber ring, note a grey square and information a blue dot. A class's weight is a navy dot inside its range, an amber dot in an amber ring near an edge and a red triangle outside it, with words in its tooltip.

**The Families-Step-Aside Rule.** Asset-class hues keep clear of the blue and red. The overlay and VIF, which are not tilts, are drawn hollow, in outline, so they read as a different kind of thing; hatching is kept for provisional figures.

## Typography

**Display Font:** Raleway where it is installed, falling back to Arial and Helvetica.
**Body Font:** Arial, with Helvetica, Segoe UI and system-ui fallbacks.
**Mono:** Cascadia Mono at 0.9em, with Consolas fallbacks, for folder names and commands only.

**Character:** VFMC's own pairing: Raleway for headings and the figures that matter, Arial for everything that is read or compared. Nothing is downloaded; a computer without Raleway shows Arial throughout. Every figure is set in tabular lining numerals.

### Hierarchy
- **Hero figure** (display, 700, clamp 2.1–3rem, line 1): the front page's financial-year net alpha. It is 2.3rem on short laptop screens and 2.15rem in print.
- **Headline** (display, 700, 1.3125rem, line 1.15): the title in the navy bar, beside the brand mark.
- **Title** (display, 600, 1.3rem, line 1.25): section heads on the other tabs, on a 2px navy rule, and a decision's expected worth.
- **Tile figure** (display, 700, 1.45rem, line 1.1): each front-page tile's figure; 1.3rem on short laptop screens.
- **Rank** (display, 700, 1.35rem, in VFMC Sky): the decision numbers on the navy rail.
- **Panel title** (display, 700, 0.9375rem): each front-page panel's heading; the decisions rail's is 1.0625rem.
- **Statement lead** (body, 400, 17px, line 1.42, 60ch): the first paragraph of each tab's brief, in Ink. It never outsizes the section heads: the figures carry the weight, not the type.
- **Statement** (body, 400, 15px, line 1.5, 68ch): its other paragraphs, in Graphite.
- **Body** (15px, line 1.5): running text and ledes, stopped at 75ch.
- **Data** (14px): table figures, buttons and fields on the other tabs.
- **Label** (13px, 600, Graphite): column heads, closed by a 1px navy rule.
- **Note** (13px): notes, readouts, legends, the footer, and every table and tooltip on the front page.
- **Chart** (11px, Graphite): all SVG text; direct labels are 600.

### Named Rules
**The Two-Voices Rule.** Raleway is for headings, the hero and tile figures, the decision ranks and worths, the figures inside a statement and the "Provisional" label. Tables, notes, controls, tooltips and charts stay in Arial.

**The Tabular Figures Rule.** Every figure uses tabular lining numerals, right-aligned in its column, with a true minus (−) for negatives and an explicit + on a positive net alpha or a dollar figure coloured by its sign.

## Layout

The navy bar runs to the window's edges and holds its contents to the page's column, so the tabs never move between tabs. On windows 1560px and wider the bar is one row: title, tabs, actions; narrower, the tabs take a row of their own under the title and actions, so none is cut off. Below it a light strip says what the figures are and when they were pulled; on the front page it also holds the month, the franking switch and the trust pill.

**The front page** is a grid of white panels on the canvas, up to 120rem wide, with 0.75rem gaps. The main area has three rows: the headline panel beside the monthly record (8 to 6, with the headline's table and the record sharing the space 8:5:6); five tiles across; then attribution beside the asset classes table. The decisions rail sits on the right, between 21rem and 25.5rem wide (25.5rem on a 1920px screen, fixed at 24rem in print), holding the decisions, the watch list and the sources line. The data checks, the method and the footer stay with the other tabs.

It fits one 1920 by 1080 screen. In any window 1280px or wider and shorter than 1080px the same page is set tighter, down to a 1.35 line height in the rail, so a maximised browser on a 1080p screen fits too, with or without the taskbar; a laptop still needs Ctrl and minus to see the last rows without scrolling. Narrower windows reflow rather than shrink: at 1279px the rail moves under the panels in two columns, at 1100px the panels stack, at 960px the tiles go two across, at 720px everything is one column, and at 480px the drawings that repeat a figure give way so no table scrolls sideways. The headline and attribution panels also adapt to their own width, so a narrow panel wraps a label before it loses a column.

**The other tabs** keep one column, 82rem at most, with a fluid gutter. Section heads, tables, charts and the footer share the left edge. The Returns hero pairs the statement with the periods table; charts that compare two things sit in a two-column grid with shared rows. Below 960px pairs go to one column on screen, though paper keeps them two across; at 720px section gaps close and the first column of each table sticks; at 480px the Managers tables drop the line under each name and wrap long names in a narrower column. In print a heading stays with what follows it, notes stay with their table, and the Managers tab's short tables print whole.

### Named Rules
**The One-Sheet Rule.** The front page prints on one A4 landscape sheet at 72% scale, laid out as it is on a desktop with the rail fixed at 24rem. A month with longer wording, more watch lines or more asset classes prints at the largest scale that still fits, down to 60%: before printing, the script lays the sheet out under the print rules, measures it and sets the scale, keeping 12px spare at the foot. On paper the attribution takes a wider share of its row (the panels split 9:5:5) so its title holds one line, the headline figure keeps 12rem for its caveats, and the in-table charts are as short as in a short window. The script draws its charts at the printed width before printing, so nothing is squeezed, and the drill links, tooltips, readouts and the Update data button are left off the paper. Paper has no tooltips, so a printed line under the asset classes table says what share of the fund and of its tracking error the rows cover, and the tiles' context lines print in full rather than stopping at two lines. The sheet drops the page's bottom padding, which Chrome would otherwise keep with the panels, pushing them all onto a second sheet. The rail is the taller column on paper, so there the sources line moves to the right of the title bar, in the 13px size on the navy, the rail's lists close up a little, and the asset classes table's fee key follows its keys on their line; months to date print at 68% or more.

**The Exceptions-First Rule.** What needs a decision is marked and ranked; what is on track is quiet. A front-page panel earns its place by answering a committee question, not by showing data.

**The Statement-First Rule.** On the Returns tab, the sentence that says how the month went comes before any chart or table, and it is built from the same figures the periods table shows.

**The Numbers-Lead Rule.** Text earns its place by carrying figures; the tables and charts do the rest. Outside the Overview, a brief shows its first two paragraphs (the Risk ex-ante brief its first), a section's introduction of four lines or more is cut to two, and a section's notes fold behind a small Graphite "Notes" link; a "More" link with a small turning caret opens the rest in place and "Less" closes it, and it stays open while the page is open. Printing prints what is open. Key risks are one line each, a name and its figures, opening to the sentence behind them.

## Elevation & Depth

The page is flat. On the front page, panels are told apart from the canvas by colour and a 1px Faint Rule edge, not by shadow. The tooltip is the only thing that floats, and the only drop shadow. At 720px and narrower a Managers table that scrolls sideways fades at its right edge while there is more to see; the fade is part of the table's own background and clears at the end, so it is a cue, not depth.

### Shadow Vocabulary
- **tooltip** (`0 4px 14px rgba(0, 25, 60, 0.28)`): the navy tooltip, which floats over the panels.
- **masthead-bleed** (`0 0 0 100vmax` in navy, clipped to the bar's height): runs the navy bar to the window's edges.
- **selected-underline** (`inset 0 -2px 0` navy): the selected segmented option.
- **current-cell-outline** (`inset 0 0 0 1.5px` navy): the current month in the heat grid.
- **hollow-swatch-outline** (`inset 0 0 0 1.5px`, in the family colour): the hollow swatch for the overlay and VIF.

### Named Rules
**The Flat-Panels Rule.** Panels never cast shadows. Inset marks that show state, the bar's bleed and the tooltip are the only box-shadows.

## Shapes

### Named Rules
**The Four-Corners Rule.** Controls take a 2px corner, the tooltip 3px, front-page panels, tiles and the decisions rail 4px, and the trust pill is fully round. Bars, tables and plots stay square.

**The Rules-Inside Rule.** Inside a panel, and everywhere on the other tabs, divide with rules: 2px navy for sections, 1px navy under a table head, 1px Hairline or Faint Rule between peers. Tints are for data (bands, heat cells, the range band) and state (hover, the current row), never for decoration.

## Components

### Masthead and tabs
The navy bar holds the brand mark (three rising bars in sky, blue and white), the title in Raleway, the tabs and the actions. The tabs (Overview, Insights, Returns, Risk Ex-post, Risk Ex-ante, Fees, Managers, MCRF Ext Asset Class, MCRF Ext WoP, MCRF Internal and Portfolio) sit 1.6rem apart in pale blue-grey, a little closer on a window under about 1900px wide (down to 0.9rem), and never wrap; the two risk tabs carry "Risk" and the three framework tabs "MCRF" above their names as a 9px semibold eyebrow, letter-spaced 0.14em, in the room the tab keeps above its label, so each reads as a group without widening the strip or deepening the bar; the chosen tab is bold white over a 3px VFMC Blue rule along the bar's foot, and hover takes white over a faint white rule, easing over 120ms. A hidden bold copy reserves each label's width. The arrow keys, Home and End move between tabs. The front page opens without a hash; `#insights`, `#returns`, `#risk` (Risk ex-post), `#exante` (Risk ex-ante), `#fees`, `#managers`, `#mcrf-ac`, `#mcrf-wop`, `#mcrf-int` and `#portfolio` open the others, `#risk-ex-post` and `#risk-ex-ante` also open the risk tabs, and the older `#limits` and `#teams` still open MCRF Ext WoP and MCRF Internal. A tab whose engine or data did not load is taken off the strip. Below 720px the strip scrolls sideways rather than wrapping. The bar's buttons have a white outline at 55%, and focus there is a white ring. The bar stays at the top of the window as a long tab scrolls (in print it does not), and a section reached from a link lands just below it.

### Back link
After a link takes the page to another tab or section, a navy button with white 14px text, "← Back to …" and the tab or section it came from, sits at the foot of the window on the left, 1rem in, with a 2px corner and a soft navy shadow so it stands clear of the figures beneath; hover underlines it. It returns to where the jump started, at the same scroll, as the browser's Back does, and goes once used or once a tab is picked from the strip. It does not print.

### Folds
Long reference matter sits in a `details` fold whose summary says what it holds ("Show the checks, …", "Show how the figures are worked out …"), closed until asked for: the data checks and the method under each tab. A link to the checks, such as the trust pill's, opens the fold. In print every fold opens, without its summary, and closes again after.

### Button
A 1px navy outline, 2px corner, no fill, 2.25rem tall, 14px text. Hover adds Hover Wash, pressing adds Faint Rule, disabled is Margin Grey on a Hairline border. Focus is a 2px VFMC Blue outline, 2px out.

### Segmented control
Joined outlined options. The selected one is semibold with an inset 2px navy underline, never a fill. A hidden semibold copy reserves its width so neighbours never move. Used for the franking switch, the attribution period, the period and range choices, the risk window, the rolling risk measure, the fee window, the Portfolio tab's source of expected returns, and on the Managers tab the window, whether to rank managers or funds, the league's lens and the measure in a manager's record, and on MCRF Ext WoP what direct exposure counts. The managers' window has six options, so below 480px it wraps onto two lines. On the front page the options are 13px text, 1.75rem tall in the panels and 1.9rem in the context strip.

### Select
Field White with a Field Edge border and a 2px corner; the border darkens to Graphite on hover.

### Trust pill
In the context strip: a round-ended chip with a navy dot that says the data checks passed, or an amber dot when one needs a look. It opens the checks on the Returns tab. While a provisional month has figures that stand out from their records, the pill counts them too ("1 estimate to confirm"), its dot becomes the red act diamond, as on the headline, and it opens the month's attribution instead.

### Front-page panel
A white card with a 1px Faint Rule edge and a 4px corner, 0.7rem by 0.9rem inside. Its head holds a Raleway title and, on the right, a quiet link with an arrow to the tab behind it. Tables inside use 13px figures on tighter rows. A row or figure with a tooltip shows a help cursor, and a table row with one takes the canvas on hover.

### Headline panel
The financial-year net alpha as the hero figure, in Ahead Blue or Behind Red with its sign, above what it was measured against and its dollars. Dollars are always in millions, so they compare at a glance. While the month is provisional, the label carries the hatched "Provisional" tag and a line gives the official figure to the last month-end; a figure that stands out from its record, such as an unlisted class's daily estimate, is named beneath with a red act diamond and its share of net alpha, led by "Of which" because the financial year includes it, and opens the month's attribution. Beside it, a table of the month, the financial year, 1 year and 3 years (a year), each with its return, benchmark, net alpha, a bullet bar and the dollars it added. The bullets share one scale: a blue, red or grey bar from zero over a Faint Rule track, with a 2px navy tick for the IRMP target on the 3-year row; a provisional figure is hatched. Each period name opens the matching view on the Returns tab. Under both, one or two plain sentences say how the month went, and where it ranks in the record once it is official.

### Tiles
Five across: net alpha over 3 years ("Net alpha, 3 years"), what the external managers added over 3 years ("External managers, 3 years"), tracking error over 3 years, the fees paid and the most used manager limit ("MCRF limits"). Each has a label with the month it runs to (hatched and marked provisional when that month is, with the official figure in its context line) and an arrow to the tab behind it, a Raleway figure, a sparkline and its context: one line, clipped at two lines on screen with the whole line in the tooltip, or, where a tile has two things to say, such as a provisional figure and the official one to the last month-end, each on a line of its own, cut with an ellipsis rather than wrapping (in print they wrap). In a provisional month every tile but the limits' gives its official figure on its second line, "Official to Oct: …", named by the month alone and worded to fit the line at 1920 pixels. Under 1600 pixels wide, where the page scrolls anyway, the notes wrap rather than being cut. Each tile is a link; hover darkens its edge to Margin Grey. The sparklines are a navy line; those that follow one figure end in a dot at the latest point, and a provisional stretch sits on the provisional zone. The net alpha line shades against zero in the ahead and behind fills, with the IRMP target as a dashed Margin Grey level; the fees line pairs alpha before fees (Margin Grey) with net alpha (navy), with the fees as a Faint Rule wedge between them.

- **Net alpha, 3 years** gives the dollars a year it added in its context line; the earlier "Value added, 3 years" tile gave way to the managers tile, as the headline table already shows the dollars. In a month the Vault has no fund totals for yet, such as a part month, it falls back to the latest month that has them and names it.
- **External managers, 3 years** is the Managers tab's 3-year bridge: what the external managers added to the fund's net alpha, in percentage points a year, with the dollars a year and how many of them beat their own benchmarks, and, in a provisional month, the official figure on its own line. While the Managers tab warns that the month's split by manager is to confirm, the figure carries the red act diamond, as the headline's figures to confirm do, and the tooltip says why. Its line adds up what they added, in dollars, and shades against zero; its tooltip sets the managers beside VFMC's own strategies and implementation and timing, names the most and least, and runs the bridge on to the fund's net alpha.
- **Fees paid** names its window ("Fees paid, 3 years", or "since" the first month of fee figures until there are three years of them) and says "franking excluded" when franking is on, as fees are charged on that basis. Its context gives the fees as a share of the fund and how many times alpha before fees covered them, and its tooltip walks from alpha before fees to net alpha: net alpha, plus fees, less what the benchmarks allow for fees.
- **MCRF limits** shows the whole-of-portfolio limit used most, after any qualitative score, at the month-end the total VFMC tree reaches, counted as MCRF Ext WoP counts it, which its label names ("without cash" by default). The figure carries the limits tab's mark (a red diamond over the limit, an amber ring from the assessment share) and turns Behind Red only when over. Its context names the manager (with its use under another Count where that would put it over its limit or at the share, "n% with cash"), how many asset-class and internal-team limits are at or above the assessment share, and how many qualitative assessments are past their annual review. Its line runs from the first month of exposures, not from zero, against the limit as a solid Behind Red level and the assessment share as a dashed Watch Amber level. Before the exposures start, the tile says when they do.

### Attribution panel
The parts of net alpha for the month, the financial year or one year, chosen with a segmented control. Its title, alone among the front page's, is set in italic, as Ben asked. Rows are grouped under "Selection, by asset class" and "Allocation and other effects", each class with its family swatch, and the figures column is headed "pp of fund", as each row is its share of the fund's net alpha. Each row is a blue, red or grey waterfall bar on a shared scale with a dashed link back to where it picked up, ending in a navy-outlined total that is the net alpha for the period. The overlay's swatch is hollow, as it is not an asset class, and in a provisional period the bars are hatched and the note beneath says what the rows add up to. Each source opens the attribution on the Returns tab for that period.

### Asset classes table
One row per class, with a family swatch, its weight, where it sits in its IRMP range, its net alpha over the financial year and over 3 years, a fee verdict (alpha before fees against the fee) and its share of tracking error. The range glyph sits on each row's own scale: a Mist band edged in Margin Grey on a hairline track, a navy tick for the strategic weight and a navy dot for today's weight. Near an edge the dot turns amber inside an amber ring; outside the range it becomes a red triangle. When a decision includes the asset mix, a Graphite arrow runs to the suggested weight. On moderate or strong evidence, a fee verdict is in Ahead Blue where alpha before fees covered the fee and in Behind Red where it fell short, and a key beneath says which colours are in use. A class whose benchmark is partly inflation or cash plus a margin keeps its verdict but in ink, since some of its gap is the market rather than the managers. The overlay and any class the fund does not hold are left out, so the Weight and Risk heads carry tips saying what the rows shown add up to. Each class name opens the asset classes table on the Returns tab for the financial year to date.

### Decisions rail
VFMC navy with a 4px corner, holding up to three decisions. Each is numbered in Raleway in VFMC Sky and titled in white. Under the title: the dollars a year it is expected to add, in Raleway bold sky (or pale red if negative), with the chance it adds value in the pale blue-grey; then a small range bar on the scale the decisions share, a sky line capped at the low and high cases with a white dot for the middle case, over a faint white track with a tick at zero; then how strong the evidence is and how soon it can be made. A hold reads on one line, "No change" and its reason in the pale blue-grey, so it keeps the rail short. Where a decision's dollars are partly a fee saved, as indexing's are, its facts and tooltip split them into the fee, near certain, and the managers' shortfall before fees. While the month is provisional the heading adds "official to …", as the asset classes heading does, since the decisions rest on official figures. When one person or body decides them all, the note beneath names them once ("For the CIO to decide."), followed by "Estimates before transition costs and tax." unless every decision is a hold; otherwise each decision says who decides. Each title opens the decisions on the Insights tab.

### Watch list
A white panel of short lines, most pressing first, each led by its shape mark (act, watch, note or information) and each linked to the tab that explains it. When nothing needs action, the first line says so with an information dot and names what is on track. A key in the head names the marks in use. While a month is provisional, a figure that stands out from its record leads the list with its return against its benchmark and why it stands out, and asks for it to be confirmed before quoting; the IRMP's 3-year target is judged on official figures only. When net alpha falls short of that target, the line gives the information ratio the target needs at today's tracking error against the one achieved, as one for the next IRMP review. A class whose benchmark is partly inflation or cash plus a margin, and which lags over 3 years, takes a watch ring as one for the asset class review, since some of its gap is the market.

The MCRF tabs feed it, at the month they show and with MCRF Ext WoP's Count: a manager or internal team over its limit is a call to act, after a class outside its IRMP range; a limit at or above the assessment share takes a watch ring after the IRMP target, saying whether a qualitative assessment backs it or is past its annual review. One limit names its manager and opens it in the drill-down; several of a kind share one line that counts them and names the most used, and opens that class, so a crowded month keeps the list to six lines. An external manager whose whole record on the Managers tab says it is costing value after fees follows, with a watch ring; then qualitative assessments past their annual review, with a watch ring, counting those that still raise a limit. A group another Count would put over its limit says so on its own line, in brackets after its use; one with no line of its own comes last, as a note. To keep the list on the screen, its lines close up a little more in a window 960 lines tall or less. While the month is provisional, the IRMP target's line takes the official 3-year net alpha, tracking error and information ratio together, so its figures agree with each other.

### Legend
A line of keys in Graphite under a chart or table: each key keeps to one line, with a space and 1em between keys so a long line of them wraps between keys rather than widening the page.

### Tooltip
One tooltip for the whole page: navy with white 13px text, up to 22rem wide, a 3px corner and the page's one drop shadow, kept inside the window. From the pointer it opens beside the pointer, touching the figure, and then stays put so the pointer can move into it; from the keyboard or a tap it starts at the figure's left edge. It sits above the figure, or below it where the window runs out. The first line gives the figure and its basis; a second line in the pale blue-grey explains it. Over the navy rail it turns white with a navy edge and navy text so it stands clear. It opens on hover and keyboard focus, closes 300ms after the pointer leaves both the figure and the tip, and closes at once on Escape, a click elsewhere or a move of focus.

### Drill flash
A panel reached from the front page scrolls into view and its outline flashes VFMC Blue once, over 1.6s. Reduced motion turns it off.

### Statement and periods table
On the Returns tab the statement is plain sentences; each figure with its word is one unit in Raleway, in blue or red for net alpha and in navy otherwise. The periods table sits beside it: ruled, right-aligned, a semibold Graphite head closed by a 1px navy rule, and a small superscript letter for a figure that was not published directly. The mark hangs outside the cell so digits stay aligned.

### Net alpha record chart
Monthly net alpha as blue, red and grey bars (ahead, behind and in line, toned by the word the statement uses) with a navy 12-month average line on a white halo. The chosen month is outlined and carries a navy ▼ above the bar, kept clear of the zero line and the average; on the front page the legend keys the ▼ with the month's name. Clicking, or using the arrow keys, Shift (12 months), Home, End and Escape, moves the month; a live region announces it. The front page shows the last three years of the same chart.

### Line charts and bands
A return line in navy, the benchmark in Benchmark Grey, and the gap shaded blue or red. Direct labels name each line and band where there is room.

### Attribution waterfall and class bars
Waterfall rows show each part's contribution to net alpha as ahead, behind or even bars, with dashed links and a navy-outlined total. Class bars use the family colour; the overlay and VIF are hollow.

### Heat grid
Months as small cells, tinted blue or red by the size of net alpha, on 2px white gaps; the current month has an inset navy outline.

### Inside an asset class
On the Returns tab, under the asset classes table: a class select, a period control (month, FYTD, 1 year, 3 years) and an order control (largest, most return, most value added) over a plain data table of the class's lines. Each name is underlined and opens that manager on the Managers tab, with its owner muted beside it and "held n of m months" when it did not run the whole period. Returns sit in ink; differences against a benchmark and value added take Ahead Blue or Behind Red. The foot adds the lines up and sets the class's own return, benchmark and excess beneath, so the tie can be read. Multi-year figures are over the whole period, never a year, so the parts add up. A provisional or franked month gets a short ruled note saying the figures are the last official month, net of fees, franking left out. Class names in the asset classes table open it.

### Provisional months
A month estimated from State Street's daily figures, until the Vault has the official one.
- **Note:** a ruled note under the controls, between two Hairlines with no fill, headed by a hatched swatch and "Provisional" in Raleway. It says how far the daily figures run, which recent days were left out as not yet final and why, and how close the method came on recent official months. It is hidden in an official month.
- **Bars:** keep their usual colour under 45° white stripes (`#prov-hatch`, 1.6px in 4px), so the colour still reads.
- **Line charts:** the stretch from the last official month to the provisional one sits on a light Hairline-striped zone (`#prov-zone`), behind the lines.
- **Tables:** a provisional figure carries a superscript "p" with its other marks, and the chart and table legends say what the hatching means. On the front page, a figure from an earlier or provisional month carries a quiet "as at" note beside its label.

### Risk ex-post tab
The Risk ex-post tab looks back from the chosen month over a window: 1 year, 3 years (the default), 5 years or All, chosen with a segmented control.
- **Rolling risk lines:** the total's tracking error, information ratio or volatility over 1, 3 and 5 years, one line each, told apart by weight and dash: 1 year thin Margin Grey, 3 years navy, 5 years dashed Graphite. The chosen window's line is 2.6px. End labels carry the white halo.
- **Tracking error bars:** for each source of net alpha, a hollow bar in its family colour for its own tracking error scaled by its weight, and inside it a solid bar for what it adds to the total's. A solid bar left of zero takes some off. The total's is solid navy. The space between the two is the diversification benefit.
- **Risk and return scatter:** each class's net alpha against its tracking error, as a dot in its family hue with a white edge; the total is a navy ring. Dashed Hairline rays from zero mark information ratios of 1, 0.5 and −0.5, named at their ends. Names sit beside dots where they fit clear of the others, and the picked dot takes a navy ring.
- **Off the scale:** a class more than three interquartile ranges beyond the others is drawn on the chart's edge at 30% fill with a dashed outline. Its name stays inside the plot, the legend says "Off the scale, drawn at its edge", and its true figures stay in the table and the readout.
- **Correlation dot matrix:** the lower triangle of correlations between classes. A filled Graphite dot means the pair moved together and a ring means they moved apart; the dot's area grows with the correlation's size. A short dash marks a pair with fewer than 12 months in common. Pointing at a cell sets both class names in semibold navy.
- **Drawdowns:** each line hangs from zero at the start of the window. The return is navy over Faint Rule with the benchmark in grey; net alpha is Behind Red over its wash. A navy dot and a haloed label mark the deepest fall. Provisional months sit on the provisional zone.
- **Scorecard:** every measure for each window in columns, under semibold group heads. The chosen window's column is Hover Wash with its head in navy. When the table is wider than the screen it scrolls so the chosen column sits beside the pinned Measure column.
- **Tie-out table:** inside a fold, with two header rows that stay together at the top as the list scrolls. It uses separate borders, so the heads' 1px navy rule travels with them.

### Risk ex-ante tab
The Risk ex-ante tab looks forward from a chosen date: each month-end since July 2024, the latest eight Wednesdays and the latest day, which is marked provisional. The date select's options carry their gaps ("SAA from 30 Nov", "TE from 9 Nov"), and a ruled note above the brief says what is missing, rebuilt or later, in words.
- **Brief:** the statement beside the key figures, as on the other briefs, but with the side column at 1.15 to 1 so the figures table fits. The statement compares the portfolio with both SAA portfolios on one date, never two. The key figures table does not sort; its last column is the past year's range as a Hairline track with a navy dot, its figures in the tip (a loss reads "worse than"). Under the brief's first paragraph, so it is on the first screen and the first printed page, "Key risks" is a Hairline-ruled list of folds, one line each: a caret, the name in semibold Ink and its figures in semibold Ink (a cover under one in red), opening to the full sentence in the 13px size with a small link to the section behind it. Under the key figures, the realised figures sit on one Graphite line, the reason forecast runs above realised in its tip, and the two-benchmark reconciliation is a closed "Two SAA benchmarks" fold, two sentences with the rest behind a "More" tip. The statement shows its first paragraph; "More" opens the rest, where "Since" the date compared with leads in bold Ink. Under the hero, a Hairline-ruled row of small link buttons, headed "On this tab" in Margin Grey, jumps to each section; it does not print.
- **Brief charts:** two line charts side by side on the same daily dates to the latest day, so their axes line up, each with its own legend beneath it. Weekly reference portfolios are joined between their dates; their readout gives the latest figure on or before the day, with its date in brackets when it is carried from an earlier run.
- **Bridge:** the steps table does not sort; a step is a link button that sorts the asset classes by its column, which takes Hover Wash.
- **Where the risk comes from:** the lens and measure segmented controls, Find, and the path as link buttons. A filter to one kind of risk is a chip beside the path, a 1px Field Edge box with a cross button of at least 26px. Columns that can't be filled for a lens are left out rather than shown as n/a. Rows that stand for the rest ("The other 6,000", "8,000 other securities") and the sector, country and currency buckets ("Futures, swaps, forwards and options", "Unlisted assets, cash, repos and overlays") are Graphite and stay at the foot whatever the sort. A derivative RiskManager gives no fair exposure for reads n/a in Margin Grey, with why in its tip.
- **Correlations:** a heat table inside a fold, closed by default, replacing the dot matrix, so each figure can be read and saved; its lede says how its labels were put right and how closely it rebuilds the dashboard's figures. When the matrix can't be used, the fold says why instead of showing a table.
- **Stress tests:** the six worst scenarios with a link to all of them. The currency what-ifs are a hand-built curve: white dots in a navy ring for the what-ifs, the one nearest the least volatility solid navy, the fitted curve in Margin Grey, the portfolio as held a navy diamond on a dotted rule, and the SAA benchmark's exposure a small Benchmark Grey triangle under the axis. Choosing a point marks its what-if row in Hover Wash and scrolls to it. How RiskManager models the unlisted classes is a smaller Graphite line under the stress lede. The what-if table's foot holds the portfolio as held and, pinned beneath it, the SAA benchmark. Without a date to compare with, the stress table and the key figures leave out their change columns rather than filling them with dashes. The cash for the derivatives in a crisis is a narrow ruled table under the liquidity sentence (at most 52rem): the need pinned first in Graphite, then each pot that could meet it, with its make-up beneath in Graphite and its cover (0.65×) in the last column.
- **Key rates:** paired bars at each term, navy and Level Grey; a term is a segmented button as well as a bar, and opens a small table of the asset classes carrying it. The chosen term's slot takes Hover Wash.
- **Loading:** while a date loads, its sections keep their place but hide their figures (`aria-busy`), so no figure reads under the wrong date; a date whose file is missing puts the picker back and says so.
- **Print:** the brief prints on its own page, without its notes; each section after it starts a page.

### Insights tab
Reads every other tab and argues for what to do, in full. Net alpha follows the chosen month; value added, the decisions and the suggested moves rest on the last official month.
- **Brief:** "Where we stand", with the month select, the provisional note and a hero: the statement beside a short table of measures. Each measure's name links to the tab that explains it, with a short note under it. The statement says in words whether active management added or cost money after fees.
- **Decisions:** up to three, ranked by expected dollars a year, the chance of adding value and how feasible the change is. The heading counts them, so it reads "Two decisions to weigh" when only two pass. Each is a ruled row in two columns, stacked below 720px.
  - The left column holds the rank in Margin Grey, the title, the expected worth in Raleway with "a year, expected" in Graphite, and two lines of facts: the 80% range, the chance it adds value and the evidence; then how it would be done and who decides. A hold reads "No change".
  - The right column holds the action in semibold navy, the reasons in Graphite, the constraint, what would change the call, and a link to the tab that holds the evidence.
- **Findings:** "What the numbers say", a numbered list on Hairline rules with at most two findings from each tab. Each row starts with its tab's name as a link. The figure that carries the point is semibold, and takes the pair, with a sign or a word, only when it is alpha.
- **Scorecard:** one line for each asset class: weight and its gap to the strategic mix, net alpha for the financial year and for 3 years, the fee and its verdict, share of active risk, value added a year, the evidence over the whole record and the suggested move. A class measured against a target return rather than a market says "Target benchmark" under its name. A move that fewer than 70% of resamples agree on is Margin Grey and ends ", unsure".

### Fees tab
Fees weighs alpha before fees against what it costs, over a window to the last official month: the financial year, 1 year, 3 years (the default) or All, chosen with a segmented control.
- **Brief:** the statement beside a table of every window's fee, alpha before fees, net alpha and times covered, where the chosen window's row takes the current-row wash. The basis line says fees are measured on Net of fees 2 without franking credits.
- **Running totals:** alpha before fees, fees and net alpha added up in dollars across the window. The plot reads a month on hover and does not choose one, so it shows a crosshair; the readout names all three totals.
- **Fee map:** each class's alpha before fees against its fee, both in pp a year, as a dot in its family hue; the total is a navy ring. A thin Margin Grey whisker spans one standard error either side. A dashed Hairline diagonal, named "Pays its fee", marks alpha before fees equal to the fee, so a class above it has more than paid its fee. Only classes with 12 months or more are drawn, and off-scale classes follow the Edge-Is-Marked Rule.
- **Classes table:** fee, fees a year and their share, alpha before fees, net alpha, times covered, the verdict and the evidence. A verdict takes the pair only when its evidence is moderate or strong. A sub-label flags a fee over half the class's tracking error, and a record shorter than the window.
- **Bridge:** from alpha before fees to net alpha, less fees and plus the benchmark's fee allowance, as a waterfall table in pp and dollars a year.

### Managers tab
Managers splits net alpha among the managers who earned it and the active risk among those who took it. It looks back over a window to the chosen month, or to the last month with manager figures where that is earlier: the month, the financial year, 1 year, 3 years (the default), 5 years or All, chosen with a segmented control. An asset class select narrows every section to that class. A manager is a parent: its funds and co-investments, in whatever classes they sit. The git-ignored manager map decides the parent first, then the Vault's manager record, then the fund's own name, so no manager is named in the code.
- **Brief:** "Managers in brief" holds the month, the window and the asset class. The statement says what external managers, VFMC's own strategies and implementation and timing added, and what asset allocation and the bridge's other steps make up. It splits the external managers' share into what they made against their own benchmarks, their benchmarks against the class benchmarks, and those measured against the class benchmark alone, and VFMC's into the overlay and its portfolios. It says how many external managers beat their own benchmarks after fees, and what share of their money those ran, in blue when more than half did, red when fewer than half did and ink at exactly half; then the largest contributor and detractor; then how much of the tracking error the managers' positions gave, and how few of the largest external managers give half of it. For one asset class it splits the class's alpha the same way, or says the class was held too briefly or too thinly to split. Beside it, a windows table gives the same three parts and net alpha for every window; its column is never narrower than the table, so the statement gives way rather than a figure column being cut. Each window's name is a link button that chooses it; the chosen row takes the current-row wash. A basis line says the figures are Net of fees 2, before franking credits, at official month-ends only.
- **Link buttons:** a name that acts reads as text, not a button: ink with a 1px Field Edge underline that thickens to 2px in its own colour on hover. A manager's name opens it under "One manager up close"; a window or asset class name chooses it, and the chosen one is bold over a 2px VFMC Blue underline.
- **Running totals:** "What the managers added over the window, $m" adds up in dollars what each kind of manager added, month by month. External managers are a navy line, VFMC strategies dashed Graphite and implementation thin Margin Grey, each named at its end. The plot reads a month on hover without choosing one, so it shows a crosshair.
- **Bridge:** "From the managers to net alpha" is a waterfall table in pp and dollars. For the whole fund it runs from external managers against their own benchmarks, their benchmarks' fit against the class benchmarks, and managers in classes with absolute benchmarks against the class benchmark alone; through VFMC's overlay, its portfolios and implementation and timing; to asset allocation and the attribution's other steps. The last step closes on the official figure, so the bridge always ties. Within one class it ends at the class's alpha, after the rest of the class and compounding; a class held for only part of the window, or too thinly to split, shows only what its managers added. Implementation and timing holds what no manager owns: transitions, among them a holding's first month under $1m and its last month as it is wound up; cash and currency hedges; holdings named as a market exposure, such as futures sleeves; and the trust costs and timing taken up when VFMC's own trusts are looked through. Its parts are set in 1.5rem beneath its row, their names in Graphite at regular weight, each with its points and dollars and no bar, in a fixed order (futures and overlays, currency hedging, transitions, trust costs and timing, flows and timing, trusts not looked through), leaving out any too small to show; each name is tipped with what the part holds.
- **Asset classes:** each class's count of external managers and official alpha beside what its external managers, VFMC strategies and implementation added within it and the rest, in pp of the class; then what its managers added to the whole fund in pp and dollars, drawn as a bar on one scale. Each class name is a link button that narrows the tab to it, and the chosen class's row takes the current-row wash. A class's implementation figure is a figure button, as on the MCRF tabs, toned as the figure is: it opens the class's parts of implementation and timing beneath its row, in pp of the class and to the whole fund, the row and its parts on the Canvas tint. A class with an absolute benchmark says so under its name. A class held for only part of the window, or below 0.05% of the fund in most of its months, is not split: its four cells become one in Margin Grey, "Held n of N months" or "Too small to split".
- **Contributors and detractors:** two tables side by side, "Largest contributors" and "Largest detractors", the ten external managers or funds that added and cost the most, each under its own caption with the rank in Margin Grey down the left and its bars on one shared scale. "By" ranks managers or funds. VFMC's own strategies and implementation are in the bridge, not ranked; a note counts how many external managers added value and how widely the money is spread among them.
- **Active risk:** "Where the active risk comes from" is the Risk tab's tracking error bars, by manager or fund: a hollow bar in the family hue for its tracking error on its own, scaled by its weight, and inside it a solid bar for what it adds to the total. A manager across several classes is Margin Grey and the total is navy. The fifteen largest are named; the rest are summed in one row and the fund's own decisions follow, both in regular-weight Graphite. A bar beyond the scale is cut short by two paper-white strokes, which the legend names "Beyond the scale, cut short". An asterisk in Margin Grey marks a tracking error read from lagged valuations; its tooltip gives the figure allowing for them. Below, "How the largest risk takers' bets move together" is the Risk tab's correlation dot matrix for the ten managers adding the most active risk.
- **Every manager:** the league, largest first, with "Show" choosing its columns (value added, returns, risk or fees) and "By" choosing managers or funds. It lists the largest 20, and a "Show all" link button lists the rest. A chevron button opens a manager into its asset classes, where it runs more than one, or its funds; it turns a quarter as the row opens, and each layer is set in 1.5rem further, at regular weight. "Whole record" gives each manager's verdict in words, with the evidence on hover; a note says a verdict needs three years and that by luck alone about one manager in seven without skill would read "Likely adding", and as many "Likely costing", so those are leanings.
- **Fees for the risk:** "Are the fees fair for the risk?" pairs two maps of the managers in asset classes with relative benchmarks and a year of figures, one dot for each manager in each class, in the class's family hue, with the eight largest named. The left plots the fee of each external manager that shows one against its tracking error, with rays from zero for a fair fee (a tenth of the tracking error) and a rich fee (0.15 of it); its upper-left corner is named "Rich for the risk" and its lower-right "Fair for the risk", in Margin Grey with the white halo, set in from the corner until clear of the dots and left off if no place is. The right plots every such manager's net alpha against its tracking error, with rays at information ratios of 0.5 and −0.5. Each ray's name sits by its end, on whichever side is clear of the dots and the plot's edges, and the dots' names keep clear of it. The arrow keys read the dots; clicking one, or pressing Enter on it, opens that manager below. Off-scale dots follow the Edge-Is-Marked Rule. Beneath, the fifteen largest fees, each with the information ratio needed just to earn it and its band in words: "Low cost", "Fair for the risk", "Dearer than fair", "Rich for the risk", or "Net above gross" where the Vault's net return beats its gross, which is a question for the data, not a fee.
- **Across asset classes:** a heat table of the managers that run money in more than one class: what each added to the whole fund in each class, tinted blue or red by size, with an en-dash in Margin Grey where it holds nothing. Each class's swatch sits above its name, and the semibold total carries its dollars beneath.
- **One manager up close:** a select lists every manager, grouped by kind. Under it, a row of facts between two Hairlines (Graphite labels over semibold navy values), then its record in plain sentences in Graphite at the statement's smallest size, 17px, where each figure is semibold. "Its record, month by month" shows the value it added in dollars, its return against its own benchmark over each 12 months, or its drawdown, chosen with a segmented control; the drawdown is Behind Red over Behind Wash, as on the Risk tab. Then its figures over each window and its funds. A window that holds no more of its months than the one before says so in Margin Grey, "Held n months; see 3 years", rather than repeating the figures, and a manager measured against its class benchmark rather than one of its own says it is not judged.

### MCRF tabs
MCRF Ext Asset Class, MCRF Ext WoP and MCRF Internal set VFMC's exposures against the Manager Concentration Risk Framework at the month-end the chosen month reaches: the latest the total VFMC tree holds at or before it, named in an "As at" note when it is earlier. They keep the working-report form, ruled rather than boxed. The framework's figures, scores, teams, manager groups and the wording of who approves load from the git-ignored `data` folder, so no limit, score, committee or name is in the code; until they are set up, the tabs show exposures alone under a "Set-up" note in the provisional note's form.
- **Sorting and choosing:** every table on the three tabs sorts from its headings: each heading is a plain button in the heading's own type, underlined on hover with a Margin Grey two-way arrow, and the sorted one carries a small VFMC Blue arrow (down for largest first) and `aria-sort`. A first press sorts figures largest first and words A to Z, a second the other way, a third back to the table's order; rows opened beneath a row travel with it, and totals and "Show all" stay at the foot. Beside each brief's controls, Managers (Teams on MCRF Internal) reads like the month list: a white field with a navy chevron, saying "All 55", "3 of 55" or the one name, set semibold over a 2px VFMC Blue underline while a choice holds. It opens a 22rem paper panel with a soft navy shadow: a search box, Select all and Clear as link buttons, then a Hairline-ruled list of checkboxes, each name in ink with its share of FUM in Margin Grey. A choice filters the tables, charts and totals beneath the brief (the statements and status tables stay whole), and a table left empty says so in Margin Grey. Escape or a click elsewhere closes it.
- **Use bars:** a limit's use is an 8px bar with a 2px corner on a Faint Rule track, scaled to at least 120% of the limit: navy below the share that calls for a qualitative assessment, Watch Amber from it and VFMC Red over the limit. Split into parts (the Whole-of-portfolio table's direct, derivative and issued exposure), the fill is three solid segments, navy, VFMC Blue and Mist, each separated by a 1px paper rule, and outlined in Watch Amber or VFMC Red once the use reaches the share or the limit; a swatch for each leads the legend. A Watch Amber tick marks the share, a navy rule the limit and a dashed Graphite rule the limit a score moves it to. The figure beside the bar says the same in a shape and a word, after the Shape-Too Rule: an amber ring and "Assess", or a red diamond and "Over limit" with the figure in semibold Behind Red. A use just short of the share or the limit keeps a decimal, so it never reads as across a line it has not crossed.
- **Brief:** while the Managers tab warns that the month's split by manager is to confirm, a note in the "As at" note's form, between two Hairlines in the 14px size with an amber ring and "Provisional alpha" in Raleway, sits above the statement's alpha sentences, and every alpha they name has its official figure in brackets after it; the limits keep the statement's first, large sentence, as the exposures are official. On MCRF Internal the note shows only where the teams' own figures move together, and a team's official figure follows its own wherever that moved by 0.10pp or more. On provisional figures, the alpha sentences say so. Each statement names the managers, groups or teams over or near their limits, each name semibold ink, which of the limits at or above the assessment share have no assessment on file, and the 3-year alpha after fees of the most used, each figure toned ahead or behind. Beside it, a table counts the limits over, to assess and within and names the one used most: on MCRF Ext Asset Class, class by class (each class a link button that picks it and scrolls to its table, the chosen row on the current-row tint) with a total; on MCRF Ext WoP, for each kind (whole of portfolio, asset class, internal team), the other kinds linking to their tabs. The basis line gives total FUM, each client's part, the positions date, what Count leaves out and the assessment share. "Count" chooses what direct exposure counts: without cash (the default), with cash, or managed money only; any choice but the default is said in the statement.
- **Tipped figures:** a figure whose make-up is worth knowing carries a dotted Field Edge underline, takes focus and opens the page's one tooltip: an exposure splits into managed money, securities, cash and derivatives; a limit into its categories; a risk-based limit shows its formula with its figures.
- **Whole-of-portfolio table:** every group with $1m or more, largest use first, with exposure held directly, through derivatives and through issuance in $m to one decimal, so the parts add up to the total (each tipped with what it holds; a Margin Grey dash for none), the total, share of FUM, base limit, use bar, Use and Assessment; once a group is scored, its score and the limit after the score follow. Use reads as the status does, after any score, with "x% before score" beneath in Graphite where the score moves it; Assessment gives the status, with its last assessment's month (an amber ring once the annual review is overdue, or "None on file" where one is due) set beneath in Graphite as a link button that opens it. The score is marked "a" when assessed by the asset class team, "s" when set and "w" when a what-if, and is a link button tipped with what it rests on that opens the assessments behind it (an unscored 5 opens its what-if scores). The largest 15 show, and a "Show all" link button lists the rest. A group's name is a link button that opens it below and scrolls smoothly there; its managers and its direct exposure sit beneath the name in Graphite. Under each of the tabs' main tables, "Download this table" in the 13px size, on the right, saves it: every row, sorted and filtered as on screen, figures as numbers with their unit in the heading, marks and the line beneath a figure in columns of their own (a line that is a figure with the same words each time, such as the use before a score, as figures), and each heading with the line beneath it in brackets, without the bars or the links that only lead elsewhere; it does not print.
- **What a figure is made of:** each direct, derivative and issued figure is a button: the figure underlined like a link button, a Margin Grey chevron before it (so the digits keep their column), a Hover wash on hover; "nil" in Margin Grey where positions exist but none count. Selected, the chevron turns a quarter, the figure sets semibold over a 2px VFMC Blue underline, and the row and a new row beneath it sit on the Canvas tint as one block, set in 1.5rem: a Graphite sentence with the group and figure in semibold ink, Download CSV and Close as link buttons on the right, then a strip that sums the rows by asset class (by type for derivatives): a semibold Graphite label, then each sum as a link button, its name in ink with its count and value in Graphite, a choice set semibold over a 2px VFMC Blue underline, and "All" to clear it; then the positions as a compact table in the 13px size (words wrapping, figures on one line, the largest 12 with "Show all"), sortable like the rest, then the source in Margin Grey. Names keep the casing the data gives elsewhere, and dates are short. The asset class is the dashboard's, with the Data Layer's own wording beneath in Graphite where it differs; a contract held only in the whole-of-portfolio trades is the overlay's. Rows left out under Count are Margin Grey with "No" and the reason tipped. Derivatives list the contracts, then, under a semibold Graphite caption over a Hairline, the cash held against them, collateral and margin, at regular weight. A footer reconciles to the figure over a 1px navy rule in Graphite, with its steps in ink: for issuance, listed, not listed, less what Count leaves out; for derivatives, marked to market, collateral, margin, what VFMC is owed and anything not counted; and the bold counted total, with its share of FUM and of the limit. It takes the row's width without widening the table, and Escape or Close returns to the figure. One manager group up close repeats both tables, without Close.
- **One manager group up close:** a select lists the groups with their use. A facts row between two Hairlines, as on the Managers tab, and a sentence on what the group runs and holds and why it is one group. Then two columns: where its exposure sits, managed rows in ink and direct rows in Graphite, each with the limit applied; and, behind a Faint Rule on the right, the what-if scores. Each is a 0 to 10 range in tenths with a navy accent, its name above and its value in semibold to the right, starting at the score in force; dragging redraws everything but the sliders on the next frame, and "Put every score back" resets them. Its qualitative assessments, funds and mandates, the securities and cash its companies issue and the derivatives with them (position by position, as the whole-of-portfolio table opens them; each kind of exposure in "where its exposure sits" is a link button to its table) and its use over time follow.
- **Qualitative assessments, up close:** a sentence on how its whole-of-portfolio score is made, then a ruled list of disclosures, one for each manager and asset class, largest exposure first. Each summary row reads the class in Graphite, the manager in semibold ink, the score in Raleway bold with "of 10", when it was made and when its annual review falls due, with an amber ring once it is overdue; a chevron turns a quarter as it opens. Open, any doubt about it comes first: a Canvas panel with a 3px Watch Amber left rule, an amber ring and "May not be the correct or latest assessment." in semibold ink, then the reasons. Then a Graphite paragraph says what the score rests on (the workbook's total, or its average less 1 under the older template), what it does to the class limit and which considerations score under 5; then every consideration down the side with its category beneath (tipped with the template's explanation), its score with a 50px bar (navy on Faint Rule, the average marked by a Margin Grey tick, an amber ring under 5), the team's commentary in full and any note in the workbook in Margin Grey; then where it came from, in Margin Grey. Versions it replaced are set in beneath a Faint Rule as further disclosures. What is open stays open as the page redraws, and a manager picked from the register opens its assessment and scrolls to it.
- **Qualitative assessments register:** every assessment in force, or made after the month shown, as a table: manager (a link button; the workbook's own name beneath where it differs), asset class, month made, score (the criteria's average beneath where the workbook takes 1 off), the class limit it sets (from the quantitative limit beneath), the annual review (an amber ring and "Overdue since" once due) and a Check: the short reasons it may not be the correct or latest (an amber ring when it is in force), or "None", tipped with the reasons in full and the workbook, sheet and column. A link button lists the versions since replaced or kept for reference, in Margin Grey. Beneath it, "Scores by consideration": the considerations down the side and each assessment in force across (the manager's short name over its class code), each score centred on a tint (a Mist-blue wash at 8 and over, a faint one from 5, a Watch Amber wash under 5), tipped with the team's commentary; a Margin Grey dash where the template lacks the consideration, and the total with the template's number of criteria at the foot. The notes say how versions are kept and dated, the workbook totals that combine two classes, anything not matched, other documents in the folder and the folder itself.
- **Asset class limits:** the classes run as a row of link buttons between Hairline dots, each followed by the marks its managers hold; the chosen one is pressed, bold over a 2px VFMC Blue underline. Its table gives each manager's type (a superscript "i" when inferred), share of the class, risk input, limit (an asterisk where no risk figure exists and the cap stands), use bar, use and assessment. A manager's name opens its group up close on MCRF Ext WoP, as a manager picked from the register opens its assessment there, and its score or "Assessed" line opens that assessment. Its share of the class is a figure button, as in the whole-of-portfolio table, that opens its funds and mandates in the class beneath its row in the same form, each with its part of the use of the limit, with Download CSV and Close. A manager's return and risk row ends in an "On the Managers tab" link button; on the Managers tab, the manager's facts row names its group's use of its whole-of-portfolio limit as a link button back.
- **Return and risk contributions:** beside each tab's limits, what each row brings the portfolio, largest first. First a chart of the largest twelve (every team on MCRF Internal) over 3 years: the names right-aligned in navy with their share of FUM in Margin Grey, then two panels side by side under small Graphite heads, alpha contribution as a 12px bar either side of a Margin Grey zero rule (VFMC Blue ahead, VFMC Red behind, the figure at the bar's end in the same colour) and tracking error scaled by FUM as a navy bar from zero with its figure in Graphite; alternate rows sit on Canvas bands, and each bar has a tooltip. Then a compact table as wide as its figures (at least 52rem): share of FUM, headed "Managed, of FUM" as it is the money the row runs, and the use as the status reads it (tipped with the use before the score), then four column groups of 3 months, 1 year and 3 years under Hairline-ruled heads, each group set a little apart: alpha contribution in pp of FUM and tracking error scaled by FUM, so the return and the risk a manager brings sit side by side, then its own alpha after fees and tracking error. Alpha and contributions are toned ahead or behind as net alpha is. Every figure is tipped with its window, months, information ratio and, for a lagged-valuation class, the tracking error allowing for it, which a superscript "*" marks; a superscript "h" marks a manager held for part of the window. A bold total row adds the contributions up and gives the rows' tracking error together, tipped with the sum of each one's. A row whose returns cover under 95% of its money says how much beneath the name in Graphite; one with no returns on the Managers tab says so across the figures in Margin Grey. On MCRF Ext Asset Class it follows the class picked; on MCRF Ext WoP it lists the groups, the largest 15 with "Show all", and one group up close has its own table, manager by manager and class by class, with the group as the bold total row; on MCRF Internal each team opens into its strategies with the same chevron as the risk table.
- **Limit map:** the 20 managers using the most of any asset-class limit down the side and the classes across, each cell a button holding its use, on 2px white gaps: Canvas below 50%, a Mist tint from 50%, a Watch Amber tint from the assessment share, and Behind Wash with semibold Behind Red over the limit, which also says "over" to a screen reader. The chosen class's column carries a 2px VFMC Blue underline; hover or focus rings a cell in navy, and selecting it chooses its class.
- **History charts:** use of the limit at each month-end, one 2px line per group or team (the six using the most, one group up close, or every team), each named at its end with its latest use, the names pushed apart so they never overlap. A dashed Watch Amber line marks the assessment share and a VFMC Red line the limit, both labelled on the axis; quarter-ends are named. The chosen month-end is a dotted Margin Grey rule and its points are larger. Each point has a tooltip, and the chart says its lines' latest and highest use to a screen reader.
- **How the exposures add up:** two compact tables side by side, who holds total FUM (external managers, VFMC's own strategies and, set in 1rem in Graphite, the structure) and whose money it is; then each class's external, VFMC, structure, total, the tree's figure and the difference, a muted 0 when it ties. A class the tree does not itemise that month carries a superscript "d".
- **What the framework still needs:** a ruled table of each figure the framework needs, what stands in for it and how to close the gap, with possible links to check listed beneath in Graphite.
- **MCRF Internal:** the same brief, then each team's share of FUM, tracking error and value at risk on its own (tipped with the months behind them) and scaled, the scaled figure that sets the use in semibold, and the use bar. A chevron button opens a team into its strategies, as the Managers league does. Its alpha and tracking error, the history chart and the strategies in no team, each with the reason, follow.

### Portfolio tab
Portfolio looks for the asset mix with the most expected return for today's volatility, inside the IRMP's ranges and what can change at one review.
- **Brief:** a segmented control picks where expected returns come from: the IRMP's long-term assumptions (the default) or our record. It is hidden when no assumptions are loaded. The statement sits beside a table that splits expected return into asset class returns, alpha and volatility drag, with volatility and tracking error, for today's mix, the suggested mix and the change.
- **Frontier:** expected return against volatility. The navy curve keeps to this review's limits; the dashed Margin Grey curve may go anywhere in the ranges. Curves are named over their upper ends when the plot is at least 520px wide. Today, the suggested mix and the strategic mix are dots, as set out under Colors. The suggested mix averages resampled answers, so it can sit below the curves, and the legend says so.
- **Moves table:** each class's weight now and suggested, the change, its 10–90% range across resamples, the share of resamples that agree and the limit that binds at this review: the IRMP range, 10pp from policy when there is no range, a step at each review, the pace unlisted assets can move at, or the liquid reserve. A change that fewer than 70% of resamples agree on is Margin Grey.
- **Risk budget:** where active risk is spent beside where skill has shown: weight, tracking error, expected alpha, information ratio, share of active risk, share of skill and the gap between the two shares.

### Named Rules
**The Drill-Through Rule.** Every front-page panel, tile, decision and watch item opens the tab that holds its detail, scrolled to the right section, which flashes once. Nothing on the front page is a dead end.

**The Tooltip-Says-Where Rule.** A tooltip gives the figure, how it was measured and where it came from. It never holds the only copy of a figure the page needs; it explains one that is already there.

**The Provisional-Is-Hatched Rule.** A provisional figure is never told apart by colour or tint alone. It is hatched in a chart and marked "p" in a table, and the note says so in words.

**The One-Chosen-Month Rule.** One month drives the page. The chosen month is marked on every chart by an outline, a ▼ or a current-row wash, never by colour alone.

**The One-Chosen-Window Rule.** On the Risk, Fees and Managers tabs the chosen window joins the chosen month. It is marked by a heavier line in the rolling chart, the current-row wash in the windows tables, a shaded scorecard column and, on the Managers tab, a bold window name, never by colour alone.

**The Edge-Is-Marked Rule.** A point drawn at a chart's edge to keep the others readable is faded, dashed and named in the legend. Its own figures are never changed.

**The Label-Placement Rule.** A name sits beside its dot, clear of every other dot, every name already placed, the lines and the plot's edges. It tries the right, the left, small nudges, above, below and the four diagonals in turn. A name that fits nowhere is left off; the legend, the readout and the table still name it.

**The Official-Month Rule.** Fees, the managers' figures, the asset mix and the decisions rest on the last official month at or before the chosen one. A provisional month moves the returns and the statement, never a recommendation.

**The Shared-Scale Rule.** Bars in one column share one scale, and axis labels thin out so they never collide, always keeping zero.

**The Halo Rule.** Words that sit over a band or a line carry a 3px white halo, so they stay legible.

**The One-Motion Rule.** The only motion in the content is the drill flash on the front page, a 200ms fade of a tab's statement when its figures change (a new month, basis, window, lens or asset class), the chevrons that open a row in the Managers league and the MCRF Internal tables, a class's implementation figure on the Managers tab, a figure in the whole-of-portfolio table or a share on MCRF Ext Asset Class, or an assessment on MCRF Ext WoP, which turn a quarter over 120ms, and the smooth scroll down to a manager, group or assessment opened from a name or a dot on the Managers and MCRF tabs. Controls, the tabs among them, ease their colour over 120ms on hover; nothing else moves. Reduced motion turns all of it off.

## Do's and Don'ts

### Do:
- **Do** pair Ahead Blue and Behind Red with a sign or a word every time.
- **Do** give every urgency mark a shape as well as a colour.
- **Do** set every figure in tabular lining numerals, right-aligned, with a true minus.
- **Do** keep the front page to one 1920 by 1080 screen, a maximised browser on that screen and one A4 landscape sheet; check all three after any change to it.
- **Do** link every front-page panel to the tab behind it, and give every figure there a tooltip with its source.
- **Do** keep focus a 2px VFMC Blue outline offset 2px (6px around a chart), and white on navy.
- **Do** draw charts as hand-built SVG, with direct labels.

### Don't:
- **Don't** use drop or elevation shadows on panels, glows, or gradients as decoration. Hatching, which marks a provisional figure, is the one patterned fill, and it always carries meaning. The fade on a Managers table that scrolls sideways is the one gradient, and it says there is more to see.
- **Don't** put content in cards on any tab but the front page.
- **Don't** use the blue or red for links, headings or buttons, or set small text in VFMC Blue, Watch Amber or Level Grey.
- **Don't** round corners past 4px, except the trust pill.
- **Don't** add a chart library, a font download or a script from the web, or ship the VFMC logo or font files in the repository.
- **Don't** put real figures, manager names, IRMP text or the Manager Concentration Risk Framework's figures and committees in the code, docs or design files; official figures, the manager map, the manager groups, the framework's configuration, the qualitative assessments and the IRMP's limits stay in the git-ignored `data` folder.

### Known open items
- The direction is unconfirmed with Ben: the colours, fonts and chart rules follow VFMC's Corporate Style Guide (March 2026) and its dashboard theme, and Raleway shows only where it is installed.
- On a laptop the front page needs Ctrl and minus to fit one screen; it scrolls rather than shrinking its type.
- The rail's height depends on each month's wording. In a maximised browser on a 1080p screen it has only a few pixels to spare, so a month with longer decisions or watch lines may scroll.
- A month whose asset classes table has 13 rows, as in March and June 2025, when emerging market debt, insurance and private equity each had a row, runs 9px past a full 1080p screen and 34px past a maximised browser. The printed sheet takes it in by printing smaller.
- In print the attribution and range bars have a 7rem minimum width, so long class names wrap.
- A provisional month can show a large outlier for an unlisted class, such as private credit, until the official figure arrives; the front page names it on the headline, the watch list and the trust pill, and asks for it to be confirmed before the month is quoted.
- Attribution stops at one year.
- These choices on the Fees, Portfolio and Insights tabs were made without Ben and await confirmation: the 3 year default fee window; the IRMP's assumptions as the default source of expected returns; 36 months of record before a verdict, a move or a decision; 70% of resamples agreeing before a move is called sure; 0.05pp a year as the cost of indexing a listed class; and 0.005pp of the fund a year as the least a decision must be worth.
- These choices on the Managers tab were made without Ben and await confirmation: the 3 year default window; which funds count as one parent manager, which the manager map can correct; a holding's first month under $1m and its last month, as it is wound up, counted as a transition, and holdings named as a market exposure counted as implementation, rather than as a manager's; a class below 0.05% of the fund in most of its months left unsplit; a fair fee as up to a tenth of tracking error and a rich fee as over 0.15 of it, taking an information ratio of about 0.3 before fees as good; 36 months of record before a verdict; and no verdict for implementation or for managers in classes with absolute benchmarks.
- These choices on the MCRF tabs were made without Ben and await confirmation: VFMC's own credit and income sleeves sit with the teams that run them; a manager part-owned by a larger group counts with that group; an infrastructure or property manager whose funds span sectors counts as diversified; bond classes, emerging market debt among them, are liquid; tracking error and value at risk come from past returns, as proxies for the forward and long-run figures the framework asks for; and a limit for any class the framework does not cover is set in the local configuration. Ben asked for cash with a group's companies to be left out by default; "without cash" leaves out deposits and the bank bills and certificates of deposit those companies issue, but keeps their shares, bonds and derivatives.
- These choices on the qualitative assessments were made without Ben and await confirmation: a workbook's own total is the score, even where the older template takes 1 off the average (the framework takes the average); a version is dated by the last change to the earliest workbook holding it, unless a date is set; drafts saved the same day stay on record as earlier versions; an assessment counts from the month it was made; and the annual review falls due 12 months on. Ben asked for one assessment to apply to both a manager's asset class limit and its group's whole-of-portfolio limit; his note on managers assessed in several asset classes was cut short, so the group's score weights those assessments by exposure, and exposure none covers takes their average rather than 5.
- These choices on the MCRF tabs' alpha and tracking error were made without Ben and await confirmation: the figures are the Managers tab's (FCIM and VIF, net of fees 2), not total VFMC's; 3 months is the latest three months to the month picked, its tracking error from three monthly figures; a group takes its managers' earlier funds on the Managers tab too; a manager with two limits in one class keeps each to its own funds; contributions scale alpha and tracking error by today's share of total VFMC FUM (the money a row runs, not its companies' securities and derivatives) rather than the share held each month; the tables run largest first rather than in the limits' order; and the information ratio moved from a column to the tooltips to make room.
- These choices in the drill-downs were made without Ben and await confirmation: "cash" under Count is deposits and discount securities (bank bills and certificates of deposit), but not bonds, however short; a swap or other two-legged contract is classed by the leg VFMC receives, with the Data Layer's own class kept in the CSV; positions are as at the month-end the tabs show, and a month with no positions on file falls back to its summary rows; and the page opens on the newest month with whole-fund figures, a provisional one among them, rather than a part month the Vault has none for yet. A provisional month is not ranked against the official record.
- These choices in the second review were made without Ben and await confirmation: in a part month the MCRF tabs' alpha and tracking error end at the latest whole month, while the Managers tab follows the month; the briefs give official figures only while the Managers tab's warning stands; the securities, cash and derivatives with a group's companies count against the individual manager's limit at their liquidity, which can lift a group's blended limit; and implementation and timing is split into the refresh's own buckets.
- These choices on the front page were made without Ben and await confirmation: the External managers and MCRF limits tiles take the place of the Value added tile, whose dollars now sit under the 3-year figure; the limits tile and watch lines count exposures as MCRF Ext WoP is set to; several limits of a kind share one watch line; and a month that will not fit the printed sheet at 72% prints smaller, down to 60%, rather than running onto a second page.

- These choices on the Risk ex-ante tab were made without Ben and await confirmation: RiskManager's value at risk horizons are read from their size (the 20-year figures as one month, the one-year figure as one day) until its owners confirm them; the brief uses the one-month figures; where RiskManager's total row disagrees with its own asset classes, the classes' sums are used (duration, spread and inflation sensitivity, key rates and scenarios), as they tie to the positions; a run of the reference portfolios with no SAA TA or SAA TB figures gives way to the latest complete run, with the portfolio taken on that date; a Tracking Error dashboard day without the fund's rows takes them from its latest day with them; the latest day is provisional; the detail dates are each month-end from July 2024, the latest eight Wednesdays and the latest day; each manager keeps its six largest securities (and two by value at risk) in the detail, with every position in a file of its own; a team's forecast use of the MCRF limit takes the larger of its tracking error and its active VaR at 95% (read as one month), scaled by its share of the MCRF's total VFMC FUM at the latest month-end it has; the currency exposure of the portfolio, the SAA benchmark and each currency what-if is measured from what a 10% rise in the Australian dollar costs (9.09% of a foreign asset), so all are the fund's whole exposure on one scale, and an exposure gap's tracking error is estimated from the curve's currency volatility and combined with the fund's as the root of the sum of squares; in the liquidity view every derivative's crisis result is met from liquid assets, against the fund's own cash at call (its call money, bank cash and cash accounts less repo borrowing and term deposits, with cash in a cash trust taken as at call), with the cover if the repo kept rolling beside it; the attention list measures positioning against SAA weights with our holdings, with equity concentration from 5 points and rate risk from a quarter of a year of duration; a total return swap's exposure is its index leg (an equity beta of 0.2 or more), and short-rate futures (by type, or by name or a duration near a quarter of a year for those typed as futures) and options count at their value; the Tracking Error dashboard's correlation columns are named after the row whose 1 sits in them, and a matrix is shown only if it rebuilds the dashboard's parts of tracking error within 0.08pp and its tracking error within 12%, with the fit told at its closest look-back, as the dashboard doesn't give one; four Private Credit funds' names are given in full from the Vault's own names, in `data/exante_config.json`; a team's forecast use of its limit is fixed at the 5-year look-back, as MCRF Internal measures it, and teams are matched to MCRF Internal's names by name, fund or the MCRF's member patterns; RiskManager's first days in July 2020 are left out of the charts; the six worst scenarios lead, with the cycle-aware ones only under all scenarios; the tab's eyebrow ("Risk" over Ex-post and Ex-ante) and the 1560px breakpoint for a one-row masthead; and a figure beyond 1,000% in the Tracking Error dashboard's data is left blank.
- Not yet possible on the Risk ex-ante tab: RiskManager's active risk of the portfolio against SAA TB (the view has none, so tracking error is the Tracking Error dashboard's, against its own benchmark), expected shortfall, the external managers inside VFMC's trusts (RiskManager names the trust; splitting a trust by the MCRF's holdings, ISIN by ISIN, is a possible next step), each client's tracking error, the liquidity what-ifs, which have had no figures since April 2025, and the currency what-ifs run against the SAA benchmark, which would measure a currency change's tracking error. The cycle-aware scenarios' definitions are RiskManager's owner's to confirm; the Tracking Error dashboard's correlation labels and RiskManager's netted swap exposures are for their owners to fix; which figure the IRMP's risk appetite is set on is for Ben to say; and the notes behind the large one-day moves (March 2024's step when unlisted modelling changed, 2025's tracking-error steps) are for the team to fill in under `events`.

### Noted while documenting
- Field Edge is about 2.8:1 against the field, below the 3:1 guideline for a control boundary.
- VFMC Blue is about 3.2:1 on white and Watch Amber about 3.8:1, so both are kept to marks, bars and rules.
- The 1.625rem size token is defined but unused.
- A `.finding .flag` rule is never applied.
- The folded tables on the Returns tab keep collapsed borders, so their sticky heads lose the 1px navy rule as they scroll. Only the risk tie-out uses separate borders.
