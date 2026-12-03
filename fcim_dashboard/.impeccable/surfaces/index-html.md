---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# FCIM + VIF returns dashboard

## Scope and mode

The single page in this folder: `index.html` with `styles.css`, `app.js`, `fcim_calc.js` and `fcim_charts.js`. Operate mode. The team reviews the pool's returns each month, so scanability, consistency and print fidelity come before expression.

## Audience and job

Portfolio Risk & Solutions analysts at their desks during the monthly review, and the colleagues who receive a printed or PDF copy.

Their job:
- see how the month, the financial year to date, one year and three years compare with the benchmark, net of fees;
- see which asset classes earned or cost net alpha, and by how much;
- trust the figures because the page shows how they tie to the Vault.

## Task flow and content

1. **Statement and periods.** A written statement of how the chosen month went, beside a ruled table of return, benchmark and net alpha for the month, financial year to date, one year and three years.
2. **Monthly net alpha.** A bar record of net alpha by month, with a trailing mean and the chosen month marked; the keyboard moves the month.
3. **Year to date.** Month by month through the financial year, return against benchmark.
4. **Attribution.** A waterfall of what each class added to net alpha, over the month, year to date or one year.
5. **Classes.** Each class's return against its benchmark, with a heat grid of monthly net alpha.
6. **Rolling three years.** Return, benchmark and net alpha over time.
7. **Clients, State Street, checks, benchmarks, method.** Supporting sections, including the checks that tie the figures to the Vault.

Actions:
- choose the month;
- switch ESS franking credits on or off (the default includes them);
- print or save as PDF; download the Excel check file.

## Constraints

- **Official figures only.** Every figure comes from the VFMC Data Layer and must tie to the official numbers. Figures live only in the git-ignored `data` folder.
- **Print.** A4 landscape, legible in black and white, so status always carries a sign or word. Print is unverified.
- **Phones.** The page is usable at 390px wide; clients' sub-labels fold under the name.
- **Self-contained.** No external scripts, fonts or chart libraries.
- **Keyboard.** Arrow keys move the chosen month, Shift moves a year, Home and End jump to the first and last month, and Escape clears hover.

## Direction and memorable moment

The direction is a "climate statement": net alpha as the anomaly against a normal, in paper, ink and hairlines. It is an **unconfirmed builder direction**, chosen autonomously and not yet confirmed with the user.

The memorable moment is the statement itself, a plain-language sentence whose figures are set at the size of the sentence, with the periods table beside it.

## Unresolved decisions

- The direction has not been confirmed with the user.
- Print has not been checked on paper or as a PDF.
- Attribution stops at one year.
- The sub-label in the clients table total row wraps to three lines on a phone.
- The print-only line that names the chosen month (`#statement-when`) has not been reviewed on paper.
