@echo off
setlocal
cd /d "%~dp0"
echo SentinelIQ local demo - Docker Desktop must be running in Linux mode.
echo This creates an isolated stack. No existing database will be used.
python "docs\engineering\verification\compose-recovery.py" --demo
set "DEMO_EXIT=%ERRORLEVEL%"
if not "%DEMO_EXIT%"=="0" (
    echo Demo stopped with exit code %DEMO_EXIT%. Please keep the error above for diagnosis.
    pause
)
exit /b %DEMO_EXIT%
