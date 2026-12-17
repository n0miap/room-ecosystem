param(
  [string]$VenvPath = "$PSScriptRoot\.venv"
)

$ErrorActionPreference = "Stop"
Write-Host "[1/4] Creating Python venv at $VenvPath ..." -ForegroundColor Cyan
python -m venv $VenvPath

$py = Join-Path $VenvPath "Scripts\python.exe"
& $py -m pip install --upgrade pip

Write-Host "[2/4] Installing PyTorch (CUDA 12.8 / cu128 for RTX 5050 Blackwell sm_120)..." -ForegroundColor Cyan
& $py -m pip install --upgrade torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu128

Write-Host "[3/4] Installing worker dependencies..." -ForegroundColor Cyan
& $py -m pip install -r (Join-Path $PSScriptRoot "requirements_cu128.txt")

Write-Host "[4/4] Verifying RTX 5050 CUDA & sm_120 detection..." -ForegroundColor Cyan
& $py -c "import torch; print('torch:', torch.__version__, 'cuda_available:', torch.cuda.is_available()); print('device:', torch.cuda.get_device_name(0), 'cap:', torch.cuda.get_device_capability(0)) if torch.cuda.is_available() else None"
New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot "voices\anna_yanami") | Out-Null
Write-Host "Done. Next: slice your Anna Yanami reference clips with slice_anna_reference.ps1, then install Fish Speech or GPT-SoVITS." -ForegroundColor Green
