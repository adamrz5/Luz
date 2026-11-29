# Luz

Control de bombillas Xiaomi y Yeelight miIO desde Windows con Rust, Tauri e interfaz local HTML/CSS/canvas. Temas claro/oscuro, español/inglés, escenas, habitaciones, RGB/HEX, atajos y bandeja.

Requisitos: PowerShell 7, Rust 1.100.1 MSVC, Microsoft C++ Build Tools con SDK Windows, WebView2 y Node 24 para las pruebas. El frontend estático no necesita instalar paquetes npm.

```powershell
./tools/Run-Rust.ps1
./tools/Test-Rust.ps1
cargo install tauri-cli --version 2.13.0 --locked
./tools/Build-Rust.ps1 -Installer
```

La entrega final está en **dist/windows/**: `luz-desktop.exe`, instalador NSIS, licencias GPL/MIT y `SHA256SUMS.txt`. Build-Rust verifica formato, advertencias y pruebas Rust y frontend; después copia la entrega y coteja sus hashes. CI utiliza esa misma carpeta.

La guía de primera conexión se puede aplazar. Introduce IP y token miIO o genera expresamente un QR para aprobarlo en Xiaomi Home. Sólo el QR usa Internet; el control utiliza UDP autenticado en tu red. Los tokens guardados permanecen en Rust, protegidos mediante Windows DPAPI. Durante una orden pendiente se mantiene el estado confirmado.

Datos de desarrollo: `config/`. Distribución: `%LOCALAPPDATA%/Luz`. `LUZ_STATE_DIR` permite una carpeta absoluta alternativa. Conserva estos datos al actualizar: los perfiles, escenas y formatos INI/DPAPI anteriores siguen siendo compatibles. Abrir de nuevo Luz activa la instancia de esa carpeta de datos; `--oculto` sale silenciosamente.

Para QA aislada usa una carpeta temporal nueva y `LUZ_DISABLE_DESKTOP=1`. La [guía](docs/RUST.es.md) explica las fixtures loopback, capacidades y límites; el [registro de revisión](docs/revision-v2/ejecucion.md) conserva los resultados. Hardware, sesión Xiaomi real, instalación limpia y Windows 10 1809 requieren validación aparte.

GPL-3.0-only. El algoritmo de nube adapta el extractor Xiaomi tokens con licencia MIT, conservada en [licenses/xiaomi-tokens-MIT.txt](licenses/xiaomi-tokens-MIT.txt).
