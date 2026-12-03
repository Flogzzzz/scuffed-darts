@echo off
setlocal
cd /d "%~dp0" || exit /b 1

node.exe "scripts\stop-dev.cjs"
set "stopStatus=%errorlevel%"
pause
exit /b %stopStatus%
