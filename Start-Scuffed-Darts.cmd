@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist ".toolchain\node\node.exe" set "PATH=%CD%\.toolchain\node;%CD%\.toolchain\pnpm;%PATH%"

where node.exe >nul 2>&1
if errorlevel 1 (
    echo Node.js fehlt im PATH. Installiere Node.js und starte das Skript erneut.
    pause
    exit /b 1
)

where pnpm.cmd >nul 2>&1
if errorlevel 1 (
    echo pnpm fehlt im PATH. Installiere pnpm und starte das Skript erneut.
    pause
    exit /b 1
)

if not exist "apps\server\node_modules\.bin\tsx.cmd" goto missing_dependencies
if not exist "apps\web\node_modules\.bin\vite.cmd" goto missing_dependencies

node.exe -e "fetch('http://127.0.0.1:3000/api/health', { signal: AbortSignal.timeout(1500) }).then(r => r.json()).then(data => { process.exitCode = data.application === 'Scuffed Darts' && data.status === 'online' ? 0 : 1 }).catch(() => { process.exitCode = 1 })"
if errorlevel 1 call :start_service server "Scuffed Darts - Backend" "pnpm.cmd --filter server dev"
if errorlevel 1 goto start_failed

node.exe -e "fetch('http://localhost:5173/src/App.tsx', { signal: AbortSignal.timeout(1500) }).then(async r => { process.exitCode = r.ok && (await r.text()).includes('SCUFFED') ? 0 : 1 }).catch(() => { process.exitCode = 1 })"
if not errorlevel 1 (
    start "" "http://localhost:5173/"
    exit /b
)

call :start_service web "Scuffed Darts - Frontend" "pnpm.cmd --filter web dev --port 5173 --strictPort"
if errorlevel 1 goto start_failed
echo Warte auf das Frontend ...
node.exe -e "(async()=>{const until=Date.now()+20000;while(Date.now()<until){try{const r=await fetch('http://localhost:5173/src/App.tsx',{signal:AbortSignal.timeout(1000)});if(r.ok&&(await r.text()).includes('SCUFFED'))return;}catch{}await new Promise(resolve=>setTimeout(resolve,500));}process.exitCode=1;})()"
if errorlevel 1 goto start_failed
start "" "http://localhost:5173/"
exit /b 0

:start_service
set "SCUFFED_SERVICE=%~1"
set "SCUFFED_TITLE=%~2"
set "SCUFFED_COMMAND=%~3"
powershell.exe -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$recordPath = Join-Path 'data' ($env:SCUFFED_SERVICE + '.launcher.pid');" ^
  "if (Test-Path -LiteralPath $recordPath) {" ^
  "    $record = Get-Content -LiteralPath $recordPath;" ^
  "    $running = Get-Process -Id ([int]$record[0]) -ErrorAction SilentlyContinue;" ^
  "    if ($running -and $running.ProcessName -eq 'cmd' -and $running.StartTime.ToFileTimeUtc() -eq [long]$record[1]) {" ^
  "        if (Get-CimInstance Win32_Process -Filter ('ParentProcessId = ' + $running.Id) -ErrorAction SilentlyContinue) { exit 0 }" ^
  "    }" ^
  "}" ^
  "$command = '/d /c title ' + $env:SCUFFED_TITLE + ' && call ' + $env:SCUFFED_COMMAND + ' || pause';" ^
  "$service = Start-Process -FilePath $env:ComSpec -ArgumentList $command -WindowStyle Normal -PassThru;" ^
  "Set-Content -LiteralPath $recordPath -Value @($service.Id, $service.StartTime.ToFileTimeUtc()) -Encoding ASCII;"
exit /b %errorlevel%

:start_failed
echo Ein Dienst konnte nicht gestartet werden. Pruefe die Konsolenfenster.
pause
exit /b 1

:missing_dependencies
echo Installiere zuerst die Projektabhaengigkeiten im Projektordner:
echo pnpm.cmd install --frozen-lockfile
pause
exit /b 1
