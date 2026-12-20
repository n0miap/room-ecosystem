$ErrorActionPreference = "Stop"

# Prevent Intel Fortran (forrtl) runtime aborts on Windows console control events
$env:FOR_DISABLE_CONSOLE_CTRL_HANDLER = "1"
$env:PYTHONUNBUFFERED = "1"
try {
    $Host.UI.RawUI.WindowTitle = "Anna Yanami RVC Training (DO NOT CLOSE)"
} catch {
}

$WorkerDir = $PSScriptRoot
$ApplioDir = Join-Path $WorkerDir "applio"
$Py = Join-Path $ApplioDir ".venv\Scripts\python.exe"
$OutDir = Join-Path $WorkerDir "outputs"
$ModelName = "anna_yanami"
$LogDir = Join-Path $ApplioDir "logs\$ModelName"

$DriverLog = Join-Path $OutDir "rvc_driver.log"
$TrainOutLog = Join-Path $OutDir "rvc_train.log"
$TrainErrLog = Join-Path $OutDir "rvc_train.err.log"
$PostOutLog = Join-Path $OutDir "rvc_infer.log"
$PostErrLog = Join-Path $OutDir "rvc_infer.err.log"

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Keep Windows awake (CPU/GPU running, display allowed to sleep) while training runs
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PowerKeepAwake {
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
"@

function Write-StepLog([string]$Msg) {
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$ts] $Msg"
    Write-Output $line
    Add-Content -Path $DriverLog -Value $line -Encoding UTF8
}

function Invoke-LoggedProc(
    [string]$ExePath,
    [string[]]$ArgList,
    [string]$WorkDir,
    [string]$StdOutPath,
    [string]$StdErrPath
) {
    $quotedArgs = ($ArgList | ForEach-Object {
        if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ }
    }) -join ' '

    $p = Start-Process -FilePath $ExePath `
        -ArgumentList $quotedArgs `
        -WorkingDirectory $WorkDir `
        -NoNewWindow `
        -Wait `
        -PassThru `
        -RedirectStandardOutput $StdOutPath `
        -RedirectStandardError $StdErrPath

    if ($p.ExitCode -ne 0) {
        throw "Process failed (exit=$($p.ExitCode)): $ExePath $quotedArgs"
    }
}

$ES_CONTINUOUS = [uint32]::Parse("80000000", [System.Globalization.NumberStyles]::HexNumber)
$ES_SYSTEM_REQUIRED = [uint32]::Parse("00000001", [System.Globalization.NumberStyles]::HexNumber)

try {
    [void][PowerKeepAwake]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED)
    Write-StepLog "Power sleep-lock active (ES_CONTINUOUS | ES_SYSTEM_REQUIRED)."

    if (-not (Test-Path $Py -PathType Leaf)) {
        throw "Applio Python venv not found: $Py"
    }

    Write-StepLog "Starting RVC v2 training: model=$ModelName sr=40000 epochs=300 batch=4 gpu=0 ..."
    Invoke-LoggedProc -ExePath $Py -WorkDir $ApplioDir -StdOutPath $TrainOutLog -StdErrPath $TrainErrLog -ArgList @(
        "-u", "core.py", "train",
        "--model-name", $ModelName,
        "--vocoder", "HiFi-GAN",
        "--save-every-epoch", "25",
        "--save-only-latest",
        "--save-every-weights",
        "--total-epoch", "300",
        "--sample-rate", "40000",
        "--batch-size", "4",
        "--gpu", "0",
        "--pretrained",
        "--index-algorithm", "Auto"
    )

    Write-StepLog "Ensuring FAISS index is built..."
    Invoke-LoggedProc -ExePath $Py -WorkDir $ApplioDir -StdOutPath $PostOutLog -StdErrPath $PostErrLog -ArgList @(
        "-u", "core.py", "index",
        "--model-name", $ModelName,
        "--index-algorithm", "Auto"
    )

    # Locate final exported inference .pth (exclude G_*.pth / D_*.pth training checkpoints)
    $pthFile = Get-ChildItem -Path $LogDir -Filter "*.pth" -File |
        Where-Object { $_.Name -notmatch '^(G|D)_' } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $pthFile) {
        throw "No inference .pth file found in $LogDir after training."
    }

    $indexFile = Get-ChildItem -Path $LogDir -Filter "*.index" -File |
        Where-Object { $_.Name -notmatch 'trained' } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $indexFile) {
        $indexFile = Get-ChildItem -Path $LogDir -Filter "*.index" -File |
            Sort-Object LastWriteTime -Descending |
            Select-Object -First 1
    }
    if (-not $indexFile) {
        throw "No .index file found in $LogDir."
    }

    Write-StepLog "Using model=$($pthFile.FullName) index=$($indexFile.FullName)"

    $samples = @(
        @{ Key = "butler";  Text = "Chào mừng chủ nhân về phòng ạ. Đèn giường đang bật ở mức ba mươi lăm phần trăm, không khí rất dễ chịu." },
        @{ Key = "playful"; Text = "Này này, khuya rồi đấy nhé, đừng có thức cày code quá muộn nữa nha!" },
        @{ Key = "night";   Text = "Chúc ngủ ngon ạ. Mình đã chuyển hệ thống sang chế độ im lặng ban đêm rồi." }
    )

    $edgeTtsExe = Join-Path $ApplioDir ".venv\Scripts\edge-tts.exe"
    $ffmpeg = (Get-Command ffmpeg -ErrorAction Stop).Source
    $pitches = @(0, 2, 4)

    foreach ($s in $samples) {
        $baseMp3 = Join-Path $OutDir "base_vi_$($s.Key).mp3"
        $baseWav = Join-Path $OutDir "base_vi_$($s.Key).wav"
        Write-StepLog "Generating base Vietnamese TTS ($($s.Key))..."
        Invoke-LoggedProc -ExePath $edgeTtsExe -WorkDir $ApplioDir -StdOutPath $PostOutLog -StdErrPath $PostErrLog -ArgList @(
            "--voice", "vi-VN-HoaiMyNeural",
            "--text", $s.Text,
            "--write-media", $baseMp3
        )

        Invoke-LoggedProc -ExePath $ffmpeg -WorkDir $ApplioDir -StdOutPath $PostOutLog -StdErrPath $PostErrLog -ArgList @(
            "-y", "-i", $baseMp3, "-ac", "1", "-ar", "40000", "-sample_fmt", "s16", $baseWav
        )
        Remove-Item -Force $baseMp3 -ErrorAction SilentlyContinue

        foreach ($p in $pitches) {
            $outWav = Join-Path $OutDir "rvc_anna_$($s.Key)_p$p.wav"
            Write-StepLog "Inferring RVC ($($s.Key), pitch=+$p) -> $outWav"
            Invoke-LoggedProc -ExePath $Py -WorkDir $ApplioDir -StdOutPath $PostOutLog -StdErrPath $PostErrLog -ArgList @(
                "-u", "core.py", "infer",
                "--input-path", $baseWav,
                "--output-path", $outWav,
                "--pth-path", $pthFile.FullName,
                "--index-path", $indexFile.FullName,
                "--pitch", "$p",
                "--index-rate", "0.65",
                "--volume-envelope", "0.25",
                "--protect", "0.33",
                "--f0-method", "rmvpe",
                "--export-format", "WAV",
                "--embedder-model", "contentvec"
            )
        }
    }

    Write-StepLog "ALL OVERNIGHT RVC TRAINING + MORNING DEMO CLIPS COMPLETED SUCCESSFULLY!"
} catch {
    Write-StepLog "ERROR: $($_.Exception.Message)"
    throw
} finally {
    [void][PowerKeepAwake]::SetThreadExecutionState($ES_CONTINUOUS)
    Write-StepLog "Power sleep-lock released."
}
