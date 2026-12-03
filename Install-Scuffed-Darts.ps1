#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateNotNullOrEmpty()]
    [string]$InstallDirectory = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$nodeVersion = '26.14.0'
$source = [IO.Path]::GetFullPath($PSScriptRoot)
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($InstallDirectory)
if (-not (Test-Path -LiteralPath (Join-Path $source 'pnpm-workspace.yaml') -PathType Leaf)) {
    throw 'Lege dieses Skript in den Hauptordner des entpackten Scuffed-Darts-Projekts.'
}

function Invoke-Checked {
    param([string]$File, [string[]]$Arguments, [string]$Description)
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Description fehlgeschlagen (Exitcode $LASTEXITCODE)." }
}

$source = $source.TrimEnd('\')
if ($target.TrimEnd('\') -eq [IO.Path]::GetPathRoot($target).TrimEnd('\')) {
    throw 'Waehle einen Projektordner und kein Laufwerks- oder Freigabe-Root.'
}
$target = $target.TrimEnd('\')
$existingProject = $false
if ($target -ne $source) {
    if (Test-Path -LiteralPath $target) {
        if (-not (Test-Path -LiteralPath $target -PathType Container)) {
            throw "Der Zielpfad ist kein Ordner ($target)."
        }
        $workspace = Join-Path $target 'package.json'
        $existingProject = (Test-Path -LiteralPath (Join-Path $target 'pnpm-workspace.yaml') -PathType Leaf) -and
            (Test-Path -LiteralPath $workspace -PathType Leaf) -and
            ((Get-Content -LiteralPath $workspace -Raw | ConvertFrom-Json).name -eq 'scuffed-darts')
        if (-not $existingProject -and (Get-ChildItem -LiteralPath $target -Force | Select-Object -First 1)) {
            throw "Der Zielordner ist bereits belegt. Waehle einen leeren Ordner ($target)."
        }
    }
    if (-not $existingProject) {
        foreach ($folder in 'apps', 'packages', 'scripts', 'data', '.toolchain') {
            $projectFolder = Join-Path $source $folder
            if ($target -eq $projectFolder -or $target.StartsWith("$projectFolder\", [StringComparison]::OrdinalIgnoreCase)) {
                throw "Der Installationsordner darf nicht in $projectFolder liegen."
            }
        }
        Write-Host "Kopiere Scuffed Darts nach $target ..."
        New-Item -Path $target -ItemType Directory -Force | Out-Null
        foreach ($folder in 'apps', 'packages', 'scripts') {
            & robocopy.exe (Join-Path $source $folder) (Join-Path $target $folder) /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD node_modules dist .git /XF '*.tsbuildinfo' '*.local' '.env' '.env.*'
            if ($LASTEXITCODE -ge 8) { throw "Der Projektordner $folder konnte nicht kopiert werden." }
        }
        New-Item -Path (Join-Path $target 'data') -ItemType Directory -Force | Out-Null
        foreach ($file in '.gitignore', 'data/.gitignore', 'data/bots.json', 'AGENTS.md', 'README.md', 'ROADMAP.md',
            'Install-Scuffed-Darts.ps1', 'Start-Scuffed-Darts.cmd', 'Stop-Scuffed-Darts.cmd', 'pnpm-lock.yaml',
            'package.json', 'pnpm-workspace.yaml') {
            Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $target $file)
        }
    }
}

$architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
$nodeArchitecture = switch ($architecture) {
    'AMD64' { 'x64' }
    'ARM64' { 'arm64' }
    default { throw 'Dieses Skript braucht Windows auf x64 oder ARM64.' }
}

$serverPackage = Get-Content -LiteralPath (Join-Path $target 'apps/server/package.json') -Raw | ConvertFrom-Json
if ($serverPackage.packageManager -notmatch '^pnpm@(\d+\.\d+\.\d+)$') {
    throw 'In apps/server/package.json fehlt eine feste pnpm-Version.'
}
$pnpmVersion = $Matches[1]
$toolchain = Join-Path $target '.toolchain'
$nodeDirectory = Join-Path $toolchain 'node'
$pnpmDirectory = Join-Path $toolchain 'pnpm'
$node = Join-Path $nodeDirectory 'node.exe'
$npm = Join-Path $nodeDirectory 'npm.cmd'
$pnpm = Join-Path $pnpmDirectory 'pnpm.cmd'
$stage = Join-Path $toolchain ('download-' + [Guid]::NewGuid().ToString('N'))
$previousPath = $env:Path
$previousTls = [Net.ServicePointManager]::SecurityProtocol

try {
    [Net.ServicePointManager]::SecurityProtocol = $previousTls -bor [Net.SecurityProtocolType]::Tls12
    $env:Path = "$nodeDirectory;$pnpmDirectory;$previousPath"
    if (-not (Test-Path -LiteralPath $node) -or -not (Test-Path -LiteralPath $npm) -or (& $node --version) -ne "v$nodeVersion") {
        Write-Host "Lade Node.js $nodeVersion fuer $nodeArchitecture ..."
        New-Item -Path $stage -ItemType Directory -Force | Out-Null
        $nodeArchive = "node-v$nodeVersion-win-$nodeArchitecture"
        $releaseUrl = "https://nodejs.org/dist/v$nodeVersion"
        $archivePath = Join-Path $stage "$nodeArchive.zip"
        $checksumFile = Join-Path $stage 'SHASUMS256.txt'
        Invoke-WebRequest -UseBasicParsing -Uri "$releaseUrl/SHASUMS256.txt" -OutFile $checksumFile -TimeoutSec 30
        Invoke-WebRequest -UseBasicParsing -Uri "$releaseUrl/$nodeArchive.zip" -OutFile $archivePath -TimeoutSec 180
        $checksumPattern = '^([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape("$nodeArchive.zip") + '$'
        $checksumLine = Get-Content -LiteralPath $checksumFile | Where-Object { $_ -match $checksumPattern } | Select-Object -First 1
        if (-not $checksumLine -or $checksumLine -notmatch $checksumPattern -or
            (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $Matches[1]) {
            throw 'Die SHA-256-Pruefsumme des Node.js-Archivs stimmt nicht.'
        }
        New-Item -Path $nodeDirectory -ItemType Directory -Force | Out-Null
        Invoke-Checked 'tar.exe' @('-xf', $archivePath, '-C', $nodeDirectory, '--strip-components', '1') 'Entpacken von Node.js'
    }

    if (-not (Test-Path -LiteralPath $pnpm) -or (& $pnpm --version) -ne $pnpmVersion) {
        Write-Host "Installiere pnpm $pnpmVersion ..."
        Invoke-Checked $npm @('install', '--global', '--prefix', $pnpmDirectory, '--cache', (Join-Path $toolchain 'npm-cache'), "pnpm@$pnpmVersion") 'pnpm-Installation'
    }

    Push-Location -LiteralPath $target
    try {
        Write-Host 'Installiere die Projektabhaengigkeiten ...'
        $installArguments = @('install', '--frozen-lockfile')
        $localStore = Join-Path $toolchain 'pnpm-store'
        if ((Test-Path -LiteralPath $localStore) -or -not (Test-Path -LiteralPath 'node_modules/.modules.yaml')) {
            $installArguments += @('--store-dir', $localStore)
        }
        Invoke-Checked $pnpm $installArguments 'Workspace-Installation'
        Push-Location -LiteralPath (Join-Path $target 'apps/server')
        try {
            Invoke-Checked $node @('-e', "const db = new (require('better-sqlite3'))(':memory:'); db.close()") 'SQLite-Funktionspruefung'
        } finally { Pop-Location }
    } finally { Pop-Location }
} finally {
    $env:Path = $previousPath
    [Net.ServicePointManager]::SecurityProtocol = $previousTls
    if (Test-Path -LiteralPath $stage -PathType Container) {
        $resolvedStage = (Resolve-Path -LiteralPath $stage).ProviderPath
        $resolvedToolchain = (Resolve-Path -LiteralPath $toolchain).ProviderPath
        if ([IO.Path]::GetDirectoryName($resolvedStage) -eq $resolvedToolchain) {
            Remove-Item -LiteralPath $resolvedStage -Recurse -Force
        }
    }
}

Write-Host "Scuffed Darts ist installiert. Starte: $(Join-Path $target 'Start-Scuffed-Darts.cmd')"
