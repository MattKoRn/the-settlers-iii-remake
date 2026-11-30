$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

function Refresh-Path {
  $env:Path = "$env:USERPROFILE\.bun\bin;$env:LOCALAPPDATA\Microsoft\WinGet\Links;$env:ProgramFiles\Git\usr\bin;$env:ProgramFiles\Git\cmd;$env:LOCALAPPDATA\Programs\Git\usr\bin;$env:LOCALAPPDATA\Programs\Git\cmd;" +
    [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
    [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path
}
function Run-Step($command, [string[]]$arguments) {
  & $command @arguments
  if ($LASTEXITCODE -ne 0) { throw "$command failed with exit code $LASTEXITCODE." }
}
try {
  Refresh-Path
  if (-not (Get-Command bun.exe -ErrorAction SilentlyContinue)) {
    Run-Step winget.exe @('install', '--id', 'Oven-sh.Bun', '--exact', '--accept-package-agreements', '--accept-source-agreements')
    Refresh-Path
  }
  $bun = (Get-Command bun.exe -ErrorAction Stop).Source
  $bash = @("$env:ProgramFiles\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $bash) { throw 'Git for Windows Bash is required.' }
  if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
  Write-Host 'Installing locked dependencies...'
  Run-Step $bun @('install', '--frozen-lockfile')
  Write-Host 'Preparing the local, account-free game page...'
  Run-Step $bun @('scripts/prepare-local-game.ts')
  Write-Host 'Importing original assets and compiling views...'
  Run-Step $bash @('-c', 'export PATH="/usr/bin:$PATH"; bun run assets:import && ./buddy build views')
  $desktop = [Environment]::GetFolderPath('Desktop')
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut((Join-Path $desktop 'Settlers III Mod.lnk'))
  $shortcut.TargetPath = Join-Path $root 'Launch-Mod.bat'
  $shortcut.WorkingDirectory = $root
  $shortcut.Description = 'Launch the local Settlers III remake with permanent upgrades'
  $shortcut.Save()
  Write-Host "Installed in $root. Desktop shortcut created."
  exit 0
} catch {
  Write-Error $_ -ErrorAction Continue
  exit 1
}
