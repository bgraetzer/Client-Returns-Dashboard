---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Vault returns dashboard

## Scope and mode

The single page in this folder: `index.html` with `styles.css` and `app.js`. Operate mode. The team completes a monthly review, so scanability, consistency and print fidelity come before expression.

## Audience and job

Portfolio Risk & Solutions analysts at their desks during the monthly review, and the colleagues who receive a printed or PDF copy.

Their job:
- see where each client stands against its objective at the latest official month;
- trust the history because the page shows how it was checked;
- test inflation assumptions for the forward view.

## Task flow and content

1. **Standings.** Return, objective and excess for each client, plus the FUM-weighted total, at the selected month. Provisional objectives are marked ᵖ, with the reason and its size stated directly beneath the table. The ESS funds' returns include franking credits by default, as the client performance team reports them; they are marked ᶠ, and a switch beside the month excludes them. Both marks hang outside the number, so the digits stay aligned.
2. **Data check.** How the Vault compares with the existing dashboard's data. Findings are grouped, each with a hedged, plain-English likely cause and, where it applies, its largest effect on a rolling figure. The individual figures sit in a disclosure.
3. **History.** Small multiples of rolling return against objective on one shared scale, with a "now" rule, a dashed forecast and a linked crosshair readout.
4. **Assumptions.** Editable inflation forecasts with Bloomberg defaults, presets and sources, followed by the forecast excess and required-return tables.
5. **Method and sources.**

Actions:
- change the month, the history range or any assumption;
- include or exclude the ESS funds' franking credits (the choice applies to every section);
- print or save as PDF;
- download the Excel check file or the monthly CSV.

## Constraints

- **Print.** The page prints to A4 landscape and must still read in black and white, so status always carries a sign or word, never colour alone. Controls and on-screen instructions are hidden in print, so the standings heading names the month and the notes and chart headings state the franking basis instead. Inputs keep their screen width so the assumptions table fits the page.
- **Phones.** At 375px the compact standings keep Return, Objective and Excess visible; FUM folds under the client code. The month and franking controls wrap onto separate lines.
- **Self-contained.** No external scripts, fonts or chart libraries. Data loads from a git-ignored local file.
- **Keyboard.** The arrow keys move the crosshair a month at a time, or a year at a time with Shift. Home and End jump to the first and last month, and Escape returns to the latest month.

## Direction and memorable moment

The direction is a data-ink print world in the Tufte and Swiss tradition. It is an **unconfirmed builder direction**, not yet chosen with the team.

The memorable moment is the standings table: one ruled table that answers who is ahead, who is behind and by how much, in sign, word and colour. The provisional caveat is quantified directly beneath it.

## Unresolved decisions

- The team has not yet confirmed the direction.
- Whether this page will eventually replace the existing dashboard.
- Optional refinements from the independent finish review (passed with notes), left open:
  - keep units such as "% a year" together in table headings on phones;
  - darker table row rules in print;
  - y-axis numbers only on the left-hand charts, since all charts share one scale;
  - a thinner or lighter forecast line, and a "10 years" view that is less than half forecast (or a clearer button name);
  - move the since-inception client's extra heading line so neighbouring chart titles don't gain a blank line;
  - a leader line so "behind" can be labelled directly in the three-column view;
  - a clearer step between section headings and body text, and smaller gaps in the wide standings table;
  - page numbers and a data-date footer in the PDF.
