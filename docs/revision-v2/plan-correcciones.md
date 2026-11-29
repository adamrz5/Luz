# Correcciones, optimización y limpieza de Luz — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans para implementar este plan tarea por tarea. El usuario ha elegido un implementador separado y QA independiente; no requiere nuevas aprobaciones rutinarias. Pasos con checkbox para registrar ejecución.

**Goal:** entregar la aplicación Rust/Tauri corregida, mediblemente menos costosa y libre del producto Python antiguo, conservando datos y distribución verificable.

**Architecture:** conservar `luz-core` para dominio, almacenamiento, miIO y QR; conservar el servicio/cola/comandos/escritorio Tauri y el frontend HTML/CSS/JS. Corregir invariantes en su propietario, sin otra arquitectura ni framework. Formatear frontend y añadir pruebas DOM sobre el código real; extraer sólo helpers puros necesarios para compartir reglas y probarlas.

**Tech Stack:** Rust, Cargo, Tauri 2, HTML/CSS/JavaScript, Node 24 `node:test`, PowerShell, NSIS.

**Spec:** `codigo-hallazgos.md`, `frontend-hallazgos.md`, `estructura-limpieza.md`, `limpieza-propuesta.json` y `verificacion-hallazgos.md`, todos en esta carpeta.

**Estado:** plan final contrastado con la verificación independiente de 2026-11-29. Implementación autorizada a cargo de otro agente; este documento no modifica producto.

**Adjudicación:** B01–B06, F01–F05/F07–F09 y S01–S05 confirmados. B03 necesita regresión integral con recuperación controlada; B05 necesita registrador falso; F07 necesita además la variante QR. F09 es P1 por destino erróneo. B07 confirma salida sin activar; coordinador fija reapertura mediante evento local Windows, tarea obligatoria al final. F06 conserva estado confirmado con pendiente accesible. Hipótesis de ilustración siempre monocroma descartada: no corregirla.

## Restricciones globales

- Rust core + Tauri HTML/CSS/JS; no nueva CLI ni flujos de contraseña/captcha/2FA.
- Preservar `.git/` y `config/`, tokens DPAPI y migración de datos antiguos; retirar Python ejecutable no equivale a retirar lectura de datos compatibles.
- Ningún test lee perfiles reales, emite broadcast LAN, registra atajos del usuario o instala/desinstala en su cuenta; usar temporales, loopback y dobles controlados.
- El informe independiente registra que el usuario aclaró Escape accidental y reautorizó al coordinador para QA nativa. Este planificador no utiliza Computer Use; el coordinador conserva control exclusivo y comunica evidencia observada al QA, sin confundirla con reproducciones DOM.
- Un único propietario de Cargo durante implementación/verificación. No borrar `target/` hasta terminar build/QA y verificar `dist/windows/`.
- Mantener identidad visual existente: paleta monocroma y tipografía/tokens actuales; acento de color sólo para representar la luz, controles legibles, foco visible y movimiento reducido. No rediseño ornamental.

## Review Focus

1. Operaciones absoluta/relativa intercaladas con límites, modos y cambio de destino conservan el orden y el destino visibles (T2/T5).
2. Rechazo de escritura por tamaño/duplicados/activo no altera bytes guardados ni vuelve ilegibles datos anteriores (T1).
3. Cerrar/reabrir Conexión o regenerar QR no deja respuestas antiguas actuar sobre una sesión nueva (T4/T5).
4. Grupo mixto y miembro desconectado mantienen capacidades y resultados independientes del orden (T6).
5. Conflicto de atajo al iniciar permite restantes; editar preferencias sigue siendo atómico y sus fallos son visibles (T3/T7).

## Estructura final mínima

```text
.github/workflows/rust.yml
Cargo.toml  Cargo.lock  LICENSE  .gitignore
README.md  README.es.md
assets/luz.ico
licenses/xiaomi-tokens-MIT.txt
crates/luz-core/{Cargo.toml,src/,tests/}
src-tauri/{Cargo.toml,build.rs,tauri.conf.json,capabilities/,src/}
frontend/{index.html,style.css,app.js,command-buffer.js}
tests/{frontend-queue.test.cjs,frontend-dom.test.cjs,helpers/}
tools/{Run-Rust.ps1,Test-Rust.ps1,Build-Rust.ps1}
docs/{RUST.es.md,revision-v2/}
config/       # privado e ignorado, preservado
dist/windows/ # entrega final local ignorada
```

`tests/helpers/frontend-dom.cjs` carga `app.js` real en `node:vm`, con DOM, IPC diferido, eventos y RAF controlados; no copiar algoritmos. Formatear JS/HTML/CSS con cambios mecánicos distinguibles de cambios funcionales. No dividir toda la aplicación en módulos por anticipación.

## Orden y tareas

### T1 · P1 · Invariantes de datos y ruta de desarrollo — B04/S01

**Archivos:** modificar `crates/luz-core/src/storage.rs`; tests `crates/luz-core/tests/security.rs` y tests internos de almacenamiento.

**Interfaces:** conservar `Store::standard() -> Result<Self>` y `Store::write_profiles(&self, p: &Profiles) -> Result<()>`. Introducir helper puro interno `state_directory(override_path: Option<&Path>, development: bool, workspace: &Path, local_app_data: Option<&Path>) -> Result<PathBuf>`; override absoluto primero, desarrollo `workspace/config`, release `LOCALAPPDATA/Luz`. La elección de desarrollo no depende de Python. Compartir validación de `Profiles` entre lectura/escritura, normalizando MAC antes de detectar duplicados.

- [ ] RED: `write_rejects_257_preserving_previous_bytes`; 256 aceptados, reemplazo de MAC existente no aumenta cuenta; duplicados con distintos separadores/case rechazados; activo inexistente y vacío incoherente rechazados; vacío completo aceptado. Releer tras cada escritura válida.
- [ ] RED: `development_state_survives_python_removal`, override relativo rechazado, override absoluto respetado, release sin `LOCALAPPDATA` falla sin escribir. Usar rutas sintéticas sin mutar variables globales en paralelo.
- [ ] GREEN: validar antes de `atomic`; preservar DPAPI y límite de 1 MiB; resolver ruta sin marcador Python. Mantener formato compatible y normalización estable.
- [ ] Verificar con `cargo test --locked -p luz-core`; registrar fallo previo y resultado posterior, revisar diff y commit de T1.

### T2 · P1 · Orden de cola y coherencia de destino — B01/B02/B03

**Archivos:** `src-tauri/src/queue.rs`, `service.rs`, tests internos de ambos; `storage.rs` sólo si hace falta helper `Store::set_active(&self, mac: &str) -> Result<()>` que relee perfiles vigentes.

**Interfaces:** `push_request` conserva contrato. Añadir `Service::reconcile_target(&self, profiles: &Profiles) -> Result<()>`: conservar all con miembros, room existente o MAC existente; destino obsoleto vuelve a activo, vacío si no hay dispositivos. Invocar tras remove/rename; limpiar estados eliminados. Selección persiste `active` sobre lectura posterior a recuperación IP, no sobre snapshot previo.

- [ ] RED: secuencia brillo `+10, =50, +10` termina 60; límites `95,+10,-10` conservan saturación secuencial; mismo caso temperatura, RGB/escena/cambio de modo como barreras cuando afecten al resultado; otro destino no mezcla listeners ni acciones.
- [ ] RED: eliminar activa A con B restante dirige control implícito a B; eliminar última deja destino vacío; mover último miembro de room invalida ese destino; room no vacía/all se conservan.
- [ ] RED: simulador controlado actualiza IP durante selección; guardar activo conserva IP/device_id recuperados y no publica selección fallida. Inyectar sólo el punto de ejecución necesario, sin broadcast.
- [ ] GREEN: fusionar únicamente operaciones cuyo orden sea equivalente; una acción absoluta/escena/modo que afecte al control es barrera. Releer antes de persistir activo, reconciliar destino después de mutaciones exitosas.
- [ ] Verificar `cargo test --locked --workspace` y commit de T2.

### T3 · P2 · Registro parcial al inicio y rollback al editar — B05

**Archivos:** `src-tauri/src/desktop.rs`, `main.rs`, tests internos.

**Interfaces:** distinguir explícitamente modo inicio y modo cambio con `RegistrationMode::{Startup,Transactional}` en helper de registro; registrador inyectable mínimo para test. `register_shortcuts` debe dejar estados por slot en `Service::shortcut_status` que snapshot puede leer.

- [ ] RED: fallo slot 0 intenta slots 1–7 en Startup; fallo slot 4 intenta 5–7; AltGr marca slot y continúa; deshabilitados no se registran. Error en Transactional restaura registros/preferencias anteriores, sin guardar parciales.
- [ ] GREEN: separar política de errores, sin esperar que frontend reciba evento emitido antes de instalar listeners; snapshot es fuente persistente de estado por slot.
- [ ] Verificar `cargo test --locked -p luz-desktop`; commit de T3.

### T4 · P1 · Identidad de selección QR — B06

**Archivos:** `commands.rs`, `service.rs`, `main.rs` inicialización Service, `frontend/app.js`; pruebas internas y DOM.

**Evidencia:** el servicio real ejecuta preflight de B tras admitir índice de A y reemplazar lista; confirmado sin red. No usar cuenta Xiaomi real para probar la regresión.

**Interfaces:** capturar dispositivo y token bajo bloqueo al admitir selección, antes de poner trabajo en cola, o enlazar petición a generación estable de sesión. Elegir captura en admisión para no añadir protocolo global; el índice sólo identifica lista vigente bajo ese bloqueo. Trabajo en cola conserva cancelación de su admisión, jamás consulta una lista reemplazada para resolver su identidad.

- [ ] RED: bloquear worker, admitir selección A0, sustituir lista por B, desbloquear; no conecta B0. Cancelar/regenerar después de admisión no persiste A si está cancelada. Token no aparece en respuesta frontend/diagnóstico/log.
- [ ] GREEN: resolver identidad/cancelación al admitir y rechazar sesión caducada; mantener QR existente y cancelación.
- [ ] Verificar Rust y pruebas DOM; commit de T4.

### T5 · P1 por F09 · Formularios asíncronos y selección visible — F07/F08/F09

**Archivos:** `frontend/app.js`, `index.html`, `tests/frontend-dom.test.cjs`, helper DOM.

**Interfaces:** todas las continuaciones de Conexión capturan `connectionEpoch` al iniciar y verifican igualdad y diálogo vigente antes de tocar UI; selección establece `selectionBusy` antes de esperar `commandQueue.idle()` y libera en finally. Errores de modal se escriben en región `[role=alert]` del propio modal.

- [ ] RED F07: discover/selección QR diferidos, cerrar/reabrir y resolver resultado/error viejo no cambia el nuevo modal. RED F09: intento de brillo durante cambio pendiente no emite control para A mientras selector muestra B. RED F08: rename/save_scenes rechazados son visibles dentro de modal y conservan valores editados.
- [ ] GREEN: misma protección de epoch ya usada por conexión manual para todos los caminos; bloquear controles y selector antes del primer await; restaurar selección confirmada al fallar.
- [ ] Verificar `node --test tests/*.test.cjs`; commit de T5. Ejecutar esta tarea antes de T3 si hace falta priorizar el destino erróneo P1.

### T6 · P2 · Color, números y grupo mixto — F01/F02/F05

**Archivos:** `frontend/app.js`, `index.html`, tests DOM.

**Interfaces:** helper compartido `syncColor(rgb: number[], preserveAchromaticHue = true): void`, conserva tono previo si gris; `readRgbChannels(): number[] | null` valida finitos enteros 0–255 sin enviar IPC ante error; helper `selectionFeatures(profiles: Profile[]): Features` independiente del orden.

**Decisión UI propuesta:** intersección de capacidades para acciones colectivas, brillo común y rango blanco como intersección no vacía; RGB/efectos sólo si todos son compatibles. Mostrar estado «Mixto» cuando divergen lecturas, «Parcial» si falla un miembro; no representar el grupo como su primer perfil. Esta regla evita prometer aplicación a miembros incompatibles y no cambia operaciones del controlador.

- [ ] RED: readback y edición HEX/color/RGB sincronizan rojo 0°, verde120°, azul240°; gris mantiene tono anterior. `12.5`, vacío, NaN/Infinity, -1,256 y formato exponente rechazados sin excepción, sin cambio confirmado ni IPC; 0/255 y enteros válidos funcionan.
- [ ] RED: grupo mono+color en ambas permutaciones ofrece idénticos controles/rangos; dos modelos blancos usan max(mínimos)/min(máximos); ninguna intersección oculta blanco; divergencia/miembro offline tiene estado colectivo explícito.
- [ ] GREEN: normalizar todas las rutas por helpers comunes, validación antes del preview; mantener validación Rust como frontera final. Etiquetas de capacidad explican restricciones en ES/EN.
- [ ] Verificar Node; commit de T6.

### T7 · P2 · Idioma completo y primera conexión — F03/F04

**Archivos:** `frontend/app.js`, `index.html`, `style.css`; snapshot/init Rust sólo si necesita exposición de inicio oculto; tests DOM.

**Interfaces:** `errorText(message)` centraliza todas las rutas visibles (cloud, desktop, formularios); catálogo ES/EN cubre mensajes Rust emitidos por caminos actuales y estados de atajo/etiquetas de efectos conservando valores internos. `maybeShowConnectionGuide({hasProfiles, hidden, dialogOpen})` no hace red.

- [ ] RED: QR caducado y errores desktop en EN no muestran español; efectos/atajos y accesibilidad traducidos; nombres del usuario no cambian. Tabla de errores conocidos exige cobertura en ambos idiomas; texto desconocido mantiene mensaje útil sin silenciarlo.
- [ ] RED: vacío visible abre guía; perfil existente/inicio oculto/modal activo no la abren; cerrar guía permite aplazar y reabrir por Conectar; abrir guía no llama start_cloud ni discover.
- [ ] GREEN: guía de conexión con QR y manual existentes, CTA visible a 620×500; reducir min-height hero en ventana baja y dar scroll al contenido del diálogo, no ocultar footer/acciones. Conservar tokens de diseño, alineación y tipografía actuales.
- [ ] Verificar Node; incorporar QA visual autorizada del coordinador; commit de T7.

### T8 · P2 · Optimización obligatoria con mediciones

**Archivos:** `controller.rs`, `commands.rs`, `desktop.rs`, `frontend/app.js`; tests loopback/DOM/internos; `docs/revision-v2/optimizacion-resultados.md` nuevo.

- [ ] Medir baseline con mismas fixtures antes de tocar: get_prop por incremento; reconstrucciones bandeja por 100 controles/snapshots; draw/resize por 100 inputs síncronos; máximo de hilos/esperas en 100 activaciones sobre grupo lento simulado. Registrar conteos, entorno y tiempo, sin atribuirlos a GPU/hardware.
- [ ] RED/GREEN núcleo: relativo usa lectura inicial y confirmación, sin `apply` recursivo que relea; test loopback pasa de 3 get_prop a 2 conservando límites, modos, cancelación y resultado confirmado. Medir con 100–300ms por respuesta sintética, no prometer tiempo real físico.
- [ ] RED/GREEN bandeja: `tray_needs_refresh(op: &str) -> bool` sólo escenas/importación exitosa y cambios de preferencias que afectan menú; 100 controles/snapshots producen 0 reconstrucciones, guardar escena/cambiar idioma produce 1. Conservar primer menú al inicio y restantes callers.
- [ ] RED/GREEN dibujo: `requestDraw(): void` coalescea RAF pendiente; `draw()` sólo ajusta width/height si tamaño o DPR cambió; 100 inputs antes del frame producen 1 repintado con último valor y 0 resize si tamaño estable. Cachear geometría sólo si baseline demuestra trabajo todavía redundante; sin animación continua.
- [ ] Esperas de atajos: si baseline confirma crecimiento lineal, reemplazar hilos bloqueados por entrega de resultados desde worker/listeners existentes o receptor compartido acotado; mantener una respuesta por activación. Probar 100 activaciones, pasos y errores íntegros y número acotado de consumidores. No mover `recv()` bloqueante a un futuro async.
- [ ] Retirar features/dependencias directas sin uso sólo después de `rg` y `cargo tree` antes/después; comprobar manifests con `--locked` y actualizar lockfile únicamente si hace falta. No prometer menor exe por retirar flags transitivos.
- [ ] Repetir mismas mediciones, guardar tabla antes/después, ejecutar tests relevantes y commit de T8. Distinguir ahorro de disco de rendimiento de aplicación.

### T9 · P1 para entrega · Recursos, pipeline único y limpieza segura — S02/S03/S04/S05

**Archivos:** `tauri.conf.json`, scripts Build/Run/Test-Rust, `.github/workflows/rust.yml`, `.gitignore`, README ambos y `docs/RUST.es.md`; eliminación exacta propuesta en `limpieza-propuesta.json` tras revisar callers.

- [ ] Mover primero icono a `assets/luz.ico` y MIT a `licenses/xiaomi-tokens-MIT.txt`; hashes iguales antes/después; actualizar bundle.icon/resources, README y atribución. Preservar GPL raíz.
- [ ] Trasladar casos Python relevantes al catálogo Rust/DOM de T1–T7; retirar workflow Python y sus tests/herramientas sin caller, incluida CLI antigua, extractor contraseña/2FA, Inno, firma sin caller. No portar esas utilidades como features nuevas.
- [ ] Scripts/CI ejecutan `node --test tests/*.test.cjs` además de fmt/clippy/Cargo test. Build-Rust produce exe+NSIS y copia a `dist/windows/` con LICENSE, MIT y `SHA256SUMS.txt`; hashes calculados sobre archivos copiados y cotejados con originales. CI sube esa misma entrega. Run-Rust conserva aislamiento/documentación de estado. No añadir Python para inventario, screenshots, enlaces ni packaging.
- [ ] Antes de cada borrado/movimiento recursivo resolver ruta absoluta con PowerShell, exigir descendencia estricta del workspace y que no sea `.git`, `config` ni raíz; usar `-LiteralPath` en una sola shell. No ejecutar lista JSON como comandos sin validación. Revalidar callers con `rg` después de actualizar contratos.
- [ ] Retirar fuentes/tests/cachés Python, app/build/venv/extractor y referencias históricas duplicadas; consolidar documentación vigente antes de retirar REFERENCE/imagenes Qt/docs antiguas. Conservar evidencia de esta revisión hasta QA final y registrar paths/bytes realmente retirados.
- [ ] Ejecutar desde árbol limpio `tools/Test-Rust.ps1`, `tools/Build-Rust.ps1 -Installer`; inspeccionar NSIS, exe, icono y licencias. Instalación/desinstalación sólo en runner/VM desechable con datos sintéticos; no reutilizar Test-Installer Inno. Si ese entorno no existe, marcar prueba pendiente, no afirmar validación de instalador.
- [ ] Sólo después copiar/verificar distribución final y QA: eliminar `target/`, `src-tauri/gen/` y restantes generados autorizados; conservar dist. Registrar inventario antes/después y hashes finales. No recompilar después de limpiar caché salvo defecto nuevo.
- [ ] `rg` confirma ausencia de referencias ACTIVAS a Python/PySide/PyInstaller/Inno/rutas retiradas; mencionar legado en evidencia histórica no cuenta como runtime. Revisar links Markdown locales con Node/PowerShell, `git diff --check`, `git status`, sin abrir secretos ni alterar `.git`.

## Matriz QA final independiente

| Área | Fixture/acción | Aceptación y evidencia |
|---|---|---|
| Fullscreen | F11 entrada/salida, Escape, modal abierto, restaurar tamaño | coordinador observó entrada F11, temas oscuro/claro y Escape restaurando 620×500; completar modal y registrar evidencia sobre build final |
| Idiomas | ES/EN, error QR/desktop/manual/guardado, efectos/atajos | toda copia del producto traducida, nombres usuario intactos, captura de cada idioma |
| Sliders y rangos | brillo1/100, blanco por modelo, tono0/359; arrastre rápido y latencia | último valor vence, sin saltos stale, feedback confirmado/pending claro, teclado funciona |
| Color numérico | HEX, picker, RGB límites/fracciones/vacío/gris | estado sincronizado, errores dentro del formulario, ningún IPC inválido |
| Guía inicial | vacío/perfil/migración/oculto, 620×500, EN | acción visible, aplazable, sin red automática ni interrupciones |
| QR/cancelación | start/cerrar/reabrir/regenerar/selección en cola | sesión vieja sin UI ni perfil persistido; identidad estable y token oculto |
| Datos | 256/257, duplicados, rollback, DPAPI, recuperación IP, legacy | rechazo conserva bytes, lectura posterior válida, secretos fuera de logs/export |
| Grupos | mono/color/blanco y orden invertido, desconectado | mismas capacidades, estado mixto/parcial, resultados individuales visibles |
| Escritorio | bandeja, conflicto por slot, edición fallida, target eliminado | restantes atajos funcionan, rollback, destino vigente y menú actualizado |
| Compatibilidad | modelos del catálogo, escenas/import/export, tema/DPR125–200% | tests de protocolo/modelo pasan; native/hardware se registran separados |
| Ventana/accesibilidad | 360/620/900px, tabulación, alto contraste, reduced-motion | sin acciones fuera de alcance; foco modal y aria correctos; requiere observación nativa |
| Distribución | exe/NSIS desde árbol sin legado, hashes/licencias | artefactos presentes en dist/windows, hash concordante; instalación sólo desechable |

QA informa por fila: PASS sintético, PASS nativo, FAIL o PENDIENTE con motivo; DOM no prueba WebView2, protocolo loopback no prueba firmware/cuenta Xiaomi. No cerrar el informe con todos los flujos «verificados» si faltan nativo/hardware/instalación.

## Adjudicaciones y alcance complementario

- **B07 · P2 · tarea obligatoria de escritorio:** relanzar muestra/desminimiza/enfoca instancia existente de la misma carpeta de datos; `--oculto` sale silenciosamente sin activación y carpetas distintas siguen aisladas. Modificar `main.rs`, añadir `src-tauri/src/instance.rs` sólo para encapsular handles Windows y sus tests, y habilitar exclusivamente features Windows necesarias en Cargo. Interfaces internas: `activation_event_name(state_dir: &Path) -> Result<String>` usa ruta canónica del directorio ya creado y representación Windows estable para mismo path; `signal_existing(state_dir: &Path) -> Result<()>` abre/señala evento nombrado `Local\\Luz.Activate.<identificador-estable>` sin payload; propietario crea evento auto-reset y espera en un único hilo, despachando show/unminimize/set_focus al hilo UI mediante AppHandle. Mantener `luz-rust.lock` como exclusión de escritor; evento no sustituye lock. Crear evento durante arranque antes de exponer instancia oculta; si la activación ocurre antes del setup Tauri, evento conserva señal hasta listener. Reintento breve acotado si perdedor encuentra lock antes de publicarse evento; no arrancar worker alternativo ni esperar indefinidamente. Cerrar handles al salir, sin red ni framework nuevo.
  - [ ] RED: mismo state dir y alias canónico producen mismo nombre; dos directorios temporales distintos no; segundo proceso con lock ocupado señala sólo propietario; `--oculto` no señala; señal temprana se entrega después de instalar receptor.
  - [ ] GREEN: implementar evento y dispatcher; no acceder a perfiles para derivar nombre ni poner tokens en él. Reutilizar dependencia/hash disponible o algoritmo de identificación determinista local, no hash aleatorio por proceso.
  - [ ] Verificar Rust y, por coordinador, dos lanzamientos aislados: ocultar primera ventana, relanzar, observar una ventana visible/una instancia escritora; probar estado distinto y relanzamiento `--oculto` silencioso. Registrar evidencia nativa posterior sin atribuir al verificador una ejecución que no hizo; commit de B07.
- **F06:** conservar estado confirmado mientras orden está pendiente. Mantener «Aplicando…» y `aria-busy` en controles mientras corresponda; si falta ese anuncio añadirlo y probar que se limpia tanto al éxito como al error. No añadir preview optimista de encendido ni confundir respuesta pendiente con éxito físico. No bloquea cierre por preferencia visual; diferencia respecto a Python documentada.
- **Optimización de hilos/dependencias:** mecanismo de espera confirmado; impacto y beneficio de poda son indeterminados. Medición T8 obligatoria, cambio condicionado a resultado; registrar explícitamente cuando no aporte mejora. Dibujo, bandeja y lectura relativa sí tienen trabajo redundante determinado y deben corregirse y medirse.

## Puertas de salida

- [x] Incorporar verificación independiente y adjudicar IDs antes de cerrar plan.
- [ ] Cada bug confirmado tiene regresión que falla antes, pasa después y commit revisable; candidatos descartados documentados.
- [ ] Medidas T8 demuestran trabajo eliminado sin cambiar resultado; pruebas obligatorias y build NSIS pasan con evidencia.
- [ ] Árbol final sin segundo producto/pipeline, estado y licencias preservados, distribución fuera de target y limpieza registrada.
- [ ] QA independiente revisa diff completo y matriz, corrige fallos dentro de alcance y comunica pendientes reales sin nuevas aprobaciones rutinarias.
