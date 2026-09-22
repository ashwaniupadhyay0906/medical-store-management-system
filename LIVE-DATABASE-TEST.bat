@echo off
setlocal
cd /d "%~dp0"
echo.
echo Pragati Medical Store - LIVE MySQL Transaction Test
echo ==================================================
echo This test uses mysql2 directly. No mysql.exe/PATH dependency.
echo It creates an isolated temporary shop and removes that shop after the test.
echo.
node database\live-transaction-test.js
set ERR=%ERRORLEVEL%
echo.
if "%ERR%"=="0" echo LIVE DATABASE TEST PASSED.
if not "%ERR%"=="0" echo LIVE DATABASE TEST FAILED. See the error above.
pause
exit /b %ERR%
