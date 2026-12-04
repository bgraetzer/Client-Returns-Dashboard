# Launch the FCIM + VIF returns dashboard
# Starts a local web server in this folder (this computer only) and opens the dashboard.

$port = 8082
$url = "http://127.0.0.1:$port/index.html"

Write-Host "Starting the FCIM + VIF returns dashboard..." -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $PSScriptRoot "data\fcim_data.js"))) {
    Write-Host "No Vault data on this computer yet. Run 'python refresh_fcim_data.py' in this folder first (see README.md)." -ForegroundColor Yellow
}

# Bind to 127.0.0.1 so the official figures are not served to other computers on the network. The server also tells
# the browser to check every file for changes, so a reload after a refresh always shows the new figures.
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList "-NoExit", "-Command", "python serve_fcim_dashboard.py $port"

Start-Sleep -Seconds 2

Start-Process $url

Write-Host "Dashboard launched at $url" -ForegroundColor Green
Write-Host "To stop the server, close the Python HTTP server window." -ForegroundColor Yellow
