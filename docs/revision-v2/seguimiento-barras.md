# Seguimiento: barras durante el arrastre

Se reprodujeron dos fallos con las fuentes reales del frontend, sin hardware ni perfiles privados.

1. El buffer reiniciaba su temporizador en cada evento de entrada. Una secuencia de12 entradas separadas20ms no emitía ninguna orden durante el arrastre. La regresión con reloj controlado falló con una lista vacía. Ahora cada ventana de envío queda acotada al intervalo configurado (155ms en la aplicación); conserva el valor más reciente de cada control y el último valor tras soltar. En el test de100ms se emiten5 a100ms,10 a200ms y12 a300ms.
2. Una orden40 pendiente, seguida de una nueva entrada70 aún en el buffer, terminaba restaurando el deslizador a40 al llegar la primera respuesta. La regresión DOM falló con40 frente a70. Ahora el renderizado no sustituye controles que tienen una nueva entrada pendiente. El estado confirmado sigue siendo40 y se muestra como lectura real; el control conserva70 hasta que su propia orden se confirme. No se presenta la previsualización como confirmación física.

Primer bloque: `frontend/command-buffer.js`, dos guardas de `renderStatus()` en `frontend/app.js`, y regresiones en los dos archivos de pruebas Node. No se usó Python ni se añadió dependencia.

Verificación conjunta inicial:41 pruebas Node pasan (incluidas las dos pruebas nuevas de color del agente de interfaz),0 fallos. Se observaron ambas regresiones fallar antes del cambio y pasar después. La QA nativa y hardware pertenecen al coordinador; estos resultados no certifican firmware ni conectividad.

## Confirmación de temperatura con transición

La hipótesis se reprodujo después en la fixture UDP miIO existente: `get_prop` devolvía una temperatura intermedia durante500ms y luego el valor solicitado. El controlador devolvía «La bombilla no confirmó el cambio» inmediatamente. La regresión falló antes del ajuste.

Ahora, sólo cuando una orden con temperatura esperaba un valor todavía no observado, se consulta de nuevo el estado cada100ms durante una ventana de650ms. No se vuelve a emitir la mutación ni se vuelve a calcular un paso relativo. La lectura inmediata sigue terminando sin espera si ya coincide. Cada consulta y pausa respeta el presupuesto restante del dispositivo. Los650ms limitan el inicio de nuevas consultas, no la duración absoluta de una consulta que termine después; el límite global sigue siendo el presupuesto original.

La regresión pasa para blanco4500K y un incremento relativo posterior a4750K, con un solo envío de temperatura en cada acción. Se comprueba además que un rechazo explícito sigue siendo error y que un presupuesto120ms no espera la transición500ms ni produce éxito falso. Las lecturas incompletas continúan rechazándose. El caso previo de respuesta inmediata conserva dos `get_prop` por orden relativa.

Verificación fresca del bloque Rust: `cargo fmt --all -- --check`, clippy workspace/all-targets con `-D warnings` y40 pruebas Rust pasan. La fixture sólo escucha direcciones127.x; esta reproducción no certifica cómo transiciona el firmware físico. La prueba física corresponde al coordinador.
