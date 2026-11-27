# Ankur one-time setup (Windows PowerShell 5.1+)
# Usage:  powershell -ExecutionPolicy Bypass -File .\setup.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "== Ankur setup ==" -ForegroundColor Green

# --- Python 3.12 (MediaPipe 0.10.14 has no wheels for 3.13 yet) ---
$py = $null
$candidates = @(@('py', '-3.12'), @('python3.12'), @('python'))
foreach ($c in $candidates) {
    $exe = $c[0]
    $pre = @($c | Select-Object -Skip 1)
    try {
        $v = & $exe @pre -c "import sys; print(sys.version_info[0] * 100 + sys.version_info[1])" 2>$null
        if ("$v".Trim() -eq '312') { $py = $c; break }
    } catch {}
}
if (-not $py) { throw 'Python 3.12 not found. Install it from python.org (MediaPipe needs 3.9-3.12).' }
Write-Host "Using Python: $($py -join ' ')"

Push-Location (Join-Path $root 'inference')
if (-not (Test-Path '.venv')) {
    $pre = @($py | Select-Object -Skip 1)
    & $py[0] @pre -m venv .venv
}
& .\.venv\Scripts\python.exe -m pip install --upgrade pip -q
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt -q
if (-not (Test-Path 'models\meta.json')) {
    Write-Host 'Training domain models on the synthetic cohort (~1 min)...'
    & .\.venv\Scripts\python.exe -m training.train
}
Pop-Location

# --- Node 20+ ---
Push-Location (Join-Path $root 'gateway')
npm install --silent
if (-not (Test-Path '.env')) { Copy-Item .env.example .env }
Pop-Location

Push-Location (Join-Path $root 'frontend')
npm install --silent
Pop-Location

Write-Host "`nSetup complete. Run .\start.ps1 to launch all three services." -ForegroundColor Green
