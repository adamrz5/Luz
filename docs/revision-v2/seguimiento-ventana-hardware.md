# Seguimiento: ventana, color y barras

Petición posterior del usuario: mantener la aplicación sin Python, corregir redimensionado, identificar el color activo y probar barras con la bombilla autorizada.

## Diagnóstico y alcance

- La aplicación distribuida es Rust/Tauri con frontend estático HTML/CSS/JavaScript. No se usa Python en ejecución, compilación ni pruebas actuales. Los residuos binarios del stack antiguo siguen sujetos al bloqueo de limpieza documentado; no son dependencias de la aplicación.
- Barra: el buffer reiniciaba su temporizador con cada input; un arrastre continuo posponía indefinidamente el envío. Regresión determinista observada RED y corregida con envíos periódicos acotados, conservando el último valor.
- Barra: una confirmación de40 podía restaurar el input a40 mientras70 esperaba en el buffer. Regresión DOM real observada RED y corregida; el input conserva70 y la lectura confirmada sigue40 hasta la nueva respuesta.
- Color: sólo era identificable en la pestaña Color o el pie de la vista previa. Se añade una lectura persistente confirmada con muestra y HEX o temperatura, ES/EN, incluyendo valores mixtos/parciales/desconocidos sin inventarlos.
- Redimensionado: Tauri tiene resizable=true por defecto. En la prueba nativa, el arrastre de la esquina no modificó el tamaño, pero Alt+Espacio→Tamaño→flechas cambió el ancho capturado902→891px. Se añade un asa24px que inicia el redimensionado nativo, conservando el marco y los límites existentes. No se presenta un resizable=true redundante como corrección.

## Hardware y privacidad

El usuario autorizó probar su bombilla y proporcionó un token en imagen. El helper Rust `qa-physical` compara en memoria una huella de esa credencial con la credencial guardada mediante DPAPI. Coincidieron; no se escribió el token en código, archivos de registro ni documentación.

La primera consulta autenticada a la dirección guardada terminó con «La bombilla no respondió a tiempo». La segunda usó la recuperación de dirección del controlador, con presupuesto12s y estado aislado TEMP, y también terminó por tiempo de espera. La dirección guardada pertenece a una subred local activa. Esto no prueba que la bombilla esté encendida ni que los dispositivos compartan acceso local.

El usuario confirmó que estaba apagada, la encendió y pidió esperar30s. Tras esperar, la consulta se autenticó: modelo color5, encendida, brillo42%, blanco2691K, sin efecto ni temporizador. Se conservó ese estado inicial sin credenciales. Los perfiles originales se leen; las posibles actualizaciones de dirección se limitan a una copia temporal cifrada.

En la interfaz final se arrastró el brillo42→61 y una consulta Rust independiente a la bombilla confirmó61. Se probó reducirlo y mover la temperatura; la interfaz confirmó4550K. Aparecieron después otros valores mientras se consultaba el estado; el usuario confirmó que también estaba probando los controles. Esas observaciones simultáneas se descartaron como indicio de bug espontáneo.

Tras dejar libre el ordenador, se eligió el modo Color y se introdujo #4080C0. La fila «Luz confirmada» mostró ese HEX y una consulta Rust independiente confirmó RGB[64,128,192]. La captura de evidencia tiene nombre genérico y no incluye IP ni token. Al terminar las pruebas del coordinador, el helper restauró encendida/42%/2691K con errors=[] y restored=true. Los cambios del usuario después de recuperar el ordenador son suyos; no se sobrescribieron con otra restauración.

El perfil habitual de distribución ya tenía esa bombilla; también se autenticó mediante una copia aislada de ese perfil, sin reemplazar sus datos.

## Verificación final

QA independiente:40 pruebas Rust y43 Node pasan; fmt y clippy de todos los targets con advertencias como errores pasan. La confirmación prematura de smooth500 se reprodujo RED en loopback y se corrigió sin reenviar mutaciones ni pasos relativos, respetando el presupuesto global; véase seguimiento-barras.md.

La compilación final exe+NSIS terminó exit0 y las copias en dist/windows se cotejaron con los originales. Hashes en entrega-verificada.json y SHA256SUMS.txt. El arrastre automatizado del asa resultó ambiguo; el usuario lo probó en la ventana final y confirmó expresamente: «Sí, ahora cambia de tamaño». Se atribuye ese PASS manual al usuario, no a la automatización.

La configuración original del proyecto conserva sus7 archivos, tamaños y fechas de modificación. No hay Python en el stack activo; permanecen los residuos antiguos cuyo borrado rechazó la revisión automática, según limpieza-ejecutada.json. No se instaló el NSIS en la cuenta actual ni se certificaron otros modelos físicos, lectores de pantalla o escalado real del sistema.
