@echo off
set "APP_DIR=%~dp0"
set "APP_PORT=3000"
set "APP_RUNNING="
set "PORT=%APP_PORT%"
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":3000 .*LISTENING"') do set "APP_RUNNING=1"
if not defined APP_RUNNING start "Medical Store Management System Server" /min "%ProgramFiles%\nodejs\node.exe" "%APP_DIR%server.js"
timeout /t 1 /nobreak >nul
start "" http://localhost:%APP_PORT%
exit /b 0
