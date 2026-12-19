param(
    [int]$TotalEpoch = 400,
    [int]$SaveEveryEpoch = 25,
    [int]$BatchSize = 8,
    [double]$MinDatasetMinutes = 10.0
)

$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$OutputEncoding = [System.Text.Encoding]::UTF8

$ttsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$applioDir = Join-Path $ttsDir "applio"
$py = Join-Path $applioDir ".venv\Scripts\python.exe"
$datasetDir = Join-Path $ttsDir "datasets\anna_yanami_v2"
$outDir = Join-Path $ttsDir "outputs"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$logPath = Join-Path $outDir "rvc_v2_dual.log"

function Write-TrainLog([string]$msg) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg"
    try { Write-Host $line } catch {}
    Add-Content -LiteralPath $logPath -Value $line -Encoding UTF8
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PowerKeepAwakeV2 {
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
"@

$ES_CONTINUOUS = [uint32]::Parse("80000000", [System.Globalization.NumberStyles]::HexNumber)
$ES_SYSTEM_REQUIRED = [uint32]::Parse("00000001", [System.Globalization.NumberStyles]::HexNumber)

# Prevent Fortran/MKL Ctrl+C dialog crash, limit worker thread oversubscription on Windows, and keep awake.
$env:FOR_DISABLE_CONSOLE_CTRL_HANDLER = "1"
$env:PYTHONUNBUFFERED = "1"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:NUMEXPR_NUM_THREADS = "1"
try { $Host.UI.RawUI.WindowTitle = "Anna Yanami v2 RVC Dual Training (DO NOT CLOSE)" } catch {}
[void][PowerKeepAwakeV2]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED)

function Get-LastProgressLine([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return "" }
    try {
        $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            $len = $fs.Length
            if ($len -le 0) { return "" }
            $readLen = [int][Math]::Min(4096, $len)
            $fs.Seek($len - $readLen, [System.IO.SeekOrigin]::Begin) | Out-Null
            $buf = New-Object byte[] $readLen
            $n = $fs.Read($buf, 0, $readLen)
            $txt = [System.Text.Encoding]::UTF8.GetString($buf, 0, $n)
            $parts = $txt -split "[\r\n]+" | Where-Object { $_.Trim().Length -gt 0 }
            if ($parts -and $parts.Count -gt 0) {
                return $parts[-1].Trim()
            }
        } finally {
            $fs.Dispose()
        }
    } catch {}
    return ""
}

function Invoke-ApplioStep([string[]]$StepArgs, [string]$Label) {
    $safe = ($Label -replace '[^a-zA-Z0-9_-]+', '_').Trim('_')
    $stepOut = Join-Path $outDir ("rvc_v2_{0}_out.log" -f $safe)
    $stepErr = Join-Path $outDir ("rvc_v2_{0}_err.log" -f $safe)
    Write-TrainLog "START: $Label (out=$stepOut)"

    $quotedArgs = (@("-u", "core.py") + $StepArgs | ForEach-Object {
        $s = "$_"
        if ($s -match '[\s"]') { '"' + ($s -replace '"', '\"') + '"' } else { $s }
    }) -join " "

    $proc = Start-Process -FilePath $py `
        -ArgumentList $quotedArgs `
        -WorkingDirectory $applioDir `
        -NoNewWindow `
        -PassThru `
        -RedirectStandardOutput $stepOut `
        -RedirectStandardError $stepErr
    # Retaining Handle ensures .ExitCode is populated after WaitForExit() in PS 5.1.
    $procHandle = $proc.Handle

    $lastShown = ""
    while (-not $proc.WaitForExit(10000)) {
        $pErr = Get-LastProgressLine $stepErr
        $pOut = Get-LastProgressLine $stepOut
        $prog = if ($pErr) { $pErr } elseif ($pOut) { $pOut } else { "dang khoi tao..." }
        $gpu = ""
        try {
            $gpuRaw = (& nvidia-smi --query-gpu=utilization.gpu,memory.used,temperature.gpu --format=csv,noheader 2>$null | Select-Object -First 1)
            if ($gpuRaw) { $gpu = " | GPU: $($gpuRaw.Trim())" }
        } catch {}
        $statusLine = "[$(Get-Date -Format 'HH:mm:ss')] $Label -> $prog$gpu"
        if ($statusLine -ne $lastShown) {
            try { Write-Host $statusLine } catch {}
            try { $Host.UI.RawUI.WindowTitle = "$Label | $prog" } catch {}
            $lastShown = $statusLine
        }
    }
    $proc.WaitForExit()
    $proc.Refresh()
    $rc = if ($null -ne $proc.ExitCode) { [int]$proc.ExitCode } else { 1 }
    $null = $procHandle
    $tailOut = if (Test-Path -LiteralPath $stepOut) { (Get-Content -LiteralPath $stepOut -Tail 12) -join "`n" } else { "" }
    $tailErr = if (Test-Path -LiteralPath $stepErr) { (Get-Content -LiteralPath $stepErr -Tail 12) -join "`n" } else { "" }
    $tailText = ($tailOut + "`n" + $tailErr).Trim()

    if ($rc -ne 0 -or $tailText -match "Training failed|Index generation failed|An error occurred") {
        Write-TrainLog "FAILED ($rc): $Label`n$tailText"
        throw "$Label failed (exit=$rc)"
    }
    Write-TrainLog "DONE: $Label"
}

if (-not (Test-Path -LiteralPath $py)) {
    throw "Missing Applio python: $py"
}
if (-not (Test-Path -LiteralPath $datasetDir)) {
    throw "Missing dataset folder: $datasetDir"
}

$wavs = Get-ChildItem -LiteralPath $datasetDir -Filter "*.wav"
if ($wavs.Count -lt 20) {
    throw "Dataset too small ($($wavs.Count) files) in $datasetDir"
}

$totalSecJson = & $py -c "import glob, os, soundfile as sf; files = glob.glob(os.path.join(r'$datasetDir', '*.wav')); print(round(sum(sf.info(f).duration for f in files), 2))"
$totalMin = [double]$totalSecJson / 60.0
Write-TrainLog ("Dataset check: {0} WAVs, {1:N2} minutes ({2:N1}s)" -f $wavs.Count, $totalMin, [double]$totalSecJson)
if ($totalMin -lt $MinDatasetMinutes) {
    throw ("Dataset duration ({0:N2} min) is below MinDatasetMinutes ({1:N2} min)." -f $totalMin, $MinDatasetMinutes)
}

Set-Location -LiteralPath $applioDir
$cpuCores = [Math]::Max(2, [Environment]::ProcessorCount - 2)
$prepCores = [Math]::Min(4, $cpuCores)
$extractCores = [Math]::Min(6, $cpuCores)

try {
    $runs = @(
        @{ ModelName = "anna_yanami_v2_cv"; Embedder = "contentvec" },
        @{ ModelName = "anna_yanami_v2_spinv2"; Embedder = "spin-v2" }
    )

    foreach ($run in $runs) {
        $modelName = $run.ModelName
        $embedder = $run.Embedder
        $modelLogDir = Join-Path $applioDir ("logs\" + $modelName)
        $hasResumeState = (
            (Test-Path -LiteralPath (Join-Path $modelLogDir "G_2333333.pth")) -and
            (Test-Path -LiteralPath (Join-Path $modelLogDir "D_2333333.pth")) -and
            (Test-Path -LiteralPath (Join-Path $modelLogDir "filelist.txt")) -and
            (Test-Path -LiteralPath (Join-Path $modelLogDir "model_info.json"))
        )
        Write-TrainLog "=== PIPELINE START: $modelName (48kHz HiFi-GAN, embedder=$embedder, prepCores=$prepCores, extractCores=$extractCores, resume=$hasResumeState) ==="

        if (-not $hasResumeState) {
            Invoke-ApplioStep @(
                "preprocess",
                "--model-name", $modelName,
                "--dataset-path", $datasetDir,
                "--sample-rate", "48000",
                "--cpu-cores", "$prepCores",
                "--cut-preprocess", "Automatic",
                "--normalization-mode", "post"
            ) "$modelName preprocess"

            Invoke-ApplioStep @(
                "extract",
                "--model-name", $modelName,
                "--f0-method", "rmvpe",
                "--cpu-cores", "$extractCores",
                "--gpu", "0",
                "--sample-rate", "48000",
                "--embedder-model", $embedder
            ) "$modelName extract ($embedder)"
        } else {
            Write-TrainLog "RESUME: Skipping preprocess/extract for $modelName (existing G/D checkpoint found in $modelLogDir)."
        }

        # Note: Applio core.py declares --save-every-weights with is_flag=True, default=True;
        # passing --save-every-weights on CLI toggles it to False! Omit it so checkpoints export every SaveEveryEpoch.
        Invoke-ApplioStep @(
            "train",
            "--model-name", $modelName,
            "--vocoder", "HiFi-GAN",
            "--save-every-epoch", "$SaveEveryEpoch",
            "--save-only-latest",
            "--total-epoch", "$TotalEpoch",
            "--sample-rate", "48000",
            "--batch-size", "$BatchSize",
            "--gpu", "0",
            "--pretrained",
            "--cache-data-in-gpu"
        ) "$modelName train (${TotalEpoch}e)"

        $modelLogDir = Join-Path $applioDir ("logs\" + $modelName)
        $weights = Get-ChildItem -LiteralPath $modelLogDir -Filter "*.pth" -ErrorAction SilentlyContinue | Where-Object {
            $_.Name -notmatch '^(G_|D_|f0)'
        }
        if (-not $weights -or $weights.Count -eq 0) {
            throw "No exported .pth weight checkpoints found in $modelLogDir after train."
        }
        Write-TrainLog ("Verified {0} exported checkpoints in {1}" -f $weights.Count, $modelLogDir)

        Invoke-ApplioStep @(
            "index",
            "--model-name", $modelName,
            "--index-algorithm", "Auto"
        ) "$modelName index"

        Write-TrainLog "=== PIPELINE COMPLETE: $modelName ==="
    }
}
catch {
    Write-TrainLog ("FATAL: " + $_.Exception.Message)
    throw
}
finally {
    [void][PowerKeepAwakeV2]::SetThreadExecutionState($ES_CONTINUOUS)
    Write-TrainLog "Sleep-lock released."
}
