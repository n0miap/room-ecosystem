param(
  [string]$VenvPath = "",
  [string]$PythonVersion = "3.12"
)

$ErrorActionPreference = "Stop"
if (-not $VenvPath) {
  $VenvPath = Join-Path $PSScriptRoot ".venv"
}

$uv = Get-Command uv -ErrorAction SilentlyContinue
if ($uv) {
  Write-Host "[1/4] Creating Python $PythonVersion venv with uv at $VenvPath ..." -ForegroundColor Cyan
  & $uv.Source venv $VenvPath --python $PythonVersion
} else {
  Write-Host "[1/4] Creating Python venv at $VenvPath ..." -ForegroundColor Cyan
  python -m venv $VenvPath
}

$py = Join-Path $VenvPath "Scripts\python.exe"
$cu128 = "https://download.pytorch.org/whl/cu128"
if ($uv) {
  Write-Host "[2/4] Installing worker dependencies & qwen-tts with CUDA 12.8 index..." -ForegroundColor Cyan
  & $uv.Source pip install --python $py -r (Join-Path $PSScriptRoot "requirements_cu128.txt") qwen-tts huggingface_hub
  Write-Host "[3/4] Pinning PyTorch +cu128 (RTX 5050 Blackwell sm_120)..." -ForegroundColor Cyan
  & $uv.Source pip install --python $py --reinstall torch torchvision torchaudio --index-url $cu128
} else {
  & $py -m pip install --upgrade pip
  Write-Host "[2/4] Installing worker dependencies & qwen-tts..." -ForegroundColor Cyan
  & $py -m pip install -r (Join-Path $PSScriptRoot "requirements_cu128.txt") qwen-tts huggingface_hub
  Write-Host "[3/4] Pinning PyTorch +cu128 (RTX 5050 Blackwell sm_120)..." -ForegroundColor Cyan
  & $py -m pip install --force-reinstall torch torchvision torchaudio --index-url $cu128
}

Write-Host "[4/4] Verifying RTX 5050 CUDA & sm_120 detection..." -ForegroundColor Cyan
& $py -c "import torch; print('torch:', torch.__version__, 'cuda_available:', torch.cuda.is_available()); print('device:', torch.cuda.get_device_name(0), 'cap:', torch.cuda.get_device_capability(0)) if torch.cuda.is_available() else None"
New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot "voices\anna_yanami") | Out-Null
Write-Host "Done." -ForegroundColor Green
