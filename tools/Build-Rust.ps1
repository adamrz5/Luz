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
    $destination = Join-Path $root 'dist/windows'
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    $sources = @((Join-Path $root 'target/release/luz-desktop.exe'), (Join-Path $root 'LICENSE'), (Join-Path $root 'licenses/xiaomi-tokens-MIT.txt'))
    if ($Installer) {
        $bundle = Get-Content -LiteralPath (Join-Path $root 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
        $sources += Join-Path $root ('target/release/bundle/nsis/{0}_{1}_x64-setup.exe' -f $bundle.productName, $bundle.version)
    }
    $sums = foreach ($source in $sources) {
        $name = Split-Path -Leaf $source
        $copy = Join-Path $destination $name
        Copy-Item -LiteralPath $source -Destination $copy -Force
        $originalHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
        $copiedHash = (Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash
        if ($originalHash -ne $copiedHash) { throw "Distribution copy mismatch: $name" }
        '{0}  {1}' -f $copiedHash.ToLowerInvariant(), $name
    }
    $sums | Set-Content -LiteralPath (Join-Path $destination 'SHA256SUMS.txt') -Encoding utf8NoBOM
    Get-ChildItem -LiteralPath $destination -File | Select-Object Name, Length
} finally { Pop-Location }
