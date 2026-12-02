# Desarrollo de Luz

## Arquitectura

- `crates/luz-core`: modelos, persistencia, DPAPI, miIO, control de dispositivos y QR Xiaomi.
- `src-tauri/src`: ventana, IPC, bandeja, atajos y cola de acciones.
- `src-tauri/frontend`: interfaz local estática HTML/CSS/JavaScript/canvas, incorporada por Tauri. No es un servidor ni una aplicación Python separada.
- `tests`: pruebas de comportamiento de interfaz. Las pruebas Rust están junto al código y en `crates/luz-core/tests`.

## Ejecutar y compilar

Windows x64: Rust MSVC, Microsoft C++ Build Tools, Windows SDK, PowerShell7, WebView2 y Node.js para las pruebas de interfaz.

```powershell
./tools/Run-Rust.ps1
./tools/Test-Rust.ps1
cargo install tauri-cli --version 2.13.0 --locked
./tools/Build-Rust.ps1 -Installer
```

La entrega se escribe en `dist/windows/` y `dist/Luz-Windows.zip`. El script verifica formato, Clippy, pruebas Rust y frontend antes de compilar. El empaquetado compara hashes de las copias con los originales y genera `SHA256SUMS.txt`; esto no implica binarios idénticos entre máquinas.

`download/Luz-Windows.zip` es la copia publicada en el repositorio. Después de preparar una nueva versión, actualízala desde `dist/Luz-Windows.zip`. GitHub Actions construye además un artefacto con la distribución.

## Datos privados

En desarrollo se utiliza `config/`; en release, `%LOCALAPPDATA%/Luz`. `LUZ_STATE_DIR` permite una ruta absoluta alternativa. Credenciales DPAPI y perfiles no se publican. No sustituyas esos datos por archivos de ejemplo al actualizar.

La guía de primera conexión está integrada en la interfaz y documentada en [FIRST-CONNECTION.md](FIRST-CONNECTION.md). QR usa servicios Xiaomi; miIO usa UDP local autenticado. La interfaz nunca recibe los tokens guardados.

## Pruebas aisladas

No uses perfiles reales para automatizar la interfaz. Para desactivar integración de escritorio y usar datos temporales:

```powershell
$env:LUZ_STATE_DIR = Join-Path $env:TEMP ('luz-qa-' + [guid]::NewGuid())
$env:LUZ_DISABLE_DESKTOP = '1'
$env:LUZ_TEST_WINDOW = '620x500'
cargo run --locked -p luz-desktop
```

`qa-loopback` crea dispositivos sintéticos y escucha únicamente en loopback:

```powershell
$qaState = Join-Path $env:TEMP ('luz-loopback-' + [guid]::NewGuid())
cargo run --locked -p luz-core --example qa-loopback -- $qaState
# En otra consola, con LUZ_DISABLE_DESKTOP=1:
# ./tools/Run-Rust.ps1 -StateDirectory $qaState
```

`qa-physical` es una herramienta explícita de pruebas con dispositivos reales, no parte de la suite automática. `qa-anonymous-qr` solicita un QR anónimo real y lo cancela; también requiere invocación expresa. Ninguna de ellas se ejecuta en CI.

## Comprobación visual opcional

`tools/Check-Layout.cjs` sirve la interfaz con un backend sintético, sin perfiles ni hardware. Playwright solo se utiliza en desarrollo/CI:

```powershell
npm install --prefix "$env:TEMP/luz-visual" playwright-core@1.56.1 --no-audit --no-fund
$env:LUZ_PLAYWRIGHT_MODULE = Join-Path $env:TEMP 'luz-visual/node_modules/playwright-core'
node (Join-Path $env:LUZ_PLAYWRIGHT_MODULE 'cli.js') install chromium
node tools/Check-Layout.cjs
```

`LUZ_CHROMIUM` permite seleccionar otro ejecutable Chromium. Los resultados se generan en `tests/resultados/`, excluido de Git. Las pruebas de navegador no certifican WebView2 ni firmware; las pruebas loopback no sustituyen las de una bombilla física. El instalador puede generarse sin instalarlo en la cuenta actual.

## Icono y licencia

`tools/generate-icon.rs` genera el SVG y el ICO con Rust estándar, sin Python ni dependencias externas. Ejecútalo desde la raíz tras compilarlo con `rustc`.

GPL-3.0-only; atribución MIT en `licenses/xiaomi-tokens-MIT.txt`. Conserva ambos avisos en las distribuciones.
