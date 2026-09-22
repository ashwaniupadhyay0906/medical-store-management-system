@echo off
cd /d "%~dp0"
set "PORT=3000"
"C:\Program Files\nodejs\node.exe" server.js > server.log 2> server-error.log
