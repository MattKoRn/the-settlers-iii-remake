# Shared Windows runtime discovery for setup and launch.
function Update-ModPath {
  $paths = @(
    "$env:USERPROFILE\.bun\bin"
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links"
    "$env:ProgramFiles\Git\usr\bin"
    "$env:ProgramFiles\Git\cmd"
    "$env:LOCALAPPDATA\Programs\Git\usr\bin"
    "$env:LOCALAPPDATA\Programs\Git\cmd"
    [Environment]::GetEnvironmentVariable('Path', 'Machine')
    [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path
  )
  $env:Path = ($paths | Where-Object { $_ }) -join ';'
}

function Get-ModBuddyEntry {
  # The locked Windows install uses the published, dist-only Buddy package.
  # Keep this path relative to the checkout so Start-Process needs no
  # quoting of the user profile or installation directory.
  $entry = 'node_modules/@stacksjs/buddy/dist/cli.js'
  if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
    throw "Buddy CLI not found at $entry. Run Setup-Mod.bat to install the locked dependencies."
  }
  return $entry
}
