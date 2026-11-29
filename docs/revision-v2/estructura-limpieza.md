# Revisión de estructura, migración y limpieza

Fecha: 2026-11-29. Fase de análisis; **no se ha borrado ni modificado código de producto**. Se han aplicado las reglas de `ponytail-audit` para distinguir archivos usados, código antiguo y propuestas sin evidencia. Se asume una aplicación Windows de escritorio para una persona y sus bombillas, no un servicio multiusuario.

## Resultado principal

El programa de escritorio actual tiene núcleo Rust y frontend Tauri HTML/CSS/JavaScript. El checkout **todavía no está limpio de Python**: conserva la aplicación anterior completa, su entorno, su distribución, las herramientas, las pruebas y otro flujo CI que sigue construyéndola. Los recursos HTML/CSS/JavaScript, JSON, iconos, licencias, Markdown y scripts de compilación no son una migración pendiente a Rust: son entradas necesarias o herramientas del proyecto Tauri. Reescribirlos sólo para cambiar la extensión no aporta la funcionalidad solicitada.

La limpieza es viable, pero borrar carpetas directamente rompería dos recursos del instalador y cambiaría la ruta de datos de desarrollo. Deben corregirse esos contratos antes.

## Cobertura examinada

Leídos completos: `Cargo.toml`, ambos manifests de paquetes, `src-tauri/tauri.conf.json`, `build.rs`, capacidades; ambos workflows; `.gitignore`; `README.md`, `README.es.md`, `docs/RUST.es.md`; scripts Build/Run/Test-Rust; Build-Release, Sign-Release, Test-Installer, los dos CMD y Diagnosticar-Bombilla; CLI Python Controlar-Bombilla; `tests/comprobar-distribucion.ps1`. Se rastrearon referencias en todas las fuentes actuales, frontend, tests, docs y herramientas. Se examinó el contrato y las opciones públicas del extractor, y las llamadas de almacenamiento, menús, dibujo y dependencias relacionadas con las propuestas.

No se presenta esta revisión estructural como una segunda lectura semántica de todos los módulos de negocio: el agente de código cubre esa parte. `.venv`, `target`, `app`, cachés y binarios se inventariaron por archivos/tamaño, sin ingeniería inversa. `config` sólo se inventarió por metadatos; no se abrieron tokens ni perfiles. No se ejecutó red, cargo, instalación ni hardware.

Los dos JSON de esta carpeta contienen el inventario de raíz y la propuesta de limpieza con rutas absolutas. Son **planes**, no un registro de borrado realizado.

## Hallazgos que deben verificarse/corregirse antes de limpiar

### S01 — Borrar Python cambia silenciosamente dónde lee datos Rust

- **Ubicación:** `crates/luz-core/src/storage.rs:25-29`, `Store::standard`.
- **Evidencia:** `cfg!(debug_assertions) && root.join("src/BombillaLocal.py").exists()` selecciona `config/`; sin ese archivo cae a `%LOCALAPPDATA%/Luz`. Este es un vínculo operativo de Rust con una fuente Python que el README considera sólo histórica.
- **Caso concreto:** el desarrollador ejecuta `cargo run` antes y después de borrar `src/`. Sin `LUZ_STATE_DIR`, cambia la carpeta de estado y puede cargar otros perfiles reales. La limpieza no debe producir ese cambio incidental.
- **Corrección mínima:** sustituir el marcador Python por una política Rust explícita, comprobable sin tocar datos privados. Si se mantiene `config/` para desarrollo, usar un marcador propio del workspace. Prueba con directorios sintéticos y ausencia de `src/`, no con las credenciales del usuario.
- **Estado:** confirmado por lectura directa de la condición y sus dos ramas; reproducción funcional corresponde al verificador.

### S02 — Dos archivos antiguos siguen siendo recursos de compilación vivos

- **Ubicación:** `src-tauri/tauri.conf.json`, `bundle.icon` y `bundle.resources`.
- **Evidencia:** se referencia `../build/luz-qt.ico` y `../tools/xiaomi-tokens/LICENSE`.
- **Caso concreto:** eliminar `build/` o `tools/xiaomi-tokens/` antes de moverlos deja el build/instalador sin icono o licencia MIT.
- **Corrección mínima:** mover el icono a `assets/luz.ico` y el aviso MIT a `licenses/xiaomi-tokens-MIT.txt`; actualizar el JSON y comprobar un bundle desde fuentes limpias. El icono no depende de Qt aunque su nombre actual lo sugiera. Conservar `LICENSE` GPL de raíz.
- **Estado:** confirmado; archivos y llamadas existen.

### S03 — Un checkout tiene dos pipelines de producto distintos

- **Ubicación:** `.github/workflows/ci.yml` frente a `.github/workflows/rust.yml`.
- **Evidencia:** `ci.yml` instala Python, ejecuta `tools/Build-Release.ps1`, construye PyInstaller/Inno y sube `build/distribucion/*`. `rust.yml` compila Cargo/Tauri/NSIS.
- **Caso concreto:** cada push sigue ejecutando y entregando artefactos del producto Python aunque el README presenta Rust como actual. Tras borrar `src/requirements.txt`, el workflow antiguo fallará.
- **Corrección mínima:** retirar `ci.yml` y sus helpers antiguos al terminar el reemplazo de validaciones que aún interese conservar. El único flujo de compilación del producto debe ser Rust. No confundir esto con publicar una release: ambos flujos actuales sólo suben artefactos CI.
- **Estado:** confirmado por lectura completa de ambos YAML y sus scripts.

### S04 — El comprobador de instalación antiguo no valida el instalador nuevo

- **Ubicación:** `tools/Test-Installer.ps1`, `tests/comprobar-distribucion.ps1`.
- **Evidencia:** usa flags Inno `/VERYSILENT`, espera `Programs/Luz/Luz.exe`, el uninstaller `unins000.exe` y registro `Luz.adamrz5_is1`; Rust genera NSIS y `luz-desktop.exe`. El test PS simula precisamente ese registro Inno y la versión de `src/Diagnostico.py`.
- **Caso concreto:** conectar ese script al workflow Rust no probaría su contrato real y podría no detectar una instalación NSIS existente antes de modificarla.
- **Corrección mínima:** retirar los dos archivos como legado, o sustituir el comprobador por uno específico de NSIS, en runner desechable, con guardas contra instalaciones/datos previos y estado temporal. No instalar/desinstalar en la cuenta actual del usuario.
- **Estado:** confirmado. No se ha ejecutado ningún instalador.

### S05 — La batería Python no demuestra comportamiento de la aplicación nueva

- **Ubicación:** `tests/*.py`, `requirements.txt`, `.venv/`.
- **Evidencia:** los tests importan `src/Bombilla*.py`, usan PySide6 y el protocolo Python; el comando nuevo es `cargo test` más `tests/frontend-queue.test.cjs`.
- **Caso concreto:** las 25 suites Python pueden pasar mientras el JS/Tauri tiene un fallo en sliders, primera conexión o pantalla completa. Mantener ambos árboles perpetúa la ambigüedad sobre qué se valida.
- **Corrección mínima:** usar esas pruebas como catálogo durante esta revisión, trasladar los casos relevantes al stack actual y después eliminar fuentes/tests/entorno antiguos. No sustituir una aserción funcional por un test que sólo compruebe que existe un botón o texto.
- **Estado:** dependencia confirmada; la suficiencia de cobertura actual la evalúan los otros agentes y el verificador.

## Optimización justificada

### O01 — Se reconstruye la bandeja en cualquier IPC que tiene éxito

- **Ubicación:** `src-tauri/src/commands.rs:26-28`, `desktop.rs::update_tray/tray_menu`.
- **Evidencia:** `call` ejecuta `update_tray` para todo `result.is_ok()`, incluidos `snapshot`, `control`, `status`, selección, diagnóstico y descubrimiento. `tray_menu` vuelve a crear seis `MenuItem` y un `Menu`, y lee preferencias/escenas. El título de la bandeja sólo depende del idioma y los nombres de escena.
- **Caso concreto:** mover un slider o una comprobación silenciosa de estado genera trabajo de menú nativo y lecturas de disco sin modificar su contenido.
- **Cambio mínimo:** actualizar el menú al guardar escenas o preferencias que cambian su contenido, y al construirlo por primera vez. No añadir otro sistema de caché si basta filtrar las operaciones.
- **Medición de aceptación:** contador temporal de construcciones de menú o test con una dependencia registradora: un lote de N controles/snapshots debe pasar de N reconstrucciones a cero; guardar una escena o cambiar idioma debe generar una. No se ha medido CPU ni latencia en este agente; el conteo del trabajo redundante sí deriva del flujo leído.

### O02 — Limpieza de resultados reproducibles libera aproximadamente 10,95 GB

Inventario observado en esta sesión:

| Ruta | Archivos | Bytes |
| --- | ---: | ---: |
| `target/` | 17.656 | 10.094.213.329 |
| `build/` | 1.932 | 402.443.678 |
| `.venv/` | 10.350 | 312.802.359 |
| `app/` | 1.562 | 137.246.509 |

Suma: **10.946.705.875 bytes**, antes de descontar los pocos artefactos finales que deben conservarse y los dos recursos que hay que mover. `target/debug` ocupa 8.085.094.606 bytes y `target/release` 2.009.117.155; el ejecutable final directo ocupa 14.166.528 bytes y su PDB 8.851.456. El JSON de inventario contiene los valores de la instantánea; pueden cambiar mientras otros agentes compilan.

Conservar primero la distribución verificada en `dist/windows/` (exe, NSIS, licencias, SHA256SUMS), después limpiar `target/` al finalizar todas las pruebas. Hacerlo antes sólo fuerza recompilaciones y destruye el resultado que se está revisando. La limpieza de caché reduce disco, **no demuestra** una mejora del rendimiento de la aplicación.

### O03 — Dependencias/flags directos aparentemente innecesarios

`src-tauri` declara `serde` pero las fuentes actuales sólo llaman a `serde_json`; `luz-core` activa `zeroize/derive` sin derivaciones Zeroize; `reqwest/json` sin llamadas a `.json()`; se habilitan módulos `windows-sys` Memory/Registry mientras el almacenamiento usa Cryptography+Foundation y el escritorio ejecuta `reg.exe`. Son candidatos de limpieza de manifest, no una promesa de quitar paquetes transitivos ni de reducir el ejecutable: Tauri puede necesitarlos igualmente. Confirmar con `cargo check/clippy/test --locked` y comparar árbol de dependencias antes/después. No añadir otra dependencia para medir algo que Cargo ya expone.

## Utilidades Python pendientes: conservar contrato o retirarlas, no ocultarlas

| Utilidad | Uso real encontrado | Decisión mínima propuesta |
| --- | --- | --- |
| `src/Controlar-Bombilla.py` + `tools/Controlar-Bombilla.cmd` | CLI de estado/encender/apagar, IP opcional y token oculto; el CMD invoca `.venv`. No hay caller en la app Rust. | Como herramienta histórica ya no anunciada por el README actual, retirar ambos. Si se quiere conservar esa interfaz pública, portar esas tres acciones a un binario/CLI Rust usando `luz-core` antes de eliminarlos; nunca dejar el CMD apuntando a Python. |
| `tools/Obtener-Token.cmd` + extractor | El CMD invoca el extractor Python; sólo las docs históricas lo recomiendan. El extractor incluye contraseña, captcha y 2FA además de QR. La GUI Rust usa `cloud.rs`, no el extractor. | Retirar la copia ejecutable y sus lanzadores/Docker/requirements como herramienta de terceros no usada; conservar su licencia/atribución por el algoritmo adaptado. No afirmar que contraseña/2FA se ha portado: no es el flujo actual de la GUI. |
| `tools/Diagnosticar-Bombilla.ps1` | Sondeo miIO sin token con muchas muestras, no llamado por app/CI Rust. | Retirarlo como helper antiguo, o portar un comando de diagnóstico Rust si el producto decide seguir ofreciéndolo. No ejecutar su sondeo contra la red del usuario para validarlo. |
| `Build-Release.ps1`, `Luz.spec`, `Luz.iss` | Sólo pipeline Python/Inno. | Eliminar junto al workflow antiguo. Usar Build-Rust/Tauri. |
| `Sign-Release.ps1` | Firma genérica Authenticode, pero su único caller es Build-Release. | No es un archivo Python ni está roto por el lenguaje; sin un flujo de firma Rust configurado, es código sin caller. Retirarlo o integrarlo realmente, no conservarlo por un posible futuro. |

No hay motivo para portar toda la utilidad comunitaria por contraseña sólo para que no queden `.py`: eliminar una utilidad histórica sin callers es más simple y evita añadir otro flujo de autenticación no pedido. La configuración QR de la aplicación se conserva en Rust y debe validarse por separado.

## Estructura final mínima propuesta

```text
.github/workflows/rust.yml
Cargo.toml / Cargo.lock / LICENSE
README.md / README.es.md
assets/luz.ico
licenses/xiaomi-tokens-MIT.txt
crates/luz-core/{src,tests,Cargo.toml}
src-tauri/{src,capabilities,build.rs,Cargo.toml,tauri.conf.json}
frontend/{index.html,style.css,app.js,command-buffer.js}
tests/                         # sólo tests del stack actual
tools/{Build-Rust,Run-Rust,Test-Rust}.ps1
docs/RUST.es.md
docs/revision-v2/              # evidencia de esta revisión, consolidable al cierre
config/                       # privado, ignorado, nunca eliminado como basura
dist/windows/                 # entrega local final, ignorada por Git
```

No recomiendo más capas para el backend: ya está separado por dominio, transporte, almacenamiento, nube, servicio, cola, comandos y Windows. Una división adicional debe responder a un fallo verificable o una responsabilidad mezclada, no al número de líneas. El frontend minificado debe formatearse para que la revisión y el mantenimiento no dependan de líneas de miles de caracteres; la separación funcional la decidirá el plan validado del agente correspondiente.

## Orden seguro y lista exacta de limpieza

La lista **absoluta e individual** está en [limpieza-propuesta.json](limpieza-propuesta.json): 51 archivos concretos, cinco carpetas del legado, carpetas generadas y dos movimientos previos. Las rutas están todas dentro de `C:/Users/adamr/Desktop/Proyectos/En proceso/Luz-Rust`. No es un comando de borrado.

1. Corregir S01; probar estado de desarrollo sin `src/` en una carpeta sintética.
2. Mover icono y MIT, actualizar recursos Tauri y referencias Markdown.
3. Conservar los contratos necesarios del catálogo de tests; decidir retiro de utilidades según la tabla, sin añadir flujos nuevos por inercia.
4. Retirar `.github/workflows/ci.yml`, `requirements.txt`, `src/`, tests `.py` y su comprobador PS legado; retirar helpers antiguos, recetas y screenshots Qt sólo enlazados por referencias históricas.
5. Retirar `.venv/`, `app/`, `build/` y la copia ejecutable del extractor, ya sin recursos/callers vivos.
6. Consolidar README/guía/validación actual. `docs/REFERENCE*.md` describen sólo Python y apuntan a screenshots Qt; retirarlas con sus imágenes después de corregir links. Los informes/especificaciones antiguos y logs de `docs/superpowers/` no son runtime: conservarlos sólo si aún se necesita su evidencia; al cerrar esta revisión puede resumirse lo vigente y eliminar duplicados/logs. No borrar evidencia mientras el verificador todavía la usa.
7. Ejecutar build/test/bundle desde el árbol limpio, copiar y verificar la entrega en `dist/windows/`, y sólo entonces eliminar `target/`, `src-tauri/gen/` y otras cachés. La siguiente compilación las regenerará.
8. Verificar que no quedan referencias activas a Python/PySide/PyInstaller/Inno, rutas eliminadas o recursos inexistentes. Revisar `git diff --check`, hashes del instalador y pruebas funcionales nuevas. `.git` y `config` se preservan.

## Veredicto

La aplicación actual no usa Python en ejecución, pero el repositorio conserva una segunda aplicación y pipeline completos. Lo prioritario es desacoplar ruta de estado y recursos antes del borrado, retirar el pipeline equivocado y trasladar casos de prueba relevantes. La limpieza puede quitar casi 11 GB de resultados reproducibles; la optimización operacional más concreta es evitar reconstruir la bandeja en cada respuesta IPC.

No comprobado por este agente: comportamiento visual, hardware/cuenta Xiaomi, instalación/desinstalación, rendimiento CPU/GPU, suficiencia de las pruebas nuevas y factibilidad de quitar dependencias transitivas. Eso debe quedar en la verificación de código/QA, no inferirse de un árbol más pequeño.
