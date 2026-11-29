# QA independiente del seguimiento: barras, color y ventana

Fecha: 2026-11-29. Revisión independiente de los implementadores. No se modificó producto, no se ejecutó Computer Use, no se consultaron credenciales privadas ni se enviaron solicitudes de red. El coordinador realiza las pruebas nativas y físicas por separado.

## Cambios revisados

Se contrastaron los cambios de buffer, su cola y los callers de `schedule`, `flushSlider`, `control`, `renderStatus` y `previewValues`; la fila de color confirmado y su tratamiento RGB/HSV/blanco/grupos; el asa de redimensionado, su permiso Tauri y los caminos de error/teclado. También se inspeccionó el helper Rust manual de hardware y su aislamiento TEMP/DPAPI.

El buffer conserva el último valor por tipo y ya no reinicia el plazo con cada movimiento. La guarda adicional impide que una respuesta anterior restablezca controles cuando existe una entrada aún sin enviar. La lectura confirmada continúa actualizándose por separado.

El asa inicia `startResizeDragging("SouthEast")` sólo con el botón primario. El permiso correspondiente está incluido; no se ampliaron permisos generales ni se eliminó el marco nativo. El teclado obtiene una instrucción sobre el menú de tamaño de Windows, y el rechazo nativo se informa en el idioma seleccionado. La prueba DOM no demuestra que el arrastre funcione en Windows: esa comprobación pertenece al coordinador.

## Ejecuciones propias

- Node24, `--test tests/frontend-queue.test.cjs tests/frontend-dom.test.cjs`: **43 pruebas pasan, 0 fallan**. Incluye las dos pruebas nuevas del asa, dos regresiones de barras y la fila de lectura confirmada.
- Después de recibir exclusividad de Cargo, `tools/Test-Rust.ps1 -NodeExecutable <Node incluido>` terminó con **exit0**: fmt, clippy de todos los targets con advertencias como errores, **40 pruebas Rust y43 Node pasan**. Esta ejecución es propia de QA, posterior al ajuste de transiciones y al helper de restauración; no ejecuta el modo manual de hardware.
- Reproducción independiente adicional sobre el helper que carga las fuentes reales: una orden pendiente conserva RGB rojo mientras el usuario selecciona azul todavía en el buffer. Al llegar la respuesta antigua, el input permanece azul y la lectura confirmada sigue roja; al completar el siguiente envío, la lectura confirmada pasa a azul. **PASS**.
- Inspección de privacidad: el helper exige flag manual, compara la huella en memoria antes de hacer red y escribe únicamente en un directorio TEMP nuevo. No incorpora tokens en sus fuentes ni los imprime. Una respuesta de estado exitosa es necesaria para imprimir `authenticated:true`.

## Estado y límites

Sin nuevos defectos confirmados en las correcciones revisadas. El cambio Rust para confirmar transiciones de temperatura se contrastó por inspección de sus callers, de la fixture y por la ejecución independiente anterior: vuelve a consultar estado tras un valor intermedio, sin reenviar mutaciones, conserva rechazos y respeta el presupuesto del dispositivo. Las regresiones incluyen blanco absoluto/relativo con una sola escritura, rechazo y presupuesto120ms. La ventana650ms limita iniciar nuevas consultas; no se presenta como duración máxima absoluta de una consulta de red que ya esté en curso.

No se certifican hardware, firmware, red local, instalación ni resize nativo con Node. Según el coordinador, la credencial de la imagen coincidió con la guardada cifrada; dos consultas iniciales no respondieron porque la bombilla estaba apagada. Después de que el usuario la encendiera, el coordinador obtuvo autenticación y estado físico: color5, encendida, brillo42%, blanco2691K y sin efecto/temporizador. Las pruebas de barras/color nativas y la restauración posterior siguen a cargo del coordinador; no se atribuye esa ejecución a este agente.

El stack actual de producto y pruebas no depende de Python. Los residuos del stack anterior sujetos al rechazo automático de limpieza permanecen separados de la aplicación distribuida; no se afirma que toda la carpeta esté libre de esos archivos.

## Consulta posterior: cambios durante una lectura

El coordinador observó valores distintos durante pruebas nativas y pidió comprobar si `Status` enviaba mutaciones. La inspección siguió frontend→servicio→controlador→miIO: `Action::Status` devuelve la lectura inicial antes de cualquier escritura; `verify` sólo identifica y el readback utiliza `get_prop`. El asa de ventana sólo inicia el redimensionado y no aplica escenas.

Una reproducción DOM propia confirmó que `control(status)` sin entradas previas sólo emite `status`. Si ya había un valor70 en el buffer de brillo, adelanta ese envío antes de `status`, por la barrera `flushSlider`; no genera valores mínimos nuevos. El helper Rust de lectura directa no pasa por esa barrera frontend.

El usuario confirmó al coordinador que estaba probando controles simultáneamente. Esa observación no permite atribuir un cambio espontáneo al programa y se descartó como reproducción de defecto; no se añadió otra corrección ni se prolongó la hipótesis. El coordinador registró por separado brillo61 leído físicamente tras arrastrar y temperatura4550 confirmada en UI; la prueba de color, asa y restauración final se documentará en su informe nativo.

## Cierre de distribución y evidencia nativa atribuida

Se cotejaron de forma independiente las cuatro entradas de `dist/windows/SHA256SUMS.txt` con los archivos actuales y los tamaños/hashes de `entrega-verificada.json`: **todos coinciden**. EXE14.225.408 bytes, SHA256 `c2d0d1b138e26b1ab2f73966fe94d1f3c3a352dcf9cbeca10130d5b2396c7355`; NSIS3.498.462 bytes, SHA256 `ba4a2f8111f8b2624a0c534add66ce9669ada3449fd4a92110b1a349033e0f71`. GPL y aviso MIT coinciden igualmente con sus sumas.

La evidencia física final procede del coordinador: brillo42→61 confirmado por una lectura miIO independiente de la UI; HEX#4080C0 confirmado como RGB[64,128,192]; fila de luz confirmada coherente. Se inspeccionó la captura `capturas/seguimiento-color-hardware-confirmado.png` como evidencia de presentación, no como sustituto de la lectura física. El coordinador restauró encendida/42%/blanco2691K con `restored=true` y sin errores. Los cambios posteriores del usuario, después de recuperar el ordenador, no se sobrescribieron.

El usuario probó el asa en la ventana final y confirmó «Sí, ahora cambia de tamaño». Se atribuye ese resultado manual al usuario; el arrastre automatizado ambiguo no se convierte en un PASS propio de este agente.

**Veredicto:** correcciones verificadas en su alcance:40 Rust y43 Node ejecutados por esta QA, formato/clippy correctos, distribución y metadatos coherentes. La evidencia nativa/física tiene la atribución anterior. No se ejecutó el instalador, no se certifican otros modelos físicos ni el escalado/lector de pantalla, y la limpieza de residuos antiguos sigue parcialmente bloqueada. Sin nuevos defectos confirmados pendientes en los cambios revisados.
