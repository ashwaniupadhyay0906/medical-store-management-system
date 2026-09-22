@echo off
setlocal
cd /d "%~dp0"
echo ================================================
echo Pragati Medical Store - Dependency Setup
echo ================================================
echo.
echo Installing required runtime dependency: mysql2
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo Dependency installation failed.
  echo Please check your internet connection and run npm install again.
  exit /b 1
)
echo.
echo Dependencies installed successfully.
echo Start the application with: npm start
endlocal
