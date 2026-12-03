@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist ".toolchain\node\node.exe" set "PATH=%CD%\.toolchain\node;%PATH%"

node.exe "scripts\stop-dev.cjs"
set "stopStatus=%errorlevel%"
pause
exit /b %stopStatus%
