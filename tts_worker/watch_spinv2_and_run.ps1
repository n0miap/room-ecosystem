$ErrorActionPreference = "Continue"
$ttsDir = "C:\Projects\room-ecosystem\room-brain\tts_worker"
$outDir = Join-Path $ttsDir "outputs"
$logFile = Join-Path $outDir "ot_morning_job.log"
$dualLog = Join-Path $outDir "rvc_v2_dual.log"
$indexFile = Join-Path $ttsDir "applio\logs\anna_yanami_v2_spinv2\anna_yanami_v2_spinv2.index"
$venvPy = Join-Path $ttsDir ".venv\Scripts\python.exe"
$jobScript = Join-Path $ttsDir "post_train_morning_job.py"

function Write-Log([string]$msg) {
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  Add-Content -LiteralPath $logFile -Value "[$ts] $msg" -Encoding UTF8
}

Write-Log "=== WATCHER STARTED (waiting for anna_yanami_v2_spinv2 400e + .index) ==="
$maxWaitMin = 720
$elapsedMin = 0

while ($elapsedMin -lt $maxWaitMin) {
  $dualTail = ""
  if (Test-Path -LiteralPath $dualLog) {
    $dualTail = (Get-Content -LiteralPath $dualLog -Tail 30 -ErrorAction SilentlyContinue) -join "`n"
  }
  $taskInfo = (schtasks /Query /TN RoomBrainAnnaV2DualTrain /FO LIST 2>$null) -join "`n"
  $isRunning = $taskInfo -match "Status:\s+Running"
  $hasComplete = $dualTail -match "PIPELINE COMPLETE:\s+anna_yanami_v2_spinv2"
  $hasFailed = ($dualTail -match "FATAL:|FAILED \(\d+\):|PIPELINE FAILED|ERROR:") -and (-not $isRunning -or ($dualTail -match "Sleep-lock released"))
  $hasIndex = (Test-Path -LiteralPath $indexFile) -and ((Get-Item -LiteralPath $indexFile).Length -gt 1024)

  $hasSleepReleased = $dualTail -match "Sleep-lock released"
  $trainPyAlive = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match "applio|core\.py" }).Count -gt 0

  if ($hasComplete -and $hasIndex -and (-not $trainPyAlive) -and ($hasSleepReleased -or (-not $isRunning))) {
    Write-Log "Detected spinv2 PIPELINE COMPLETE + .index + Sleep-lock released (no active training python)! Waiting 20s for GPU release..."
    Start-Sleep -Seconds 20
    break
  }
  if ($hasFailed) {
    Write-Log "Detected dual training stopped with error; aborting GPU sweep to avoid bad state."
    exit 1
  }
  if (($elapsedMin % 15) -eq 0) {
    Write-Log "Still waiting... (elapsed=${elapsedMin}m, running=$isRunning, complete=$hasComplete, index=$hasIndex)"
  }
  Start-Sleep -Seconds 60
  $elapsedMin += 1
}

if ($elapsedMin -ge $maxWaitMin) {
  Write-Log "TIMEOUT after ${maxWaitMin}m waiting for spinv2."
  exit 2
}

Write-Log "Launching post_train_morning_job.py (GPU enabled)..."
& $venvPy -u $jobScript 2>&1 | ForEach-Object { Add-Content -LiteralPath $logFile -Value "$_" -Encoding UTF8 }
$rc = $LASTEXITCODE
Write-Log "post_train_morning_job.py exited with code=$rc"

Write-Log "Running room-brain unit tests..."
Push-Location "C:\Projects\room-ecosystem\room-brain"
& $venvPy -m unittest discover -s tests -p "test_*.py" -v 2>&1 | ForEach-Object { Add-Content -LiteralPath $logFile -Value "$_" -Encoding UTF8 }
$trc = $LASTEXITCODE
Pop-Location
Write-Log "unittest exited with code=$trc"
Write-Log "=== WATCHER COMPLETE ==="
exit $rc
