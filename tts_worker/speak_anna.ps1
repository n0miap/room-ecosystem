param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Text,
    [ValidateRange(-12, 12)]
    [int]$Pitch = 2,
    [ValidateRange(-50, 50)]
    [int]$Rate = 5,
    [ValidateRange(0.0, 1.0)]
    [double]$IndexRate = 0.10,
    [ValidateRange(0.0, 0.5)]
    [double]$Protect = 0.45,
    [string]$OutWav = "",
    [switch]$Play
)

$ErrorActionPreference = "Stop"
$WorkerDir = $PSScriptRoot
$ApplioDir = Join-Path $WorkerDir "applio"
$Py = Join-Path $ApplioDir ".venv\Scripts\python.exe"
$EdgeTts = Join-Path $ApplioDir ".venv\Scripts\edge-tts.exe"
$LogDir = Join-Path $ApplioDir "logs\anna_yanami"
$OutDir = Join-Path $WorkerDir "outputs"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if (-not $OutWav) {
    $ts = Get-Date -Format "yyyyMMdd_HHmmss"
    $OutWav = Join-Path $OutDir "speak_$ts.wav"
}

$pthFile = Get-ChildItem -Path $LogDir -Filter "*.pth" -File |
    Where-Object { $_.Name -notmatch '^(G|D)_' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if (-not $pthFile) { throw "No RVC .pth model found in $LogDir" }

$indexFile = Get-ChildItem -Path $LogDir -Filter "*.index" -File |
    Where-Object { $_.Name -notmatch 'trained' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if (-not $indexFile) {
    $indexFile = Get-ChildItem -Path $LogDir -Filter "*.index" -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
}
if (-not $indexFile) { throw "No .index file found in $LogDir" }

$tmpTxt = [System.IO.Path]::ChangeExtension($OutWav, ".edge.tmp.txt")
$tmpMp3 = [System.IO.Path]::ChangeExtension($OutWav, ".edge.tmp.mp3")
$tmpWav = [System.IO.Path]::ChangeExtension($OutWav, ".edge.tmp.wav")
$ffmpeg = (Get-Command ffmpeg -ErrorAction Stop).Source

try {
    $prevErrPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        [System.IO.File]::WriteAllText($tmpTxt, $Text, [System.Text.UTF8Encoding]::new($false))
        $rateArg = if ($Rate -ge 0) { "+$Rate%" } else { "$Rate%" }
        & $EdgeTts --voice "vi-VN-HoaiMyNeural" "--rate=$rateArg" -f $tmpTxt --write-media $tmpMp3
        if ($LASTEXITCODE -ne 0) { throw "edge-tts failed" }

        & $ffmpeg -y -loglevel error -i $tmpMp3 -ac 1 -ar 40000 -sample_fmt s16 $tmpWav
        if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed" }

        Push-Location $ApplioDir
        try {
            & $Py core.py infer `
                --input-path $tmpWav `
                --output-path $OutWav `
                --pth-path $pthFile.FullName `
                --index-path $indexFile.FullName `
                --pitch "$Pitch" `
                --index-rate "$IndexRate" `
                --volume-envelope "0.25" `
                --protect "$Protect" `
                --f0-method "rmvpe" `
                --export-format "WAV" `
                --embedder-model "contentvec"
            if ($LASTEXITCODE -ne 0) { throw "core.py infer failed" }
        } finally {
            Pop-Location
        }
    } finally {
        $ErrorActionPreference = $prevErrPref
    }

    Write-Output "SAVED: $OutWav"
    if ($Play) {
        $player = New-Object System.Media.SoundPlayer $OutWav
        $player.PlaySync()
    }
} finally {
    Remove-Item -Force $tmpTxt, $tmpMp3, $tmpWav -ErrorAction SilentlyContinue
}
