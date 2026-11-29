# QA nativa de Luz v2

Esta matriz registra observaciones del coordinador sobre ejecutables reales de Windows mediante Computer Use. Las carpetas de estado son temporales, con integración de atajos/inicio desactivada y sin perfiles del usuario. Las pruebas de lógica y protocolo se documentan por separado.

## Antes de las correcciones

Ejecutable de referencia: copia de la compilación Rust 0.1.0 anterior a esta revisión. Ventana inicial solicitada: 620×500, escritorio observado 1920×1080.

| Caso | Resultado observado |
| --- | --- |
| Perfil vacío, ES, 620×500 | FAIL F04: no abre guía; el hero ocupa el primer viewport y Conectar queda debajo. |
| F11 desde ventana pequeña | PASS: entra en pantalla completa 1920×1080, paneles y escenas contenidos. |
| Claro/oscuro dentro de pantalla completa | PASS: ambos cambian correctamente y conservan composición. |
| Escape sin modal en pantalla completa | PASS: vuelve a la geometría pequeña anterior. |
| Preferencias en 620×500 | PASS de alcance: modal con scroll, selector y Guardar alcanzables. Se observan estados de atajo sin traducir (F03). |
| Guardar ES→EN | PASS de cambio principal; etiquetas principales cambian. No demuestra traducción de todos los errores. |
| Guardar escena EN con `escenas.json` sintético de sólo lectura | FAIL F08/F03: el modal permanece sin explicar el fallo; al cerrarlo aparece detrás «No se pudo reemplazar el archivo» en español. El atributo de sólo lectura se restauró al terminar. |

Se guardaron capturas `capturas/antes-*.png`. El control fue detenido por Escape físico y después reautorizado explícitamente por el usuario, que aclaró que fue accidental. Se volvió a seleccionar la ventana de prueba por ruta de ejecutable y título desde un inventario nuevo antes de continuar. No se reutilizaron referencias de ventana de la sesión interrumpida.

## Después de las correcciones

Compilación v2 real de Windows, con datos temporales y fixture UDP Rust en loopback. Las primeras observaciones usaron SHA5895c0dd…; después de traducir el alt del QR se relanzó SHA17097049… para controles y escritorio. La entrega final SHA7056ef79… se recompiló después del ajuste de grupos y se comprobó esa corrección nativamente. Los cambios posteriores a las primeras observaciones afectan agregación/alt, no CSS/fullscreen/persistencia de escenas.

| Caso | Observación posterior |
| --- | --- |
| Primer inicio vacío ES, 620×500 | PASS nativo: abre guía, texto Wi-Fi/Xiaomi Home, Manual y QR. El formulario tiene scroll; se alcanzan Verificar y guardar y Más tarde. Más tarde cierra la guía y el hero contiene Conectar visible. |
| Guía a360×360 | PASS nativo de formulario: al ejecutar sólo la ventana pequeña, texto envuelto sin desbordamiento horizontal y End alcanza Verificar y guardar/Más tarde. La primera captura con otra instancia WebView abierta era incongruente; se descartó y se repitió de forma aislada. No certifica todos los paneles a360px. |
| Fullscreen/temas | PASS nativo: F11, oscuro y claro a 1920×1080; composición contenida. |
| ES→EN | PASS nativo: guardar preferencias cambia interfaz principal a inglés, conserva nombres de escenas del usuario. |
| Error de guardado EN | PASS nativo: archivo sintético de escenas de sólo lectura produce «Could not replace the file. Check its permissions and try again.» dentro del modal abierto. Se restauró escritura al finalizar. |
| Escape y modales | PASS nativo: primer Escape cierra edición manteniendo fullscreen; segundo Escape restaura 620×500. |
| Modelo mono | PASS nativo: conectado, RGB/temperatura deshabilitados; brillo arrastrado a100% y1%, respuesta posterior Luz actualizada y valor coherente. |
| Cambio mono→RGB | PASS nativo: controles bloqueados mientras se selecciona, después título/modelo y capacidades RGB coherentes. |
| HEX/RGB/tono | PASS nativo: #FF0000 confirma R255/G0/B0/tono0; decimal R12.5 muestra error de enteros0..255 y conserva HEX/tono/color confirmado. |
| Grupo mono+RGB | PASS nativo sobre entrega final: con mono1% y RGB50%, ambos on, indica Encendida, brillo/temperatura— y preview Mixto. RGB/escena color bloqueados por capacidades comunes. El defecto previo que heredaba historial fue reproducido, corregido y repetido. |
| Apagado colectivo | PASS nativo sobre entrega final: Aplicando mientras espera; después Apagada, vista apagada y lecturas mixtas—, confirmación Luz actualizada. |
| Reabrir instancia | PASS nativo: tras minimizar, segundo lanzamiento --oculto sale0 y get_window_state confirma sigue minimizada; segundo lanzamiento normal sale0, una sola instancia, misma ventana restaurada sin activar manualmente. |
| Salida completa | PASS nativo sobre entrega final: desactivar Cerrar en la bandeja en preferencias sintéticas, guardar y Alt+F4 deja cero ventanas y cero procesos del ejecutable de prueba. |

Capturas después: guía, fullscreen oscuro/claro, error escena inglés, decimal RGB y grupo mixto. Se detectó actividad de otras ventanas durante una primera tentativa; se refrescaron las observaciones y se repitieron las acciones tras autorización del usuario para dejar libre el ordenador. No se consideran válidos los clics ambiguos previos.

## Límites

Smoke HTTPS anónimo ejecutado con el helper Rust `qa-anonymous-qr --request-anonymous-qr`: recibió un QR (20.038 bytes) y canceló inmediatamente (`Cancelado`), sin imprimir su contenido ni aprobar una sesión. Esto comprueba generación y cancelación con el servicio actual; no comprueba autenticación móvil ni listado de una cuenta.

Las pruebas con perfiles/servidores locales sintéticos no equivalen a controlar una bombilla física ni a aprobar una sesión Xiaomi móvil. El escalado real del sistema, alto contraste del sistema e instalación/desinstalación en Windows limpio se registrarán con su alcance exacto; no se marcan aprobados por inspección del código.
