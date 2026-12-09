# Copilot instructions

## What this repository is

One dashboard: VFMC's **FCIM + VIF returns dashboard**, in `fcim_dashboard/`. It is a static page (`index.html`, `app.js`, `styles.css` and the `fcim_*.js` modules) served by a small local Python server (`serve_fcim_dashboard.py`), with data built by Python refresh scripts that read VFMC's BNY Data Vault through the `VFMCDataLayer` package. Tabs: Overview, Insights, Returns, Risk ex-post, Risk ex-ante, Fees, Managers, MCRF Ext Asset Class, MCRF Ext WoP, MCRF Internal, Portfolio and Client Returns Forecast.

- The **Client Returns Forecast** tab is a self-contained page in `fcim_dashboard/client_forecast/` (its own `index.html`, `app.js`, `vault_calc.js`, `styles.css`), shown in an iframe by `renderClientForecast` in `app.js`. Keep it isolated: its styles and scripts must not leak into the main page.
- `fcim_vault.py` and `refresh_fcim_data.py` import shared Vault helpers (`Vault`, `CLIENTS`, `add_months`, `label`, `month_end`) from `client_forecast/refresh_vault_data.py` by putting `client_forecast` on `sys.path`.
- `client_forecast/client_data.json` is the retired manual dashboard's data, read only for the forecast's data check. The retired dashboard (`dashboard.html` and friends) lives only in git history; do not restore it.
- `PRODUCT.md` (root) describes users, purpose, terminology and principles; read it before changing what the page says.

## Do not change without being asked

- **The masthead**: the sticky navy title bar in `fcim_dashboard/index.html` (logo, "FCIM + VIF returns", the tab bar from Overview to Client Returns Forecast, and the Print / PDF, Excel check file and CSV data buttons) and its styles. Keep its look, order and labels identical.
- Official figures: show Vault figures as published; label anything estimated, derived or provisional.

## Data privacy (public repository)

- Everything the refreshes write goes into `fcim_dashboard/data/` and `fcim_dashboard/client_forecast/data/`, which are git-ignored. Never commit, print into docs, or hard-code official figures, manager names, IRMP figures, MCRF parameters or Bloomberg values. Committed templates use example values only.
- The six private settings files in `fcim_dashboard/data/` (`mcrf_config.json`, `manager_groups.json`, `manager_assessments.json`, `irmp_constraints.json`, `manager_map.json`, `exante_config.json`) are shared with the team only through its SharePoint folder (PRS > Portfolio Risk > Portfolio Risk Dashboard > FCIM dashboard settings), which `fcim_shared.py` keeps in step with `data/` at each launch and Update data (newest wins, assessments merged). Edit them in `data/` as usual; the next launch or update shares the change. Never hard-code a user's own path: `fcim_shared.locate` finds OneDrive and SharePoint paths on any computer.
- Never store credentials or tokens; the Vault is read-only and uses Windows sign-in.

## Running things (Windows, PowerShell)

- Open the dashboard: `open_dashboard.cmd` (root or `fcim_dashboard`). It runs `launch_fcim_dashboard.ps1`, which finds the Python with the Data Layer (saved in `data/local_settings.json`), syncs the team's shared settings (`fcim_shared.py`, rebuilding `--offline` when new ones arrive), creates missing data on the first run, serves on port 8082 to 8090, and opens the page with `?update=1` (which starts Update data) on a computer that has never updated and lacks the MCRF tree or RiskManager extracts.
- **Update data** (POST `/api/refresh`) syncs the shared settings, runs `refresh_fcim_data.py --out-dir <temp>`, swaps the outputs into `data/`, runs `client_forecast/refresh_vault_data.py`, then syncs again. Failed optional pulls are reported as a partial update via the `WARNINGS` phrases in `serve_fcim_dashboard.py`; keep those phrases in sync with the refresh scripts' messages. Tests that exercise the server patch `fcim_shared.folder`, so they never touch the real SharePoint folder.
- Rebuild without connecting: `python refresh_fcim_data.py --offline` in `fcim_dashboard`, and `python refresh_vault_data.py --offline` in `client_forecast`. Use the Python environment that has `VFMCDataLayer`, `pandas`, `numpy` and `openpyxl`.
- Tests, from `fcim_dashboard`: `node --test` (JavaScript, recursive, so it includes `client_forecast`) and `python -m pytest -q` (Python). Data-dependent tests skip when local data is absent. Add focused tests beside the module you change (`*.test.js`, `test_*.py`).

## Conventions

- Plain JavaScript (no build step, no npm dependencies) and Python 3 standard library plus pandas, numpy and openpyxl.
- Text files use CRLF line endings and UTF-8 without BOM; keep them that way when editing.
- Page copy is plain English, sentence case, with units and dates on every number. Update `fcim_dashboard/README.md` (and `client_forecast/README.md` for the forecast) when behaviour changes.
- Commits made by Copilot end with the trailer `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`.