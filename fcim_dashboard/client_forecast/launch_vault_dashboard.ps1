# Launch the Vault returns dashboard
# Starts a local web server in this folder (this computer only) and opens the dashboard.

$port = 8081
$url = "http://127.0.0.1:$port/index.html"

Write-Host "Starting the Vault returns dashboard..." -ForegroundColor Cyan

$dataFile = Join-Path $PSScriptRoot "data\vault_data.js"

if (-not (Test-Path $dataFile)) {
    Write-Host "No Vault data on this computer yet. Pulling it from the Data Vault now (first run only)..." -ForegroundColor Yellow
    Push-Location $PSScriptRoot
    try {
        python refresh_vault_data.py
    }
    finally {
        Pop-Location
    }

    # Check for the file rather than the exit code, which can be non-zero even when the refresh succeeds
    if (Test-Path $dataFile) {
        Write-Host "Vault data created. For current Bloomberg inflation forecasts, run 'python refresh_vault_data.py --bloomberg' later (see README.md)." -ForegroundColor Green
    }
    else {
        Write-Host "Couldn't create the Vault data. Check the messages above, then run 'python refresh_vault_data.py' in this folder (see README.md)." -ForegroundColor Red
    }
}

# Bind to 127.0.0.1 so the official figures are not served to other computers on the network
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList "-NoExit", "-Command", "python -m http.server $port --bind 127.0.0.1"

Start-Sleep -Seconds 2

Start-Process $url

Write-Host "Dashboard launched at $url" -ForegroundColor Green
Write-Host "To stop the server, close the Python HTTP server window." -ForegroundColor Yellow
