@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "POWERSHELL_TELEMETRY_OPTOUT=1"
set "SIQ_SHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
for %%P in (pwsh.exe) do if not "%%~$PATH:P"=="" set "SIQ_SHELL=%%~$PATH:P"
"%SIQ_SHELL%" -NoProfile -NoExit
