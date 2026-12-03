# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

VFMC's Portfolio Risk & Solutions team, who track how each client portfolio is performing against its official long-term return objective and what return is needed from here to meet it. *(Inferred, not yet confirmed: the primary use is the team's internal monthly review, with figures sometimes printed or exported for meetings.)*

## Product Purpose

Three dashboards live in this repository:

- **Existing dashboard** (`dashboard.html`): the established tool, fed by manually maintained files (`client_data.json`, `Client Returns.xlsx`). It must not be changed by work on the Vault dashboards.
- **Vault dashboard** (`vault_dashboard/`): a separate dashboard built on official monthly returns and objectives from VFMC's BNY Data Vault, read through the VFMC Data Layer Python package. It checks the existing dashboard's history against the Vault for each client, updates to the latest official month, and projects rolling returns and required returns using inflation forecasts from Bloomberg.
- **FCIM + VIF dashboard** (`fcim_dashboard/`): a separate dashboard for FCIM + VIF clients in aggregate. It shows the official monthly, financial year to date, 1 year and 3 year returns against benchmark after fees, the net alpha, and an asset-class attribution that closes exactly to the official net alpha, all from the Data Vault.

Success means the team can trust every historical number because it comes straight from the Vault, can see where the existing data differs, can test forecast assumptions quickly, and can see each month where FCIM + VIF's net alpha came from.

## Positioning

Official numbers, checked. The Vault dashboard reproduces the official objective calculations (SIMCO) from the monthly Vault data and says so on the page, then shows its own verification of the older manual data rather than asking users to take either source on trust. The FCIM + VIF dashboard shows the Vault's official figures as published, marks anything it has to fill or derive, and lists the checks that tie it to the Vault.

## Operating Context

- Six client portfolios, referred to by short codes: ESSDB, ESSSF, TAC, VMIA, VWA, VIF. Objectives are inflation-linked (CPI, Melbourne CPI, WPI or Victorian AWE plus a margin) over rolling 8 or 10 years; VIF is measured since inception.
- Returns are SIMCO "Net of fees 2" monthly returns, except that the ESS funds (ESSDB, ESSSF) use "Net of fees 4" by default, which adds franking credits, as the client performance team reports them; a page switch turns franking credits off. Vault data lands about two weeks after month end; the latest month's objective can be provisional until the ABS publishes the matching inflation figure.
- Data refresh runs on a VFMC Windows machine with Data Vault access (Windows sign-in). Bloomberg inputs come from a Bloomberg Terminal on the same machine.
- The pages are opened locally in a browser from a small local web server.

## Capabilities and Constraints

- Read-only access to the Vault; no secrets or tokens are stored in the repository.
- **This repository is public.** Official Vault figures and Bloomberg-derived values are generated into git-ignored local files and must not be committed. Bloomberg data is licensed for internal use only.
- Forecast assumptions are editable in the page; defaults come from Bloomberg consensus with sources shown.
- Terminology: "objective" (the official benchmark return), "excess" (return minus objective), "required return" (the return needed from now to meet the objective at a future date), "FUM" (funds under management, Vault closing market value). In the FCIM + VIF dashboard, "benchmark" is the market benchmark FCIM and VIF are measured against (not a client's objective), and "net alpha" is return minus benchmark, after fees, in percentage points.
- Open decision: whether the Vault dashboard should eventually replace the existing one.

## Evidence on Hand

- Official monthly returns, objectives and market values from the Data Vault (`SSC_PERFORMANCE_VDM`, `SSC_Client_Objective_VDM`, `SIMCO_PERFORMANCE_OBJECTIVE_VDM`), and State Street's attribution (`SSC_ATTRIBUTION_VDM`).
- The client performance team's monthly results table (October 2026), which the Vault dashboard reproduces for every client, with the ESS funds including franking credits.
- The existing manual data (`client_data.json`, `Client Returns.xlsx`, `Forecast_Assumptions_*.xlsx`) as the baseline to verify.
- No user research, testimonials or usage analytics exist; do not invent them.

## Product Principles

1. Official first: show Vault figures as published and label anything derived, estimated or provisional.
2. Show the check: differences between sources are surfaced with plain-English explanations, never silently overwritten.
3. Assumptions are visible and editable, with their source and date beside them.
4. Plain English over jargon; numbers carry units and dates.
5. Keep the existing dashboard untouched.

## Accessibility & Inclusion

*(Inferred, not yet confirmed.)* Readable when printed to PDF in black and white; status never conveyed by colour alone; keyboard-usable inputs.
