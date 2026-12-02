param([switch]$Installer, [string]$NodeExecutable = 'node')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
if (-not $cargo) { $cargo = Join-Path $env:USERPROFILE '.cargo/bin/cargo.exe' }
if (-not (Test-Path -LiteralPath $cargo)) { throw 'Install Rust with rustup: https://rustup.rs/' }
$env:PATH = (Split-Path -Parent $cargo) + [IO.Path]::PathSeparator + $env:PATH
Push-Location $root
try {
    & (Join-Path $PSScriptRoot 'Test-Rust.ps1') -NodeExecutable $NodeExecutable
    if ($Installer) {
        & $cargo tauri build --bundles nsis -- --locked
    } else {
        & $cargo build -p luz-desktop --release --locked
    }
    if ($LASTEXITCODE) { throw 'Rust build failed' }
    & (Join-Path $PSScriptRoot 'Publish-Release.ps1') -Installer:$Installer
} finally { Pop-Location }
