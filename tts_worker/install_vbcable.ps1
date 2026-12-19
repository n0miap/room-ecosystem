param(
    [switch]$DownloadOnly,
    [switch]$LaunchInstaller
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ToolDir = Join-Path $ScriptDir "tools\vbcable"
$ZipPath = Join-Path $ToolDir "VBCABLE_Driver_Pack45.zip"
$SetupExe = Join-Path $ToolDir "VBCABLE_Setup_x64.exe"
$Url = "https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack45.zip"

New-Item -ItemType Directory -Force -Path $ToolDir | Out-Null

if (-not (Test-Path $SetupExe)) {
    Write-Host "[VB-Cable] Dang tai VBCABLE_Driver_Pack45.zip..." -ForegroundColor Cyan
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $Url -OutFile $ZipPath -UseBasicParsing -TimeoutSec 60
    Write-Host "[VB-Cable] Dang giai nen vao $ToolDir..." -ForegroundColor Cyan
    Expand-Archive -Path $ZipPath -DestinationPath $ToolDir -Force
}

if (-not (Test-Path $SetupExe)) {
    throw "Khong tim thay VBCABLE_Setup_x64.exe sau khi giai nen tai $ToolDir"
}

Write-Host "[VB-Cable] San sang: $SetupExe" -ForegroundColor Green

if ($DownloadOnly) {
    exit 0
}

Write-Host ""
Write-Host "Huong dan sau khi mo trinh cai dat:" -ForegroundColor Yellow
Write-Host "  1. Bam 'Install Driver' (hoac 'Restart' neu Windows yeu cau)."
Write-Host "  2. Dong/mo lai app Anna Discord Voice Studio va bam 'Lam moi thiet bi'."
Write-Host "  3. Trong Discord -> Voice & Video -> Input Device chon: 'CABLE Output (VB-Audio Virtual Cable)'."
Write-Host ""

if ($LaunchInstaller -or (-not $DownloadOnly)) {
    Start-Process -FilePath $SetupExe -WorkingDirectory $ToolDir -Verb RunAs
}
