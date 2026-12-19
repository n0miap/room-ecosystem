@echo off
chcp 65001 >nul
title Room Brain Orchestrator (:8080)
cd /d "%~dp0"

set "PY=%~dp0tts_worker\.venv\Scripts\python.exe"
if not exist "%PY%" (
    echo [LOI] Khong tim thay Python venv tai: %PY%
    pause
    exit /b 1
)

if not exist "%~dp0.env" (
    echo [CANH BAO] Chua co file .env, dang tao tu .env.example...
    copy /Y "%~dp0.env.example" "%~dp0.env" >nul
)

findstr /R /C:"^GEMINI_API_KEY=..*" "%~dp0.env" >nul 2>&1
if errorlevel 1 (
    echo [LUU Y] GEMINI_API_KEY trong .env dang de trong.
    echo         Lenh nhanh den/quat/cam bien van chay; chat tu do can dan key vao .env.
    echo.
)

set "TTS_RUNNING=0"
netstat -ano | findstr ":8090 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 set "TTS_RUNNING=1"

if "%TTS_RUNNING%"=="0" (
    echo [Room Brain] Dang khoi chay Anna TTS Worker tai http://127.0.0.1:8090 ...
    start "Anna TTS Worker (:8090)" /D "%~dp0tts_worker" cmd /k ""%PY%" -m uvicorn server:app --host 127.0.0.1 --port 8090"
) else (
    echo [Room Brain] Phat hien Anna TTS Worker da chay san tren cong :8090.
)

echo [Room Brain] Dang khoi chay Room Brain Orchestrator tai http://127.0.0.1:8080 ...
echo [Room Brain] Dong cua so nay de tat Brain (:8080). TTS Worker (:8090) chay rieng de giu nong VRAM.
echo.
"%PY%" -m uvicorn brain.app.main:app --host 127.0.0.1 --port 8080
if errorlevel 1 (
    echo.
    echo [LOI] Room Brain vua dung voi ma loi %errorlevel%.
    pause
)
