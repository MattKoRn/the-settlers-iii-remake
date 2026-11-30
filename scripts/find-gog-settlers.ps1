# Read-only discovery. Never run the original game or modify its installation.
function Test-SettlersData([string]$candidate) {
  if ([string]::IsNullOrWhiteSpace($candidate)) { return }
  $candidate = [Environment]::ExpandEnvironmentVariables($candidate.Trim().Trim('"'))
  foreach ($folder in @($candidate, (Join-Path $candidate 'Data' -ErrorAction SilentlyContinue))) {
    if (-not $folder) { continue }
    if ((Test-Path -LiteralPath (Join-Path $folder 'Gfx\siedler3_00.f8007e01f.dat') -PathType Leaf -ErrorAction SilentlyContinue) -and
        (Test-Path -LiteralPath (Join-Path $folder 'Snd\Siedler3_00.dat') -PathType Leaf -ErrorAction SilentlyContinue)) {
      return (Resolve-Path -LiteralPath $folder).Path
    }
  }
}

function Find-GogSettlers {
  if ($env:SETTLERS3_GOG_PATH) {
    $found = Test-SettlersData $env:SETTLERS3_GOG_PATH
    if ($found) { return $found }
    throw 'SETTLERS3_GOG_PATH is set but does not contain Settlers III Gfx and Snd data.'
  }

  # GOG Galaxy and standalone GOG installers record their actual install paths
  # under Games. Inspect both registry views and both user/machine hives.
  foreach ($hive in @('HKLM:', 'HKCU:')) {
    foreach ($software in @('SOFTWARE', 'SOFTWARE\WOW6432Node')) {
      $games = "$hive\$software\GOG.com\Games"
      foreach ($key in @(Get-ChildItem -LiteralPath $games -ErrorAction SilentlyContinue)) {
        $entry = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
        if (-not $entry) { continue }
        foreach ($candidate in @($entry.path, $entry.InstallLocation, $entry.InstallPath)) {
          $found = Test-SettlersData $candidate
          if ($found) { return $found }
        }
      }
      $uninstall = "$hive\$software\Microsoft\Windows\CurrentVersion\Uninstall"
      foreach ($key in @(Get-ChildItem -LiteralPath $uninstall -ErrorAction SilentlyContinue)) {
        $entry = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
        if ($entry.DisplayName -notmatch '(?i)(settlers|siedler)\W*(iii|3)(\W|$)') { continue }
        $found = Test-SettlersData $entry.InstallLocation
        if ($found) { return $found }
      }
    }
  }

  # Offline installers and moved Galaxy libraries may have no registry entry.
  # Search common library roots on all fixed drives, not the entire disk.
  $libraries = @()
  foreach ($drive in [System.IO.DriveInfo]::GetDrives()) {
    if ($drive.DriveType -ne [System.IO.DriveType]::Fixed -or -not $drive.IsReady) { continue }
    foreach ($relative in @('GOG Games', 'GOG Galaxy\Games', 'Games', 'Games\GOG', 'Games\GOG Games', 'GOG', 'Program Files\GOG Galaxy\Games', 'Program Files (x86)\GOG Galaxy\Games')) {
      $libraries += Join-Path $drive.RootDirectory.FullName $relative
    }
  }
  foreach ($library in $libraries | Select-Object -Unique) {
    if (-not (Test-Path -LiteralPath $library -PathType Container)) { continue }
    foreach ($folder in @(Get-ChildItem -LiteralPath $library -Directory -ErrorAction SilentlyContinue)) {
      if ($folder.Name -notmatch '(?i)(settlers|siedler)\W*(iii|3)(\W|$)') { continue }
      $found = Test-SettlersData $folder.FullName
      if ($found) { return $found }
    }
  }

  Write-Host 'Could not automatically locate Settlers III. In GOG Galaxy, use Manage installation > Show folder.'
  $manual = Read-Host 'Enter the full game folder (or press Enter to cancel)'
  $found = Test-SettlersData $manual
  if ($found) { return $found }
  throw 'No valid Settlers III GOG installation found. Install or repair the Ultimate Collection in GOG and run Setup-Mod.bat again.'
}
