@echo off
chcp 65001 >nul
title Anna Discord Voice Studio
cd /d "%~dp0"

set "PY=%~dp0tts_worker\.venv\Scripts\python.exe"
if not exist "%PY%" (
    echo [LOI] Khong tim thay Python venv tai: %PY%
    pause
    exit /b 1
)

echo [Anna Studio] Dang mo giao dien Anna Discord Voice Studio...
"%PY%" "%~dp0tts_worker\discord_voice_app.py"
if errorlevel 1 (
    echo.
    echo [LOI] App vua dong voi ma loi %errorlevel%.
    pause
)
