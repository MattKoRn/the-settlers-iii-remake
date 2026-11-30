$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$env:NO_COLOR = '1'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$log = Join-Path $env:LOCALAPPDATA 'SettlersIII-Mod-setup.log'

function Write-SetupLog([string]$message) {
  Write-Host $message
  Add-Content -LiteralPath $log -Value $message -Encoding UTF8 -ErrorAction Stop
}

function Run-Step([string]$stage, [string]$command, [string[]]$arguments) {
  $exe = (Get-Command -Name $command -CommandType Application -ErrorAction Stop).Source
  Write-SetupLog "=== $stage ==="
  Write-SetupLog "Running: $exe $($arguments -join ' ')"
  # Windows PowerShell 5.1 can turn redirected native stderr into error records.
  # Allow warnings through the pipeline; the actual native exit code decides success.
  $ErrorActionPreference = 'Continue'
  $lines = 0
  & $exe @arguments 2>&1 | ForEach-Object {
    $lines++
    Write-SetupLog ([string]$_)
  }
  $code = $LASTEXITCODE
  if ($code -ne 0) {
    if ($lines -eq 0) { Write-SetupLog 'The process exited without emitting stdout or stderr.' }
    Write-SetupLog "Working directory: $((Get-Location).Path)"
    throw "$stage failed (exit code $code). See $log for captured diagnostics."
  }
}

try {
  Set-Content -LiteralPath $log -Value "Settlers III Mod setup: $(Get-Date -Format o)" -Encoding UTF8
  Write-SetupLog "Installation directory: $root"
  . (Join-Path $PSScriptRoot 'windows-runtime.ps1')
  Update-ModPath
  . (Join-Path $PSScriptRoot 'find-gog-settlers.ps1')
  $env:SETTLERS3_GOG_PATH = Find-GogSettlers
  Write-SetupLog "Using original GOG game data: $env:SETTLERS3_GOG_PATH"
  if (-not (Get-Command bun.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    Run-Step 'Installing Bun' 'winget.exe' @('install', '--id', 'Oven-sh.Bun', '--exact', '--accept-package-agreements', '--accept-source-agreements')
    Update-ModPath
  }
  $bun = (Get-Command bun.exe -CommandType Application -ErrorAction Stop).Source
  Run-Step 'Checking Bun version' $bun @('--version')
  if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
  Run-Step 'Installing locked dependencies' $bun @('install', '--frozen-lockfile')
  # The checked-in framework lock predates the two upstream Windows fixes:
  # stacksjs/stx@7c25371 (server imports) and @b62a868 (virtual client entries).
  # Use the released, matching STX packages for this local installation only.
  # --no-save keeps package.json and bun.lock intact for the next git pull.
  $stxVersion = '0.2.974'
  Run-Step 'Installing Windows-compatible STX packages' $bun @('add', '--no-save', '--exact', "@stacksjs/stx@$stxVersion", "@stacksjs/components@$stxVersion", "bun-plugin-stx@$stxVersion")
  foreach ($package in @('@stacksjs/stx', '@stacksjs/components', 'bun-plugin-stx')) {
    $manifest = Get-Content -LiteralPath "node_modules/$package/package.json" -Raw | ConvertFrom-Json
    if ($manifest.version -ne $stxVersion) { throw "Expected $package version $stxVersion, found $($manifest.version)." }
    Write-SetupLog "$package $($manifest.version)"
  }
  Run-Step 'Preparing the local, account-free game page' $bun @('scripts/prepare-local-game.ts')
  # Invoke Bun directly. Git Bash and the POSIX buddy wrapper are unnecessary
  # on Windows and can fail on CRLF checkouts or argument/path conversion.
  Run-Step 'Importing installed GOG Gold Edition assets' $bun @('scripts/import-assets.ts')
  # Only build the offline routes; do not compile the public/authenticated site.
  # Use the installed CLI directly, not bunx (which may select the old lock).
  Run-Step 'Compiling offline game' $bun @('node_modules/@stacksjs/stx/dist/cli.js', 'build', '--pages', 'resources/views-local', '--out', 'dist-mod', '--domain', 'http://127.0.0.1:3450', '--no-sitemap', '--no-cache')
  $gamePage = @('dist-mod/local-game/index.html', 'dist-mod/local-game.html') | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
  if (-not $gamePage) { throw 'The compiler did not produce the local game page.' }
  $html = Get-Content -LiteralPath $gamePage -Raw
  if ($html -notmatch 'island-map' -or $html -notmatch 'Settlers III Remake') { throw 'The compiled local game page is incomplete.' }
  Write-SetupLog "Verified compiled game page: $gamePage"
  $desktop = [Environment]::GetFolderPath('Desktop')
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut((Join-Path $desktop 'Settlers III Mod.lnk'))
  $shortcut.TargetPath = Join-Path $root 'Launch-Mod.bat'
  $shortcut.WorkingDirectory = $root
  $shortcut.Description = 'Launch the local Settlers III remake with permanent upgrades'
  $shortcut.Save()
  Write-SetupLog "Installed in $root. Desktop shortcut created."
  exit 0
} catch {
  $message = "Setup failed: $($_.Exception.Message)"
  Write-Host $message -ForegroundColor Red
  Add-Content -LiteralPath $log -Value $message -Encoding UTF8 -ErrorAction SilentlyContinue
  Write-Host "Full setup log: $log"
  exit 1
}
