@echo off
setlocal
if exist "%~dp0dist\windows\luz-desktop.exe" goto run
if not exist "%~dp0download\Luz-Windows.zip" (
  echo Falta el paquete Windows. Compila con tools\Build-Rust.ps1 -Installer.
  pause
  exit /b 1
)
set "LUZ_LAUNCH_ROOT=%~dp0"
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath (Join-Path $env:LUZ_LAUNCH_ROOT 'download\Luz-Windows.zip') -DestinationPath (Join-Path $env:LUZ_LAUNCH_ROOT 'dist\windows') -Force"
if errorlevel 1 exit /b 1
:run
start "" "%~dp0dist\windows\luz-desktop.exe"
