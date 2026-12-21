@echo off
setlocal
set "POWERSHELL_TELEMETRY_OPTOUT=1"
cd /d "%~dp0" || exit /b 1
python "docs\engineering\verification\prepare-local.py"
if errorlevel 1 (
    echo Startup stopped. Check the error above. Python 3, JDK 17, Maven and Node.js are needed for a first build.
    pause
    exit /b 1
)
if /I "%~1"=="--check" exit /b 0
if not defined PORT set "PORT=8080"
if /I not "%~1"=="--demo" if not defined SPRING_DATASOURCE_URL if not defined SPRING_PROFILES_ACTIVE (
    python "docs\engineering\verification\open-local.py"
    if errorlevel 1 (
        pause
        exit /b 1
    )
    exit /b 0
)
echo Open http://127.0.0.1:%PORT%/dashboard once the server starts.
if /I "%~1"=="--demo" (
    echo In-memory demo. Data lasts until this launcher closes.
    java -jar "backend\target\sentineliq-backend-1.0.0.jar" --server.address=127.0.0.1 "--spring.datasource.url=jdbc:h2:mem:sentineliq-demo;DB_CLOSE_DELAY=-1;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE"
) else (
    java -jar "backend\target\sentineliq-backend-1.0.0.jar" --server.address=127.0.0.1
)
set "APP_EXIT=%ERRORLEVEL%"
if not "%APP_EXIT%"=="0" pause
exit /b %APP_EXIT%
