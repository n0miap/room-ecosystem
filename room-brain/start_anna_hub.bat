@echo off
chcp 65001 >nul
cd /d "%~dp0"

set "PYW=%~dp0tts_worker\.venv\Scripts\pythonw.exe"
if not exist "%PYW%" set "PYW=%~dp0tts_worker\.venv\Scripts\python.exe"
if not exist "%PYW%" (
    echo [LOI] Khong tim thay Python venv tai: %PYW%
    pause
    exit /b 1
)

start "" "%PYW%" "%~dp0anna_tray.py"
