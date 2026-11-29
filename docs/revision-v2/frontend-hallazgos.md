# Auditoría de frontend y contratos conectados

Fecha: 2026-11-29. Agente `frontend_audit_v2`. Sólo análisis y reproducciones; no se modifica código de producto. Los hallazgos se entregan a un verificador independiente antes del plan y de las correcciones.

## Cobertura y método

Leídos completos `frontend/app.js` (79 líneas, varias muy largas), `index.html`, `style.css`, `command-buffer.js` y `tests/frontend-queue.test.cjs`. Leídos los contratos conectados de `src-tauri/src/commands.rs`, los casos de `service.rs` para selección, control, conexión, escenas y diagnóstico, la cola y el arranque/ventana/bandeja pertinentes. No se pretende sustituir la auditoría completa del núcleo Rust realizada por otro agente.

Se recorrieron: barras de brillo/temperatura/tono, HEX y canales RGB, cola con latencia, selección individual/habitaciones/todas, escenas, importación/exportación, temas, idioma/ARIA/errores, F11/Escape, primera ejecución, conexión manual, QR/cancelación, preferencias y los estilos de ventana estrecha/colores forzados. La batería JavaScript existente comprueba cola y sintaxis, pero no ejecuta estos flujos con un DOM.

Se ejecutó el `app.js` real en Node 24 con `node:vm` y un DOM mínimo en un archivo temporal: `%TEMP%/luz-frontend-audit-v2.cjs`. El harness omite la llamada automática a `init`, deja al auditor invocarla, intercepta IPC y proporciona canvas sin rasterización. Es una reproducción de lógica JavaScript, no una prueba del motor WebView2 ni del diseño nativo. No se utilizó Computer Use por este agente. El coordinador aportó una observación nativa independiente de primera ejecución en 620×500 y guardó `capturas/antes-primer-inicio-620x500.png`. Después el usuario detuvo el control de escritorio con Escape; no se continuó por otro método.

## Hallazgos confirmados para verificación independiente

### F01 — La barra de tono conserva un valor distinto al color mostrado (P2)

**Ubicación:** `frontend/app.js:29` (`renderStatus`), `:47` (color/HEX), `:77` (canales RGB); `index.html:5`, `#hue`.

**Disparador:** recibir rojo `[255,0,0]` después de cargar la interfaz con tono 252, o cambiar el color mediante HEX, el selector o los canales.

**Evidencia ejecutada:** `renderStatus()` produjo `hex=#FF0000, hue=252`. Las rutas sincronizan `color`, `hex` y R/G/B, pero no asignan `hue.value`; la barra sólo cambia cuando el usuario la mueve.

**Impacto:** número/posición y color no describen el mismo estado. El primer movimiento de la barra parte de un tono antiguo y causa un salto de color.

**Criterio de corrección:** una única sincronización RGB↔HSV para todas las rutas; rojo→0°, verde→120°, azul→240°. Definir cómo mantener el tono al recibir un gris sin saturación. Prueba DOM de readback y de edición por cada entrada.

### F02 — Un canal RGB fraccionario genera un HEX inválido y una excepción (P2)

**Ubicación:** `frontend/app.js:23` (`hex`) y `:77` (manejadores R/G/B); `index.html:5`, campos numéricos fuera de un formulario validado.

**Disparador:** introducir `12.5` en R y dejar G=67, B=255. Los atributos `min/max` no impiden introducir valores fraccionarios y el manejador no comprueba `validity` ni integridad.

**Evidencia ejecutada:** `hex([12.5,67,255])` devuelve `#C.843FF`. El manejador sólo aplica `Math.min/Math.max`, conserva la fracción y pasa el resultado al selector y a `previewValues`. Cuando el dibujo está en modo color, `rgb()` rechaza ese HEX; no existe `try/catch` en este manejador. WebView2 puede sanear el `input[type=color]` a negro mientras HEX y números conservan otro valor.

**Impacto:** controles incoherentes, excepción no presentada al usuario y ausencia de envío del valor esperado. No es un error de criptografía ni del tipo `[u8;3]` en Rust: la rotura aparece antes del IPC.

**Criterio de corrección:** validar números finitos enteros 0–255 antes de convertir; decidir rechazo con mensaje o normalización explícita. Probar fracción, vacío, exponente, extremos y edición normal sin excepciones.

### F03 — Los errores QR y otras etiquetas permanecen en español al elegir inglés (P2)

**Ubicación:** `frontend/app.js:55` (`cloudEvent`, rama `error`), `:73` (`desktop-error`), `:64` (estado de atajos), `index.html:5` (nombres de efectos).

**Disparador principal:** idioma `en`, evento QR `{kind:'error',data:'El QR ha caducado. Genera otro QR'}`.

**Evidencia ejecutada:** el texto visible fue literalmente `El QR ha caducado. Genera otro QR`, aunque `errorText` contiene su traducción. `cloudEvent` asigna `data` directamente. `desktop-error` también pasa `String(e.payload)` directamente. Los efectos tienen texto y valor español unidos; los estados `registered`, `unregistered`, `disabled`, `occupied` no se traducen al presentar preferencias. `errorEnglish` traduce sólo una parte del catálogo Rust, por lo que otros fallos siguen mezclando idiomas.

**Impacto:** el flujo de inicio de sesión y su recuperación no son completamente ingleses; los mensajes de configuración y estado tampoco mantienen el idioma seleccionado.

**Criterio de corrección:** centralizar códigos/mensajes traducibles; conservar valores internos de efectos pero traducir sus etiquetas. Probar eventos de nube/escritorio y errores de formularios en ambos idiomas. Los nombres de escenas o bombillas del usuario no deben traducirse automáticamente.

### F04 — La primera ejecución no presenta la guía de conexión y oculta su acción principal bajo el hero en una ventana pequeña (P2)

**Ubicación:** `frontend/app.js:73`, `init`; `style.css:1`, regla móvil `.stage{min-height:500px}`.

**Disparador:** estado vacío, ventana 620×500.

**Evidencia de lógica:** con un snapshot de `profiles.devices=[]`, `init()` termina con `connection-dialog.open=false`; sólo se abre mediante clic explícito en Conectar. No hay otro controlador de primera ejecución. **Evidencia nativa del coordinador:** la pantalla muestra el hero y los controles/conexión quedan debajo del desplazamiento, en `capturas/antes-primer-inicio-620x500.png`.

**Impacto:** no se conserva la guía automática de primera configuración del programa anterior, y una persona que acaba de abrir la aplicación puede no ver cómo empezar. El usuario ha pedido expresamente revisar este flujo.

**Criterio de corrección:** mostrar una guía inicial accesible sin desplazar cuando no hay perfil; permitir aplazarla, no repetirla con perfil existente, no abrirla al iniciar oculto y no interrumpir otra operación. Verificar español/inglés y ventana pequeña. No iniciar red Xiaomi por el mero hecho de abrir la guía.

### F05 — Las capacidades de una habitación/todas dependen del orden de los perfiles (P2)

**Ubicación:** `frontend/app.js:19` (`active`), `:22` (`features`) y `:29` (`renderStatus`).

**Disparador:** seleccionar todas las luces de un grupo mixto `mono1 + color5`.

**Evidencia ejecutada con idénticos miembros:**

```text
primer perfil mono1: rgb=false, fixed=true, min=2700, effects=false
orden invertido:     rgb=true,  fixed=false,min=1700, effects=true
```

`active()` devuelve el primer miembro y `features()` lo toma como capacidad del grupo. Invertir el orden de guardado permite o impide operaciones sobre el mismo conjunto. La lectura/indicador de conexión también refleja sólo ese primer miembro, aunque otros miembros tengan resultados distintos.

**Impacto:** los controles de una selección colectiva cambian sin cambiar sus miembros; una bombilla de blanco fijo puede ocultar controles utilizables por otras, o una RGB puede habilitar acciones que el resto rechazará sin explicarlo previamente.

**Criterio de corrección:** definir una política agregada independiente del orden, acorde con los resultados parciales existentes: intersección de capacidades, o aplicar a miembros compatibles con aviso. Mostrar estado mixto/parcial de forma explícita. Probar el mismo grupo en ambos órdenes.

## Diferencias/candidatos que no deben corregirse sin confirmar el comportamiento deseado

### F06 — No existe previsualización inmediata del encendido (P3 / diferencia de comportamiento confirmada)

`app.js:45` manda Toggle sin cambiar un estado de preview. Con IPC bloqueado, el switch y dibujo permanecen encendidos (`aria-checked=true`) después de pulsar Apagar; sólo cambia el texto global a Aplicando. El dibujo consulta el estado confirmado. La implementación anterior documentaba preview inmediato, pero mantener el estado confirmado puede ser una decisión deliberada. El verificador debe decidir si hace falta un estado pendiente/preview separado; no se debe fingir una confirmación de hardware.

### F07 — Resultados asíncronos pueden afectar a otro formulario abierto después (P2 candidato por trazado)

`app.js:53` (descubrimiento) y `:55` (`cloud_select`) no comparan `connectionEpoch`, a diferencia de la conexión manual de `:52`. Cerrar y volver a abrir Conexión mientras una operación anterior termina permite que esa continuación repueble resultados, muestre un error, cierre el diálogo nuevo o cambie la selección. La cancelación backend limita operaciones, pero no protege una respuesta ya completada/en tránsito. Reproducir con IPC diferido: iniciar, cerrar, reabrir, resolver el resultado viejo. No se ejecutó esa reproducción completa en este agente.

### F08 — Errores de guardar escena/organización se escriben detrás de su modal (P2 candidato de presentación)

`app.js:58` y `:62` llaman `feedback(...)` global al fallar. Ese elemento está fuera del `<dialog>` abierto, detrás del backdrop e inerte para foco/lectura modal. Un fallo de disco puede dejar Guardar sin explicación dentro del formulario. Verificar con rechazo sintético de `save_scenes`/`rename` y mostrar el error en el diálogo correspondiente. No se afirma un fallo físico del disco.

### F09 — Cambio de dispositivo admite controles mientras espera a vaciar la cola (P2 candidato de carrera)

En `app.js:49`, `selectionBusy=true` se asigna después de `await commandQueue.idle()`. Durante la espera, el selector ya muestra la nueva bombilla pero `selected` sigue apuntando a la anterior y los controles siguen habilitados. Un ajuste nuevo se construye con la MAC anterior. Reproducir con red lenta, cambiar selector y mover brillo antes de terminar; decidir bloqueo inmediato o captura explícita del contexto visible. El verificador debe confirmar el orden con un IPC diferido.

## Optimización demostrada: trabajo de dibujo repetido (O01)

**Ubicación:** `app.js:27` (`appearance`), `:29` (`renderStatus`), `:26` (`setMode`), `:30` (`previewValues`), `:68` (`draw`), entradas `:46–48`.

Contadores ejecutados sobre el código real, fixture 800×600 y canvas stub sin rasterización:

| Operación | Llamadas a `draw` | Escrituras de `canvas.width/height` | `fillRect` |
|---|---:|---:|---:|
| `appearance`, estado RGB | 3 | 6 | 12.114 |
| `appearance`, estado HSV | 3 | 6 | 12.114 |
| 100 eventos de brillo síncronos | 100 | 200 | 406.580 |

La cola limita envíos de red pero no el dibujo: cada input recalcula todos los puntos y reinicia el backing buffer aun si las dimensiones no han cambiado. El harness tardó 5.733,81 ms de JavaScript para la ráfaga en esa ejecución; **no es una medición de latencia nativa, GPU ni WebView2 y no debe presentarse como tal**.

**Propuesta de optimización:** solicitar un único repintado por frame mediante `requestAnimationFrame`, separar cálculo de geometría/dither de color/brillo, cambiar dimensiones sólo cuando cambian tamaño o DPR y eliminar las llamadas redundantes de `appearance/renderStatus`. Preservar el último preview y mantener el envío de red separado. La prueba debería exigir una sola solicitud de frame para la ráfaga, cero redimensionados con tamaño idéntico y el mismo estado visual final; medir después la aplicación real cuando el usuario permita control de escritorio. No añadir animación continua.

## Comprobaciones descartadas o pendientes

- **Descartado:** ilustración siempre monocroma en modo RGB. El `draw` actual sí toma `rgb(color.value)` como tinta cuando `mode==='color' && active()`; no hay evidencia de ese bug. El resto del chrome permanece monocromo por diseño.
- Los cinco tests JavaScript existentes no prueban DOM, entrada numérica, idioma, inicio, grupos ni callbacks de formularios; que pasen no descarta F01–F09.
- F11/Escape tienen permisos Tauri declarados y handlers presentes; falta observar la alternancia real, la geometría y la salida desde modal. No se afirma que funcionen ni que fallen basándose sólo en su presencia.
- Layout de 360/620/900 px, DPI 125/150/200 %, textos largos, alto contraste y tabulación requieren verificación visual. Sólo existe la observación nativa inicial comunicada por el coordinador.
- Inicio de sesión Xiaomi real, QR aprobado en móvil, bombilla física, escenas aplicadas y compatibilidad real de firmwares quedan fuera de estas reproducciones sintéticas. Se analizó su contrato de UI, no se inició sesión ni se envió ninguna orden a hardware.
- No se hizo `cargo` ni se cambiaron fuentes, dependencias o archivos privados.
