@echo off
setlocal
cd /d "%~dp0" || exit /b 1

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
if errorlevel 1 start "Scuffed Darts - Backend" "%ComSpec%" /d /k "pnpm.cmd --filter server dev"

node.exe -e "fetch('http://localhost:5173/src/App.tsx', { signal: AbortSignal.timeout(1500) }).then(async r => { process.exitCode = r.ok && (await r.text()).includes('SCUFFED') ? 0 : 1 }).catch(() => { process.exitCode = 1 })"
if not errorlevel 1 (
    start "" "http://localhost:5173/"
    exit /b
)

start "Scuffed Darts - Frontend" "%ComSpec%" /d /k "pnpm.cmd --filter web dev --port 5173 --strictPort --open"
exit /b

:missing_dependencies
echo Installiere zuerst die Projektabhaengigkeiten im Projektordner:
echo pnpm.cmd install --frozen-lockfile
pause
exit /b 1
