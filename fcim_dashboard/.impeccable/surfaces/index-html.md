---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# FCIM + VIF returns dashboard

## Scope and mode

The single page in this folder: `index.html` with `styles.css`, `app.js`, `fcim_calc.js`, `fcim_charts.js`, `fcim_risk.js`, `fcim_fees.js`, `fcim_managers.js`, `fcim_portfolio.js`, `fcim_insights.js` and `fcim_overview.js`, in seven tabs: Overview, Insights, Returns, Risk, Fees, Managers and Portfolio. Operate mode. The team reviews the pool's returns each month and takes decisions from them, so scanability, consistency and print fidelity come before expression.

## Audience and job

Portfolio Risk & Solutions analysts at their desks during the monthly review, the colleagues who receive a printed or PDF copy, and the people who decide on the asset mix and on managers.

Their job:
- see how the month, the financial year to date, one year and three years compare with the benchmark, net of fees;
- see which asset classes earned or cost net alpha, and by how much;
- see how much active risk the pool takes, where it comes from, how the classes move together and how far net alpha has fallen;
- see whether each asset class earns its fees, and where fees are worth paying;
- see which managers add value to their asset class and to the whole fund, which take its active risk, and whether each one's fee is fair for that risk, by parent manager across funds and asset classes;
- see how the asset mix could earn more for the same risk within the IRMP's limits and the pace unlisted assets can move;
- leave with up to three decisions worth taking, how sure the record is, who decides and what would change the call;
- take the whole picture into the committee on one screen or one printed page;
- trust the figures because the page shows how they tie to the Vault.

## Task flow and content

The Overview tab opens the page, on one screen at 1920 by 1080 (full screen or in a maximised browser) and one A4 landscape sheet in print:
1. **Net alpha after fees.** The financial year to date as the hero figure in pp and dollars, beside the month, financial year, one year and three years as bullets on one scale, with the IRMP target on the three-year row, and one or two sentences on the month.
2. **Net alpha each month.** The last three years of the Returns tab's bar record, with the 12-month average; a click moves the month.
3. **Four tiles.** Net alpha over three years, the dollars a year it added, tracking error with the information ratio, and fees paid, each with a three-year sparkline.
4. **Where net alpha came from.** A compact waterfall for the month, the year to date or one year, closing to the official figure.
5. **Asset classes.** Weight in the IRMP range as a glyph, net alpha for the year to date and three years, the fee verdict and the share of tracking error.
6. **The decisions rail.** The top three decisions on navy, each with dollars a year, an 80% range bar, evidence and timing, with who decides named once beneath when it is the same for all; then the watch list, most pressing first; then the sources line.
Every figure has a tooltip with its basis, and every panel, row and tile links to the tab with the detail, which flashes once on arrival.

The Insights tab sets out the decisions and findings in full:
1. **Where we stand.** A statement of net alpha and of what active management added or cost after fees, beside a short table of measures, each linked to the tab that explains it.
2. **Decisions to weigh.** Up to three decisions, ranked by expected dollars a year, the chance of adding value and how feasible the change is. Each gives its 80% range, its evidence, the constraint, how it would be done, who decides, what would change the call and a link to its evidence.
3. **What the numbers say.** Up to two findings from each tab.
4. **Each asset class on one line.** Weight against the strategic mix, net alpha, the fee and its verdict, share of active risk, value added, evidence and the suggested move.

The Returns tab:
1. **Statement and periods.** A written statement of how the chosen month went, beside a ruled table of return, benchmark and net alpha for the month, financial year to date, one year and three years.
2. **Monthly net alpha.** A bar record of net alpha by month, with a trailing mean and the chosen month marked; the keyboard moves the month.
3. **Year to date.** Month by month through the financial year, return against benchmark.
4. **Attribution.** A waterfall of what each class added to net alpha, over the month, year to date or one year.
5. **Classes.** Each class's return against its benchmark, with a heat grid of monthly net alpha.
6. **Rolling three years.** Return, benchmark and net alpha over time.
7. **Clients and State Street.** Supporting sections.

The Risk tab looks back from the same month over a chosen window:
1. **Risk in brief.** The total's tracking error, net alpha, information ratio and deepest fall, a table of every window, and a chart of rolling 1, 3 and 5 year tracking error, information ratio or volatility.
2. **Where tracking error comes from.** Each source's own tracking error scaled by its weight, its contribution to the total's, the diversification benefit between them and the contribution in $m a year.
3. **Asset classes' risk and return.** A scatter of net alpha against tracking error with lines of equal information ratio, and a table.
4. **How the asset classes move together.** Correlations between the classes' net alphas and between their returns.
5. **Drawdowns.** Falls below the high for the return, the benchmark and net alpha.
6. **Scorecard.** Every measure for each window side by side.
7. **Ties to the Vault's own risk figures.** The method checked against the Vault's published risk figures for single holdings.

The Fees tab looks back from the last official month over a chosen window:
1. **Fees in brief.** A statement of the fees paid and the alpha they bought, and a table of every window: the fee, alpha before fees, net alpha and times covered, in pp a year.
2. **Alpha and fees added up.** Running dollar totals of alpha before fees, fees and net alpha across the window.
3. **Is each asset class earning its fee?** A map of alpha before fees against the fee, with one standard error either side and a "Pays its fee" diagonal, and a table of fees, times covered, verdicts and evidence.
4. **From alpha before fees to net alpha.** A bridge: less fees, plus the benchmark's fee allowance.

The Managers tab looks back from the last official month over a chosen window, for the whole fund or one asset class:
1. **Managers in brief.** What external managers, VFMC's own strategies and implementation and timing added, in pp and dollars, how many external managers beat their own benchmarks, the largest contributor and detractor and how much of tracking error the managers' positions make; a table of every window, and a chart of each one's dollars added through the window.
2. **From the managers to net alpha.** A bridge through asset allocation and the benchmark mix to the official net alpha, or, for one class, to the class's alpha.
3. **What the managers added in each asset class.** Each class's alpha split into its managers, VFMC and implementation, and what its managers added to the whole fund.
4. **Largest contributors and detractors.** The ten that added most and the ten that cost most, by parent manager or by fund.
5. **Where the active risk comes from.** The fifteen largest risk takers, the rest and the fund's own decisions: tracking error scaled by weight beside its contribution and how much other bets offset, with a matrix of how the ten largest move together.
6. **Every manager.** Each parent manager or fund, largest first, through four lenses (value added, returns against its own benchmark, risk and fees); a parent manager opens to its asset classes or its funds.
7. **Are the fees fair for the risk?** Maps of fee against tracking error and net alpha against tracking error, and a table of the fifteen largest fees.
8. **Managers across asset classes.** A heat table of what each manager in more than one class added to the whole fund in each.
9. **One manager up close.** Its facts, a verdict on its whole record, its value added, rolling 12-month relative return or drawdown month by month, every window, and each of its funds.

The Portfolio tab works from the last official month:
1. **The asset mix in brief.** A statement and a table that splits expected return into asset class returns, alpha and volatility drag, with volatility and tracking error, for today's mix and the suggested mix.
2. **Expected return against volatility.** The frontier within this review's limits and within the ranges alone, with today's, the suggested and the strategic mixes.
3. **Moves the record supports.** Each class's suggested change, its range across resamples, how many resamples agree and the limit that binds.
4. **Where to spend active risk.** Each class's share of active risk against its share of skill.

Below every tab: the data checks that tie the figures to the Vault, and the method and sources.

Actions:
- switch tabs; the Overview opens without a hash, and `#insights`, `#returns`, `#risk`, `#fees`, `#managers` and `#portfolio` open the others;
- follow a figure, row, tile, finding, measure or decision to the tab that holds its evidence;
- choose the month, which every tab shares;
- switch ESS franking credits on or off (the default includes them);
- choose the risk window: 1 year, 3 years (the default), 5 years or All;
- switch the rolling risk chart between tracking error, information ratio and volatility;
- choose the fee window: the financial year to date, 1 year, 3 years (the default) or All;
- on the Managers tab, choose the window (the month, the financial year to date, 1 year, 3 years by default, 5 years or All) and the whole fund or one asset class; show the ranking and the risk table by parent manager or by fund; switch the league between value added, returns, risk and fees, open a parent manager to its classes or funds, and show every manager; pick a manager, or select one by its name in any table or by its point on either map (a click, or Enter), and switch its record between value added, rolling 12-month relative return and drawdown; select a class's name to look within it, or a window's name to move to it;
- choose where expected returns come from: the IRMP's long-term assumptions (the default) or the record;
- print or save as PDF (the tab on screen prints); download the Excel check file.

## Constraints

- **Official figures only.** Every figure comes from the VFMC Data Layer and must tie to the official numbers. Figures live only in the git-ignored `data` folder.
- **Decisions rest on official months.** Fees, the managers' figures, the asset mix and the decisions use the last official month at or before the chosen one, never a provisional estimate.
- **The IRMP stays private.** Its limits are read from a git-ignored file in `data`, filled in from a committed template. No IRMP text or figure is committed.
- **Manager names stay private.** Managers are named only from the Vault at refresh, in the git-ignored `data` folder; corrections to their grouping live in a git-ignored map filled in from a template of example names. No manager name or figure is committed, and the design system's samples use illustrative names.
- **Feasible moves only.** A move keeps to the IRMP ranges, a step at each review, the pace unlisted assets can move at and the liquid reserve. A class needs 36 months of record before it is moved or judged.
- **Fees as the Vault sees them.** A fee is the gap between the gross and Net of fees 2 returns. Fees taken inside a unit price do not show.
- **Print.** A4 landscape, legible in black and white, so status always carries a sign or word. The Overview prints on one sheet at 72% scale, checked as a PDF from headless Chrome; the other tabs' print is unverified.
- **One screen.** The Overview fits 1920 by 1080 without scrolling, full screen or in a maximised browser; on a smaller laptop it scrolls, or fits with the browser zoomed out.
- **Phones.** The page is usable at 390px wide; the tab strip scrolls sideways and decisions stack.
- **Self-contained.** No external scripts, fonts or chart libraries.
- **Keyboard.** Arrow keys move the chosen month, Shift moves a year, Home and End jump to the first and last month, and Escape clears hover. The arrow keys, Home and End move between the tabs. On the Risk, Fees, Managers and Portfolio tabs' charts they read months, points or cells without changing the chosen month.

## Direction and memorable moment

The direction is "the committee front sheet": VFMC's own navy, blue, sky and greys, Raleway headings over Arial figures, white panels on a pale canvas, and the one-page summary a committee pack opens with. It replaced the earlier "climate statement" direction when the user asked for VFMC colours and styles. The specific choices are an **unconfirmed builder direction**, made autonomously and not yet confirmed with the user.

The memorable moment is the front sheet itself: the financial year's net alpha as one large figure, and beside it on navy the three decisions, each leading with what it is expected to be worth a year. On the Returns tab, the plain-language statement still comes before any chart.

## Unresolved decisions

- The direction has not been confirmed with the user. The colours, fonts and chart rules follow VFMC's Corporate Style Guide (March 2026) and its dashboard theme; Raleway figures are kept to the few designed ones (the hero figure, the tiles and the decision ranks), as the guide allows.
- Print has been checked only as a PDF, only for the Overview, and not on paper.
- The Overview's choices were the builder's: the financial year as the headline, the four tiles, three years in the record and the sparklines, the watch list's order and limits (near a range edge within 1 point, 40% of tracking error as a concentration, six items at most), and flagging a provisional class more than three standard deviations from its record or carrying more than half the month's net alpha.
- The Risk tab's choices were the builder's: the 3-year default window, the 12-month minimum for a class, and drawing an outlier more than three interquartile ranges out at the scatter's edge.
- The Fees, Portfolio and Insights tabs' choices were the builder's: the 3-year default fee window, the IRMP's assumptions as the default source of expected returns, 36 months of record, 70% of resamples agreeing, 0.05pp a year as the cost of indexing, and the least a decision must be worth.
- The Managers tab's choices were the builder's: the 3-year default window; a fee up to a tenth of tracking error as fair for the risk and over 0.15 of it as rich, taking an information ratio of about 0.3 before fees as good; 36 months before a verdict on skill; a holding's first month under $1m and its last month counted as a transition, and holdings named as a market exposure counted as implementation; a class below 0.05% of the fund in most months left unsplit; ten contributors and detractors, fifteen risk takers and fifteen fees, and twenty managers before "Show all"; grouping by the local map, then the Vault's entity details, then the name; and no verdict on skill or on fee for the risk in classes measured against cash, inflation or appraisals.
- Fee figures reach back only as far as the last refresh fetched them.
- Attribution stops at one year.
- The sub-label in the clients table total row wraps to three lines on a phone.
- The print-only line that names the chosen month (`#statement-when`) has not been reviewed on paper.
