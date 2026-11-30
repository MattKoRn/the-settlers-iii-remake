$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$env:Path = "$env:USERPROFILE\.bun\bin;$env:LOCALAPPDATA\Microsoft\WinGet\Links;$env:ProgramFiles\Git\usr\bin;$env:ProgramFiles\Git\cmd;$env:LOCALAPPDATA\Programs\Git\usr\bin;$env:LOCALAPPDATA\Programs\Git\cmd;" + $env:Path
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
  if (-not (Test-Path -LiteralPath 'resources/views/local-game.stx')) { throw 'Run Setup-Mod.bat first.' }
  if (-not (Test-Game)) {
    $bash = @("$env:ProgramFiles\Git\bin\bash.exe", "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $bash) { throw 'Git for Windows Bash is missing. Run setup again.' }
    $server = Start-Process -FilePath $bash -ArgumentList '-c "HOST=127.0.0.1 ./buddy serve --port 3450"' -WorkingDirectory $root -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    while (-not (Test-Game)) {
      if ($server.HasExited) { throw 'The game server exited. Check the server console.' }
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
