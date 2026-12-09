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
    fontSize: "clamp(1.3rem, 1.05rem + 1.1vw, 1.95rem)"
    fontWeight: 400
    lineHeight: 1.28
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  statement:
    fontFamily: 'Arial, Helvetica, "Segoe UI", system-ui, sans-serif'
    fontSize: "clamp(1.0625rem, 0.98rem + 0.4vw, 1.25rem)"
    fontWeight: 400
    lineHeight: 1.45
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

The dashboard opens on one landscape page that an investment committee can read in a minute. It says how far ahead of its benchmark the fund is after fees, where that came from, what it cost in fees and risk, where each asset class sits in its IRMP range, and the three decisions worth making. Exceptions come first: the big figure, the red and blue marks and the watch list point at what needs a decision, and everything that is on track stays quiet. Every figure ties to the Vault, and every panel opens the tab that holds its detail.

The page wears VFMC's colours. A full-width navy bar carries the title, the tabs and the page's actions. On the front page, white panels sit on a pale blue-grey canvas with hairlines inside them; the three decisions sit on navy in a rail down the right. VFMC blue means net alpha ahead of the benchmark and VFMC red means behind, and each always comes with a sign or a word. The other six tabs keep the working-report form of earlier versions: white paper, navy ink, section rules and compact tables, now in the same VFMC colours. Charts are hand-built SVG with direct labels. Motion is kept to a short flash on a panel reached from the front page, a quick fade as a statement's figures change, and, on the Managers tab, a turning chevron and a smooth scroll to a chosen manager.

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
- **Insights:** a decision's expected worth is Ahead Blue, with a +, only when it adds value; otherwise it is navy.

### Named Rules
**The Net-Alpha-Owns-the-Pair Rule.** Blue and red mark net alpha and its parts, and a class outside its range: never links, headings, buttons or decoration. VFMC Blue also draws the chosen tab's rule, the focus ring, the drill flash and the underline beneath a chosen window or asset class name on the Managers tab, which are brand marks, not figures.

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
- **Statement lead** (body, 400, clamp 1.3–1.95rem, line 1.28, 40ch): the first sentence of the statement on the Returns tab.
- **Statement** (body, 400, clamp 1.0625–1.25rem, line 1.45, 52ch): its other sentences, in Graphite.
- **Body** (15px, line 1.5): running text and ledes, stopped at 75ch.
- **Data** (14px): table figures, buttons and fields on the other tabs.
- **Label** (13px, 600, Graphite): column heads, closed by a 1px navy rule.
- **Note** (13px): notes, readouts, legends, the footer, and every table and tooltip on the front page.
- **Chart** (11px, Graphite): all SVG text; direct labels are 600.

### Named Rules
**The Two-Voices Rule.** Raleway is for headings, the hero and tile figures, the decision ranks and worths, the figures inside a statement and the "Provisional" label. Tables, notes, controls, tooltips and charts stay in Arial.

**The Tabular Figures Rule.** Every figure uses tabular lining numerals, right-aligned in its column, with a true minus (−) for negatives and an explicit + on a positive net alpha or a dollar figure coloured by its sign.

## Layout

The navy bar runs to the window's edges and holds its contents to the page's column, so the tabs never move between tabs. On windows 1300px and wider the bar is one row: title, tabs, actions. Below it a light strip says what the figures are and when they were pulled; on the front page it also holds the month, the franking switch and the trust pill.

**The front page** is a grid of white panels on the canvas, up to 120rem wide, with 0.75rem gaps. The main area has three rows: the headline panel beside the monthly record (8 to 6, with the headline's table and the record sharing the space 8:5:6); four tiles across; then attribution beside the asset classes table. The decisions rail sits on the right, between 21rem and 25.5rem wide (25.5rem on a 1920px screen, fixed at 24rem in print), holding the decisions, the watch list and the sources line. The data checks, the method and the footer stay with the other tabs.

It fits one 1920 by 1080 screen. In any window 1280px or wider and shorter than 1080px the same page is set tighter, down to a 1.35 line height in the rail, so a maximised browser on a 1080p screen fits too, with or without the taskbar; a laptop still needs Ctrl and minus to see the last rows without scrolling. Narrower windows reflow rather than shrink: at 1279px the rail moves under the panels in two columns, at 1100px the panels stack, at 960px the tiles go two across, at 720px everything is one column, and at 480px the drawings that repeat a figure give way so no table scrolls sideways. The headline and attribution panels also adapt to their own width, so a narrow panel wraps a label before it loses a column.

**The other tabs** keep one column, 82rem at most, with a fluid gutter. Section heads, tables, charts and the footer share the left edge. The Returns hero pairs the statement with the periods table; charts that compare two things sit in a two-column grid with shared rows. Below 960px pairs go to one column on screen, though paper keeps them two across; at 720px section gaps close and the first column of each table sticks; at 480px the Managers tables drop the line under each name and wrap long names in a narrower column. In print a heading stays with what follows it, notes stay with their table, and the Managers tab's short tables print whole.

### Named Rules
**The One-Sheet Rule.** The front page prints on one A4 landscape sheet at 72% scale, laid out as it is on a desktop with the rail fixed at 24rem. On paper the attribution takes a wider share of its row (the panels split 9:5:5) so its title holds one line, the headline figure keeps 12rem for its caveats, and the in-table charts are as short as in a short window. The script draws its charts at the printed width before printing, so nothing is squeezed, and the drill links, tooltips and readouts are left off the paper. Paper has no tooltips, so a printed line under the asset classes table says what share of the fund and of its tracking error the rows cover. The sheet drops the page's bottom padding, which Chrome would otherwise keep with the panels, pushing them all onto a second sheet.

**The Exceptions-First Rule.** What needs a decision is marked and ranked; what is on track is quiet. A front-page panel earns its place by answering a committee question, not by showing data.

**The Statement-First Rule.** On the Returns tab, the sentence that says how the month went comes before any chart or table, and it is built from the same figures the periods table shows.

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
The navy bar holds the brand mark (three rising bars in sky, blue and white), the title in Raleway, the tabs and the actions. The tabs (Overview, Insights, Returns, Risk, Fees, Managers and Portfolio) sit 1.6rem apart in pale blue-grey; the chosen tab is bold white over a 3px VFMC Blue rule along the bar's foot, and hover takes white over a faint white rule, easing over 120ms. A hidden bold copy reserves each label's width. The arrow keys, Home and End move between tabs. The front page opens without a hash; `#insights`, `#returns`, `#risk`, `#fees`, `#managers` and `#portfolio` open the others. A tab whose engine or data did not load is taken off the strip. Below 720px the strip scrolls sideways rather than wrapping. The bar's buttons have a white outline at 55%, and focus there is a white ring.

### Button
A 1px navy outline, 2px corner, no fill, 2.25rem tall, 14px text. Hover adds Hover Wash, pressing adds Faint Rule, disabled is Margin Grey on a Hairline border. Focus is a 2px VFMC Blue outline, 2px out.

### Segmented control
Joined outlined options. The selected one is semibold with an inset 2px navy underline, never a fill. A hidden semibold copy reserves its width so neighbours never move. Used for the franking switch, the attribution period, the period and range choices, the risk window, the rolling risk measure, the fee window, the Portfolio tab's source of expected returns, and on the Managers tab the window, whether to rank managers or funds, the league's lens and the measure in a manager's record. The managers' window has six options, so below 480px it wraps onto two lines. On the front page the options are 13px text, 1.75rem tall in the panels and 1.9rem in the context strip.

### Select
Field White with a Field Edge border and a 2px corner; the border darkens to Graphite on hover.

### Trust pill
In the context strip: a round-ended chip with a navy dot that says the data checks passed, or an amber dot when one needs a look. It opens the checks on the Returns tab. While a provisional month has figures that stand out from their records, the pill counts them too ("1 estimate to confirm"), its dot becomes the red act diamond, as on the headline, and it opens the month's attribution instead.

### Front-page panel
A white card with a 1px Faint Rule edge and a 4px corner, 0.7rem by 0.9rem inside. Its head holds a Raleway title and, on the right, a quiet link with an arrow to the tab behind it. Tables inside use 13px figures on tighter rows. A row or figure with a tooltip shows a help cursor, and a table row with one takes the canvas on hover.

### Headline panel
The financial-year net alpha as the hero figure, in Ahead Blue or Behind Red with its sign, above what it was measured against and its dollars. Dollars are always in millions, so they compare at a glance. While the month is provisional, the label carries the hatched "Provisional" tag and a line gives the official figure to the last month-end; a figure that stands out from its record, such as an unlisted class's daily estimate, is named beneath with a red act diamond and its share of net alpha, led by "Of which" because the financial year includes it, and opens the month's attribution. Beside it, a table of the month, the financial year, 1 year and 3 years (a year), each with its return, benchmark, net alpha, a bullet bar and the dollars it added. The bullets share one scale: a blue, red or grey bar from zero over a Faint Rule track, with a 2px navy tick for the IRMP target on the 3-year row; a provisional figure is hatched. Each period name opens the matching view on the Returns tab. Under both, one or two plain sentences say how the month went, and where it ranks in the record once it is official.

### Tiles
Four across: net alpha over 3 years, the value it added a year ("Value added, 3 years"), tracking error over 3 years and the fees paid. Each has a label with the month it runs to (hatched and marked provisional when that month is, with the official figure in its context line) and an arrow to the tab behind it, a Raleway figure, a sparkline of the last three years and one line of context. Each tile is a link; hover darkens its edge to Margin Grey. The sparklines are a navy line; the three that follow one figure end in a dot at the latest point, and a provisional stretch sits on the provisional zone. The two net alpha lines shade against zero in the ahead and behind fills, with the IRMP target as a dashed Margin Grey level; the fees line pairs alpha before fees (Margin Grey) with net alpha (navy), with the fees as a Faint Rule wedge between them. The fees tile names its window ("Fees paid, 3 years", or "since" the first month of fee figures until there are three years of them) and says "franking excluded" when franking is on, as fees are charged on that basis. Its context gives the fees as a share of the fund and how many times alpha before fees covered them, and its tooltip walks from alpha before fees to net alpha: net alpha, plus fees, less what the benchmarks allow for fees.

### Attribution panel
The parts of net alpha for the month, the financial year or one year, chosen with a segmented control. Rows are grouped under "Selection, by asset class" and "Allocation and other effects", each class with its family swatch, and the figures column is headed "pp of fund", as each row is its share of the fund's net alpha. Each row is a blue, red or grey waterfall bar on a shared scale with a dashed link back to where it picked up, ending in a navy-outlined total that is the net alpha for the period. The overlay's swatch is hollow, as it is not an asset class, and in a provisional period the bars are hatched and the note beneath says what the rows add up to. Each source opens the attribution on the Returns tab for that period.

### Asset classes table
One row per class, with a family swatch, its weight, where it sits in its IRMP range, its net alpha over the financial year and over 3 years, a fee verdict (alpha before fees against the fee) and its share of tracking error. The range glyph sits on each row's own scale: a Mist band edged in Margin Grey on a hairline track, a navy tick for the strategic weight and a navy dot for today's weight. Near an edge the dot turns amber inside an amber ring; outside the range it becomes a red triangle. When a decision includes the asset mix, a Graphite arrow runs to the suggested weight. On moderate or strong evidence, a fee verdict is in Ahead Blue where alpha before fees covered the fee and in Behind Red where it fell short, and a key beneath says which colours are in use. A class whose benchmark is partly inflation or cash plus a margin keeps its verdict but in ink, since some of its gap is the market rather than the managers. The overlay and any class the fund does not hold are left out, so the Weight and Risk heads carry tips saying what the rows shown add up to. Each class name opens the asset classes table on the Returns tab for the financial year to date.

### Decisions rail
VFMC navy with a 4px corner, holding up to three decisions. Each is numbered in Raleway in VFMC Sky and titled in white. Under the title: the dollars a year it is expected to add, in Raleway bold sky (or pale red if negative), with the chance it adds value in the pale blue-grey; then a small range bar on the scale the decisions share, a sky line capped at the low and high cases with a white dot for the middle case, over a faint white track with a tick at zero; then how strong the evidence is and how soon it can be made. A hold says why on its face, after "No change". While the month is provisional the heading adds "official to …", as the asset classes heading does, since the decisions rest on official figures. When one person or body decides them all, the note beneath names them once ("For the CIO to decide."), followed by "Estimates before transition costs and tax." unless every decision is a hold; otherwise each decision says who decides. Each title opens the decisions on the Insights tab.

### Watch list
A white panel of short lines, most pressing first, each led by its shape mark (act, watch, note or information) and each linked to the tab that explains it. When nothing needs action, the first line says so with an information dot and names what is on track. A key in the head names the marks in use. While a month is provisional, a figure that stands out from its record leads the list with its return against its benchmark and why it stands out, and asks for it to be confirmed before quoting; the IRMP's 3-year target is judged on official figures only. When net alpha falls short of that target, the line gives the information ratio the target needs at today's tracking error against the one achieved, as one for the next IRMP review. A class whose benchmark is partly inflation or cash plus a margin, and which lags over 3 years, takes a watch ring as one for the asset class review, since some of its gap is the market.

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

### Risk tab
The Risk tab looks back from the chosen month over a window: 1 year, 3 years (the default), 5 years or All, chosen with a segmented control.
- **Rolling risk lines:** the total's tracking error, information ratio or volatility over 1, 3 and 5 years, one line each, told apart by weight and dash: 1 year thin Margin Grey, 3 years navy, 5 years dashed Graphite. The chosen window's line is 2.6px. End labels carry the white halo.
- **Tracking error bars:** for each source of net alpha, a hollow bar in its family colour for its own tracking error scaled by its weight, and inside it a solid bar for what it adds to the total's. A solid bar left of zero takes some off. The total's is solid navy. The space between the two is the diversification benefit.
- **Risk and return scatter:** each class's net alpha against its tracking error, as a dot in its family hue with a white edge; the total is a navy ring. Dashed Hairline rays from zero mark information ratios of 1, 0.5 and −0.5, named at their ends. Names sit beside dots where they fit clear of the others, and the picked dot takes a navy ring.
- **Off the scale:** a class more than three interquartile ranges beyond the others is drawn on the chart's edge at 30% fill with a dashed outline. Its name stays inside the plot, the legend says "Off the scale, drawn at its edge", and its true figures stay in the table and the readout.
- **Correlation dot matrix:** the lower triangle of correlations between classes. A filled Graphite dot means the pair moved together and a ring means they moved apart; the dot's area grows with the correlation's size. A short dash marks a pair with fewer than 12 months in common. Pointing at a cell sets both class names in semibold navy.
- **Drawdowns:** each line hangs from zero at the start of the window. The return is navy over Faint Rule with the benchmark in grey; net alpha is Behind Red over its wash. A navy dot and a haloed label mark the deepest fall. Provisional months sit on the provisional zone.
- **Scorecard:** every measure for each window in columns, under semibold group heads. The chosen window's column is Hover Wash with its head in navy. When the table is wider than the screen it scrolls so the chosen column sits beside the pinned Measure column.
- **Tie-out table:** inside a fold, with two header rows that stay together at the top as the list scrolls. It uses separate borders, so the heads' 1px navy rule travels with them.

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
- **Bridge:** "From the managers to net alpha" is a waterfall table in pp and dollars. For the whole fund it runs from external managers against their own benchmarks, their benchmarks' fit against the class benchmarks, and managers in classes with absolute benchmarks against the class benchmark alone; through VFMC's overlay, its portfolios and implementation and timing; to asset allocation and the attribution's other steps. The last step closes on the official figure, so the bridge always ties. Within one class it ends at the class's alpha, after the rest of the class and compounding; a class held for only part of the window, or too thinly to split, shows only what its managers added. Implementation and timing holds what no manager owns: transitions, among them a holding's first month under $1m and its last month as it is wound up; cash and currency hedges; holdings named as a market exposure, such as futures sleeves; and the trust costs and timing taken up when VFMC's own trusts are looked through.
- **Asset classes:** each class's count of external managers and official alpha beside what its external managers, VFMC strategies and implementation added within it and the rest, in pp of the class; then what its managers added to the whole fund in pp and dollars, drawn as a bar on one scale. Each class name is a link button that narrows the tab to it, and the chosen class's row takes the current-row wash. A class with an absolute benchmark says so under its name. A class held for only part of the window, or below 0.05% of the fund in most of its months, is not split: its four cells become one in Margin Grey, "Held n of N months" or "Too small to split".
- **Contributors and detractors:** two tables side by side, "Largest contributors" and "Largest detractors", the ten external managers or funds that added and cost the most, each under its own caption with the rank in Margin Grey down the left and its bars on one shared scale. "By" ranks managers or funds. VFMC's own strategies and implementation are in the bridge, not ranked; a note counts how many external managers added value and how widely the money is spread among them.
- **Active risk:** "Where the active risk comes from" is the Risk tab's tracking error bars, by manager or fund: a hollow bar in the family hue for its tracking error on its own, scaled by its weight, and inside it a solid bar for what it adds to the total. A manager across several classes is Margin Grey and the total is navy. The fifteen largest are named; the rest are summed in one row and the fund's own decisions follow, both in regular-weight Graphite. A bar beyond the scale is cut short by two paper-white strokes, which the legend names "Beyond the scale, cut short". An asterisk in Margin Grey marks a tracking error read from lagged valuations; its tooltip gives the figure allowing for them. Below, "How the largest risk takers' bets move together" is the Risk tab's correlation dot matrix for the ten managers adding the most active risk.
- **Every manager:** the league, largest first, with "Show" choosing its columns (value added, returns, risk or fees) and "By" choosing managers or funds. It lists the largest 20, and a "Show all" link button lists the rest. A chevron button opens a manager into its asset classes, where it runs more than one, or its funds; it turns a quarter as the row opens, and each layer is set in 1.5rem further, at regular weight. "Whole record" gives each manager's verdict in words, with the evidence on hover; a note says a verdict needs three years and that by luck alone about one manager in seven without skill would read "Likely adding", and as many "Likely costing", so those are leanings.
- **Fees for the risk:** "Are the fees fair for the risk?" pairs two maps of the managers in asset classes with relative benchmarks and a year of figures, one dot for each manager in each class, in the class's family hue, with the eight largest named. The left plots the fee of each external manager that shows one against its tracking error, with rays from zero for a fair fee (a tenth of the tracking error) and a rich fee (0.15 of it); its upper-left corner is named "Rich for the risk" and its lower-right "Fair for the risk", in Margin Grey with the white halo, set in from the corner until clear of the dots and left off if no place is. The right plots every such manager's net alpha against its tracking error, with rays at information ratios of 0.5 and −0.5. Each ray's name sits by its end, on whichever side is clear of the dots and the plot's edges, and the dots' names keep clear of it. The arrow keys read the dots; clicking one, or pressing Enter on it, opens that manager below. Off-scale dots follow the Edge-Is-Marked Rule. Beneath, the fifteen largest fees, each with the information ratio needed just to earn it and its band in words: "Low cost", "Fair for the risk", "Dearer than fair", "Rich for the risk", or "Net above gross" where the Vault's net return beats its gross, which is a question for the data, not a fee.
- **Across asset classes:** a heat table of the managers that run money in more than one class: what each added to the whole fund in each class, tinted blue or red by size, with an en-dash in Margin Grey where it holds nothing. Each class's swatch sits above its name, and the semibold total carries its dollars beneath.
- **One manager up close:** a select lists every manager, grouped by kind. Under it, a row of facts between two Hairlines (Graphite labels over semibold navy values), then its record in plain sentences in Graphite at the statement's smallest size, 17px, where each figure is semibold. "Its record, month by month" shows the value it added in dollars, its return against its own benchmark over each 12 months, or its drawdown, chosen with a segmented control; the drawdown is Behind Red over Behind Wash, as on the Risk tab. Then its figures over each window and its funds. A window that holds no more of its months than the one before says so in Margin Grey, "Held n months; see 3 years", rather than repeating the figures, and a manager measured against its class benchmark rather than one of its own says it is not judged.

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

**The One-Motion Rule.** The only motion in the content is the drill flash on the front page, a 200ms fade of a tab's statement when its figures change (a new month, basis, window, lens or asset class), and two on the Managers tab: the league's chevron, which turns a quarter over 120ms as a row opens, and the smooth scroll down to a manager opened from a name or a dot. Controls, the tabs among them, ease their colour over 120ms on hover; nothing else moves. Reduced motion turns all of it off.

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
- **Don't** put real figures, manager names or IRMP text in the code, docs or design files; official figures, the manager map and the IRMP's limits stay in the git-ignored `data` folder.

### Known open items
- The direction is unconfirmed with Ben: the colours, fonts and chart rules follow VFMC's Corporate Style Guide (March 2026) and its dashboard theme, and Raleway shows only where it is installed.
- On a laptop the front page needs Ctrl and minus to fit one screen; it scrolls rather than shrinking its type.
- The rail's height depends on each month's wording. In a maximised browser on a 1080p screen it has only a few pixels to spare, so a month with longer decisions or watch lines may scroll.
- In print the attribution and range bars have a 7rem minimum width, so long class names wrap.
- A provisional month can show a large outlier for an unlisted class, such as private credit, until the official figure arrives; the front page names it on the headline, the watch list and the trust pill, and asks for it to be confirmed before the month is quoted.
- Attribution stops at one year.
- These choices on the Fees, Portfolio and Insights tabs were made without Ben and await confirmation: the 3 year default fee window; the IRMP's assumptions as the default source of expected returns; 36 months of record before a verdict, a move or a decision; 70% of resamples agreeing before a move is called sure; 0.05pp a year as the cost of indexing a listed class; and 0.005pp of the fund a year as the least a decision must be worth.
- These choices on the Managers tab were made without Ben and await confirmation: the 3 year default window; which funds count as one parent manager, which the manager map can correct; a holding's first month under $1m and its last month, as it is wound up, counted as a transition, and holdings named as a market exposure counted as implementation, rather than as a manager's; a class below 0.05% of the fund in most of its months left unsplit; a fair fee as up to a tenth of tracking error and a rich fee as over 0.15 of it, taking an information ratio of about 0.3 before fees as good; 36 months of record before a verdict; and no verdict for implementation or for managers in classes with absolute benchmarks.

### Noted while documenting
- Field Edge is about 2.8:1 against the field, below the 3:1 guideline for a control boundary.
- VFMC Blue is about 3.2:1 on white and Watch Amber about 3.8:1, so both are kept to marks, bars and rules.
- The 1.625rem size token is defined but unused.
- A `.finding .flag` rule is never applied.
- The folded tables on the Returns tab keep collapsed borders, so their sticky heads lose the 1px navy rule as they scroll. Only the risk tie-out uses separate borders.
