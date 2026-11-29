param([string]$StateDirectory)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
if (-not $cargo) { $cargo = Join-Path $env:USERPROFILE '.cargo/bin/cargo.exe' }
if (-not (Test-Path -LiteralPath $cargo)) { throw 'Install Rust with rustup: https://rustup.rs/' }
$env:PATH = (Split-Path -Parent $cargo) + [IO.Path]::PathSeparator + $env:PATH
$previousState = $env:LUZ_STATE_DIR
try {
    if ($StateDirectory) {
        if (-not [IO.Path]::IsPathFullyQualified($StateDirectory)) { throw 'StateDirectory must be absolute' }
        $env:LUZ_STATE_DIR = $StateDirectory
    }
    Push-Location $root
    try { & $cargo run -p luz-desktop --locked; if ($LASTEXITCODE) { throw 'Luz failed to start' } }
    finally { Pop-Location }
} finally { $env:LUZ_STATE_DIR = $previousState }
