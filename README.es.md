# Luz

Español · [English](README.md)

Control de bombillas Xiaomi y Yeelight compatibles con miIO desde Windows. Rust gestiona dispositivos, credenciales y datos; Tauri muestra una interfaz local HTML/CSS/JavaScript. No requiere Python.

## Descargar y abrir

Descarga el [instalador Luz Rust 2.0.0 para Windows x64](https://github.com/adamrz5/Luz/releases/download/v2.0.0/Luz-Rust-2.0.0-Windows-x64-setup.exe) y ejecútalo para instalar la aplicación Rust. También está disponible el [paquete ZIP de la versión Rust](https://github.com/adamrz5/Luz/releases/download/v2.0.0/Luz-Rust-2.0.0-Windows-x64.zip), con `luz-desktop.exe`, instalador, guía y licencias. Requiere Microsoft Edge WebView2. Las versiones 1.x de Releases pertenecen a la aplicación Python anterior.

Si has descargado el repositorio completo, `Abrir Luz.cmd` extrae el paquete incluido cuando hace falta y abre el programa.

## Conectar la primera bombilla

La aplicación tiene una guía de primera conexión, disponible también en **Ayuda (?)**. Consulta la [guía completa](docs/FIRST-CONNECTION.md).

1. Enciende la bombilla y añádela a **Xiaomi Home**.
2. Conecta el PC y la bombilla a la misma red local. Una red de invitados con aislamiento puede impedir el control.
3. Abre **Conectar bombilla**. Elige **QR de Xiaomi**, genera el código y autoriza el acceso desde Xiaomi Home; selecciona la región de tu cuenta. Como alternativa, utiliza **Manual** con la IP actual y el token miIO de 32 caracteres.
4. Comprueba la conexión y prueba el encendido o el brillo. Si ya hay una bombilla añadida, utiliza **+** para conectar otra.

El QR usa Internet para contactar con Xiaomi. El control de dispositivos utiliza UDP autenticado en la red local. La compatibilidad depende del modelo, firmware y acceso local; buscar una bombilla no obtiene por sí solo su token.

## Funciones

- Brillo, temperatura de blanco y colores RGB compatibles, con selector visual y valores HEX/RGB opcionales.
- Bombilla ASCII, temas claro/oscuro e interfaz en español e inglés.
- Escenas con vista previa real; al guardar o cancelar se restaura la luz anterior.
- Habitaciones, nombres locales, efectos y temporizador según las capacidades del modelo.
- Bandeja, atajos, ventana ajustable y pantalla completa con F11.

## Organización

| Ruta | Contenido |
| --- | --- |
| `crates/luz-core/` | Protocolo, modelos, almacenamiento y QR Xiaomi en Rust |
| `src-tauri/src/` | Integración de escritorio e IPC en Rust |
| `src-tauri/frontend/` | Interfaz activa que se incorpora al programa |
| `src-tauri/icons/` | Icono de Windows |
| `tests/`, `tools/` | Pruebas y herramientas de desarrollo/compilación |
| `docs/` | Guías de conexión y desarrollo |
| `licenses/`, `LICENSE` | Licencias necesarias |
| `download/` | Paquete descargable de Windows |

`target/`, `dist/` y los resultados de pruebas se generan localmente. `config/` guarda datos privados de desarrollo; la versión final usa `%LOCALAPPDATA%/Luz`. No se suben a Git. Conserva tus perfiles al actualizar. Los antiguos informes locales de revisión quedan en `archivo-local/`, excluido de la publicación.

## Compilar

Requisitos Windows x64: Rust MSVC, Microsoft C++ Build Tools con Windows SDK, PowerShell 7, WebView2 y Node.js para las pruebas de interfaz. El frontend estático no necesita instalar paquetes npm.

```powershell
cargo install tauri-cli --version 2.13.0 --locked
./tools/Build-Rust.ps1 -Installer
```

La compilación verifica formato Rust, Clippy, pruebas Rust y comportamiento de interfaz. Genera y comprueba `dist/windows/` y `dist/Luz-Windows.zip`. Más detalles en la [guía de desarrollo](docs/RUST.es.md). GitHub Actions también compila la distribución.

## Credenciales y licencia

Los tokens guardados permanecen en Rust, protegidos con Windows DPAPI. No compartas `config/`, `%LOCALAPPDATA%/Luz` ni tokens. Cambiar de equipo o usuario de Windows puede requerir conectar de nuevo la bombilla.

GPL-3.0-only. El algoritmo de nube conserva la atribución MIT en [licenses/xiaomi-tokens-MIT.txt](licenses/xiaomi-tokens-MIT.txt).
