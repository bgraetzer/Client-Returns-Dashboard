# FCIM + VIF returns dashboard

A separate dashboard for VFMC's FCIM + VIF clients in aggregate: absolute returns, benchmark returns and net alpha, all after fees, month by month. Every figure comes from VFMC's BNY Data Vault, read through the VFMC Data Layer package, and the headline figures are the Vault's official ones.

The page has two tabs, **Returns** and **Risk**. On Returns, pick any month from January 2010 to the latest and the whole tab moves to it:

1. **The month in brief:** a one-sentence statement of the month, then the month, financial year to date (FYTD), 1 year and 3 year figures, and net alpha for every month on record.
2. **The financial year so far:** each month's return against benchmark, the compounded FYTD line, and a table of the year's months.
3. **Attribution:** where net alpha came from, by asset class (selection), allocation against the strategic asset allocation (SAA), benchmark mix and the overlay, as a waterfall for the month, FYTD or 1 year. A grid shows the last 12 months. The items always add up to net alpha: the official figure, or the estimate in a provisional month.
4. **Asset classes:** each class's weight against SAA, return, benchmark, excess, selection and allocation, for the month, FYTD, 1 year or 3 years.
5. **Rolling returns:** 1 year and 3 year (a year) returns against benchmark, over 5 years, 10 years or the whole record.
6. **Clients:** each client's own official figures (ESSDB, ESSSF, TAC, VMIA, VWA and VIF).
7. **State Street's attribution:** State Street's own attribution for FCIM and VIF, before fees, as a cross-check.
8. **Checks:** that the page ties to the Vault, flagged months, and the assumptions. It shows under both tabs.
9. **Method and sources:** the queries, the marks and the benchmarks. It shows under both tabs.

The **Risk** tab looks back from the chosen month over 1, 3 or 5 years or the whole record: tracking error and where it comes from, each asset class's risk and return, how the classes move together, drawdowns, and a scorecard. See [The Risk tab](#the-risk-tab).

An **ESS franking credits** switch changes every figure between "Net of fees 4" (franking credits included, the default) and "Net of fees 2".

Until the Vault has a month's official figures, the page shows it as a **provisional month**, estimated from State Street's daily figures. A note under the controls says so, the month is marked "p" in every table, and it is hatched in every chart. The official figures replace it by themselves at the first refresh after they reach the Vault. See [Provisional months](#provisional-months).

## Keep the data private

This repository is public. Official Vault figures are internal. Everything the refresh writes goes into `data/`, which is git-ignored. Do not commit, upload or email anything from `data/`, and do not remove `data/` from `.gitignore`.

## What you need (one-off)

- A VFMC Windows computer with Data Vault access. The script signs in with your Windows account. If that isn't available, a browser sign-in window opens.
- A Python environment with the **VFMC Data Layer** package (`VFMCDataLayer`) installed, plus `pandas`, `numpy` and `openpyxl`. Ask Digital & Technology for the standard package if you don't have it.
- The `vault_dashboard` folder next to this one: the refresh reuses its Vault sign-in and date helpers.
- To run the tests: Node.js 18 or later.

## Refresh the data

Open PowerShell in this folder and run, using the Python environment that has the Data Layer installed:

```powershell
python refresh_fcim_data.py
```

| Command | What it does |
|---|---|
| `python refresh_fcim_data.py` | Pulls the Vault to last month end and rebuilds. |
| `python refresh_fcim_data.py --offline` | Rebuilds from the saved raw pulls without connecting to anything. |
| `python refresh_fcim_data.py --to-month 2026-09-30` | Stops at the given month end instead of last month. |

Vault figures for a month usually arrive about two weeks after month end. If the latest month isn't complete in the Vault yet, the official figures stop at the latest month that the total, FCIM and VIF all have. The refresh also pulls State Street's daily figures up to today, and any later month they cover becomes a provisional month. If the daily pull fails, the refresh carries on without provisional months.

The script prints the latest official month's total figures at both bases, then any provisional month's, how close the provisional method came on the last three official months, and a count of the checks. It writes:

| File | Contents |
|---|---|
| `data/fcim_data.js` | Loaded by the page |
| `data/fcim_data.json` | The same content, used by the tests |
| `data/FCIM VIF returns check.xlsx` | Every monthly figure with its source mark, the attribution and its tie to official net alpha, asset classes, clients, the total's rolling risk, the risk tie-out, the checks and the queries |
| `data/raw/` | The raw pulls, including State Street's daily figures, so `--offline` can rebuild without connecting |

The script only reads from the Vault. It never writes to it, and it stores no passwords or tokens.

If another Data Layer script is running at the same time, you may see "Logging error" messages. They come from the Data Layer's own log file, which only one script can rotate at a time, and they don't affect the figures.

## Open the dashboard

Run the launcher in this folder:

```powershell
.\launch_fcim_dashboard.ps1
```

It starts a local web server on port 8082 (visible to this computer only) and opens `http://127.0.0.1:8082/index.html`. The server tells the browser to check each file for changes on every load, so a reload after a refresh always shows the new figures. Close the server window to stop it. If the page says there is no data, run the refresh first.

In the month-by-month charts, point at a month to read its figures, or click it to move the whole page to that month. With a chart selected, the arrow keys step a month at a time (a year with Shift), and Home and End jump to the ends. To print or save as PDF, use the button at the top or the browser's print command (A4 landscape). It prints the tab you're on. Colour is never the only signal, so it reads in black and white.

## Run the tests

```powershell
node --test
```

The calculation and chart tests use made-up figures. Two more tests check your local data: that the attribution adds up to net alpha every month and period, provisional months included, and that the page's rolling risk matches the refresh's and the tracking error contributions add up. They are skipped when `data/fcim_data.json` doesn't exist.

## How the numbers are worked out

- **The total:** the Vault's official FCIM + VIF pool (DTFCIM2) from July 2023, and FCIM (DTCAA) on its own before then, when VIF had not started. Returns and FYTD, 1 year and 3 year figures are the Vault's own, from `SSC_PERFORMANCE_VDM`.
- **The benchmark:** the Vault publishes no benchmark for the FCIM + VIF total, so from July 2023 the page derives one from FCIM's, VIF's and the cash account's official benchmarks, weighted by their opening values, then compounded. Before then it is FCIM's official benchmark.
- **Net alpha:** return less benchmark, in percentage points; for 3 years, the difference between the annualised figures.
- **Franking:** franking on uses return type 509 (Net of fees 4) and off uses 505 (Net of fees 2). VIF and the cash account have no franking credits, so they use 505 either way.
- **Gaps:** official figures are shown as published. Where the Vault has no figure, the page fills it from the Vault's own figures (a 1 or 3 year return chain-linked from monthly returns, for example) and marks it. A published figure that differs from its own monthly figures by more than 0.10pp is shown as published and marked.
- **Attribution:** built from the Vault's asset class figures, net of fees: FCIM's classes from October 2019 and VIF's from October 2023. Selection is each holding's contribution less its weight times its benchmark. A holding with no benchmark in the Vault is measured against the total benchmark, and the page marks it. Allocation is each class's weight less its SAA, times the class benchmark less the total benchmark. The overlay item is what FCIM's classes leave unexplained, plus VIF's overlay accounts, and counts as alpha. Benchmark mix and timing and a rounding item close each month exactly to the official net alpha. FYTD and 1 year attribution link the months, and any compounding or difference to the official period figure is shown.
- **Words:** a month is "in line" within 0.05pp of benchmark, "ahead" or "behind" up to 0.25pp, and "well ahead" or "well behind" beyond that. Longer periods use 0.10pp and 0.50pp.
- **State Street:** its attribution is gross of fees (return type 513) and uses its own method, so it is shown as a cross-check, not a tie-out.

The page's "Checks" and "Method and sources" sections list every assumption and query in full.

## Provisional months

The Vault loads a month's official figures about two weeks after month end. Until then the refresh estimates the month from State Street's daily figures (`SSC_PERFORMANCE_VDM` with `perfFreqCode='D'`), which are in the Vault within a day or two. The work is in `fcim_daily.py`.

- **Returns:** the daily figures are before fees, so each holding's month-to-date return (each asset class, client, FCIM, VIF and the total) gets its usual gap between its after-fee and before-fee returns: the average over its last 12 official months.
- **Benchmarks:** the daily benchmark returns, linked. A benchmark the Vault sets only at month end (unlisted property, private credit, hedge funds and infrastructure, for example) uses its average over the last 12 official months. FCIM's and VIF's benchmarks are their asset classes' weighted by SAA, the way the official ones are built, and each client's moves with FCIM's.
- **Stale days:** State Street sometimes works out a day for FCIM, VIF or the total before the holdings in it are final, and doesn't redo it. Such a day is rebuilt from those holdings' own figures.
- **Periods:** FYTD, 1 year and 3 year figures compound the official figures to the month before with the estimate. A month that covers only part of the month shows no 1 year or 3 year figures.
- **Attribution:** built from the estimates the same way as for official months, so it closes to the estimated net alpha. State Street's own attribution waits for the official month.
- **How close it gets:** each refresh reruns the method on the last three official months as if their figures were not yet out, and the page's "Method and sources" section shows the estimates beside the official figures. The total's return usually comes within about 0.01pp, and net alpha within about 0.1pp, mostly from the month-end benchmarks. Asset classes and clients can be further out.

Provisional figures are a guide only. Don't quote them as official.

## The Risk tab

The Vault publishes risk figures for single holdings only, not for FCIM, VIF or the total. So the page works them out from the same official monthly figures as the Returns tab, with the Vault's own method. The work is in `fcim_risk.js`, and `fcim_risk.py` does the refresh's part. Pick the month and the window: 1 year, 3 years (the default), 5 years or All. A link to `index.html#risk` opens on this tab.

1. **Risk in brief:** the total's tracking error, in % a year and in dollars, its net alpha and information ratio, the source that gave the most tracking error, and net alpha's deepest fall. A table gives every window, and a chart shows the total's rolling 1, 3 and 5 year tracking error, information ratio or volatility over the record.
2. **Where tracking error comes from:** the sources of the total's net alpha: each asset class's selection, allocation, the month VIF was funded, and benchmark mix and timing. For each, its own tracking error scaled by its weight, its contribution to the total's, the diversification benefit between the two, and the contribution in $m a year.
3. **Asset classes' risk and return:** each class's net alpha against its tracking error, with lines of equal information ratio, and a table of tracking error, information ratio, volatility, beta, months ahead and persistence.
4. **How the asset classes move together:** correlations between the classes' net alphas, and between their returns.
5. **Drawdowns:** how far the return, the benchmark and net alpha fell below their highs, when, whether the fall has been made up, and where each stands now.
6. **Scorecard:** every measure for each window side by side, including Sharpe ratios and up and down capture.
7. **Ties to the Vault's own risk figures:** for every holding the Vault publishes risk figures for (`RISK_PERFORMANCE_VDM`), the method is run on the risk view's own monthly figures and checked against its published tracking error, volatility and information ratios, then run on the official monthly figures the page uses.

How the risk numbers are worked out:

- **Tracking error:** the sample standard deviation of monthly net alpha, times the root of 12. **Volatility** is the same for returns, and the **information ratio** is annualised net alpha over tracking error. These are the Vault's definitions.
- **Contribution:** a source's scaled tracking error is the spread of its monthly contribution to net alpha, times the root of 12. Its contribution is its covariance with net alpha over net alpha's standard deviation, times the root of 12, so the contributions add up to the total's tracking error. **Diversification** is scaled less contribution. **$m a year** is the contribution on the average opening value over the window.
- **Sharpe ratio:** over the bank bill return, the Vault's risk-free rate. The Vault's own "Sharpe" is relative to the benchmark.
- **Beta** is the slope of monthly return on the benchmark's. It isn't shown where the benchmark's volatility is under 1% a year, such as cash and benchmarks set as a margin over cash or inflation. **Capture** compares geometric average monthly returns over the months the benchmark rose or fell. **Persistence** is the correlation of each month's net alpha with the month before's.
- **Windows:** the total's figures need every month in the window. Asset-class figures start in October 2019, with the attribution, and use the months in the window a class was held, at least 12 of them; correlations need 12 months in common. A complete provisional month counts and is marked; a part month doesn't.

## Known limits

- Asset class figures start in October 2019, so attribution before then isn't available.
- In September 2023, when VIF was funded, VIF counts as one block in the attribution.
- A class holding less than $1m shows no return or benchmark, but its contribution still counts.
- Each asset class combines FCIM's and VIF's holdings of it, which the Vault doesn't publish as one series, so a class's FYTD, 1 and 3 year figures are compounded from its monthly figures.
- Unlisted assets (property, infrastructure, private equity and private credit) are valued infrequently, so their monthly figures are smooth and their tracking error and volatility understate the risk. Persistence on the Risk tab shows how much smoothing there is.
- For some holdings the Vault's risk view carries a different monthly return or benchmark from the official one, so its published risk figures differ from the page's. The tie-out lists them.
