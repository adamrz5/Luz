# Optimización: medidas y límites

Entorno: Windows x64, Rust1.100.1MSVC, Node24.22.3. No se midió hardware, GPU, WebView2 ni una cuenta real. Las cifras de canvas son JavaScript en VM con canvas falso; las de UDP son loopback sintético. No representan promesas de latencia física.

| Fixture/contador | Antes | Después | Evidencia |
|---|---:|---:|---|
| Orden relativa, get_prop por incremento, mismo test loopback |3|2|`loopback_authentication_confirmation_and_cancellation`: RED3frentea2 y GREEN2; conserva retry absoluto confirmado|
|100 controles/snapshots, reconstrucciones menú|100|0|Antes `call` actualizaba todo éxito; ahora `tray_needs_refresh` y test100operaciones. Guardar/importar escenas actualiza1; preferencias sólo si cambia idioma|
|100 inputs brillo síncronos800×600, dibujos|100|1|Mismo helper DOM/código real y copia app.js previa guardada anteseditar|
|Misma ráfaga, escrituras width/height|200|0|Tamaño inicial800×600estable; después sólo resize si cambia dimensión/DPR|
|Misma ráfaga, fillRect|406580|4618|Último brillo100% preservado|
|Misma ráfaga, tiempoJSVMmock|5873.2067ms|75.9235ms|Una ejecución emparejada; no mediciónGPUni mediaestadística|
|100 activaciones con respuestas bloqueadas, hilos adicionales esperando recv|100|0|Fixture controlada reproduce patrónanterior100spawn+recv; cola realdespués distribuye100resultados desdeconsumidorexistente|
|Consumidoresresultado después|—|1trabajadorexistente|`Reply::Desktop` emite desde worker;100pasos y100listeners se conservan; éxito/error íntegros|

En la fixture UDP adicional con100ms porget_prop, la operación relativa tardó203.505ms con2lecturas. Este tiempo sólo se midió después; no se atribuye un ahorro de milisegundos anterior no medido. El recuento3→2 proviene del mismo test anterior/posterior. Saturación95,+10,-10=>90 y RGB→blanco4250K se confirman por lecturas reales del servidorloopback.

El test de ráfaga reproduce la aplicación real en `node:vm`, sin copiar algoritmos. El baseline usa `%TEMP%/luz-app-before-v2.js`, copia tomada antes del cambio; el después usa frontend/app.js final. Almacena el mismo color inicial/100brillos/tamaño. El tiempo es del harness y no de una ventana nativa.

No se cachea geometría adicional: un frame por ráfaga elimina el trabajo redundante demostrado. `setTransform(DPR,0,0,DPR,0,0)` evita acumulación al dejar de resetear el buffer. Las regresiones cubren DPR1/1.25/2 y repintado sin resize; el frontend no tiene animación continua.

Los hilos de repetición de teclas se limitan a uno por slot mediante atómico; las respuestas de activaciones no crean hilos. La fixture de100waiters usa contadores y barrera para medir el patrón anterior; no afirma haber registrado100atajos reales ni es un muestreo del número total de hilos de WebView2.

## Dependencias

`rg` confirmó ausencia de derivacionesZeroize, reqwest.json, serde directo en escritorio y uso directo de Windows Memory/Registry. Se retiraron esos flags/dependencia directos; Cargo.lock se actualizó offline y las comprobaciones finales usan `--locked`. El árbol features de luz-core pasó1081→1039líneas; es una representación, no tamaño de ejecutable. `Win32_System_Memory` sigue apareciendo transitivamente y no se afirma eliminarlo. Los trees antes/después se guardaron temporalmente como luz-cargo-tree-before-v2.txt y luz-cargo-tree-after-v2.txt.

Se conserva todo módulo Windows realmente usado y se añade al escritorio sólo Foundation/Threading/Security para eventoslocales. No se promete menor exe por esta poda; Tauri conserva dependencias transitivas. La limpieza de disco la registra el coordinador en limpieza-ejecutada.json, separada del rendimiento de la aplicación.

## Verificación

`tools/Test-Rust.ps1` pasó fmt, clippy-Dwarnings,38testsRust y33Node trasfixesQA. Las pruebas incluyen las operaciones de cola y100replies con éxito/error, sin cuentas/perfiles reales ni LAN. Los artefactos/build y QA nativa finales se documentan en ejecucion.md y los informes del coordinador.
