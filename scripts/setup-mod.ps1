$ErrorActionPreference = 'Stop'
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
  & $exe @arguments 2>&1 | ForEach-Object { Write-SetupLog ([string]$_) }
  $code = $LASTEXITCODE
  if ($code -ne 0) { throw "$stage failed (exit code $code). See $log for the original error." }
}

try {
  Set-Content -LiteralPath $log -Value "Settlers III Mod setup: $(Get-Date -Format o)" -Encoding UTF8
  Write-SetupLog "Installation directory: $root"
  . (Join-Path $PSScriptRoot 'windows-runtime.ps1')
  Update-ModPath
  if (-not (Get-Command bun.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    Run-Step 'Installing Bun' 'winget.exe' @('install', '--id', 'Oven-sh.Bun', '--exact', '--accept-package-agreements', '--accept-source-agreements')
    Update-ModPath
  }
  $bun = (Get-Command bun.exe -CommandType Application -ErrorAction Stop).Source
  Run-Step 'Checking Bun version' $bun @('--version')
  if (-not (Get-Command unzip.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    throw 'unzip.exe is missing. Repair or reinstall Git for Windows, then run setup again.'
  }
  if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
  Run-Step 'Installing locked dependencies' $bun @('install', '--frozen-lockfile')
  $buddy = Get-ModBuddyEntry
  Run-Step 'Preparing the local, account-free game page' $bun @('scripts/prepare-local-game.ts')
  # Invoke Bun directly. Git Bash and the POSIX buddy wrapper are unnecessary
  # on Windows and can fail on CRLF checkouts or argument/path conversion.
  Run-Step 'Importing original assets' $bun @('scripts/import-assets.ts')
  Run-Step 'Compiling views' $bun @($buddy, 'build', 'views')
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
