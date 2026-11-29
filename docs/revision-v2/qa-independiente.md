# QA independiente final v2

Fecha: 2026-11-29. Agente distinto de auditores, verificador, planificador e implementadores. Revisión durante implementación y nueva ejecución al recibir árbol estable. No se utiliza Computer Use ni se leen perfiles privados; la evidencia nativa corresponde al coordinador en `qa-nativa.md`.

## Hallazgos adicionales reproducidos

### QA01 · P2 · Contenido QR cancelado sigue visible al volver a la pestaña

Sobre `app.js` real mediante el helper DOM del repositorio: emitir dispositivos en epoch 0, pulsar Manual y después QR. El epoch avanza a 2 pero `cloud-devices.children.length` sigue siendo 1. El botón antiguo queda visible y su guarda de generación impide actuar. La imagen QR también requiere limpieza al invalidar sesión. Se comunicó al implementador frontend y coordinador. Corrección mínima: retirar imagen, dispositivos y feedback obsoletos al invalidar el modo; probar el recorrido de ida y vuelta.

### QA02 · P2 · Un guardado antiguo cierra otra edición de escena

Reproducción DOM real con IPC diferido: `openScene(0)`, enviar guardar, cerrar diálogo, `openScene(1)`, editar su nombre y resolver el primer guardado. Resultado observado: `scene-dialog.open === false`, `editingScene === 1`. El primer handler cierra el diálogo nuevo y oculta el borrador del usuario. Se comunicó al implementador frontend y coordinador. Corrección mínima: identificar la generación de cada diálogo antes de esperar y condicionar cierre/mensajes; revisar guardar y vaciar escena y los formularios análogos. No requiere cancelar una escritura ya admitida.

Ampliación posterior al primer arreglo: guardar A con nombre `A saved`, cerrar/abrir B y guardar `B saved` antes de recibir la respuesta de A produce solicitudes `['A saved','B','C']` y `['A','B saved','C']`. La segunda escritura revierte el cambio exitoso de A. Reproducción con dos IPC diferidos: el estado final vuelve a A sin editar. La guarda de generación corrige el cierre, pero las mutaciones de escenas también deben bloquearse o serializarse antes de tomar su instantánea; incluir vaciar e importar.

### QA03 · P2 · Un atajo ocupado bloquea cambios ajenos a los atajos

El flujo `persist_preferences` llama siempre a registro transaccional, aunque `old.shortcuts` y `preferences.shortcuts` sean iguales. Tras un arranque parcialmente válido con un slot ocupado o reservado para AltGr, guardar solamente tema o idioma vuelve a intentar ese slot y devuelve error: el usuario no puede guardar el cambio ajeno al conflicto. El test nativo con `LUZ_DISABLE_DESKTOP=1` evita registros y no detecta esta condición. Se comunicó al implementador backend y coordinador; pendiente de su contraste y regresión con registrador falso. Corrección mínima propuesta: sólo modificar registros si cambia el conjunto de atajos, preservando estados del arranque al guardar otros ajustes.

### QA04 · P2 · Escenas color evitan la intersección de capacidades

`renderScenes` habilita aplicar una escena RGB en un grupo mono+RGB mientras el resto de controles RGB están deshabilitados. El controlador aplica al miembro RGB y rechaza el mono, contradiciendo la política acordada de intersección. El coordinador adjudicó el caso como defecto F05 adicional. Se pidió bloquear sólo las escenas color incompatibles, con explicación ES/EN, y mantener escenas blancas compatibles y resultados parciales por desconexión. Pendiente de regresión y reejecución.

### QA05 · P2 · Lectura incompleta podía confirmar brillo inexistente

Se detectó por flujo que `Device::status` aceptaba `get_prop: ['on']`, asignando brillo 1 por defecto. Por tanto `Brightness(1)` podía dar confirmación sin recibir ningún brillo. El coordinador encargó la reproducción al implementador backend y comunicó un RED observado; se revisó su cambio que rechaza brillo ausente, malformado o fuera de 1–100. Pendiente de reejecución Cargo independiente.

### QA06 · P3 · Texto alternativo QR permanece español

Reproducción DOM: seleccionar idioma inglés, ejecutar `translate()` y leer `qr-image.getAttribute('alt')`: devuelve `QR para autorizar el acceso a Xiaomi`. El traductor actualiza texto y `aria-label`, pero no `alt`. Se comunicó al coordinador para resolver junto a la última revisión nativa; no afecta al protocolo de conexión.

Corregido después mediante traducción del atributo `alt` y regresión RED/GREEN del implementador; el coordinador recompiló. La entrega posterior identifica el ejecutable con `1709704941dd43662ddb68812bc80e2e5e5d9a9e2268022e46f6c8697f7cb5da` e instalador con `4fb0da2995b7f634159ad7df3642407cae115a271c82bef08690e7c61980b1b5`. La QA nativa continúa sobre esta versión.

### QA07 · P2 · Grupo mixto conserva números del destino anterior

El coordinador observó un grupo Lab RGB+mono con ambas encendidas, brillo 50/1 y color RGB rojo. La fuente usa `status()` como igualdad del objeto completo: cualquier diferencia elimina todas las lecturas colectivas. `renderStatus` etiqueta entonces el encendido «Mixto» sin comprobar que ambos están encendidos y conserva valores numéricos anteriores.

Reproducción DOM independiente con exactamente los mismos perfiles y estados:

| Selección inmediatamente anterior | Encendido del grupo | Brillo mostrado | Vista previa |
|---|---|---|---|
| RGB | Mixto | 50 % | #FF0000 / 50 % |
| Mono | Mixto | 1 % | 2700 K / 1 % |

El resultado depende del historial de selección. Además `draw()` usa `status()?.is_on ?? true`, por lo que dos bombillas apagadas con brillo diferente se dibujan como encendidas. Se comunicó al coordinador. Corrección mínima: resumir por campo (encendido común, brillo común, color/modo común); diferencias o lecturas faltantes muestran Mixto/Parcial o «—» en el valor confirmado. El slider puede mantener una posición editable si no se presenta como lectura común.

**Reejecución tras corrección:** Node **36/36** y reproducción propia con los dos historiales RGB/mono y ambas encendidas/apagadas: muestran Encendida/Apagada correctamente, brillo «—» y preview Mixto. Las nuevas pruebas verifican dibujo atenuado cuando ambas están apagadas, valores comunes/mixtos/parciales y semántica accesible: checkbox `aria-checked=mixed` sólo indeterminado, switch true/false con estado común. [W3C explica la distinción binaria del switch](https://www.w3.org/WAI/ARIA/apg/patterns/switch/).

Se encontró una variante final del mismo problema: dos color5 iguales salvo `color_flowing=false/true` producen `status().color_flowing === undefined`, pero el selector muestra «Sin efecto» (`value=''`). Reportada al coordinador e implementador para adjudicación antes del build final: placeholder Mixto/Parcial cuando la lectura de ese campo no sea común.

**Cierre automatizado QA07:** corrección adicional comprobada de forma independiente: **37/37 Node, 0 fallos**. Selector de efecto indeterminado muestra opción Mixto/Parcial deshabilitada como lectura, temporizador desconocido queda vacío con placeholder localizado y Aplicar vacío no emite ninguna orden. Al igualar miembros vuelven los valores comunes. Reproducción propia ES→EN→estado común pasa. No se repitió Cargo después, porque sólo cambiaron frontend/tests y el coordinador estaba recompilando la distribución.

## Pruebas ejecutadas durante implementación

- Primera pasada Node: 24 de 25 pasan. El fallo F01 era un test nuevo transitorio escrito por el implementador: esperaba readback mientras sus propias ediciones seguían pendientes. El agente corrigió la secuencia aguardando `commandQueue.idle()`; se repetirá de forma independiente al estabilizar. No se atribuye este fallo transitorio al producto final.
- QA01 y QA02 ejecutados como scripts Node temporales sobre `tests/helpers/frontend-dom.cjs`, que carga las fuentes reales en VM. No prueban renderizado WebView2.

## Reejecución independiente sobre frontend estable

`Node 24 --test tests/frontend-queue.test.cjs tests/frontend-dom.test.cjs`: **33 pruebas pasan, 0 fallan**. Esta ejecución es posterior a los arreglos QA01/QA02/QA04, al bloqueo de mutaciones de escenas y a la corrección del test F06 para comprobar `aria-checked` real (antes comprobaba un atributo inexistente).

Se volvieron a ejecutar también las reproducciones propias QA01 y QA02: al volver Manual→QR no quedan dispositivos viejos; guardar otra escena durante una escritura pendiente no emite una segunda escritura; al terminar A, B sigue abierta con su borrador y A queda conservada. Los tests nuevos cubren además blanco permitido/color bloqueado en ambos órdenes de grupo y ES/EN.

Se contrastaron los cambios de backend QA03 y QA05: registro sólo al cambiar atajos y rollback probado con registrador falso; lectura de brillo rechaza ausencia/malformación/rango inválido.

## Verificación independiente de backend y distribución

Tras liberación exclusiva de Cargo, `tools/Test-Rust.ps1 -NodeExecutable <Node 24 incluido>` terminó con **exit 0**: formato, clippy de todos los targets con advertencias como errores, **38 pruebas Rust** (2 internas core, 2 dominio, 1 loopback, 2 relativas/readback, 15 seguridad y 16 escritorio/cola) y **33 Node**. Incluye los tests específicos QA03/QA05. No se ejecutó simultáneamente el helper UDP nativo.

Las cuatro entradas de `dist/windows/SHA256SUMS.txt` coinciden con sus archivos: ejecutable 14.222.336 bytes, NSIS 3.496.876 bytes, GPL 35.147 bytes y MIT 1.093 bytes. SHA256 ejecutable `5895c0dd14064d5c8e1524cb2cf086f16463cfb660a0d23ec8b6104d5ac19be4`; instalador `bdd018bb9ba0eb6fc0da9aa4c4782888c277253557cd22d0c6a5e90911f16315`. Recursos GPL/MIT existen en rutas actuales y sólo queda `rust.yml` como workflow. Estos hashes deben actualizarse si la revisión nativa obliga a recompilar.

QA01–QA07 quedan corregidos y comprobados en su alcance automatizado: **38 Rust** en la ejecución completa anterior y **37 Node** sobre el frontend final. La distribución final y repetición nativa del grupo corresponden al coordinador. La documentación exige PowerShell 7; los scripts incorporan la carpeta Cargo al PATH si usan el fallback local.

## Cierre final

Se contrastaron de nuevo las **cuatro** entradas de `dist/windows/SHA256SUMS.txt` tras el último rebuild: todas coinciden. Entrega final:

| Archivo | Bytes | SHA256 |
|---|---:|---|
| luz-desktop.exe | 14.222.336 | `7056ef79856b471fced5163e97f6b018cf3ab9a4418caa94894c6f136c348655` |
| Luz_0.1.0_x64-setup.exe | 3.497.026 | `e40f0b83636d1222d6156d88ad732f31d0d6c3d7ac656e6f45b7016bf8179524` |
| LICENSE | 35.147 | `8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903` |
| xiaomi-tokens-MIT.txt | 1.093 | `116aec22a4f0701b291005676daaba39aecd05530cce3f0d435782fff65b3bf2` |

El coordinador repitió el caso nativo QA07 con este ejecutable: grupo mono1/RGB50, ambas encendidas, muestra Encendida, brillo/temperatura «—» y preview Mixto. Tras apagar el grupo muestra Apagada y dibujo atenuado. Este agente inspeccionó las capturas `final-grupo-mixto-corregido.png` y `final-grupo-apagado.png`, que concuerdan con esos rótulos. El coordinador también comprobó cierre normal con bandeja desactivada: ninguna ventana ni proceso restante. La guía 360 se repitió con una sola aplicación de prueba para evitar una captura incongruente de otra WebView.

**Veredicto:** correcciones QA01–QA07 verificadas en el alcance descrito; 38 tests Rust, 37 Node, recursos y entrega final contrastados. No quedan defectos confirmados pendientes de esta revisión. Esto no declara cero bugs posibles ni extiende los resultados a hardware/cuentas/sistemas no probados.

## Límites pendientes

La matriz del coordinador registra PASS nativo de guía, temas/fullscreen/Escape, idioma, error local de escena, brillo1/100, RGB/HEX/tono, grupos y reapertura de instancia. No son interacciones nativas realizadas por este agente; consultar `qa-nativa.md` y sus capturas. La limpieza de 71 textos está registrada; las carpetas binarias/cachés siguen pendientes por rechazo automático de borrado, por lo que no se afirma árbol íntegramente limpio. Hardware físico, autorización móvil Xiaomi, DPI real del sistema e instalación/desinstalación en Windows limpio no se consideran probados por simulaciones.
