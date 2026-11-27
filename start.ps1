# Launch Tier 3 (inference :8001), Tier 2 (gateway :4000) and Tier 1 (web :5173) in separate windows.
# Usage:  powershell -ExecutionPolicy Bypass -File .\start.ps1
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Start-Process powershell -ArgumentList '-NoExit', '-Command',
    "Set-Location '$root\inference'; `$host.UI.RawUI.WindowTitle='Ankur inference :8001'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001"

Start-Process powershell -ArgumentList '-NoExit', '-Command',
    "Set-Location '$root\gateway'; `$host.UI.RawUI.WindowTitle='Ankur gateway :4000'; node src/server.js"

Start-Process powershell -ArgumentList '-NoExit', '-Command',
    "Set-Location '$root\frontend'; `$host.UI.RawUI.WindowTitle='Ankur web :5173'; npx vite --port 5173"

Write-Host 'Starting... open http://localhost:5173 in Chrome or Edge in ~10 seconds.' -ForegroundColor Green
