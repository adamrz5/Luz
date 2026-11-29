param([string]$NodeExecutable = 'node')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cargo = (Get-Command cargo -ErrorAction SilentlyContinue).Source
if (-not $cargo) { $cargo = Join-Path $env:USERPROFILE '.cargo/bin/cargo.exe' }
$env:PATH = (Split-Path -Parent $cargo) + [IO.Path]::PathSeparator + $env:PATH
Push-Location $root
try {
    & $cargo fmt --all -- --check
    if ($LASTEXITCODE) { throw 'Formatting failed' }
    & $cargo clippy --workspace --all-targets --locked -- -D warnings
    if ($LASTEXITCODE) { throw 'Clippy failed' }
    & $cargo test --workspace --locked
    if ($LASTEXITCODE) { throw 'Rust tests failed' }
    $frontendTests = @(Get-ChildItem -LiteralPath (Join-Path $root 'tests') -Filter '*.test.cjs' -File | ForEach-Object FullName)
    & $NodeExecutable --test @frontendTests
    if ($LASTEXITCODE) { throw 'Frontend tests failed' }
} finally { Pop-Location }
