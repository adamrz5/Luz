# Luz: desarrollo y pruebas

Luz conserva un núcleo Rust para modelos, persistencia, DPAPI, miIO y QR. Tauri integra la ventana, IPC, bandeja y atajos; el frontend HTML/CSS/JavaScript es local y estático. Los comandos se verifican con lecturas de estado: una respuesta UDP aceptada por sí sola no confirma un cambio.

## Compilar y entregar

Requisitos Windows x64: PowerShell 7, Rust 1.100.1 MSVC, Microsoft C++ Build Tools con SDK Windows, WebView2 y Node 24 para pruebas. No se requiere npm para compilar.

```powershell
./tools/Test-Rust.ps1
cargo install tauri-cli --version 2.13.0 --locked
./tools/Build-Rust.ps1 -Installer
```

El script ejecuta fmt, clippy con advertencias como errores, todos los tests Rust y `tests/*.test.cjs`. La entrega reproducible se copia a `dist/windows/`: ejecutable, instalador NSIS, `LICENSE`, aviso MIT y `SHA256SUMS.txt`, calculado sobre las copias y comparado con los originales. No significa que el binario sea reproducible byte a byte entre equipos. [CI](../.github/workflows/rust.yml) usa el mismo script y sube esa entrega; no publica ni instala automáticamente.

## Datos y conexión

Desarrollo usa `config/`, release `%LOCALAPPDATA%/Luz`. `LUZ_STATE_DIR` requiere ruta absoluta. Los formatos de perfiles, escenas, preferencias INI y credenciales DPAPI anteriores siguen siendo legibles. DPAPI vincula las credenciales al usuario Windows y al contexto MAC/modelo. No borrar ni compartir `config/`.

La guía inicial abre opciones manual/QR y permite aplazar. Abrirla no inicia red; Buscar y Generar QR son acciones expresas. El QR requiere Xiaomi Home y red local compatible; no hay flujo de contraseña, captcha ni 2FA. Cerrar/regenerar cancela la sesión y descarta respuestas anteriores. Los tokens de perfiles y QR no se envían a JavaScript.

Con varias bombillas, las acciones colectivas ofrecen la intersección de capacidades: RGB/efectos sólo si todos los modelos los admiten; temperatura dentro del intervalo común. Los estados mixtos y parciales no se presentan como la lectura del primer miembro. Los nombres del usuario se conservan al cambiar idioma.

El estado de encendido permanece confirmado hasta recibir respuesta, con anuncio de orden pendiente. Cada paso relativo conserva la saturación secuencial y las barreras de modo/destino. La reapertura señala un evento local Windows por carpeta canónica de datos y activa la instancia existente; `--oculto` no la muestra. El archivo `luz-rust.lock` mantiene la exclusión de escritor.

## QA aislada sin dispositivos reales

```powershell
$env:LUZ_STATE_DIR = Join-Path $env:TEMP ('luz-qa-' + [guid]::NewGuid())
$env:LUZ_DISABLE_DESKTOP = '1'
$env:LUZ_TEST_WINDOW = '620x500'
cargo run --locked -p luz-desktop
```

`Run-Rust.ps1 -StateDirectory <ruta-absoluta>` cambia sólo la carpeta de estado del proceso lanzado. Para evitar registro de atajos/inicio Windows se requiere además `LUZ_DISABLE_DESKTOP=1`.

El helper siguiente crea una carpeta TEMP nueva y dos perfiles sintéticos: RGB `127.0.0.1`/DID42 y mono `127.0.0.2`/DID43, tokens de prueba. Sólo escucha loopback; no descubre LAN. Mantén su consola abierta y pulsa Enter al terminar. No es una interfaz de producto.

```powershell
$qaState = Join-Path $env:TEMP ('luz-loopback-' + [guid]::NewGuid())
cargo run --locked -p luz-core --example qa-loopback -- $qaState
# En otra consola, con LUZ_DISABLE_DESKTOP=1:
# ./tools/Run-Rust.ps1 -StateDirectory $qaState
```

La prueba manual opcional `cargo run --locked -p luz-core --example qa-anonymous-qr -- --request-anonymous-qr` solicita un QR anónimo real y cancela inmediatamente sin mostrarlo ni iniciar sesión. Hace HTTPS real; nunca se ejecuta en la batería de tests ni en CI.

## Evidencia y límites

[Registro de ejecución](revision-v2/ejecucion.md), [plan](revision-v2/plan-correcciones.md) y [mediciones](revision-v2/optimizacion-resultados.md). El coordinador registra la QA nativa de la compilación final separadamente. Pruebas DOM no certifican WebView2; loopback no certifica firmware; generar un QR no certifica aprobación móvil ni login real.

El [seguimiento físico](revision-v2/seguimiento-ventana-hardware.md) registra pruebas con una bombilla real `yeelink.light.color5`: autenticación, brillo, blanco, RGB y restauración del estado inicial. El asa de tamaño fue confirmada por el usuario en la ventana compilada. Esto no certifica otros modelos o firmware, cuenta Xiaomi real, instalación/desinstalación en Windows limpio ni Windows10 1809. El instalador se construye sin ejecutarlo en la cuenta actual. El escalado real del sistema y lectores de pantalla siguen pendientes.

El proyecto conserva GPL-3.0-only y la atribución MIT en [licenses/xiaomi-tokens-MIT.txt](../licenses/xiaomi-tokens-MIT.txt). Cargo.lock fija las dependencias. No se incorpora otro producto ejecutable ni otro pipeline.
