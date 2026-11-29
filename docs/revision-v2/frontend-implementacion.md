# Ejecución frontend v2

Fecha: 2026-11-29. Propietario frontend separado; sin Cargo, red, cuenta Xiaomi, hardware ni Computer Use. T5/T6 y el primer ajuste RAF ya estaban implementados por el lead al recibir estos archivos. Se conservan tipografía, tokens, paleta y dibujo Bayer existentes.

## Cambios y evidencia

- T7: guía automática después de cargar/migrar el snapshot sólo sin perfiles, sin inicio oculto y sin otro diálogo abierto. No ejecuta búsqueda ni QR. Se aplaza y vuelve a abrir mediante Conectar. CTA adicional en la ilustración vacía, altura reducida en ventanas bajas y scroll explícito en diálogos; QA visual nativa corresponde al coordinador.
- F03: efectos traducidos conservando valores del protocolo; estados de atajos y accesibilidad en ES/EN. `errorText` normaliza `Error.message`, conserva detalle contextual y mensajes desconocidos; catálogo cubre literales de error de las rutas Rust actuales. Incluye reemplazo de archivo readonly, conflictos AltGr y errores nuevos de estado incompleto/brillo inválido.
- F07: `start_cloud` envía epoch; eventos `{epoch,event}` se rechazan si pertenecen a otra generación. También se protegen resultados/error de selección y snapshot posterior. Cambiar pestaña limpia QR, resultados y feedback invalidado. Cerrar limpia descubrimiento y credenciales transitorias.
- F08 ampliado por QA: generaciones de escenas, preferencias y organización evitan cerrar, reemplazar o mostrar errores dentro de un nuevo borrador. Las escrituras confirmadas siguen actualizando el estado persistido. Save/clear/import de escenas comparten bloqueo de mutación: un nuevo borrador puede editarse, pero debe esperar a que termine la escritura anterior antes de guardar su snapshot.
- F05 ampliado por QA: escenas RGB bloqueadas cuando cualquier miembro seleccionado carece de RGB, con explicación visible en ambos idiomas; las blancas siguen disponibles. Las capacidades y estados mixto/parcial se prueban con orden invertido.
- F06: regresión conserva encendido confirmado mientras la orden está pendiente, anuncia aria-busy y comprueba confirmación false tras éxito y true tras error.
- F01/F02/F09: se ampliaron las pruebas de rutas picker/RGB/readback, hue acromático, entradas numéricas inválidas y selección pendiente. Se ejecuta app.js real en VM; no hay copia del algoritmo de producto.

## RED y GREEN observados

Al añadir cobertura, fallaron por ausencia real de guía, epoch en start_cloud, traducción de Error.message/errores Rust, estados de atajos y copy de desconexión ES. Los residuales de QA reprodujeron antes del arreglo: lista QR vieja tras ida y vuelta de pestañas, cierre de nuevo borrador por guardado anterior (escenas/preferencias), reemplazo de campos de organización, escenas RGB habilitadas para mono y segundo snapshot de escenas que revertía el primero.

Tras corregir: Node v24.22.3, `node --test tests/*.test.cjs`: **33 pruebas, 33 PASS, 0 FAIL**. Formato Prettier 3.6.2 aplicado a JS/HTML/CSS y pruebas; no se instaló dependencia en el repositorio. La regresión de catálogo lee errores literales de fuentes Rust y requiere cobertura en inglés; textos internos que ya están en inglés se conservan.

## Mediciones sintéticas de dibujo

| Fixture | Resultado actual |
|---|---|
| 100 inputs síncronos de brillo, canvas 80×60 estable DPR 1 | 0 dibujos antes del frame; 1 después; 0 cambios width/height; último preview 100 % |
| Dos dibujos consecutivos DPR 2, partiendo de backing 80×60 | 2 cambios de dimensión totales al primero; ninguno al segundo; ambas transformaciones absolutas `[2,0,0,2,0,0]` |
| Cambio posterior DPR 1.25 | 2 cambios de dimensión; backing final 100×75 |

El lead conserva la fuente anterior en TEMP y registra baseline comparable de dibujo en su informe de optimización; comunicó 100 dibujos previos para 100 inputs. Estos conteos prueban trabajo JS/canvas eliminado y ausencia de acumulación de escala. No miden GPU, WebView2 ni rendimiento con una bombilla física.

## Límites de verificación

Las pruebas usan DOM/IPC/RAF controlados con fuentes de producto reales. No acreditan posicionamiento real a 620×500, foco WebView2, lector de pantalla, firmware, autorización Xiaomi ni instalador. El coordinador conserva QA nativa exclusiva. Sin staging ni commits por este agente, conforme a coordinación Git.

## Residual F05 observado en QA nativa

La comparación previa exigía igualdad del estado completo y perdía el encendido común al discrepar únicamente brillo/modo. Además dejaba outputs de la selección individual anterior. Ahora se agregan campos comunes por separado: todos encendidos/apagados conservan ese encendido real; un campo sin lectura común no muestra el valor del primer miembro ni de la selección anterior. Brillo y temperatura divergentes muestran «—», con aria-valuetext de Mixto/Parcial; la vista previa del grupo declara Mixto/Parcial. El canvas usa encendido común y brillo común o una representación neutra, sin heredar el color individual en un grupo mixto.

RED observado: ambos apagados aparecían Mixto y un brillo común aparecía como 85 % previo. GREEN: 36/36 Node, incluidos ambos órdenes, selección individual anterior A/B, ambos on/off con brillo 50/1, encendidos divergentes con brillo común 50 y miembro desconectado. Prueba de dibujo real cuenta menos píxeles para ambos off que para ambos on con niveles divergentes. El alt del QR también se comprueba ES→EN→ES tras el residual P3.

Último residual de esta misma agregación: color_flowing divergente se presentaba como «Sin efecto». Se añadió opción deshabilitada Mixto/Parcial cuando no existe booleano común, conservando valores del protocolo. Un temporizador sin lectura común muestra campo vacío y placeholder Mixto/Parcial; Aplicar vacío no envía cero. Regresión RED→GREEN: **37/37 Node**. La potencia indeterminada usa checkbox con aria-checked=mixed, volviendo a switch true/false al recuperar un valor común.
