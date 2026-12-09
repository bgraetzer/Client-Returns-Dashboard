# FCIM + VIF returns dashboard

A separate dashboard for VFMC's FCIM + VIF clients in aggregate: absolute returns, benchmark returns and net alpha, all after fees, month by month. Every figure comes from VFMC's BNY Data Vault, read through the VFMC Data Layer package, and the headline figures are the Vault's official ones.

The page has seven tabs. It opens on **Overview**, the front page: the whole fund on one screen and one printed A4 page, with net alpha for the month, FYTD, 1 year and 3 years, where it came from, each asset class against its IRMP range, the three decisions to weigh and what needs a look. Point at any figure for its basis, or click it for the detail. See [The Overview tab](#the-overview-tab). **Insights** sets out the decisions and findings in full; see [The Insights tab](#the-insights-tab).

On **Returns**, pick any month from January 2010 to the latest and the whole tab moves to it:

1. **The month in brief:** a one-sentence statement of the month, then the month, financial year to date (FYTD), 1 year and 3 year figures, and net alpha for every month on record.
2. **The financial year so far:** each month's return against benchmark, the compounded FYTD line, and a table of the year's months.
3. **Attribution:** where net alpha came from, by asset class (selection), allocation against the strategic asset allocation (SAA), benchmark mix and the overlay, as a waterfall for the month, FYTD or 1 year. A grid shows the last 12 months. The items always add up to net alpha: the official figure, or the estimate in a provisional month.
4. **Asset classes:** each class's weight against SAA, return, benchmark, excess, selection and allocation, for the month, FYTD, 1 year or 3 years. Each class name opens the next section on that class.
5. **Inside an asset class:** the managers, VFMC portfolios and implementation lines in one class, for the month, FYTD, 1 year or 3 years (over the whole period, not a year): each one's weight in the class, return against its own benchmark, its contribution to the class's return (absolute) and its value added against the class benchmark (relative), and both again in points of the whole fund. The contributions add up to the class's return, and the value added to its excess up to compounding. These come from the manager lines, so they are official months only and net of fees with franking left out; a provisional month shows the last official month. Each name opens that manager on the Managers tab.
6. **Rolling returns:** 1 year and 3 year (a year) returns against benchmark, over 5 years, 10 years or the whole record.
7. **Clients:** each client's own official figures (ESSDB, ESSSF, TAC, VMIA, VWA and VIF).
8. **State Street's attribution:** State Street's own attribution for FCIM and VIF, before fees, as a cross-check.
9. **Checks:** that the page ties to the Vault, flagged months, and the assumptions. It shows under every tab.
10. **Method and sources:** the queries, the marks and the benchmarks. It shows under every tab.

The **Risk** tab looks back from the chosen month over 1, 3 or 5 years or the whole record: tracking error and where it comes from, each asset class's risk and return, how the classes move together, drawdowns, and a scorecard. See [The Risk tab](#the-risk-tab).

The **Fees** tab sets what each asset class pays in fees against the alpha its managers earn before fees, to show whether the fund pays fees in the right places. See [The Fees tab](#the-fees-tab).

The **Managers** tab splits net alpha into the managers and VFMC strategies that earn it: what each added to its asset class and to the whole fund, its return and risk against its own benchmark, the largest contributors to alpha and to tracking error, and whether its fee is fair for the risk it takes. A manager's funds, co-investments and mandates are grouped under its parent name, across every asset class it runs. See [The Managers tab](#the-managers-tab).

The **Portfolio** tab looks for the asset mix with the highest expected return, from asset class returns (beta) and managers' alpha, within the IRMP's ranges and the pace unlisted assets can be bought or sold. It also shows where active risk is best spent. See [The Portfolio tab](#the-portfolio-tab).

An **ESS franking credits** switch changes every figure between "Net of fees 4" (franking credits included, the default) and "Net of fees 2". Fee figures are the exception: they are always on Net of fees 2, as fees are charged on that basis.

Until the Vault has a month's official figures, the page shows it as a **provisional month**, estimated from State Street's daily figures. A note under the controls says so, the month is marked "p" in every table, and it is hatched in every chart. The official figures replace it by themselves at the first refresh after they reach the Vault. See [Provisional months](#provisional-months).

## Keep the data private

This repository is public. Official Vault figures are internal. Everything the refresh writes goes into `data/`, which is git-ignored, and the IRMP's own figures go there too, in `data/irmp_constraints.json` (see [IRMP limits and assumptions](#irmp-limits-and-assumptions)), as do any corrections to how managers are grouped, in `data/manager_map.json` (see [Correct how managers are grouped](#correct-how-managers-are-grouped)). Do not commit, upload or email anything from `data/`, and do not remove `data/` from `.gitignore`.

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

The refresh also pulls the figures before fees (return type 501) over the same history as the figures after fees, for the Fees tab and provisional months. If that pull fails, the refresh carries on without both. If `data/irmp_constraints.json` exists, the refresh reads the IRMP's limits and assumptions from it.

For the Managers tab, the refresh also pulls FCIM's and VIF's holdings and the VFMC trusts they invest in, before and after fees, a financial year at a time, and each holding's manager from the Vault's entity details. If that pull fails, the tab keeps the last pull, and the Checks section says how far it runs. If `data/manager_map.json` exists, the refresh reads it.

The script prints the latest official month's total figures at both bases, then any provisional month's, how close the provisional method came on the last three official months, and a count of the checks. It writes:

| File | Contents |
|---|---|
| `data/fcim_data.js` | Loaded by the page |
| `data/fcim_data.json` | The same content, used by the tests |
| `data/FCIM VIF returns check.xlsx` | Every monthly figure with its source mark, the attribution and its tie to official net alpha, asset classes, clients, the total's rolling risk, the risk tie-out, fees by asset class and by holding, the manager lines and their tie to the attribution, the checks and the queries |
| `data/raw/` | The raw pulls, including the figures before fees, State Street's daily figures and the manager trees, so `--offline` can rebuild without connecting |

The script only reads from the Vault. It never writes to it, and it stores no passwords or tokens.

If another Data Layer script is running at the same time, you may see "Logging error" messages. They come from the Data Layer's own log file, which only one script can rotate at a time, and they don't affect the figures.

## Open the dashboard

Run the launcher in this folder:

```powershell
.\launch_fcim_dashboard.ps1
```

It starts a local web server on port 8082 (visible to this computer only) and opens `http://127.0.0.1:8082/index.html`. The server tells the browser to check each file for changes on every load, so a reload after a refresh always shows the new figures. Close the server window to stop it. If there is no data on this computer yet, the launcher first runs `python refresh_fcim_data.py` to create it. Later refreshes are still run by hand.

The page opens on Overview. The address follows the tab you pick, so a link to `index.html#insights`, `#returns`, `#risk`, `#fees`, `#managers` or `#portfolio` opens on that tab, and the browser's back button returns to the last one.

In the month-by-month charts, point at a month to read its figures, or click it to move the whole page to that month. With a chart selected, the arrow keys step a month at a time (a year with Shift), and Home and End jump to the ends. To print or save as PDF, use the button at the top or the browser's print command (A4 landscape). It prints the tab you're on; the Overview prints on one page. Colour is never the only signal, so it reads in black and white.

## Run the tests

```powershell
node --test
```

The calculation, risk, fee, manager, portfolio, insights and chart tests use made-up figures. Two more tests check your local data: that the attribution adds up to net alpha every month and period, provisional months included, and that the page's rolling risk matches the refresh's and the tracking error contributions add up. They are skipped when `data/fcim_data.json` doesn't exist.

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
- **Month to date, to the latest good day:** in the newest month the refresh runs to the latest day it can trust. When FCIM or the total has no daily figures of its own yet, they are built up from their parts (FCIM from the client accounts, or else from its holdings; the total from FCIM, VIF and cash), and a client account with no figure of its own shows n/a rather than copying FCIM. State Street writes a first figure the business day after, then rewrites it a business day later, so the last day or two (T-1 and T-2) can be wrong. A trailing day is left out when less than 99% of FCIM's or VIF's holdings have a figure, or when less than 75% of them (by value) have been through State Street's second pass. The note under the controls names the days left out and why.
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

## The Fees tab

The Vault holds each holding's return before fees (return type 501) as well as after them, so the page can see what each asset class pays and whether its managers earn it. The work is in `fcim_fees.js`, and `fcim_fees.py` does the refresh's part. Pick the month and the window: FYTD, 1 year, 3 years (the default) or All. Only official months have fees, so a provisional month shows the last official month before it, and says so. A link to `index.html#fees` opens on this tab. If the refresh has no figures before fees, the tab is left off the page.

1. **Fees in brief:** what FCIM + VIF paid in fees over the window, in dollars and in % of the fund a year, how many times alpha before fees covered them, net alpha, and a verdict. A table gives every window side by side, and a chart adds up alpha before fees, fees and net alpha month by month, in $m.
2. **Is each asset class earning its fee?** Each class's alpha before fees against its fee, with a bar one standard error either side; above the diagonal, alpha before fees has more than paid the fee. A table gives each class's fee, its fees in dollars and its share of all fees, alpha before and after fees, times covered, a verdict and the strength of the evidence.
3. **From alpha before fees to net alpha:** a bridge for the whole fund from alpha before fees, less fees, plus the benchmark fee allowance, to net alpha, in percentage points and dollars a year.

How the fee numbers are worked out:

- **Fee:** each month, a holding's return before fees less its Net of fees 2 return (505), in percentage points. A class's fee weights its holdings' fees by opening value, over the holdings that have both returns; the total's is the official total's return before fees less its Net of fees 2 return. The overlay accounts are left out of the classes, as their returns sit on small balances. A gap of more than 1pp in a month is taken as a data error, not a fee.
- **Benchmark fee allowance:** some Net of fees 2 benchmarks are lowered by an expected fee. The allowance is the benchmark before fees less the Net of fees 2 one. **Alpha before fees** is the return before fees less the benchmark before fees, so net alpha is exactly alpha before fees, less the fee, plus the allowance.
- **Basis:** fees are charged before franking credits, so every fee figure, here, on the Overview and on the Insights tab, is on Net of fees 2 whatever the franking switch says.
- **Dollars:** each month's figure times the value at the start of the month, added up and divided by the years in the window. A window shorter than a year is annualised.
- **Verdicts:** a verdict needs 36 months; before then it is "Too early to tell". A fee under 0.05pp a year is "Low cost" and isn't weighed. Otherwise a class is "Earning its fee" when alpha before fees is at least the fee, "Alpha below its fee" when it is positive but smaller, and "No alpha before fees" at zero or below.
- **Evidence:** a yearly figure's standard error is tracking error over the root of the years it covers. A verdict's evidence is how far alpha before fees stands from the fee: strong at three standard errors, moderate at two and weak at one. A verdict takes a colour only when its evidence is moderate or strong. The break-even information ratio is the fee over tracking error; above 0.5 a fee is hard to earn back.
- **Tie-out:** the Checks section adds up the classes' fees over the last 36 months against the total's own. The overlay accounts, fees charged at the fund level and rounding make up the gap, and a gap over 15% is flagged. It also names any class whose holdings with figures before fees make up under 95% of its value.

## The Managers tab

The Managers tab splits each asset class's net alpha into the managers and VFMC strategies that run it, and adds them up to the whole fund, to show who earns the fund's alpha, who takes its active risk and whether their fees are fair for that risk. The work is in `fcim_managers.js`, and `fcim_managers.py` does the refresh's part. Pick the month, the window (the month, FYTD, 1 year, 3 years, the default, 5 years or All) and the whole fund or one asset class. Only official months are split by manager, so a provisional month shows the last official month before it, and says so. A link to `index.html#managers` opens on this tab. If the refresh has no manager lines, the tab is left off the page.

1. **Managers in brief:** what external managers, VFMC's own strategies and implementation and timing added over the window, in percentage points and dollars; how many external managers beat their own benchmarks after fees; the largest contributor and detractor; and how much of the tracking error comes from managers' positions. A table gives every window side by side, and a chart runs each one's dollars added through the window.
2. **From the managers to net alpha:** a bridge from external managers (against their own benchmarks, then their benchmarks against the class's, then those in classes with absolute benchmarks against the class's alone), VFMC's overlay and its own portfolios, and implementation and timing, through asset allocation and the benchmark mix, to the official net alpha. For one asset class, it runs from the class's managers to the class's alpha.
3. **What the managers added in each asset class:** each class's alpha split into what external managers, VFMC and implementation added within it, in percentage points of the class, and what the class's managers added to the whole fund, in points and dollars. A class held for only part of the window, or too small to split, says so. Select a class to see the whole tab for it alone.
4. **Largest contributors and detractors:** the ten external managers that added the most and the ten that cost the most, to the whole fund or, for one class, to that class, by parent manager or by fund.
5. **Where the active risk comes from:** the fifteen largest risk takers, the rest together, and the fund's own decisions (asset allocation and the benchmark mix): each one's tracking error on its own, scaled by its weight, beside what it contributes to the fund's tracking error, and how much of its risk other bets offset. A matrix shows how the ten largest risk takers' returns against their own benchmarks move together.
6. **Every manager:** each parent manager, or fund, largest first, in four views: value added, returns against its own benchmark, risk and fees. The largest 20 show first, with a button for the rest, and a parent manager opens to its asset classes, where it runs more than one, or its funds.
7. **Are the fees fair for the risk?** Two maps of each manager in each asset class with a relative benchmark and a year of figures: its fee against its tracking error, with lines for a fair and a rich fee, and its net alpha against its tracking error, with lines for information ratios of 0.5 and -0.5. A table gives the fifteen largest fees, with each one's tracking error, the information ratio it needs to earn its fee, its alpha before and after fees, and whether the fee is fair for the risk.
8. **Managers across asset classes:** each manager with money in more than one class, and what it added to the whole fund in each.
9. **One manager up close:** pick a manager here, or select one anywhere on the tab: its classes, funds, share of the fund and fee, a verdict on its whole record, its value added, rolling 12-month relative return and drawdown month by month, its figures over each window, and each of its funds.

How the manager numbers are worked out:

- **Basis:** Net of fees 2 (505), before franking credits, whatever the franking switch says, so each class's managers add up to its alpha in the attribution at that basis.
- **Lines:** each FCIM and VIF holding in each asset class, with holdings in VFMC trusts looked through to the managers inside, up to three levels. What the managers leave of a trust's return is its own costs and timing, except in trusts that hedge their currency at the unit level, where it is mostly the hedge and is shared across their managers by value. A holding's share of its class comes from its contribution, scaled so the holdings add up to the attribution's figure for the class; where that is unstable, its share of opening value is used, and what is left goes to flows and timing.
- **Implementation and timing:** currency hedging, futures and overlays, transitions, trust costs, flows and anything the Vault doesn't itemise sit together, apart from any manager. It is not judged. A holding worth under $1m at the start of a month (being funded or wound up) counts as a transition that month, so a manager's record starts with its first full month; a manager's last month, as it is wound up, counts as a transition too. A holding named as a market exposure (futures that keep a class at its weight) is futures and overlays; a synthetic exposure is VFMC's own strategy.
- **Value added:** a manager's contribution less its weight times its class's benchmark, in percentage points of the fund (or of the class, for value added to the class). It splits into skill, its return against its own benchmark, and benchmark fit, its own benchmark against its class's; in classes with absolute benchmarks it is not split, and the manager is measured against the class benchmark alone. Each month is linked over the window as the attribution is, so the managers' bridge closes on the official net alpha. Windows over a year are a year.
- **Parent managers:** lines merge across FCIM, VIF and sibling trusts by asset class and name. Each external line's parent comes from `data/manager_map.json` if it names one, then the manager the Vault's entity details give its holdings, then the first distinctive word of its name. Holdings the Vault flags internal, whose names start with VFMC, or that describe a synthetic exposure are VFMC's own strategies.
- **Risk:** volatility, beta, tracking error and information ratio need 12 months; a shorter window is measured over the 12 months to its end. Where a manager's record is shorter than the window, its figures cover its record. A manager's contribution to the fund's tracking error is its tracking error on its own, scaled by its weight, times its correlation with the total, so contributions add up to the total. Unlisted classes valued with a lag also show tracking error with Geltner's correction, the measured figure times root((1 + rho) / (1 - rho)), where rho is how much each month echoes the last, held between 0 and 0.8.
- **Fees:** a manager's fee is its return before fees (501) less its Net of fees 2 return, where the Vault shows both, and counts once at least half its money shows one; otherwise it is not visible, not nil. The fee over the tracking error is the information ratio a manager needs just to pay it. A good active manager's information ratio before fees is about 0.3, so a fee up to a tenth of the tracking error is fair for the risk: it leaves the fund two-thirds of such a manager's alpha. Over 0.15 of the tracking error is rich: the fee takes more than half. A fee under 0.05pp a year is low cost.
- **Verdicts:** a verdict on a manager's whole record against its own benchmark needs 36 months. Net alpha a year at least two standard errors above nil is adding value, one to two likely adding, within one unclear, and the same below nil likely costing or costing value. Classes measured against cash or inflation plus a margin, or appraisals (infrastructure, property, hedge funds, private credit, insurance, private equity and other strategies), get no verdict on skill or on fee for the risk, as a gap to such a benchmark says as much about the market as the manager.

### Correct how managers are grouped

The Vault's entity details name most holdings' managers, but some are missing, out of date or spelt two ways. To correct them, without committing anything:

1. Copy `manager_map.template.json` to `data/manager_map.json`.
2. Fill in any of its three sections, and leave the others empty:
   - `entities`: a holding's entity code and the parent manager it belongs to. This wins over the Vault's.
   - `names`: words in a holding's name, in lower case, and the parent manager for any holding whose name contains them.
   - `rename`: a parent manager's name as the tab shows it (or the Vault's, with its legal words) and the name to show instead. Two names renamed to one become a single manager.
3. Run the refresh (`--offline` is enough).

The Checks section says how much of the fund is grouped by name alone, with no manager in the Vault: those holdings are the first to check.

## The Portfolio tab

The Portfolio tab looks for the mix of asset classes with the highest expected return, asset class returns (beta) plus managers' alpha, at no more than today's volatility, within the IRMP's limits. Pick a month: the mix is worked out at the last official month at or before it. The work is in `fcim_portfolio.js`. A link to `index.html#portfolio` opens on this tab.

1. **The asset mix in brief:** what the suggested mix could add, in dollars and % a year, how often it beats today's mix across resamples of the record, and the moves that hold up. A table splits the expected return into asset class returns, alpha and volatility drag. A chart shows the most return each level of volatility could expect, within this review's limits and anywhere in the ranges, with today's, the suggested and the strategic mixes as points.
2. **Moves the record supports:** each class's weight now and suggested, the change, the middle 80% of the resampled weights, the share of resamples that agree, and the limit that binds at this review.
3. **Where to spend active risk:** each class's share of the fund's active risk against its share of the skill its record shows.

A switch chooses where expected asset class returns come from: **Long-term assumptions** (the IRMP's capital market assumptions, the default, as the IRMP sets the fund's objectives) or **Our record**. It shows only when the IRMP's assumptions are set up; without them the tab uses the record. Alpha always comes from the record.

How the mix is worked out:

- **Alpha:** each class's net alpha from its record, shrunk towards no skill. A record of y years keeps q / (q + 1) of its alpha, where q is 0.3 squared times y, so a short record counts for little.
- **Our record:** unlisted classes' returns are desmoothed: where a class's returns follow the month before by more than 0.1 (their lag-one correlation), that persistence is taken out, up to 0.75. Expected returns are shrunk towards a common mean, and covariances towards one average correlation.
- **Long-term assumptions:** the IRMP's returns are compound rates, so each is raised by half its variance before mixes add them up. Each is taken to be uncertain by its volatility over the root of its horizon (10 years unless the IRMP says). The risk of the classes' market returns comes from the IRMP's volatilities and correlations; the risk of alpha, and how alphas move together, from the record.
- **Limits:** each class stays within its IRMP range (10 points either side of its SAA without one). A listed class moves at most 5 points of the fund at one review; an unlisted class at most the IRMP's yearly pace (2 points unless it says), and hedge funds twice that. Cash holds the reserve for unlisted calls and currency hedges, so it never falls below its policy weight, or today's if lower. A class with under three years of record, or without an assumption when the IRMP's are set up, stays where it is.
- **Resampling:** the suggested mix is the average of the best mixes over 40 resamples of the record, drawn in 12-month blocks, and of the IRMP's assumptions on that lens. A move counts when at least 70% of resamples move the class the same way by at least 0.25 points.
- **The cost of liquidity:** the expected return given up by moving unlisted classes only at their pace, against moving anywhere in the ranges at once.
- **Active risk:** a class's share is its weight times its tracking error, as a share of the total. Its share of skill is in proportion to its shrunk information ratio, Grinold and Kahn's rule for independent managers.

## The Overview tab

The front page puts the whole fund on one screen and prints on one A4 landscape page. It fits a 1920 by 1080 monitor, full screen or in a maximised browser window; on a smaller laptop screen, zoom out with Ctrl and minus. Pick a month: the return figures follow it, while the asset classes, risk, fees and decisions rest on the last official month at or before it, and each panel says which month it runs to. The work is in `fcim_overview.js`, which draws on the other tabs' engines and adds no figures of its own.

1. **Net alpha after fees:** FYTD as the headline figure, in percentage points and dollars, beside the month, FYTD, 1 year and 3 years drawn to one scale, with the IRMP's alpha target on the 3 year row. While the month is provisional, it also gives the official figure to the last month-end and names any estimate that stands out, to confirm before quoting.
2. **Net alpha each month:** the last three years, with the 12-month average. Click a month to move the page to it.
3. **Four measures:** net alpha over 3 years, the dollars a year it added, tracking error over 3 years with the information ratio, and the fees paid, each with a line of its last three years.
4. **Where net alpha came from:** the attribution for the month, FYTD or 1 year: the asset classes that moved it most, the rest as one line, then allocation and the other effects, adding up to the official net alpha.
5. **Asset classes:** each class's weight in its IRMP range, net alpha FYTD and over 3 years, whether its managers earn their fees, and its share of tracking error.
6. **Three decisions:** the top three from the Insights tab, each with the dollars a year it is expected to add, an 80% range, the chance it adds value, how strong the evidence is and how soon it can be made. Who decides is named once beneath when it is the same for all three.
7. **What needs a look:** most pressing first. In a provisional month, the daily figures that stand out, to confirm before quoting; then any class outside or near its IRMP range, net alpha over 3 years short of the IRMP's target, managers who fall short of their fee, a class carrying a large share of the tracking error, and data checks that need a look.

Point at any figure, row or tile to see what it is and how it is measured, or tab to it with the keyboard. Every panel, row and tile links to the tab with the detail, and the panel it opens flashes once so it is easy to find. The chip at the top says how many of the checks against the Vault pass, and opens them.

## The Insights tab

The decisions and findings in full, which the Overview draws on. Pick a month: the headline figures follow it, while fees, risk and decisions rest on the last official month at or before it. The work is in `fcim_insights.js`.

1. **Where we stand:** net alpha FYTD and over 3 years (against the IRMP's alpha target, if it sets one), the value active management added after fees over 3 years in dollars a year, tracking error, and the fees paid. Each links to the tab with the detail.
2. **Three decisions to weigh:** up to three changes, each with its expected value a year and an 80% range, the chance it adds value, the strength of the evidence, how soon it can be made and who decides, what binds, and what would change the call.
3. **What the numbers say:** up to two findings from each tab, in the order the tabs tell the story.
4. **Each asset class on one line:** weight against SAA, net alpha FYTD and over 3 years, fee and fee verdict, share of active risk, value added, evidence over the whole record, and the move the suggested mix makes.

How decisions are chosen:

- **Candidates:** index or replace listed managers that trail after fees; review unlisted managers before the next commitment; review listed managers, with indexing as the alternative, where the record falls short of the bar for a change; move active risk to where the record shows skill; tilt the asset mix; or hold it.
- **Guardrails:** a decision needs 36 months of record, with net alpha of the same sign in both halves, at least a 70% chance of adding value, and must be worth at least half a basis point of the fund a year. Holding the mix is a valid decision. A review decides nothing yet, so it needs only better than even odds that indexing would add value.
- **Valuing:** managers' alpha is shrunk towards no skill before it is valued, while fees are certain. Indexing a listed class is taken to cost 0.05pp a year. An unlisted class can't be indexed, so its managers are weighed against an average manager at the same fee. Classes measured against inflation or cash plus a margin are left out of manager and active-risk decisions, as a gap to such a benchmark says as much about the market as the managers.
- **Ranking:** value a year, times the chance of adding it, times how soon it can be made (within weeks 1, within a year 0.8, over several years or as managers' capacity allows 0.5, at the next commitment 0.3). One decision per theme, and at most three. Each is valued against today's portfolio, so two decisions' values can overlap.
- **Who decides:** each decision is a change within the IRMP's ranges, so it falls to whoever the IRMP's governance names for those, or the CIO if it isn't set up.
- **Basis:** the page follows the franking switch, except fee figures, which are on Net of fees 2 as on the Fees tab.

Decisions are prompts for the investment committee, not instructions. None counts transition costs, tax or the time a manager search takes.

## IRMP limits and assumptions

The Overview, Fees, Portfolio and Insights tabs use the Investment Risk Management Plan's (IRMP) limits and assumptions: each asset class's range, which classes are slow to trade, the alpha target, each client's SAA and any glide path, the capital market assumptions, and who decides at each level. They are internal, so they live in a local file that is never committed:

1. Copy `irmp_constraints.template.json` to `data/irmp_constraints.json`.
2. Fill in the figures from the current IRMP. Leave any part `null` to use its default.
3. Run the refresh (`--offline` is enough).

The refresh checks each part of the file on its own. A part that is missing or fails a check, such as a client SAA that doesn't add up to 100, falls back to its default, and the Checks section says why. Without the file the tabs use these defaults: no alpha target; each class within 10 points of its SAA; property, infrastructure, private credit, private equity and other strategies as unlisted, and hedge funds as redeemable on notice; unlisted classes moving at most 2 points of the fund a year; and no capital market assumptions, so the Portfolio tab uses the record alone.

## Known limits

- Asset class figures start in October 2019, so attribution before then isn't available.
- In September 2023, when VIF was funded, VIF counts as one block in the attribution.
- A class holding less than $1m shows no return or benchmark, but its contribution still counts.
- Each asset class combines FCIM's and VIF's holdings of it, which the Vault doesn't publish as one series, so a class's FYTD, 1 and 3 year figures are compounded from its monthly figures.
- Unlisted assets (property, infrastructure, private equity and private credit) are valued infrequently, so their monthly figures are smooth and their tracking error and volatility understate the risk. Persistence on the Risk tab shows how much smoothing there is.
- For some holdings the Vault's risk view carries a different monthly return or benchmark from the official one, so its published risk figures differ from the page's. The tie-out lists them.
- Fees a pooled fund charges inside its unit price are in both its returns, so the Fees tab can't see them, and that fund's alpha before fees is understated by the same amount.
- Only official months have fees. Fee figures start with the first month of figures before fees in the raw pulls. Pulls saved before the Fees tab was added go back only three years; the next live refresh (not `--offline`) pulls the whole history, as far as the Vault has it.
- The Portfolio tab and the decisions rest on past returns and the IRMP's assumptions, and count no transition costs or tax. On the long-term assumptions, unlisted classes' risk is the IRMP's own figure, not the desmoothed record.
- Manager figures start in October 2019, with the asset class figures. Where the Vault's holding trees don't break a holding down in a month, that month's value added sits under Implementation and timing as "Not itemised", so a manager's record has a gap there.
- A manager's own benchmark is the one the Vault holds for its holding. Where that is the class's benchmark, all of its value added is skill and none is benchmark fit.
