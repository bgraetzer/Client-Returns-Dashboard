# Portfolio Risk Dashboard

VFMC's **FCIM + VIF returns dashboard**: returns, attribution, risk, fees, managers, the Manager Concentration Risk Framework (MCRF), portfolio construction and the **Client Returns Forecast**, all from VFMC's BNY Data Vault, in one page with one title bar.

## Open it

Double-click `open_dashboard.cmd` in this folder (or in `fcim_dashboard`). It finds the Python with the VFMC Data Layer, pulls the data on the first run, starts a local server on port 8082 (or the next free port up to 8090, visible to this computer only) and opens the dashboard. Select **Update data** on the Overview tab to pull the latest Vault figures; it refreshes every tab, the Client Returns Forecast included.

## What is where

```
open_dashboard.cmd              Opens the dashboard (forwards to fcim_dashboard\open_dashboard.cmd)
PRODUCT.md                      Who it is for, what it does, and its principles
.github/copilot-instructions.md Notes for GitHub Copilot and contributors
fcim_dashboard/                 The dashboard: page, server, launcher, refresh scripts and tests
  index.html, app.js, styles.css  The page; the masthead (navy title bar and tabs) is in index.html
  refresh_fcim_data.py            Pulls the Vault and builds data/fcim_data.js
  serve_fcim_dashboard.py         Local server and the Update data endpoint
  launch_fcim_dashboard.ps1       The launcher behind open_dashboard.cmd
  client_forecast/                The Client Returns Forecast tab (its own page, shown in a frame)
    refresh_vault_data.py           Pulls client returns and objectives, builds client_forecast/data/vault_data.js
    client_data.json                The retired manual dashboard's data, verified against the Vault
  data/, client_forecast/data/    Local Vault figures: git-ignored, never commit
```

See [fcim_dashboard/README.md](fcim_dashboard/README.md) for the full guide (every tab, the refresh, the method and the tests) and [fcim_dashboard/client_forecast/README.md](fcim_dashboard/client_forecast/README.md) for the forecast tab.

## Keep the data private

This repository is public. Official Vault figures and Bloomberg values are internal. Everything the refreshes write goes into the git-ignored `data/` folders. Do not commit, upload or email anything from them.

## Run the tests

```powershell
cd fcim_dashboard
node --test              # page calculations, the forecast tab's included
python -m pytest -q      # refresh, server and data-building tests
```

The earlier manually maintained client returns dashboard (`dashboard.html`, `Client Returns.xlsx` and its scripts) is retired; it remains in git history.