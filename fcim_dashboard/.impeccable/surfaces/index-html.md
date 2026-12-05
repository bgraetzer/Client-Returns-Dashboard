---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# FCIM + VIF returns dashboard

## Scope and mode

The single page in this folder: `index.html` with `styles.css`, `app.js`, `fcim_calc.js`, `fcim_charts.js`, `fcim_risk.js`, `fcim_fees.js`, `fcim_portfolio.js` and `fcim_insights.js`, in five tabs: Insights, Returns, Risk, Fees and Portfolio. Operate mode. The team reviews the pool's returns each month and takes decisions from them, so scanability, consistency and print fidelity come before expression.

## Audience and job

Portfolio Risk & Solutions analysts at their desks during the monthly review, the colleagues who receive a printed or PDF copy, and the people who decide on the asset mix and on managers.

Their job:
- see how the month, the financial year to date, one year and three years compare with the benchmark, net of fees;
- see which asset classes earned or cost net alpha, and by how much;
- see how much active risk the pool takes, where it comes from, how the classes move together and how far net alpha has fallen;
- see whether each asset class earns its fees, and where fees are worth paying;
- see how the asset mix could earn more for the same risk within the IRMP's limits and the pace unlisted assets can move;
- leave with up to three decisions worth taking, how sure the record is, who decides and what would change the call;
- trust the figures because the page shows how they tie to the Vault.

## Task flow and content

The Insights tab opens the page:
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

The Portfolio tab works from the last official month:
1. **The asset mix in brief.** A statement and a table that splits expected return into asset class returns, alpha and volatility drag, with volatility and tracking error, for today's mix and the suggested mix.
2. **Expected return against volatility.** The frontier within this review's limits and within the ranges alone, with today's, the suggested and the strategic mixes.
3. **Moves the record supports.** Each class's suggested change, its range across resamples, how many resamples agree and the limit that binds.
4. **Where to spend active risk.** Each class's share of active risk against its share of skill.

Below every tab: the data checks that tie the figures to the Vault, and the method and sources.

Actions:
- switch tabs; Insights opens without a hash, and `#returns`, `#risk`, `#fees` and `#portfolio` open the others;
- follow a finding, a measure or a decision to the tab that holds its evidence;
- choose the month, which every tab shares;
- switch ESS franking credits on or off (the default includes them);
- choose the risk window: 1 year, 3 years (the default), 5 years or All;
- switch the rolling risk chart between tracking error, information ratio and volatility;
- choose the fee window: the financial year to date, 1 year, 3 years (the default) or All;
- choose where expected returns come from: the IRMP's long-term assumptions (the default) or the record;
- print or save as PDF (the tab on screen prints); download the Excel check file.

## Constraints

- **Official figures only.** Every figure comes from the VFMC Data Layer and must tie to the official numbers. Figures live only in the git-ignored `data` folder.
- **Decisions rest on official months.** Fees, the asset mix and the decisions use the last official month at or before the chosen one, never a provisional estimate.
- **The IRMP stays private.** Its limits are read from a git-ignored file in `data`, filled in from a committed template. No IRMP text or figure is committed.
- **Feasible moves only.** A move keeps to the IRMP ranges, a step at each review, the pace unlisted assets can move at and the liquid reserve. A class needs 36 months of record before it is moved or judged.
- **Fees as the Vault sees them.** A fee is the gap between the gross and Net of fees 2 returns. Fees taken inside a unit price do not show.
- **Print.** A4 landscape, legible in black and white, so status always carries a sign or word. Print is unverified.
- **Phones.** The page is usable at 390px wide; the tab strip scrolls sideways and decisions stack.
- **Self-contained.** No external scripts, fonts or chart libraries.
- **Keyboard.** Arrow keys move the chosen month, Shift moves a year, Home and End jump to the first and last month, and Escape clears hover. The arrow keys, Home and End move between the tabs. On the Risk, Fees and Portfolio tabs' charts they read months, points or cells without changing the chosen month.

## Direction and memorable moment

The direction is a "climate statement": net alpha as the anomaly against a normal, in paper, ink and hairlines. It is an **unconfirmed builder direction**, chosen autonomously and not yet confirmed with the user.

The memorable moment is the statement itself, a plain-language sentence whose figures are set at the size of the sentence, with the periods table beside it. On the front page it is joined by the decisions, each leading with what it is expected to be worth a year.

## Unresolved decisions

- The direction has not been confirmed with the user.
- Print has not been checked on paper or as a PDF, on any tab.
- The Risk tab's choices were the builder's: the 3-year default window, the 12-month minimum for a class, and drawing an outlier more than three interquartile ranges out at the scatter's edge.
- The Fees, Portfolio and Insights tabs' choices were the builder's: the 3-year default fee window, the IRMP's assumptions as the default source of expected returns, 36 months of record, 70% of resamples agreeing, 0.05pp a year as the cost of indexing, and the least a decision must be worth.
- Fee figures reach back only as far as the last refresh fetched them.
- Attribution stops at one year.
- The sub-label in the clients table total row wraps to three lines on a phone.
- The print-only line that names the chosen month (`#statement-when`) has not been reviewed on paper.
