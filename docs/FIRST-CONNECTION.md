# Primera conexión / First connection

## Español

### Preparar la bombilla

Enciéndela, añádela a Xiaomi Home y comprueba que puedes controlarla desde el móvil. El ordenador y la bombilla deben poder comunicarse en la misma red local. Revisa el aislamiento de clientes de las redes de invitados si no responden entre sí.

### Conectar con QR

1. Abre Luz. Sin perfiles guardados aparece la guía inicial. Si la aplazaste, pulsa **Conectar bombilla** o **Ayuda (?)**; con dispositivos existentes utiliza **+**.
2. Selecciona **QR de Xiaomi** y la región utilizada por tu cuenta.
3. Pulsa **Generar QR**. Escanea el código desde Xiaomi Home y aprueba el acceso en el móvil.
4. Espera la lista de dispositivos y elige una bombilla compatible. Si el código caduca, genera uno nuevo.
5. Comprueba que figura conectada y prueba un control. La confirmación depende de la respuesta del dispositivo.

Generar el QR requiere Internet. Abrir la guía no inicia una sesión de red por sí solo. Luz no pide la contraseña de Xiaomi en este formulario.

### Conectar manualmente

1. Obtén la IP local actual de la bombilla desde Xiaomi Home o el router.
2. Necesitas también su token **miIO de 32 caracteres hexadecimales**. Es una credencial; no es la contraseña Wi-Fi. Luz no puede deducirlo de la IP. Si no lo conoces, utiliza primero el flujo QR.
3. En **Manual**, introduce IP y token. Puedes asignar un nombre local y una habitación.
4. Guarda la conexión. **Buscar** ayuda a localizar dispositivos, pero no obtiene su token.

### Si no conecta

- Comprueba que está encendida y funciona desde Xiaomi Home.
- Verifica red local, región de Xiaomi, IP actual y token. Un reinicio de fábrica puede cambiar el token.
- Si existe aislamiento de clientes, conecta ambos dispositivos a una red donde puedan comunicarse.
- El protocolo miIO utiliza UDP local en el puerto 54321. Una falta de respuesta por sí sola no determina la causa.
- Algunos modelos o firmwares no permiten el mismo control local. El programa habilita controles según las capacidades detectadas.

Los perfiles de la versión final se guardan en `%LOCALAPPDATA%/Luz`. Conservarlos permite actualizar el ejecutable sin volver a configurar todo. Los tokens usan DPAPI de Windows y no se incluyen en el paquete descargable.

## English

### Prepare the bulb

Turn it on, add it to Xiaomi Home, and confirm that it works from your phone. The PC and bulb must be able to communicate on the same local network. Guest-network client isolation can block this.

### Connect using QR

1. Launch Luz. With no saved profiles, the first-run guide opens. If postponed, use **Connect bulb** or **Help (?)**; use **+** when devices already exist.
2. Select **Xiaomi QR** and your account region.
3. Choose **Generate QR**, scan the code using Xiaomi Home, and approve access on your phone.
4. Wait for the device list and select a compatible bulb. Generate a new QR if it expires.
5. Check that the device is connected and try a control. Confirmation depends on a device response.

Generating the QR requires Internet access. Opening the guide alone does not start a network session. This form does not ask for your Xiaomi password.

### Connect manually

1. Find the bulb's current local IP in Xiaomi Home or your router.
2. Obtain its **32-character hexadecimal miIO token**. This credential is not the Wi-Fi password. Luz cannot infer it from an IP address; try QR setup if you do not have it.
3. Enter IP and token under **Manual**. Optionally assign a local name and room.
4. Save the connection. **Search** helps locate devices but does not retrieve tokens.

### Troubleshooting

Check power, local-network access, Xiaomi region, current IP and token. Factory resets can change tokens. Client isolation can prevent communication. miIO uses local UDP port 54321; a timeout alone does not identify the cause. Local-control support varies by model and firmware.

Release profiles are stored in `%LOCALAPPDATA%/Luz`. Preserve them when updating. Saved tokens use Windows DPAPI and are excluded from the downloadable package.
