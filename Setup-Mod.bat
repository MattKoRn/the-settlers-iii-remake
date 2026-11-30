@echo off
setlocal EnableExtensions
title Settlers III - Mod setup
set "ROOT=%LOCALAPPDATA%\SettlersIII-Mod"
set "GIT=git.exe"
where git.exe >nul 2>&1
if errorlevel 1 (
  if exist "%ProgramFiles%\Git\cmd\git.exe" (
    set "GIT=%ProgramFiles%\Git\cmd\git.exe"
  ) else if exist "%LOCALAPPDATA%\Programs\Git\cmd\git.exe" (
    set "GIT=%LOCALAPPDATA%\Programs\Git\cmd\git.exe"
  ) else (
    winget install --id Git.Git --exact --accept-package-agreements --accept-source-agreements
    if errorlevel 1 goto :fail
    set "GIT=%ProgramFiles%\Git\cmd\git.exe"
  )
)
if not exist "%ROOT%\.git" (
  "%GIT%" clone --branch main --single-branch https://github.com/MattKoRn/the-settlers-iii-remake.git "%ROOT%"
  if errorlevel 1 goto :fail
) else (
  "%GIT%" -C "%ROOT%" checkout main
  if errorlevel 1 goto :fail
  "%GIT%" -C "%ROOT%" pull --ff-only origin main
  if errorlevel 1 goto :fail
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\scripts\setup-mod.ps1"
if errorlevel 1 goto :fail
echo.
echo Setup complete. Launch Settlers III Mod from your desktop.
pause
exit /b 0
:fail
echo.
echo Setup failed. Review the error above; no existing saves were deleted.
pause
exit /b 1
