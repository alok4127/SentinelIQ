@echo off
setlocal
cd /d "%~dp0"
if not exist "backend\target\sentineliq-backend-1.0.0.jar" (
    echo Build the project using the Quick Start steps in README.md first.
    pause
    exit /b 1
)
python "docs\engineering\verification\check-local-package.py" "backend\target\sentineliq-backend-1.0.0.jar"
if errorlevel 1 (
    echo Package verification failed. Install Python 3 if needed, then use a fresh build.
    pause
    exit /b 1
)
if not defined PORT set "PORT=8080"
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
