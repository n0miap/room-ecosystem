param(
  [Parameter(Mandatory = $true)]
  [string]$InputAudio,
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"
if (-not $OutDir) {
  $OutDir = Join-Path $PSScriptRoot "voices\anna_yanami"
}
if (-not (Test-Path $InputAudio -PathType Leaf)) {
  throw "Input audio file not found: $InputAudio"
}

$ffmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpeg) {
  throw "ffmpeg is not in PATH. Install ffmpeg first (e.g. winget install Gyan.FFmpeg), then re-run."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Clean non-overlapping studio voice reel segments verified from Toono Hikaru (Anna Yanami) reel
$clips = @(
  @{ Name = "playful.wav"; Start = "00:00:14"; End = "00:00:30" },
  @{ Name = "butler.wav";  Start = "00:01:12"; End = "00:01:31" },
  @{ Name = "night.wav";   Start = "00:03:26"; End = "00:03:41" }
)

foreach ($clip in $clips) {
  $outPath = Join-Path $OutDir $clip.Name
  Write-Host "Extracting $($clip.Name) [$($clip.Start) -> $($clip.End)]..." -ForegroundColor Cyan
  & $ffmpeg.Source -y -i $InputAudio -ss $clip.Start -to $clip.End -ac 1 -ar 24000 -sample_fmt s16 $outPath
  if ($LASTEXITCODE -ne 0) {
    throw "ffmpeg failed extracting $($clip.Name)"
  }
}

Write-Host "Saved 3 Anna Yanami reference clips in $OutDir" -ForegroundColor Green
