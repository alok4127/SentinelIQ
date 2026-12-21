@echo off
setlocal
set "POWERSHELL_TELEMETRY_OPTOUT=1"
cd /d "%~dp0" || exit /b 1
python "docs\engineering\verification\open-demo.py"
if errorlevel 1 (
    echo Demo stopped. See the error above. Your saved database was not used.
    pause
    exit /b 1
)
