@echo off
cd /d "%~dp0"
echo Running READ-ONLY return integrity scan...
call npm run db:repair-returns
if errorlevel 1 (
  echo.
  echo Return scan failed. Make sure MySQL and Node dependencies are available.
  pause
  exit /b 1
)
echo.
echo If the listed rows are confirmed as duplicate/invalid test returns,
echo run this command:
echo    npm run db:repair-returns -- --apply
echo.
pause
