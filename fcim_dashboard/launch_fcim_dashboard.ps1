# Launch the FCIM + VIF returns dashboard
# Starts a local web server in this folder (this computer only) and opens the dashboard.

$port = 8082
$url = "http://127.0.0.1:$port/index.html"

Write-Host "Starting the FCIM + VIF returns dashboard..." -ForegroundColor Cyan

$dataFile = Join-Path $PSScriptRoot "data\fcim_data.js"

if (-not (Test-Path $dataFile)) {
    Write-Host "No Vault data on this computer yet. Pulling it from the Data Vault now (first run only, this can take a few minutes)..." -ForegroundColor Yellow
    Push-Location $PSScriptRoot
    try {
        python refresh_fcim_data.py
    }
    finally {
        Pop-Location
    }

    # Check for the file rather than the exit code, which can be non-zero even when the refresh succeeds
    if (Test-Path $dataFile) {
        Write-Host "Vault data created." -ForegroundColor Green
    }
    else {
        Write-Host "Couldn't create the Vault data. Check the messages above, then run 'python refresh_fcim_data.py' in this folder (see README.md)." -ForegroundColor Red
    }
}

# Bind to 127.0.0.1 so the official figures are not served to other computers on the network. The server also tells
# the browser to check every file for changes, so a reload after a refresh always shows the new figures.
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList "-NoExit", "-Command", "python serve_fcim_dashboard.py $port"

Start-Sleep -Seconds 2

Start-Process $url

Write-Host "Dashboard launched at $url" -ForegroundColor Green
Write-Host "To stop the server, close the Python HTTP server window." -ForegroundColor Yellow
