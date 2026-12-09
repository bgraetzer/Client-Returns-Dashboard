# Launch the FCIM + VIF returns dashboard
# Finds the Python that has the VFMC Data Layer (so Update data can reach the Vault), starts a local web server in
# this folder (this computer only), or reuses one already running here, and opens the dashboard.
# -NoBrowser starts or finds the server without opening the page.
param([switch]$NoBrowser)

$here = $PSScriptRoot
$settings = Join-Path $here "data\local_settings.json"
$needs = "import VFMCDataLayer, pandas, numpy, openpyxl"

Write-Host "Starting the FCIM + VIF returns dashboard..." -ForegroundColor Cyan

function Test-DataLayer([string]$python) {
    if (-not $python -or -not (Test-Path $python)) { return $false }
    try {
        & $python -c $needs 2>$null | Out-Null
        return ($LASTEXITCODE -eq 0)
    } catch { return $false }
}

# The Python to use: FCIM_PYTHON, the one found last time, a virtual environment next to this folder, the one on the
# path, then any virtual environment in a folder under C:\Dev or the home folder. The first with the Data Layer wins.
$candidates = @()
if ($env:FCIM_PYTHON) { $candidates += $env:FCIM_PYTHON }
if (Test-Path $settings) {
    try { $saved = (Get-Content $settings -Raw | ConvertFrom-Json).python; if ($saved) { $candidates += $saved } } catch {}
}
$candidates += (Join-Path $here ".venv\Scripts\python.exe")
$candidates += (Join-Path (Split-Path $here) ".venv\Scripts\python.exe")
$candidates += @(Get-Command python -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike "*WindowsApps*" } | ForEach-Object { $_.Source })
$candidates += @(Get-ChildItem "C:\Dev\*\.venv\Scripts\python.exe", "$env:USERPROFILE\*\.venv\Scripts\python.exe" -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })

$python = $null
foreach ($c in ($candidates | Where-Object { $_ } | Select-Object -Unique)) {
    if (Test-DataLayer $c) { $python = $c; break }
}
$hasLayer = [bool]$python
if ($python) {
    New-Item -ItemType Directory -Force -Path (Join-Path $here "data") | Out-Null
    # Keep anything else saved there, such as "shared" (see README.md, Share the settings with the team).
    $saved = [ordered]@{}
    if (Test-Path $settings) {
        try { (Get-Content $settings -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $saved[$_.Name] = $_.Value } } catch {}
    }
    $saved["python"] = $python
    [IO.File]::WriteAllText($settings, ($saved | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
    Write-Host "Using $python, which has the VFMC Data Layer." -ForegroundColor Green
} else {
    $python = @(Get-Command python -ErrorAction SilentlyContinue | ForEach-Object { $_.Source })[0]
    Write-Host "No Python with the VFMC Data Layer was found, so Update data can't reach the Vault." -ForegroundColor Yellow
    Write-Host "Install the Data Layer (see README.md) or set FCIM_PYTHON to its Python, then run this again." -ForegroundColor Yellow
    if (-not $python) { Write-Host "No Python was found at all." -ForegroundColor Red; exit 1 }
}

# The team's settings (the MCRF framework, manager groups, assessments, IRMP limits and the like) are internal, so they
# never come from GitHub: take the latest from the team's shared folder on SharePoint, or share newer ones made here.
New-Item -ItemType Directory -Force -Path (Join-Path $here "data") | Out-Null
Push-Location $here
try { & $python fcim_shared.py; $tookSettings = ($LASTEXITCODE -eq 2) } finally { Pop-Location }

# First run on this computer: pull the Vault data with the Python found above, so the page opens with figures.
$dataFile = Join-Path $here "data\fcim_data.js"
if (-not (Test-Path $dataFile)) {
    Write-Host "No Vault data on this computer yet. Pulling it from the Data Vault now (first run only, this can take a few minutes)..." -ForegroundColor Yellow
    Push-Location $here
    try { & $python refresh_fcim_data.py } finally { Pop-Location }
    # Check for the file rather than the exit code, which can be non-zero even when the refresh succeeds.
    if (Test-Path $dataFile) {
        Write-Host "Vault data created." -ForegroundColor Green
    } else {
        Write-Host "Couldn't create the Vault data. Check the messages above, then select Update data once the page opens (see README.md)." -ForegroundColor Red
    }
} elseif ($tookSettings -and $hasLayer -and (Test-Path (Join-Path $here "data\raw\manifest.json"))) {
    # New settings arrived: rebuild from the last pull, without the Vault, so the page shows them now.
    Write-Host "New settings arrived from the team's shared folder, so rebuilding the dashboard from the last pull (a minute or two)..." -ForegroundColor Yellow
    Push-Location $here
    try { & $python refresh_fcim_data.py --offline } finally { Pop-Location }
}
# The same for the Client Returns Forecast tab, which has its own data in client_forecast\data.
$forecastDir = Join-Path $here "client_forecast"
$forecastFile = Join-Path $forecastDir "data\vault_data.js"
if (-not (Test-Path $forecastFile)) {
    Write-Host "No Client Returns Forecast data on this computer yet. Pulling it from the Data Vault now (first run only)..." -ForegroundColor Yellow
    Push-Location $forecastDir
    try { & $python refresh_vault_data.py } finally { Pop-Location }
    if (Test-Path $forecastFile) {
        Write-Host "Client Returns Forecast data created." -ForegroundColor Green
    } else {
        Write-Host "Couldn't create the Client Returns Forecast data. Select Update data once the page opens (see README.md)." -ForegroundColor Red
    }
}

# A server already showing this folder is reused; one showing something else keeps its port, and this one takes the
# next free port.
function Get-ServerInfo([int]$p) {
    try { return Invoke-RestMethod -Uri "http://127.0.0.1:$p/api/info" -TimeoutSec 2 } catch { return $null }
}
$port = $null
$start = $true
foreach ($p in 8082..8090) {
    $info = Get-ServerInfo $p
    if ($info -and $info.folder -and ($info.folder.TrimEnd("\") -eq $here.TrimEnd("\"))) { $port = $p; $start = $false; break }
    if (-not (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue)) { $port = $p; break }
}
if (-not $port) { Write-Host "Ports 8082 to 8090 are all in use; close a server window and try again." -ForegroundColor Red; exit 1 }

if ($start) {
    # 127.0.0.1 so the official figures are not served to other computers on the network.
    $cmd = "`$env:FCIM_PYTHON = '$python'; & '$python' -u serve_fcim_dashboard.py $port"
    Start-Process powershell -WorkingDirectory $here -ArgumentList "-NoExit", "-Command", $cmd
    foreach ($i in 1..30) { if (Get-ServerInfo $port) { break }; Start-Sleep -Milliseconds 500 }
} else {
    Write-Host "The dashboard's server is already running on port $port." -ForegroundColor Green
}

$url = "http://127.0.0.1:$port/index.html"
# A computer that has never run Update data and lacks the MCRF tree or RiskManager's forecasts (an earlier first run
# may not have pulled them) opens the page with the update started, so those tabs arrive by themselves. Once an update
# has run, data\refresh.log exists and its message says what could not be pulled, so this happens only once.
$raw = Join-Path $here "data\raw"
$pulled = (Test-Path (Join-Path $raw "mcrf_trees.csv")) -and (Test-Path (Join-Path $raw "exante\rm_history.csv.gz"))
if (-not $NoBrowser) {
    $query = ""
    if (-not $pulled -and -not (Test-Path (Join-Path $here "data\refresh.log"))) {
        $query = "?update=1"
        Write-Host "This computer hasn't pulled the MCRF tree or RiskManager's forecasts yet, so the page starts Update data by itself. The first takes 45 minutes or so; the page reloads with every tab when it is done." -ForegroundColor Yellow
    }
    Start-Process "$url$query"
}
Write-Host "Dashboard open at $url. Select Update data on the Overview to pull the latest Vault figures." -ForegroundColor Green
Write-Host "To stop the server, close its window." -ForegroundColor Yellow
