@echo off
set "APP_DIR=%~dp0"
if exist "%APP_DIR%server.pid" (
  set /p SERVER_PID=<"%APP_DIR%server.pid"
  taskkill /PID %SERVER_PID% /F >nul 2>nul
  del /q "%APP_DIR%server.pid" >nul 2>nul
)
echo Pragati Medical Store server stopped.
pause
