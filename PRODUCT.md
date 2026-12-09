# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

VFMC's Portfolio Risk & Solutions team, who track how each client portfolio is performing against its official long-term return objective and what return is needed from here to meet it. *(Inferred, not yet confirmed: the primary use is the team's internal monthly review, with figures sometimes printed or exported for meetings.)*

## Product Purpose

One dashboard lives in this repository, the **FCIM + VIF returns dashboard** (`fcim_dashboard/`), opened with `open_dashboard.cmd`. The earlier manually maintained client returns dashboard (`dashboard.html`) is retired; its data (`client_data.json`) is kept in `fcim_dashboard/client_forecast/` as the baseline the forecast tab verifies, and its files remain in git history.

- **Client Returns Forecast** tab (`fcim_dashboard/client_forecast/`, shown in a frame so it runs unchanged): built on official monthly returns and objectives from VFMC's BNY Data Vault, read through the VFMC Data Layer Python package. It checks the retired dashboard's history against the Vault for each client, updates to the latest official month, and projects rolling returns and required returns using inflation forecasts from Bloomberg. The dashboard's **Update data** refreshes it too.
- The FCIM + VIF clients in aggregate, across its other tabs (Overview, Insights, Returns, Risk ex-post, Risk ex-ante, Fees, Managers, the three MCRF tabs and Portfolio), including:
  - **Overview**, the front page, puts the whole fund on one screen and one printed A4 page in VFMC's colours: net alpha by period, where it came from, each asset class against its IRMP range, the top three decisions and what needs a look, with a tooltip on every figure and a link from every panel to its detail.
  - **Insights** draws the top findings from every tab and ranks up to three decisions by expected value, the chance of adding value and how feasible they are.
  - **Returns** shows the official monthly, financial year to date, 1 year and 3 year returns against benchmark after fees, the net alpha, and an asset-class attribution that closes exactly to the official net alpha, all from the Data Vault. A month not yet published is estimated from State Street's daily figures and marked provisional.
  - **Risk** shows ex-post tracking error, where it comes from, how the asset classes move together and how far returns and net alpha have fallen.
  - **Fees** weighs each asset class's alpha before fees against the fees paid for it.
  - **Managers** splits each asset class's net alpha into the external managers and VFMC strategies that run it, grouped to their parent managers across funds and asset classes: what each added to its class and to the whole fund over a chosen window, its returns and risk against its own benchmark and on their own, the largest alpha and active-risk contributors and detractors, and whether its fee is fair for the risk it takes.
  - **Portfolio** looks for the asset mix with the most expected return for the same risk, within the IRMP's ranges and the pace unlisted assets can move.

Success means the team can trust every historical number because it comes straight from the Vault, can see where the existing data differs, can test forecast assumptions quickly, can see each month where FCIM + VIF's net alpha came from, can see which managers earn that alpha and take its active risk, and can take a short list of well-evidenced, feasible portfolio decisions to the people who make them.

## Positioning

Official numbers, checked. The Client Returns Forecast reproduces the official objective calculations (SIMCO) from the monthly Vault data and says so on the page, then shows its own verification of the older manual data rather than asking users to take either source on trust. The FCIM + VIF dashboard shows the Vault's official figures as published, marks anything it has to fill or derive, and lists the checks that tie it to the Vault. Its recommendations rest only on official months, and each says how sure the record is, what limits it and what would change it.

## Operating Context

- Six client portfolios, referred to by short codes: ESSDB, ESSSF, TAC, VMIA, VWA, VIF. Objectives are inflation-linked (CPI, Melbourne CPI, WPI or Victorian AWE plus a margin) over rolling 8 or 10 years; VIF is measured since inception.
- Returns are SIMCO "Net of fees 2" monthly returns, except that the ESS funds (ESSDB, ESSSF) use "Net of fees 4" by default, which adds franking credits, as the client performance team reports them; a page switch turns franking credits off. Vault data lands about two weeks after month end; the latest month's objective can be provisional until the ABS publishes the matching inflation figure.
- Data refresh runs on a VFMC Windows machine with Data Vault access (Windows sign-in). Bloomberg inputs come from a Bloomberg Terminal on the same machine.
- The pages are opened locally in a browser from a small local web server.

## Capabilities and Constraints

- Read-only access to the Vault; no secrets or tokens are stored in the repository.
- **This repository is public.** Official Vault figures and Bloomberg-derived values are generated into git-ignored local files and must not be committed. Bloomberg data is licensed for internal use only.
- The IRMP's ranges, liquidity limits and long-term assumptions are read from a git-ignored local file (`fcim_dashboard/data/irmp_constraints.json`) filled in from a committed template. No IRMP text or figures are committed.
- Corrections to how holdings are grouped into parent managers live in a git-ignored local file (`fcim_dashboard/data/manager_map.json`) filled in from a committed template that uses example names only. No manager names or manager figures are committed.
- Forecast assumptions are editable in the page; defaults come from Bloomberg consensus with sources shown.
- Terminology: "objective" (the official benchmark return), "excess" (return minus objective), "required return" (the return needed from now to meet the objective at a future date), "FUM" (funds under management, Vault closing market value). In the FCIM + VIF dashboard, "benchmark" is the market benchmark FCIM and VIF are measured against (not a client's objective), "net alpha" is return minus benchmark, after fees, in percentage points, "fees" are the return before fees less the Net of fees 2 return, and "alpha before fees" is the return before fees less the benchmark before any fee allowance. On the Managers tab, "value added" is a manager's contribution less its weight times its asset class's benchmark, which splits into "skill" (its return against its own benchmark) and "benchmark fit" (its own benchmark against its class's), and a "parent manager" gathers every fund and co-investment a firm runs for FCIM and VIF, across asset classes.
- Decided: the Vault-based Client Returns Forecast replaces the manual client returns dashboard, which is retired.

## Evidence on Hand

- Official monthly returns, objectives and market values from the Data Vault (`SSC_PERFORMANCE_VDM`, `SSC_Client_Objective_VDM`, `SIMCO_PERFORMANCE_OBJECTIVE_VDM`), and State Street's attribution (`SSC_ATTRIBUTION_VDM`).
- State Street's daily figures in `SSC_PERFORMANCE_VDM`, for provisional months, and the Vault's ex-post risk figures (`RISK_PERFORMANCE_VDM`) as a check on the Risk tab.
- Returns before fees from the Vault, set against Net of fees 2, for the Fees tab.
- The FCIM, VIF and VFMC trust holding trees in `SSC_PERFORMANCE_VDM` before fees and at Net of fees 2, with each holding's manager from the Vault's entity details (`DIM_ENTITY_VDM`), for the Managers tab.
- The Investment Risk Management Plan (IRMP), held locally, for each asset class's strategic weight, ranges, liquidity and long-term assumptions.
- The client performance team's monthly results table (October 2026), which the Client Returns Forecast reproduces for every client, with the ESS funds including franking credits.
- The retired dashboard's manual data (`fcim_dashboard/client_forecast/client_data.json`) as the baseline to verify.
- No user research, testimonials or usage analytics exist; do not invent them.

## Product Principles

1. Official first: show Vault figures as published and label anything derived, estimated or provisional.
2. Show the check: differences between sources are surfaced with plain-English explanations, never silently overwritten.
3. Assumptions are visible and editable, with their source and date beside them.
4. Plain English over jargon; numbers carry units and dates.
5. Keep the masthead (the navy title bar with the logo, title, tabs and export buttons) and the Client Returns Forecast tab's own page unchanged unless asked.
6. Recommend with the evidence: each decision shows what it is expected to be worth, how sure the record is, what limits it and who decides, and none rests on a provisional month.

## Accessibility & Inclusion

*(Inferred, not yet confirmed.)* Readable when printed to PDF in black and white; status never conveyed by colour alone; keyboard-usable inputs.
