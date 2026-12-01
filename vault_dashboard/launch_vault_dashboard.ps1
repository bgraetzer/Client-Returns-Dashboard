# Launch the Vault returns dashboard
# Starts a local web server in this folder (this computer only) and opens the dashboard.

$port = 8081
$url = "http://127.0.0.1:$port/index.html"

Write-Host "Starting the Vault returns dashboard..." -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $PSScriptRoot "data\vault_data.js"))) {
    Write-Host "No Vault data on this computer yet. Run 'python refresh_vault_data.py --bloomberg' in this folder first (see README.md)." -ForegroundColor Yellow
}

# Bind to 127.0.0.1 so the official figures are not served to other computers on the network
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList "-NoExit", "-Command", "python -m http.server $port --bind 127.0.0.1"

Start-Sleep -Seconds 2

Start-Process $url

Write-Host "Dashboard launched at $url" -ForegroundColor Green
Write-Host "To stop the server, close the Python HTTP server window." -ForegroundColor Yellow
