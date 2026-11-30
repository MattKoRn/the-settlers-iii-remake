$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$env:HOST = '127.0.0.1'
$env:PORT = '3450'
$url = 'http://127.0.0.1:3450/local-game'
function Test-Game {
  try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    return ($response.StatusCode -eq 200 -and $response.Content -match 'Settlers III Remake')
  } catch { return $false }
}
try {
  . (Join-Path $PSScriptRoot 'windows-runtime.ps1')
  Update-ModPath
  if (-not ((Test-Path -LiteralPath 'dist-mod/local-game/index.html') -or (Test-Path -LiteralPath 'dist-mod/local-game.html'))) { throw 'Run Setup-Mod.bat first.' }
  if (-not (Test-Game)) {
    $bun = (Get-Command bun.exe -CommandType Application -ErrorAction Stop).Source
    $server = Start-Process -FilePath $bun -ArgumentList @('scripts/serve-local-game.ts') -WorkingDirectory $root -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    while (-not (Test-Game)) {
      if ($server.HasExited) { throw "The game server exited (exit code $($server.ExitCode)). Check the server console." }
      if ([DateTime]::UtcNow -ge $deadline) { throw 'The local game did not respond on port 3450. Check the server console or port usage.' }
      Start-Sleep -Milliseconds 500
    }
  }
  Start-Process $url
  exit 0
} catch {
  Write-Error $_ -ErrorAction Continue
  exit 1
}
