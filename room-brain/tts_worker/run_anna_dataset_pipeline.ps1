param(
    [string]$SourceDir = "C:\Users\nomiap\Videos\[GCD] Make Heroine ga Oosugiru (BD x264 1080p FLAC)",
    [string]$ForceEpisode = "",
    [switch]$CleanupTemp,
    [switch]$SkipSpeakerFilter
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$ttsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$py = Join-Path $ttsDir ".venv_dataset\Scripts\python.exe"
$script = Join-Path $ttsDir "build_makeine_anna_dataset.py"

if (-not (Test-Path -LiteralPath $py)) {
    throw "Missing dataset venv python: $py"
}
if (-not (Test-Path -LiteralPath $script)) {
    throw "Missing pipeline script: $script"
}
if (-not (Test-Path -LiteralPath $SourceDir)) {
    throw "Source anime folder not found: $SourceDir"
}

$argsList = @(
    $script,
    "--source-dir", $SourceDir,
    "--work-dir", (Join-Path $ttsDir "dataset_work"),
    "--out-dir", (Join-Path $ttsDir "datasets\anna_yanami_v2"),
    "--model-dir", (Join-Path $ttsDir "uvr_models")
)

if ($ForceEpisode) {
    $argsList += @("--force-episode", $ForceEpisode)
}
if ($CleanupTemp) {
    $argsList += "--cleanup-temp"
}
if ($SkipSpeakerFilter) {
    $argsList += "--skip-speaker-filter"
}

Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Running Anna Yanami dataset extraction pipeline..."
$prevPref = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $py @argsList
$rc = $LASTEXITCODE
$ErrorActionPreference = $prevPref

if ($rc -ne 0) {
    throw "Dataset pipeline failed with exit code $rc"
}
Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Dataset pipeline finished successfully."
