---
name: FCIM + VIF returns dashboard
description: A paper-and-ink climate statement for net alpha, with one colour pair reserved for ahead and behind.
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
  ahead: "#0a62a0"
  behind: "#ad4400"
  ahead-fill: "rgba(10, 98, 160, 0.24)"
  behind-fill: "rgba(173, 68, 0, 0.24)"
  benchmark: "#84847d"
  even: "#8a8a84"
  fam-equities: "#6a4c93"
  fam-real: "#3f7f4f"
  fam-alternatives: "#8e3b6f"
  fam-defensive: "#7a7a2e"
  fam-vif: "#55554f"
typography:
  headline:
    fontFamily: 'Bahnschrift, "DIN Alternate", "D-DIN", "Segoe UI", system-ui, sans-serif'
    fontSize: "clamp(1.6rem, 1.25rem + 1.4vw, 2.3rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.005em"
    fontFeature: '"tnum" 1, "lnum" 1'
  title:
    fontFamily: 'Bahnschrift, "DIN Alternate", "D-DIN", "Segoe UI", system-ui, sans-serif'
    fontSize: "1.3rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  statement-lead:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "clamp(1.3rem, 1.05rem + 1.1vw, 1.95rem)"
    fontWeight: 400
    lineHeight: 1.28
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  statement:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "clamp(1.0625rem, 0.98rem + 0.4vw, 1.25rem)"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  body:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  data:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  label:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  note:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
  chart:
    fontFamily: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif'
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "normal"
    fontFeature: '"tnum" 1, "lnum" 1'
rounded:
  control: "2px"
spacing:
  gutter: "clamp(1rem, 3vw, 2.5rem)"
  content-max: "82rem"
  section: "3.5rem"
  block: "1.5rem"
  cell: "0.45rem"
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
  table-head:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
  table-cell:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    padding: "0.45rem 0.75rem 0.45rem 0"
  status-ahead:
    textColor: "{colors.ahead}"
    typography: "{typography.data}"
  status-behind:
    textColor: "{colors.behind}"
    typography: "{typography.data}"
  section-heading:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    padding: "0.3rem 0 0.4rem"
    height: "2.75rem"
  tab-selected:
    textColor: "{colors.ink}"
  decision-worth:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
  decision-worth-ahead:
    textColor: "{colors.ahead}"
    typography: "{typography.title}"
  skip-link:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.data}"
---

# Design System: FCIM + VIF returns dashboard

## Overview

**Creative North Star: "The Climate Statement"**

The page reads the way a weather service reads a month: one plain-language statement of how the month went against its normal, then the evidence. Net alpha is the anomaly and the benchmark is the normal. A paper ground, near-black ink and hairline rules carry the structure. Blue and vermillion appear only where net alpha is ahead of or behind the benchmark, and every use of them also carries a sign or a word, so the page survives black-and-white print.

The density is that of a working report. Tables are compact, sections are 3.5rem apart under a 2px ink rule, and charts are hand-built SVG with direct labels. One chosen month drives the whole page, so the statement, the periods table, the attribution and the highlighted bar always agree. Five tabs share that month, in the same paper and ink with no new colours. Insights opens the page with a brief, up to three ranked decisions, findings from every tab and one line for each asset class. Returns holds the climate statement. Risk looks back over a chosen window. Fees weighs alpha before fees against what it costs. Portfolio works out the asset mix with the most expected return at today's risk, within the IRMP's limits. The one motion in the content is a short fade when the month changes.

This is an unconfirmed builder direction. It was chosen autonomously during the build, not with the user, and he has not confirmed it. Everything below records what the build does, not what was planned.

**Key Characteristics:**
- A written statement leads; figures inside it are set in the display face at the size of the sentence, never larger.
- Ink and its greys carry the page. Blue and vermillion mean ahead and behind, and nothing else.
- Structure comes from rules, alignment and type. There are no cards and no boxes around content.
- One chosen month drives every figure, chart mark and sentence on the page. Five tabs share it, with the franking switch, the checks and the method. Fees, the asset mix and the decisions rest on the last official month at or before it, never on a provisional estimate.
- The front page argues for decisions. Each leads with what it is expected to be worth a year, then its chance of adding value, its evidence, who decides and what would change the call.
- Hand-built SVG charts on shared scales, with direct labels and no chart library.
- Built to print: A4 landscape, legible in black and white.

## Colors

A paper-and-ink palette with one two-colour pair for net alpha and a quiet set of family hues for asset classes. Contrast figures are against the paper ground.

### Primary
- **Press Ink** (#1b1b1b, `ink`): text, return lines, the 2px section rules, focus outlines and the current-month marks. About 16.8:1 on paper.

### Secondary
- **Ahead Blue** (#0a62a0, `ahead`): net alpha ahead of the benchmark: figures, bars, band words. About 6.3:1.
- **Behind Vermillion** (#ad4400, `behind`): net alpha behind the benchmark. About 5.7:1.
- **Ahead Wash** (`ahead-fill`, 24% blue) and **Behind Wash** (`behind-fill`, 24% vermillion): the shaded gap between a return line and its benchmark.

### Neutral
- **Proof Paper** (#fcfcfa, `paper`): the page ground.
- **Graphite** (#4f4f4c, `ink-2`): secondary text, column heads, SVG text. About 8:1.
- **Margin Grey** (#686864, `ink-3`): placeholders, footer, disabled text. About 5.5:1.
- **Hairline** (#d6d6d0, `hair`) and **Faint Rule** (#ebebe6, `hair-2`): rules between peers and between table rows.
- **Field White** (#ffffff, `field`) and **Field Edge** (#a9a9a2, `field-line`): select fields.
- **Hover Wash** (#f0f0ea, `hover`): hover fill, the current table row, and the chosen window's column in the risk scorecard.
- **Benchmark Grey** (#84847d, `benchmark`) and **Level Grey** (#8a8a84, `even`): benchmark bars and "in line" marks; on the Fees and Portfolio tabs, the fees line and the strategic mix.
- **Family hues**: Equities (#6a4c93, `fam-equities`), Real assets (#3f7f4f, `fam-real`), Alternatives (#8e3b6f, `fam-alternatives`), Defensive (#7a7a2e, `fam-defensive`), VIF (#55554f, `fam-vif`). Cash uses Level Grey and the overlay uses Press Ink.

### On the other tabs
No tab adds a colour.
- **Risk:** the rolling lines and correlation dots are ink and its greys, told apart by weight, dash and fill. Asset classes keep their family hues. Net alpha's fall below its high is drawn in Behind Vermillion over Behind Wash, as net alpha behind; the return's fall is Faint Rule.
- **Fees:** the running totals are alpha before fees in dashed Graphite, fees in Benchmark Grey and net alpha in ink. A fee is a cost, not a gap to a benchmark, so fee figures stay ink. A fee verdict takes the pair only when its evidence is moderate or strong, and its words always say which way.
- **Portfolio:** the frontier within this review's limits is ink and the frontier anywhere in the ranges is dashed Margin Grey. Today's mix is a paper dot in a 2px ink ring, the suggested mix is solid ink and the strategic mix is Level Grey.
- **Insights:** a decision's expected worth is Ahead Blue, with a +, only when it adds value; otherwise it is ink.

### Named Rules
**The Net-Alpha-Owns-the-Pair Rule.** Ahead Blue and Behind Vermillion mark net alpha and its parts only: never links, headings, buttons, selection, focus or decoration.

**The Sign-and-Word Rule.** The pair is almost indistinguishable to some eyes (about 1.1:1 between the two), so colour never travels alone. Every coloured figure carries its sign (+, or a true minus −) or a word such as "ahead", "behind" or "in line". Dollars coloured by their own sign carry it too, as net alpha does; in a sentence, a word such as "added", "cost" or "worth" can say which way instead.

**The Families-Step-Aside Rule.** Asset-class hues keep clear of blue and vermillion. The overlay and VIF, which are not tilts, are drawn hollow or hatched so they read as a different kind of thing.

## Typography

**Body Font:** Segoe UI, with system-ui and Helvetica Neue fallbacks.
**Display Font:** Bahnschrift, with DIN Alternate, D-DIN and Segoe UI fallbacks.
**Mono:** Cascadia Mono at 0.9em, for folder names and commands only.

**Character:** A system sans for reading and a condensed engineered face for headings and for the figures inside the statement. Everything is set in tabular lining numerals.

### Hierarchy
- **Headline** (display, 600, clamp 1.6–2.3rem, line 1.1): the page title.
- **Title** (display, 600, 1.3rem, line 1.25): section heads on a 2px ink rule, and a decision's expected worth.
- **Statement lead** (body, 400, clamp 1.3–1.95rem, line 1.28, 40ch): the first sentence of the climate statement.
- **Statement** (body, 400, clamp 1.0625–1.25rem, line 1.45, 52ch): the other sentences, in Graphite.
- **Body** (15px, line 1.5): running text and ledes, stopped at 75ch.
- **Data** (14px): table figures, buttons and fields.
- **Label** (13px, 600, Graphite): column heads, closed by a 1px ink rule.
- **Note** (13px): notes under tables and charts, readouts and the footer, stopped at 90ch.
- **Chart** (11px, Graphite): all SVG text; direct labels are 600.

### Named Rules
**The Two-Voices Rule.** The display face is for headings, for the figures inside the statement, for the "Provisional" label that heads the provisional note, and for a decision's rank and expected worth. Tables, notes, controls and charts stay in the body face.

**The Tabular Figures Rule.** Every figure uses tabular lining numerals, right-aligned in its column, with a true minus (−) for negatives and an explicit + on a positive net alpha or a dollar figure coloured by its sign.

## Layout

One column, 82rem at most, with a fluid gutter. The masthead, section rules, tables, charts and footer share the same left edge. The hero pairs the statement with the periods table; the monthly record chart sits below them. Charts that compare two things sit in a two-column grid with shared rows. Below 960px the hero and pairs go to one column; at 720px findings and method stack, section gaps close, and the first column of each table sticks.

### Named Rules
**The Statement-First Rule.** The sentence that says how the month went comes before any chart or table, and it is built from the same figures the periods table shows.

**The Single Column Rule.** Nothing is centred within the column and nothing breaks out of it.

## Elevation & Depth

The page is flat. Depth comes from rules and ink weight, not from shadows or layers.

### Shadow Vocabulary
- **selected-underline** (`inset 0 -2px 0 ink`): the selected segmented option.
- **current-cell-outline** (`inset 0 0 0 1.5px ink`): the current month in the heat grid.
- **hatched-swatch-outline** (`inset 0 0 0 1px`): the legend swatch for the overlay and VIF.

### Named Rules
**The Flat Page Rule.** Inset marks that show state are the only box-shadows. No drop shadows, glows or elevation.

## Shapes

### Named Rules
**The Rules-Not-Boxes Rule.** Divide with a horizontal rule: 2px ink for sections, 1px ink inside a table, 1px Hairline between peers. Tints are for data (bands, heat cells) and state (hover, the current row), never for panels.

**The Square Page Rule.** Only controls take a corner radius, 2px. Bars, tables, plots and blocks stay square.

## Components

### Button
A 1px ink outline, 2px corner, no fill, 2.25rem tall, 14px text. Hover adds Hover Wash, pressing adds Faint Rule, disabled is Margin Grey on a Hairline border. Focus is a 2px ink outline, 2px out.

### Segmented control
Joined outlined options. The selected one is semibold with an inset 2px ink underline, never a fill. A hidden semibold copy reserves its width so neighbours never move. Used for the franking switch, the period and range choices, the risk window, the rolling risk measure, the fee window and the Portfolio tab's source of expected returns.

### Select
Field White with a Field Edge border and a 2px corner; the border darkens to Graphite on hover.

### Statement and periods table
The statement is plain sentences; each figure with its word is one unit in the display face, in blue or vermillion for net alpha and in ink otherwise. The periods table sits beside it: ruled, right-aligned, a semibold Graphite head closed by a 1px ink rule, and a small superscript letter for a figure that was not published directly. The mark hangs outside the cell so digits stay aligned.

### Net alpha record chart
Monthly net alpha as bars on a scale with a trailing mean line. The chosen month is outlined and carries a ▼ above the bar, kept clear of the zero line and the mean. Clicking, or using the arrow keys, Shift (12 months), Home, End and Escape, moves the month; a live region announces it.

### Line charts and bands
A return line in ink, the benchmark in grey, and the gap shaded blue or vermillion. Direct labels name each line and band where there is room.

### Attribution waterfall and class bars
Waterfall rows show each part's contribution to net alpha as ahead, behind or even bars, with dashed links and a ringed total. Class bars use the family colour; the overlay and VIF are hollow.

### Heat grid
Months as small cells, tinted by size of net alpha, on 2px paper gaps; the current month has an inset ink outline.

### Provisional months
A month estimated from State Street's daily figures, until the Vault has the official one.
- **Note:** a ruled note under the controls, between two Hairlines with no fill, headed by a hatched swatch and "Provisional" in the display face. It says how far the daily figures run and how close the method came on recent official months. It is hidden in an official month.
- **Bars:** keep their usual colour under 45° paper stripes (`#prov-hatch`, 1.6px in 4px), so the colour still reads.
- **Line charts:** the stretch from the last official month to the provisional one sits on a light Hairline-striped zone (`#prov-zone`), behind the lines.
- **Tables:** a provisional figure carries a superscript "p" with its other marks, and the chart and table legends say what the hatching means.

### Tabs
Insights, Returns, Risk, Fees and Portfolio stand on the masthead rule, 2rem apart, in Graphite at 1.0625rem. The chosen tab is semibold ink on a 3px ink rule; hover takes ink over a Hairline rule, changing over 120ms as the buttons' fills do. A hidden semibold copy reserves each label's width. The arrow keys, Home and End move between tabs. Only the chosen tab's panel shows and prints; Data checks and Method and sources sit below them all. Insights opens without a hash; `#returns`, `#risk`, `#fees` and `#portfolio` open the others. A tab whose engine or data did not load is taken off the strip. Below 720px the strip closes to 1.5rem gaps and scrolls sideways rather than wrapping under the rule.

### Risk tab
The Risk tab looks back from the chosen month over a window: 1 year, 3 years (the default), 5 years or All, chosen with a segmented control.
- **Rolling risk lines:** the total's tracking error, information ratio or volatility over 1, 3 and 5 years, one line each, told apart by weight and dash: 1 year thin Margin Grey, 3 years ink, 5 years dashed Graphite. The chosen window's line is 2.6px. End labels carry the paper halo.
- **Tracking error bars:** for each source of net alpha, a hollow bar in its family colour for its own tracking error scaled by its weight, and inside it a solid bar for what it adds to the total's. A solid bar left of zero takes some off. The total's is solid ink. The space between the two is the diversification benefit.
- **Risk and return scatter:** each class's net alpha against its tracking error, as a dot in its family hue with a paper edge; the total is an ink ring. Dashed Hairline rays from zero mark information ratios of 1, 0.5 and −0.5, named at their ends. Names sit beside dots where they fit clear of the others, and the picked dot takes an ink ring.
- **Off the scale:** a class more than three interquartile ranges beyond the others is drawn on the chart's edge at 30% fill with a dashed outline. Its name stays inside the plot, the legend says "Off the scale, drawn at its edge", and its true figures stay in the table and the readout.
- **Correlation dot matrix:** the lower triangle of correlations between classes. A filled Graphite dot means the pair moved together and a ring means they moved apart; the dot's area grows with the correlation's size. A short dash marks a pair with fewer than 12 months in common. Pointing at a cell sets both class names in semibold ink.
- **Drawdowns:** each line hangs from zero at the start of the window. The return is ink over Faint Rule with the benchmark in grey; net alpha is Behind Vermillion over its wash. An ink dot and a haloed label mark the deepest fall. Provisional months sit on the provisional zone.
- **Scorecard:** every measure for each window in columns, under semibold group heads. The chosen window's column is Hover Wash with its head in ink. When the table is wider than the screen it scrolls so the chosen column sits beside the pinned Measure column.
- **Tie-out table:** inside a fold, with two header rows that stay together at the top as the list scrolls. It uses separate borders, so the heads' 1px ink rule travels with them.

### Insights tab
The front page reads every other tab and argues for what to do. Net alpha follows the chosen month; value added, the decisions and the suggested moves rest on the last official month.
- **Brief:** "Where we stand", with the month select, the provisional note and a hero: the statement beside a short table of measures. Each measure's name links to the tab that explains it, with a short note under it. The statement says in words whether active management added or cost money after fees.
- **Decisions:** up to three, ranked by expected dollars a year, the chance of adding value and how feasible the change is. The heading counts them, so it reads "Two decisions to weigh" when only two pass. Each is a ruled row in two columns, stacked below 720px.
  - The left column holds the rank in Margin Grey, the title, the expected worth in the display face with "a year, expected" in Graphite, and two lines of facts: the 80% range, the chance it adds value and the evidence; then how it would be done and who decides. A hold reads "No change".
  - The right column holds the action in semibold ink, the reasons in Graphite, the constraint, what would change the call, and a link to the tab that holds the evidence.
- **Findings:** "What the numbers say", a numbered list on Hairline rules with at most two findings from each tab. Each row starts with its tab's name as a link. The figure that carries the point is semibold, and takes the pair, with a sign or a word, only when it is alpha.
- **Scorecard:** one line for each asset class: weight and its gap to the strategic mix, net alpha for the financial year and for 3 years, the fee and its verdict, share of active risk, value added a year, the evidence over the whole record and the suggested move. A class measured against a target return rather than a market says "Target benchmark" under its name. A move that fewer than 70% of resamples agree on is Margin Grey and ends ", unsure".

### Fees tab
Fees weighs alpha before fees against what it costs, over a window to the last official month: the financial year, 1 year, 3 years (the default) or All, chosen with a segmented control.
- **Brief:** the statement beside a table of every window's fee, alpha before fees, net alpha and times covered, where the chosen window's row takes the current-row wash. The basis line says fees are measured on Net of fees 2 without franking credits.
- **Running totals:** alpha before fees, fees and net alpha added up in dollars across the window. The plot reads a month on hover and does not choose one, so it shows a crosshair; the readout names all three totals.
- **Fee map:** each class's alpha before fees against its fee, both in pp a year, as a dot in its family hue; the total is an ink ring. A thin Margin Grey whisker spans one standard error either side. A dashed Hairline diagonal, named "Pays its fee", marks alpha before fees equal to the fee, so a class above it has more than paid its fee. Only classes with 12 months or more are drawn, and off-scale classes follow the Edge-Is-Marked Rule.
- **Classes table:** fee, fees a year and their share, alpha before fees, net alpha, times covered, the verdict and the evidence. A verdict takes the pair only when its evidence is moderate or strong. A sub-label flags a fee over half the class's tracking error, and a record shorter than the window.
- **Bridge:** from alpha before fees to net alpha, less fees and plus the benchmark's fee allowance, as a waterfall table in pp and dollars a year.

### Portfolio tab
Portfolio looks for the asset mix with the most expected return for today's volatility, inside the IRMP's ranges and what can change at one review.
- **Brief:** a segmented control picks where expected returns come from: the IRMP's long-term assumptions (the default) or our record. It is hidden when no assumptions are loaded. The statement sits beside a table that splits expected return into asset class returns, alpha and volatility drag, with volatility and tracking error, for today's mix, the suggested mix and the change.
- **Frontier:** expected return against volatility. The ink curve keeps to this review's limits; the dashed Margin Grey curve may go anywhere in the ranges. Curves are named over their upper ends when the plot is at least 520px wide. Today, the suggested mix and the strategic mix are dots, as set out under Colour. The suggested mix averages resampled answers, so it can sit below the curves, and the legend says so.
- **Moves table:** each class's weight now and suggested, the change, its 10–90% range across resamples, the share of resamples that agree and the limit that binds at this review: the IRMP range, 10pp from policy when there is no range, a step at each review, the pace unlisted assets can move at, or the liquid reserve. A change that fewer than 70% of resamples agree on is Margin Grey.
- **Risk budget:** where active risk is spent beside where skill has shown: weight, tracking error, expected alpha, information ratio, share of active risk, share of skill and the gap between the two shares.

### Named Rules
**The Provisional-Is-Hatched Rule.** A provisional figure is never told apart by colour or tint alone. It is hatched in a chart and marked "p" in a table, and the note says so in words.

**The One-Chosen-Month Rule.** One month drives the page. The chosen month is marked on every chart by an outline, a ▼ or a current-row wash, never by colour alone.

**The One-Chosen-Window Rule.** On the Risk and Fees tabs the chosen window joins the chosen month. It is marked by a heavier line in the rolling chart, the current-row wash in the windows tables and a shaded scorecard column, never by colour alone.

**The Edge-Is-Marked Rule.** A point drawn at a chart's edge to keep the others readable is faded, dashed and named in the legend. Its own figures are never changed.

**The Label-Placement Rule.** A name sits beside its dot, clear of every other dot, every name already placed, the lines and the plot's edges. It tries the right, the left, small nudges, above, below and the four diagonals in turn. A name that fits nowhere is left off; the legend, the readout and the table still name it.

**The Official-Month Rule.** Fees, the asset mix and the decisions rest on the last official month at or before the chosen one. A provisional month moves the returns and the statement, never a recommendation.

**The Shared-Scale Rule.** Bars in one column share one scale, and axis labels thin out so they never collide, always keeping zero.

**The Halo Rule.** Words that sit over a band or a line carry a 3px paper halo, so they stay legible. Without it the band words fall to about 4:1.

**The One-Motion Rule.** The only motion in the content is a 200ms fade of the statement when the month changes. Controls, the tabs among them, ease their colour over 120ms on hover; nothing else moves. Reduced motion turns both off.

## Do's and Don'ts

### Do:
- **Do** pair Ahead Blue and Behind Vermillion with a sign or a word every time.
- **Do** set every figure in tabular lining numerals, right-aligned, with a true minus.
- **Do** open each section on a 2px ink rule and divide inside it with 1px rules.
- **Do** mark selection with semibold text and the inset ink underline.
- **Do** keep focus a 2px ink outline offset 2px (6px around a chart).
- **Do** draw charts as hand-built SVG, with direct labels.
- **Do** keep a figure at the size of its sentence.

### Don't:
- **Don't** use drop or elevation shadows, glows, or gradients as decoration. Hatching (the overlay and VIF swatches, and provisional figures) is the one patterned fill, and it always carries meaning.
- **Don't** put content in cards or tinted panels.
- **Don't** use blue or vermillion for links, headings, buttons, selection or focus.
- **Don't** round corners past 2px or use pills.
- **Don't** add a chart library, a font download or a script from the web.
- **Don't** put real figures or IRMP text in the code, docs or design files; official figures and the IRMP's limits stay in the git-ignored `data` folder.

### Known open items
- The direction is unconfirmed with the user.
- Print has not been verified on paper or in a PDF.
- On a phone, the sub-label in the clients table total row wraps to three lines.
- Attribution stops at one year.
- These choices on the Fees, Portfolio and Insights tabs were made without the user and await confirmation: the 3 year default fee window; the IRMP's assumptions as the default source of expected returns; 36 months of record before a verdict, a move or a decision; 70% of resamples agreeing before a move is called sure; 0.05pp a year as the cost of indexing a listed class; and 0.005pp of the fund a year as the least a decision must be worth.

### Noted while documenting
- Field Edge is about 2.3:1 against the field, below the 3:1 guideline for a control boundary.
- Without the halo, band words on the washes measure about 4.3:1 (ahead) and 4.0:1 (behind).
- The 1.625rem size token is defined but unused, and the 1.0625rem token sets only the tabs, the decision ranks and the "Month by month" sub-head.
- The benchmark line and its dot stroke use two hard-coded greys that are not tokens.
- A `.finding .flag` rule is never applied.
- The folded tables on the Returns tab keep collapsed borders, so their sticky heads lose the 1px ink rule as they scroll. Only the risk tie-out uses separate borders.
