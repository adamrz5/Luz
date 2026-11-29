# Auditoría de código Rust y estructura conectada

Fecha: 2026-11-29. Rol: descubrimiento de fallos, anterior a la verificación independiente y al plan. No se modificó código de producto. No se utilizaron perfiles reales, cuenta Xiaomi ni bombillas físicas.

## Cobertura de esta revisión

Leídos completos: los seis archivos de `crates/luz-core/src/` (`lib.rs`, `model.rs`, `storage.rs`, `miio.rs`, `controller.rs`, `cloud.rs`), los cinco archivos de `src-tauri/src/` (`main.rs`, `service.rs`, `queue.rs`, `commands.rs`, `desktop.rs`), los tres tests Rust externos (`domain.rs`, `security.rs`, `loopback.rs`) y los tests internos de controlador/cola. Se leyeron también `Cargo.toml` raíz y de ambos paquetes, `build.rs`, configuración Tauri y capabilities, workflow Rust, scripts Run/Build/Test-Rust, `frontend/command-buffer.js`, el test JavaScript y el JavaScript de aplicación que conecta IPC con controles. La interfaz y CSS tienen otro auditor dedicado; este informe no sustituye su inspección visual.

Se contrastaron fragmentos concretos de `src/Escritorio.py` y sus pruebas de atajos para entender el contrato anterior. No se presenta esta ronda como una nueva lectura completa de las 25 suites Python ni una auditoría interna de todas las bibliotecas de `Cargo.lock`. Los informes anteriores se usaron como mapa, no como evidencia de ausencia de fallos.

## Hallazgos confirmados con reproducción ejecutada

### B01 · P1 · Fusionar incrementos a través de un valor absoluto altera el resultado

Ubicación: `src-tauri/src/queue.rs:25`, especialmente la búsqueda hacia atrás y la fusión de pasos en las líneas 47–62.

Disparador: hay un trabajo de red en curso y se admiten, para la misma bombilla, `relative_brightness(+10)`, `brightness(50)`, `relative_brightness(+10)`.

Resultado reproducido llamando a `push_request` del módulo real:

```text
pending_after_relative_absolute_relative=[{"kind":"brightness","value":50},{"kind":"relative_brightness_steps","value":[10,10]}]
```

El resultado ordenado pretendido termina en 60: el primer incremento es reemplazado después por 50 y el último suma 10. La cola transformada termina en 70. El valor absoluto es un límite semántico para incrementos del mismo control aunque ambas operaciones sean consideradas «visuales». Afecta al uso combinado del slider y los atajos. El test existente sólo coloca toggles como barrera, por lo que no cubre este caso.

Plan sugerido para el verificador: añadir una prueba de secuencia mixta absoluta/relativa y exigir el mismo estado final que una ejecución secuencial. Tratar acciones que modifican la misma magnitud o el modo como barreras apropiadas; no limitarse a comparar el nombre del tipo. La temperatura relativa también depende del modo blanco/color, pero no se ejecutó una reproducción de esa variante: debe investigarse sin asumir automáticamente que comparte el mismo resultado.

### B02 · P1 · Eliminar la bombilla activa deja los atajos dirigidos a una MAC eliminada

Ubicación: `src-tauri/src/service.rs:218` (`remove`) y `Service::enqueue` al resolver el destino implícito.

Reproducción con dos perfiles sintéticos y el servicio real, sin red:

1. Guardar A y B, con A activa; establecer el destino del servicio en A.
2. Ejecutar `service.action({op:"remove",mac:A})`.
3. Admitir una orden `control/toggle` sin destino, como hacen bandeja y atajos.

Salida observada:

```text
active_after_remove=000000000002 shortcut_target="000000000001"
```

La interfaz recarga y muestra B, pero el destino del servicio sigue en A. Los controles explícitos de la interfaz pueden funcionar mientras bandeja/atajos fallan con «Conecta o selecciona una bombilla». Hace falta reconciliar destino y estado almacenado al eliminar; también debe cubrirse renombrar/vaciar una habitación seleccionada, porque `target="room:anterior"` puede dejar de existir.

### B04 · P1 · Guardar el perfil 257 tiene éxito y deja un archivo que el propio lector rechaza

Ubicación: `crates/luz-core/src/storage.rs:84` frente a `write_profiles:148` y `save_device:164`.

Reproducción con 256 perfiles sintéticos y un token sintético cifrado con DPAPI del proceso de prueba. `save_device` del perfil adicional devuelve éxito; la lectura inmediata falla:

```text
save_257=Ok(()) read_after=Err("Perfil activo inválido")
```

El límite de 256 dispositivos existe sólo en lectura. El programa puede generar su propio estado inválido; después `Service::action` lee perfiles al inicio de todas sus operaciones y bloquea su uso. La validación global de cantidad, MAC únicas y perfil activo debe hacerse antes de reemplazar el archivo, conservando los bytes anteriores ante rechazo. El caso límite se alcanza con muchos dispositivos, pero también demuestra un problema general del contrato de escritura.

## Hallazgos confirmados por flujo de código, pendientes de reproducción independiente

### B03 · P1 · Seleccionar una bombilla puede deshacer la recuperación de IP que acaba de realizar

Ubicación: `src-tauri/src/service.rs:157–175`; recuperación en `crates/luz-core/src/controller.rs:119–125` y `Store::update_address`.

`Service::action` carga todos los perfiles antes del `match`. Al seleccionar, `Controller::execute` puede recuperar otra dirección y persistirla mediante `update_address`. A continuación, el servicio cambia `active` en la copia de perfiles cargada antes de esa recuperación y vuelve a escribirla completa, restaurando la IP antigua. La operación aparenta funcionar y el siguiente acceso vuelve a recuperar la dirección.

La secuencia está determinada por las llamadas observadas, pero no se simuló en esta ronda la recuperación de IP por descubrimiento, para no emitir broadcasts sobre la LAN. El verificador debe introducir un transporte/descubridor de loopback controlado o un punto de prueba que reproduzca la actualización dentro de `execute`, y comprobar que el guardado de `active` conserva la dirección recuperada. Evitar actualizar el archivo completo desde una instantánea obsoleta.

### B05 · P2 · Un atajo ocupado impide registrar todos los posteriores durante el arranque

Ubicación: `src-tauri/src/desktop.rs:74–151` y llamada de arranque en `main.rs:182`.

`register_shortcuts` retorna en el primer conflicto AltGr o error de registro. Si el atajo 0 está ocupado, los siete siguientes ni siquiera se intentan; si falla el 4, no se intentan 5–7. Al arrancar no hay una segunda pasada. La implementación anterior distinguía arranque (admitir un subconjunto e informar por tecla) y cambio de preferencias (rollback de toda la modificación).

No se ocuparon atajos reales del usuario. El verificador debe usar un registrador sustituible: hacer fallar un slot y comprobar que se intentan los demás durante el inicio y que un cambio posterior conserva su atomicidad. Comprobar también el estado mostrado por slot, no sólo el mensaje global emitido antes de que el frontend haya instalado sus listeners.

## Candidatos que NO deben tratarse aún como fallos reproducidos

### B06 · P1 candidato · La selección QR utiliza un índice de una lista mutable sin identificar la sesión

Ubicación: `service.rs:130`, `commands.rs:44–87`, botón de selección en `frontend/app.js`.

`cloud_select` admite únicamente `index`; la lista se consulta cuando el trabajador ejecuta el trabajo. `start_cloud` puede sustituir el contenido mientras el trabajador está ocupado y no rechaza regenerar durante selección. Una selección del índice 0 de la sesión A podría ser aplicada al índice 0 de una sesión B si el trabajo permaneció en cola. El control de generación protege la publicación de resultados de sesiones antiguas, pero no vincula la selección admitida con el dispositivo concreto.

Reproducción propuesta: bloquear el trabajador, admitir selección de A, sustituir la lista por B y liberar el trabajo, con conector local inyectado que registre qué dispositivo verifica. Si se confirma, enviar identificador estable de dispositivo y generación o capturar el dispositivo bajo el bloqueo de admisión, rechazando selecciones de sesiones caducadas. No se inició una sesión Xiaomi para esta auditoría.

### B07 · P2 candidato · Relanzar una instancia en bandeja no muestra la ventana existente

Ubicación: `src-tauri/src/main.rs:38`.

Ante conflicto de bloqueo, el proceso sale sin notificar ni activar la instancia existente. La consecuencia prevista es que volver a abrir Luz desde su acceso directo no hace nada si la instancia anterior está oculta en la bandeja. Confirmar con dos lanzamientos aislados, sin atajos ni perfiles. Si se adopta el comportamiento habitual de reabrir, utilizar un mecanismo de activación de instancia existente conservando el bloqueo del directorio de datos.

## Optimizaciones concretas para validar, sin modificar comportamiento

### O01 · Evitar una lectura miIO redundante en cada incremento relativo

`controller.rs:140` lee el estado; las ramas relativas (`172–198`) resuelven el objetivo y llaman recursivamente a `apply`, que vuelve a leerlo antes de enviar una acción absoluta. El flujo relativo utiliza tres lecturas de estado (primera, recursiva y confirmación), frente a dos para una acción absoluta normal. Además, el objetivo se calcula desde una lectura y puede enviarse después de otra distinta sin recalcularlo.

Medición propuesta: contar `get_prop` en el simulador y añadir 100–300 ms por respuesta. Resolver la acción absoluta una vez desde el estado inicial, ejecutar sin recursión y conservar la lectura final de confirmación. El ahorro esperado es una ida/vuelta por incremento o lote de pasos; debe medirse y no prometerse una mejora de CPU o de arranque sin datos.

### O02 · No recrear todo el menú de bandeja tras cada respuesta IPC

`commands.rs:27` llama a `update_tray` para cualquier resultado `Ok`, incluidos snapshots, descubrimiento y controles. Esta función relee preferencias y escenas del disco y crea un menú completo aunque sólo haya cambiado el brillo o ni siquiera exista un cambio. La creación se repite también por cada listener de peticiones fusionadas.

Medir número de reconstrucciones en una ráfaga de controles y limitar la actualización a cambios efectivos en escenas/idioma/estructura que afecten al menú. La verificación debe comprobar que renombrar escenas o cambiar idioma sí actualiza la bandeja. No introducir un sistema de caché general innecesario.

### O03 · Reducir hilos que sólo esperan respuestas de atajos

`desktop.rs:59` crea un hilo nuevo por activación para esperar en `receiver.recv`; la repetición puede activar aproximadamente nueve órdenes por segundo mientras una operación de grupo tarda hasta doce segundos. La cola fusiona el trabajo de red pero conserva todos los listeners y sus hilos de espera. Medir el número máximo de hilos y memoria comprometida durante un grupo lento con una tecla mantenida. Reutilizar un ejecutor o notificación asíncrona si la medición confirma una mejora; conservar el estado de cada activación y la semántica de pasos.

## Evidencia de ejecución y limpieza de la prueba

Se creó temporalmente `src-tauri/examples/audit_v2_probe.rs` que incluía los módulos reales `queue.rs` y `service.rs`; no una copia de sus algoritmos. Se ejecutó:

```text
cargo run --locked -p luz-desktop --example audit_v2_probe
```

La compilación terminó; el ejemplo no heredaba el manifiesto Common Controls de la aplicación y su primer lanzamiento devolvió `STATUS_ENTRYPOINT_NOT_FOUND`. Se incrustó en el ejecutable generado un manifiesto Common Controls 6 mediante `mt.exe` del SDK y se ejecutó directamente. Así se obtuvieron las tres salidas reproducidas B01/B02/B04. Este problema del ejemplo temporal no se presenta como un fallo de la aplicación.

La prueba usó un directorio temporal propio, lo eliminó al terminar y no leyó `config/`. El archivo fuente temporal se retiró después. Los ejecutables de prueba restantes son salidas regenerables bajo `target/`. Se liberó la exclusividad Cargo al coordinador. No se corrió aquí una nueva batería completa; el verificador deberá ejecutar las regresiones nuevas y la batería después de implementar correcciones.
