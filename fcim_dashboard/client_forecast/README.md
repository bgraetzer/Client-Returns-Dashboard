# Client returns forecast (Vault returns dashboard)

This dashboard is the **Client Returns Forecast** tab of the FCIM + VIF returns dashboard (`../index.html#client-forecast`), which shows it in a frame. It still works on its own page too. It used to be a separate dashboard (`vault_dashboard`), and before it the repository held a manually maintained client returns dashboard (`dashboard.html`), now retired; that dashboard's data, `client_data.json`, is kept in this folder for the data check.

A separate dashboard that shows each client's returns against its official objective, using official monthly figures from VFMC's BNY Data Vault (read through the VFMC Data Layer package) and inflation forecasts from Bloomberg.

It does four things:

1. **Standings:** each client's rolling return, official objective and excess for the latest month, checked against the Vault's official objective results (SIMCO). The ESS funds (ESSDB and ESSSF) include franking credits by default, as in the client performance team's reporting; a switch on the page turns them off.
2. **Data check:** compares every monthly return and objective in the retired manual dashboard's data (`client_data.json`) with the Vault, and explains each group of differences in plain English.
3. **History:** rolling return against objective for each client, on a shared scale.
4. **Forecasts:** editable inflation and return assumptions, with projected excess and the return each client needs from now to meet its objective.


## Keep the data private

This repository is public. Official Vault figures and Bloomberg values are internal (Bloomberg data is licensed for internal use only). Everything the refresh writes goes into `data/`, which is git-ignored. Do not commit, upload or email anything from `data/`, and do not remove `data/` from `.gitignore`.

## What you need (one-off)

- A VFMC Windows computer with Data Vault access. The script signs in with your Windows account. If that isn't available, a browser sign-in window opens.
- A Python environment with the **VFMC Data Layer** package (`VFMCDataLayer`) installed, plus `pandas` and `openpyxl`. Ask Digital & Technology for the standard package if you don't have it.
- For the inflation forecasts: a **Bloomberg Terminal** running and signed in on the same computer, and the `blpapi` package:

  ```powershell
  python -m pip install --index-url=https://blpapi.bloomberg.com/repository/releases/python/simple/ blpapi
  ```

- To run the tests: Node.js 18 or later.

## Refresh the data

**Update data** on the FCIM + VIF dashboard's Overview tab refreshes this tab too: after the FCIM refresh it runs `python refresh_vault_data.py` here (without `--bloomberg`), and reports a partial update if it fails, keeping the last data (`../data/refresh_forecast.log` has its output). To also refresh the inflation figures from Bloomberg, open PowerShell in this folder and run, using the Python environment that has the Data Layer installed:

```powershell
python refresh_vault_data.py --bloomberg
```

| Command | What it does |
|---|---|
| `python refresh_vault_data.py` | Pulls the latest Vault data. Reuses the Bloomberg figures saved on this computer, or the team's May 2026 assumptions if none are saved. |
| `python refresh_vault_data.py --bloomberg` | Also refreshes the inflation figures from the Bloomberg Terminal. |
| `python refresh_vault_data.py --offline` | Rebuilds from the saved raw pulls without connecting to anything. |
| `python refresh_vault_data.py --to-month 2026-09-30` | Stops at the given month end instead of last month. |

Vault figures for a month usually arrive about two weeks after month end. If last month isn't in the Vault yet, the script uses the latest month that every client has. The latest month's objective can be provisional until the ABS publishes the matching inflation figure; the page flags this.

The script prints each client's official and recomputed figures and a summary of the data check. It writes:

| File | Contents |
|---|---|
| `data/vault_data.js` | Loaded by the page |
| `data/vault_data.json` | The same content, used by the tests |
| `data/Vault returns check.xlsx` | The data check (every difference, month by month), official figures, monthly series (including the ESS returns with franking credits) and forecast inputs |
| `data/raw/` | The raw pulls (the ESS returns with franking credits are the `perf_*_509.csv` files), so `--offline` can rebuild without connecting |

The script only reads from the Vault and Bloomberg. It never writes to them, and it stores no passwords or tokens.

## Open the dashboard

Open the FCIM + VIF dashboard with `..\open_dashboard.cmd` and select the **Client Returns Forecast** tab, or go to `index.html#client-forecast` on its server. This page also opens on its own from the same server at `client_forecast/index.html`. If there is no data for this tab on this computer yet, the launcher first runs `python refresh_vault_data.py` here to create it (without `--bloomberg`, so the forecasts use saved or default inflation figures).

To print or save as PDF, use the browser's print command (A4 landscape). Colour is never the only signal, so it reads in black and white.

## Run the tests

```powershell
node --test
```

Run it in this folder, or in `fcim_dashboard`, which runs these tests with the rest. The calculation tests use made-up figures. Two more tests check that the page reproduces, from your local data, the official SIMCO figures and the Vault's ESS figures including franking credits; they are skipped when `data/vault_data.json` doesn't exist.

## How the numbers are worked out

- **Returns:** monthly "Net of fees 2" returns (return type 505) from `SSC_PERFORMANCE_VDM`. These exclude franking credits, and are what SIMCO and the data check use.
- **ESS franking credits:** for ESSDB and ESSSF the page uses "Net of fees 4" returns (return type 509) by default. These are the same returns plus franking credits, which is how the client performance team reports these funds. The "ESS franking credits" switch above the first table changes them back to Net of fees 2. Figures that include franking credits carry a small ᶠ mark. Forecast months use the assumed return, with nothing extra for future franking credits.
- **Objectives:** each client's official monthly objective return from `SSC_Client_Objective_VDM`.
- **Rolling figures:** monthly returns compounded over the objective's horizon (8 or 10 years) and annualised. VIF is measured since inception from its twelfth month, up to 10 years.
- **Official check:** for the latest month, the recomputed figures are compared with `SIMCO_PERFORMANCE_OBJECTIVE_VDM`. SIMCO's returns exclude franking credits, so the ESS figures including them are checked against the Vault's own rolling Net of fees 4 return for the objective's horizon.
- **FUM:** the Vault's closing market value with accruals. It weights the all-clients line.
- **Inflation forecasts:** Bloomberg consensus year-on-year CPI forecasts (`ECPIAU`) are turned into quarterly CPI using the ABS CPI index (`AUCPI`). WPI and Victorian AWE are CPI plus the margins from the team's May 2026 assumptions. After the eight editable quarters (or any quarter without a consensus figure), a long-term rate applies; it defaults to the Bloomberg consensus for the furthest year available, with presets for the team's previous assumption, 10-year breakeven inflation (`ADGGBE10`) and the RBA target midpoint.
- **Assumed return:** 1.94% a quarter, then 8% a year long term (the team's May 2026 assumptions). All assumptions can be edited on the page.
- Forecast quarters are calendar quarters.

The page's "Method and sources" section has the full detail.

## Known issues

- The Data Layer's own Bloomberg connection currently returns "access denied" for this account, because the key it needs isn't shared with us. Until access is granted, the script reads Bloomberg through the Terminal on this computer instead.
- The Vault doesn't hold some of the earliest history in the existing data. Those months are counted in the data check under "Only in the existing file" and are not used.
- ESSSF's returns including franking credits start in Aug 2016, so its 8-year figures including them start in Jul 2024 (Jun 2016 for ESSDB). Earlier months show "n/a" with franking included; choose Excluded to see them.
- The Vault is missing 20 of ESSDB's monthly returns including franking credits, between Jan 2017 and Sep 2019. The script works each one out from the Vault's own rolling returns that span it, and uses it only when that gives an exact answer. The Excel check file and the CSV download mark these months.
