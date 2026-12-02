param([switch]$Installer)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $root 'dist/windows'
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$sources = @((Join-Path $root 'target/release/luz-desktop.exe'), (Join-Path $root 'LICENSE'), (Join-Path $root 'licenses/xiaomi-tokens-MIT.txt'))
if ($Installer) {
    $bundle = Get-Content -LiteralPath (Join-Path $root 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
    $sources += Join-Path $root ('target/release/bundle/nsis/{0}_{1}_x64-setup.exe' -f $bundle.productName, $bundle.version)
}
Copy-Item -LiteralPath (Join-Path $root 'docs/USO.txt') -Destination (Join-Path $destination 'LEEME.txt') -Force
$sums = foreach ($source in $sources) {
    $name = Split-Path -Leaf $source
    $copy = Join-Path $destination $name
    Copy-Item -LiteralPath $source -Destination $copy -Force
    $originalHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
    $copiedHash = (Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash
    if ($originalHash -ne $copiedHash) { throw "Distribution copy mismatch: $name" }
    '{0}  {1}' -f $copiedHash.ToLowerInvariant(), $name
}
$sums += '{0}  LEEME.txt' -f (Get-FileHash -LiteralPath (Join-Path $destination 'LEEME.txt') -Algorithm SHA256).Hash.ToLowerInvariant()
$sums | Set-Content -LiteralPath (Join-Path $destination 'SHA256SUMS.txt') -Encoding utf8NoBOM
# Enumerate only release files, never recursively include source or user profiles.
$files = @($sources | ForEach-Object { Join-Path $destination (Split-Path -Leaf $_) }) + @((Join-Path $destination 'LEEME.txt'), (Join-Path $destination 'SHA256SUMS.txt'))
Compress-Archive -LiteralPath $files -DestinationPath (Join-Path $root 'dist/Luz-Windows.zip') -Force
Get-ChildItem -LiteralPath $destination -File | Select-Object Name, Length
