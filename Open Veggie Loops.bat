@echo off
setlocal

set "APP_DIR=%~dp0"
set "URL=http://127.0.0.1:4399/VeggieLoops.html"
set "SERVER=%APP_DIR%VeggieLoops.server.js"

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js was not found on PATH.
    echo Install Node.js or open Veggie Loops from an existing local HTTP server.
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -Uri '%URL%' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch { exit 1 }; exit 1"
if errorlevel 1 (
    start "Veggie Loops Server" /min /D "%APP_DIR%" cmd /k node "%SERVER%"
    timeout /t 2 /nobreak >nul
)

start "" "%URL%"
endlocal
