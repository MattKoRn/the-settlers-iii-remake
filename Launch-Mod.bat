@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch-mod.ps1"
if errorlevel 1 (
  echo Launch failed. Run Setup-Mod.bat again or review the error above.
  pause
  exit /b 1
)
