---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# FCIM + VIF returns dashboard

## Scope and mode

The single page in this folder: `index.html` with `styles.css`, `app.js`, `fcim_calc.js`, `fcim_charts.js` and `fcim_risk.js`, in two tabs, Returns and Risk. Operate mode. The team reviews the pool's returns each month, so scanability, consistency and print fidelity come before expression.

## Audience and job

Portfolio Risk & Solutions analysts at their desks during the monthly review, and the colleagues who receive a printed or PDF copy.

Their job:
- see how the month, the financial year to date, one year and three years compare with the benchmark, net of fees;
- see which asset classes earned or cost net alpha, and by how much;
- see how much active risk the pool takes, where it comes from, how the classes move together and how far net alpha has fallen;
- trust the figures because the page shows how they tie to the Vault.

## Task flow and content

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

Below both tabs: the data checks that tie the figures to the Vault, and the method and sources.

Actions:
- switch between the Returns and Risk tabs; `index.html#risk` opens on Risk;
- choose the month, which both tabs share;
- switch ESS franking credits on or off (the default includes them);
- choose the risk window: 1 year, 3 years (the default), 5 years or All;
- switch the rolling risk chart between tracking error, information ratio and volatility;
- print or save as PDF (the tab on screen prints); download the Excel check file.

## Constraints

- **Official figures only.** Every figure comes from the VFMC Data Layer and must tie to the official numbers. Figures live only in the git-ignored `data` folder.
- **Print.** A4 landscape, legible in black and white, so status always carries a sign or word. Print is unverified.
- **Phones.** The page is usable at 390px wide; clients' sub-labels fold under the name.
- **Self-contained.** No external scripts, fonts or chart libraries.
- **Keyboard.** Arrow keys move the chosen month, Shift moves a year, Home and End jump to the first and last month, and Escape clears hover. The arrow keys, Home and End move between the tabs. On the Risk tab's charts they read months, points or cells without changing the chosen month.

## Direction and memorable moment

The direction is a "climate statement": net alpha as the anomaly against a normal, in paper, ink and hairlines. It is an **unconfirmed builder direction**, chosen autonomously and not yet confirmed with the user.

The memorable moment is the statement itself, a plain-language sentence whose figures are set at the size of the sentence, with the periods table beside it.

## Unresolved decisions

- The direction has not been confirmed with the user.
- Print has not been checked on paper or as a PDF, on either tab.
- The Risk tab's choices were the builder's: the 3-year default window, the 12-month minimum for a class, and drawing an outlier more than three interquartile ranges out at the scatter's edge.
- Attribution stops at one year.
- The sub-label in the clients table total row wraps to three lines on a phone.
- The print-only line that names the chosen month (`#statement-when`) has not been reviewed on paper.
