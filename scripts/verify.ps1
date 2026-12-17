# Fast parallel verification script for MediaPulse (Windows PowerShell)
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

Write-Host "==> Starting parallel verification (frontend build + ruff + bandit + pytest -n 4)..." -ForegroundColor Cyan

$jobFrontend = Start-Job -ScriptBlock {
    param($r)
    $ErrorActionPreference = "Continue"
    Set-Location (Join-Path $r "frontend")
    $out = & npm.cmd run build 2>&1 | Out-String
    [pscustomobject]@{ Code = $LASTEXITCODE; Output = $out }
} -ArgumentList $root

$jobPy = Start-Job -ScriptBlock {
    param($r)
    $ErrorActionPreference = "Continue"
    Set-Location $r
    $o1 = & .\.venv\Scripts\ruff.exe check bot/ alembic/ tests/ scripts/ 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { return [pscustomobject]@{ Code = $LASTEXITCODE; Output = $o1 } }
    $o2 = & .\.venv\Scripts\bandit.exe -r bot/ scripts/ -ll -q -x bot/web/dist 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { return [pscustomobject]@{ Code = $LASTEXITCODE; Output = "$o1`n$o2" } }
    $o3 = & .\.venv\Scripts\python.exe -m pytest -n 4 -q 2>&1 | Out-String
    [pscustomobject]@{ Code = $LASTEXITCODE; Output = "$o1`n$o2`n$o3" }
} -ArgumentList $root

Wait-Job $jobFrontend, $jobPy | Out-Null

$rFrontend = Receive-Job $jobFrontend
$rPy = Receive-Job $jobPy
Remove-Job $jobFrontend, $jobPy -Force

Write-Host $rFrontend.Output
Write-Host $rPy.Output

$sw.Stop()
if ($rFrontend.Code -ne 0 -or $rPy.Code -ne 0) {
    Write-Host "==> Verification FAILED in $($sw.Elapsed.TotalSeconds.ToString('0.0'))s" -ForegroundColor Red
    exit 1
}
Write-Host "==> All checks PASSED in $($sw.Elapsed.TotalSeconds.ToString('0.0'))s" -ForegroundColor Green
