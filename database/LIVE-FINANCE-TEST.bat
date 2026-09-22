@echo off
setlocal
cd /d "%~dp0.."
echo Running live MySQL finance/reports test (mysql2 driver)...
node database\finance-live-transaction-test.js
set ERR=%ERRORLEVEL%
echo.
if "%ERR%"=="0" echo FINANCE + REPORTS LIVE TEST PASSED.
if not "%ERR%"=="0" echo FINANCE + REPORTS LIVE TEST FAILED.
pause
exit /b %ERR%
