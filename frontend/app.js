"use strict";
const $ = (id) => document.getElementById(id);
const defaults = [
  { name: "Lectura", mode: "white", level: 4400, brightness: 85 },
  { name: "Cine", mode: "color", level: [106, 67, 255], brightness: 22 },
  { name: "Noche", mode: "white", level: 2000, brightness: 12 },
];
let state = {
  profiles: { active: "", devices: [] },
  scenes: defaults,
  preferences: {
    light: false,
    language: "es",
    startup: false,
    close_to_tray: true,
    brightness_step: 10,
    shortcuts: [
      "Ctrl+Alt+F5",
      "Ctrl+Alt+F6",
      "Ctrl+Alt+F7",
      "Ctrl+Alt+F8",
      "Ctrl+Alt+8",
      "Ctrl+Alt+9",
      "Ctrl+Alt+F9",
      "Ctrl+Alt+F10",
    ],
  },
  statuses: {},
};
let selected = "",
  mode = "white",
  editingScene = 0,
  pending = 0,
  selectionBusy = false,
  sceneMutationBusy = false,
  connectionEpoch = 0,
  lastAction = 0;
const en = {
  purpose: "Your space, your light.",
  preferences: "Preferences",
  your_lights: "Your lights",
  no_devices: "No bulbs yet",
  organize: "Organize",
  not_connected: "Not connected",
  first_description:
    "Connect your bulb and find the atmosphere that feels like you.",
  preview: "Preview",
  light: "The light",
  power: "Power",
  connect_to_start: "Connect to begin",
  brightness: "Brightness",
  white: "White",
  color: "Color",
  confirmed_light: "Confirmed light",
  temperature: "Temperature",
  warm: "Warm",
  cool: "Cool",
  hue: "Hue",
  effects: "Effects and timer",
  effect: "Effect",
  none: "No effect",
  turn_off_after: "Turn off in",
  apply: "Apply",
  ready_connect: "It starts with a single bulb.",
  connect: "Connect a bulb",
  refresh: "Refresh status",
  scenes: "A mood for every moment",
  import: "Import",
  export: "Export",
  local_control: "On your network. At your pace.",
  diagnostic: "Diagnostics",
  connection_hint:
    "Your bulb and PC must share the same Wi-Fi network. Add the bulb in Xiaomi Home first.",
  manual: "Manual",
  xiaomi_qr: "Xiaomi QR",
  search: "Search",
  token: "miIO token",
  token_hint: "32 hexadecimal characters. Stored encrypted by Windows.",
  name: "Name",
  room: "Room",
  verify_save: "Verify and save",
  region: "Xiaomi Home region",
  generate_qr: "Generate QR",
  qr_hint:
    "Scan with Xiaomi Home and authorize the session. Cloud credentials stay in memory only.",
  edit_scene: "Edit scene",
  scene_hint:
    "Edit without changing the bulb. Apply the scene whenever you like.",
  mode: "Mode",
  clear: "Clear",
  save: "Save",
  room_hint:
    "Give bulbs the same room to control them together. Names change only in Luz.",
  add_device: "Add a bulb",
  language: "Language",
  light_theme: "Light theme",
  startup: "Open when Windows starts",
  close_tray: "Close to system tray",
  brightness_step: "Shortcut brightness step",
  shortcuts: "Global shortcuts",
  shortcuts_hint:
    "Ctrl or Alt + letter, number, Num0–Num9 or F1–F11. Leave empty to disable.",
  help_title: "A little help",
  getting_started: "Getting started",
  help_start:
    "Add the bulb to Xiaomi Home. Connect your PC to the same Wi-Fi. Use Xiaomi QR or enter its IP and token. Luz verifies its identity before saving.",
  compatible: "Compatible models",
  help_models:
    "Xiaomi / Yeelight miIO: color, color1–color5, color7, colorc, ct_bulb, ct2, mono1, mono5 and monob. MJDPL01YL (color5) has historical physical validation. Other models have simulated tests. Bluetooth, Zigbee and Matter are not supported.",
  privacy: "Your data",
  help_privacy:
    "Control stays on the local network. Xiaomi cloud is used only when you request a QR. Tokens are protected with Windows DPAPI and belong to your Windows user.",
  if_fails: "If it does not respond",
  help_error:
    "Check power, local network, IP and token. Allow Luz UDP traffic through the firewall. Search again if your router changed the IP. Never share tokens.",
  on: "On",
  off: "Off",
  connected: "Connected",
  working: "Applying…",
  saved: "Saved",
  updated: "Light updated",
  cancel: "Cancel",
  remove: "Remove",
  retry: "Retry failed bulbs",
  empty_confirm: "Reset this scene to white?",
  remove_confirm: "Remove this bulb from Luz?",
  waiting: "Waiting for Xiaomi Home…",
  scanning: "Finding your bulbs…",
  no_results: "No compatible bulbs found.",
  offline: "Open the desktop app to connect your bulbs.",
  first_title: "A little light.\nEverything changes.",
  color_cycle: "Color cycle",
  ocean: "Ocean",
  sunset: "Sunset",
  breathing: "Breathing",
  later: "Later",
  scene_wait: "Wait for the previous scene save to finish, then try again.",
};
const es = {
  scene_wait:
    "Espera a que termine el guardado anterior y vuelve a intentarlo.",
  not_connected: "Sin conexión",
  on: "Encendida",
  off: "Apagada",
  connected: "Conectada",
  working: "Aplicando…",
  saved: "Guardado",
  updated: "Luz actualizada",
  cancel: "Cancelar",
  remove: "Eliminar",
  retry: "Reintentar bombillas fallidas",
  empty_confirm: "¿Vaciar esta escena y restaurar blanco?",
  remove_confirm: "¿Eliminar esta bombilla de Luz?",
  waiting: "Esperando a Xiaomi Home…",
  scanning: "Buscando tus bombillas…",
  no_results: "No se encontraron bombillas compatibles.",
  offline: "Abre la aplicación de escritorio para conectar tus bombillas.",
  first_title: "Un poco de luz.\nTodo cambia.",
};
const original = new Map(
  [...document.querySelectorAll("[data-i18n]")].map((el) => [
    el,
    el.textContent,
  ]),
);
const dialogEpochs = new Map();
function dialogCurrent(id, epoch) {
  return $(id).open && dialogEpochs.get(id) === epoch;
}
function t(key) {
  return (state.preferences.language === "en" ? en[key] : es[key]) || key;
}
const ariaSources = [...document.querySelectorAll("[aria-label]")].map((el) => [
  el,
  el.getAttribute("aria-label"),
]);
const ariaEnglish = {
  "Cambiar tema": "Change theme",
  Ayuda: "Help",
  "Vista previa": "Preview",
  "Bombilla o habitación": "Bulb or room",
  "Encender o apagar bombilla": "Toggle bulb power",
  "Controles de iluminación": "Lighting controls",
  Encendido: "Power",
  "Color RGB": "RGB color",
  "Color hexadecimal": "Hexadecimal color",
  Rojo: "Red",
  Verde: "Green",
  Azul: "Blue",
  Minutos: "Minutes",
  Cerrar: "Close",
  "QR para autorizar el acceso a Xiaomi": "QR to authorize Xiaomi access",
  "Color de escena": "Scene color",
  "Arrastra para cambiar el tamaño": "Drag to resize the window",
};
function translate() {
  document.documentElement.lang = state.preferences.language;
  $("qr-image").setAttribute(
    "alt",
    state.preferences.language === "en"
      ? "QR to authorize Xiaomi access"
      : "QR para autorizar el acceso a Xiaomi",
  );
  for (const [el, text] of original)
    el.textContent =
      state.preferences.language === "en" ? en[el.dataset.i18n] || text : text;
  for (const [el, text] of ariaSources)
    el.setAttribute(
      "aria-label",
      state.preferences.language === "en" ? ariaEnglish[text] || text : text,
    );
  $("resize-window").title = $("resize-window").getAttribute("aria-label");
  $("paste-token").textContent =
    state.preferences.language === "en"
      ? "Paste IP and token"
      : "Pegar IP y token";
}
const errorEnglish = {
  "Estado incompleto de la bombilla": "Incomplete bulb state.",
  "Estado de brillo inválido": "Invalid bulb brightness state.",
  "No se pudo conectar con la bombilla": "Could not connect to the bulb.",
  "No se pudo buscar la bombilla": "Could not search for the bulb.",
  "Identificador agotado": "Command identifiers are exhausted.",
  "No se pudo enviar la orden": "Could not send the command.",
  "No se pudo buscar en la red": "Could not search the network.",
  "Demasiadas redirecciones Xiaomi": "Too many Xiaomi redirects.",
  "No se pudo generar el QR": "Could not generate the QR code.",
  "QR no autorizado": "QR authorization was denied.",
  "No se pudo leer la respuesta Xiaomi": "Could not read the Xiaomi response.",
  "Respuesta Xiaomi demasiado grande": "The Xiaomi response is too large.",
  "QR demasiado grande": "The QR image is too large.",
  "Control bloqueado": "Control is locked.",
  "Selecciona una bombilla": "Select a bulb.",
  "Bombilla no encontrada": "Bulb not found.",
  "Control detenido": "Control has stopped.",
  "Demasiados pasos relativos": "Too many relative steps.",
  "Efecto no validado para este modelo":
    "Effects are not validated for this model.",
  "Efecto desconocido": "Unknown effect.",
  "No se pudo leer el archivo local": "Could not read the local file.",
  "No se pudo crear la carpeta de datos": "Could not create the data folder.",
  "Se esperaban tres escenas": "Three scenes are required.",
  "No se pudo exportar": "Could not export the file.",
  "DPAPI requiere Windows": "DPAPI requires Windows.",
  "LUZ_STATE_DIR debe ser absoluta": "LUZ_STATE_DIR must be an absolute path.",
  "LOCALAPPDATA no disponible": "LOCALAPPDATA is unavailable.",
  "Perfil duplicado": "Duplicate bulb profile.",
  "Modelo no compatible": "Unsupported bulb model.",
  "Nombre demasiado largo": "The name is too long.",
  "Modificador repetido": "Repeated shortcut modifier.",
  "Usa Ctrl o Alt": "Use Ctrl or Alt.",
  "Usa F1–F11": "Use F1–F11.",
  "Escena no encontrada": "Scene not found.",
  "No se pudieron liberar los atajos": "Could not release the shortcuts.",
  "No se pudo localizar Luz": "Could not locate Luz.",
  "No se pudo actualizar inicio Windows": "Could not update Windows startup.",
  "Requiere Windows": "Requires Windows.",
  "No se pudo reemplazar el archivo":
    "Could not replace the file. Check its permissions and try again.",
  "No se pudo guardar el archivo": "Could not save the file.",
  "No se pudo leer el archivo": "Could not read the file.",
  "Bloque copiado inválido": "Invalid copied text.",
  "HEX inválido": "Invalid hexadecimal color.",
  "Sesión ocupada": "Session is busy.",
  "Selección inválida": "Invalid selection.",
  "Demasiadas órdenes pendientes":
    "Too many pending commands. Wait and try again.",
  "Ya se está verificando una bombilla": "A bulb is already being verified.",
  "Conexión ocupada": "Connection is busy.",
  "Selección bloqueada": "Selection is locked.",
  "Operación inválida": "Invalid operation.",
  "No hay configuración antigua": "No legacy settings found.",
  "IP inválida": "Invalid IP address.",
  "Perfil inválido": "Invalid bulb profile.",
  "Habitación vacía": "The room is empty.",
  "Nombre inválido": "Invalid name.",
  "Habitación inválida": "Invalid room.",
  "Orden inválida": "Invalid command.",
  "Archivo inválido": "Invalid file.",
  "Operación desconocida": "Unknown operation.",
  "No se pudo crear el menú": "Could not create the menu.",
  "Estado bloqueado": "Status is locked.",
  "Archivo de bombillas inválido": "Invalid bulb file.",
  "IP antigua inválida": "Invalid legacy IP address.",
  "Token antiguo inválido": "Invalid legacy token.",
  "Credencial inválida": "Invalid credential.",
  "Preferencias inválidas": "Invalid preferences.",
  "Ruta inválida": "Invalid path.",
  "Carpeta inválida": "Invalid folder.",
  "Carpeta de datos inválida": "Invalid data folder.",
  "Reloj inválido": "Invalid clock.",
  "Diagnóstico inválido": "Invalid diagnostic data.",
  "Perfil activo inválido": "Invalid active bulb profile.",
  "La operación no pudo completarse": "The operation could not be completed.",
  "Región inválida": "Invalid region.",
  "Exportación inválida": "Invalid export.",
  "MAC inválida": "Invalid MAC address.",
  "Versión de perfil incompatible": "Incompatible bulb profile version.",
  "Usa Ctrl o Alt con letra, número o F1–F11":
    "Use Ctrl or Alt with a letter, number or F1–F11.",
  "Modificador de atajo inválido": "Invalid shortcut modifier.",
  "Tecla inválida": "Invalid key.",
  "Tecla de atajo inválida": "Invalid shortcut key.",
  "Brillo inválido": "Invalid brightness.",
  "Temporizador no válido": "Invalid timer.",
  "Se agotó el tiempo de la habitación": "The room timed out.",
  "Respuesta miIO inválida": "Invalid miIO response.",
  "Identidad o tiempo miIO inválido": "Invalid miIO identity or timestamp.",
  "Identificador miIO inválido": "Invalid miIO identifier.",
  "La bombilla rechazó la orden": "The bulb rejected the command.",
  "Identificador inválido": "Invalid identifier.",
  "No se pudo abrir la conexión local": "Could not open the local connection.",
  "No se pudo configurar la conexión": "Could not configure the connection.",
  "Saludo miIO inválido": "Invalid miIO handshake.",
  "Modelo no válido": "Invalid model.",
  "MAC no válida": "Invalid MAC address.",
  "Estado inválido": "Invalid status.",
  "Estado de encendido inválido": "Invalid power status.",
  "No se pudo iniciar búsqueda": "Could not start discovery.",
  "Búsqueda interrumpida": "Discovery was interrupted.",
  "URL Xiaomi inválida": "Invalid Xiaomi URL.",
  "No se pudo completar la conexión segura con Xiaomi":
    "Could not complete the secure connection to Xiaomi.",
  "Respuesta Xiaomi inválida": "Invalid Xiaomi response.",
  "No se pudo iniciar la sesión Xiaomi": "Could not start the Xiaomi session.",
  "Redirección inválida": "Invalid redirect.",
  "Xiaomi rechazó la solicitud": "Xiaomi rejected the request.",
  "Región Xiaomi inválida": "Invalid Xiaomi region.",
  "QR inválido": "Invalid QR code.",
  "Xiaomi no autorizó la sesión": "Xiaomi did not authorize the session.",
  "Sesión inválida": "Invalid session.",
  "Redirección Xiaomi no permitida": "Xiaomi redirect is not allowed.",
  "Sesión Xiaomi inválida": "Invalid Xiaomi session.",
  "Imagen QR inválida": "Invalid QR image.",
  "Formato QR inválido": "Invalid QR format.",
  "La bombilla no respondió a tiempo":
    "The bulb did not respond in time. Check your network and firewall.",
  "La bombilla no autenticó la respuesta":
    "The bulb did not authenticate its response. Obtain its token again.",
  "La MAC o el modelo no coinciden":
    "The MAC or model does not match the saved bulb.",
  "La identidad de la bombilla no coincide":
    "The bulb identity does not match.",
  "La bombilla no confirmó el cambio. Vuelve a intentarlo":
    "The bulb did not confirm the change. Try again.",
  "No se pudo conectar con Xiaomi":
    "Could not connect to Xiaomi. Check your Internet connection.",
  "El token debe tener 32 caracteres hexadecimales":
    "The token must contain 32 hexadecimal characters.",
  "Conecta o selecciona una bombilla": "Connect or select a bulb.",
  "Este modelo no admite RGB": "This model does not support RGB colors.",
  "Este modelo tiene blanco fijo": "This model has fixed white light.",
  "No se pudo registrar el atajo": "Could not register the shortcut",
  "Conexión cancelada": "Connection cancelled.",
  Cancelado: "Cancelled.",
  "Archivo demasiado grande": "File is too large.",
  "Escenas inválidas": "Invalid scenes file.",
  "Escena inválida": "Invalid scene.",
  "Windows no pudo descifrar o proteger la credencial":
    "Windows could not decrypt or protect the credential.",
  "Copia un token o el bloque de una sola bombilla":
    "Copy a token or the block for a single bulb.",
  "Hay varias IP posibles. Comprueba la dirección manualmente":
    "Several IP addresses matched. Check the address manually.",
  "El QR ha caducado. Genera otro QR":
    "The QR has expired. Generate another QR.",
  "No exportes sobre los datos internos de Luz":
    "Choose a file outside the internal Luz data folder.",
  "Espera a que termine la selección de bombilla":
    "Wait for bulb verification to finish.",
  "Token inválido": "Invalid token.",
  "Atajos duplicados": "Duplicate shortcuts.",
  "No se pudo activar inicio Windows": "Could not enable Windows startup.",
};
function errorText(error) {
  const text = String(error?.message || error);
  if (state.preferences.language !== "en") return text;
  if (errorEnglish[text]) return errorEnglish[text];
  for (const [source, translation] of Object.entries(errorEnglish))
    if (text.startsWith(source + ":"))
      return translation.replace(/\.$/, "") + text.slice(source.length);
  const altGr = /^El atajo (.+) está reservado para escribir con AltGr$/.exec(
    text,
  );
  if (altGr) return `Shortcut ${altGr[1]} is reserved for typing with AltGr.`;
  const shortcut = /^No se pudo registrar el atajo (.+)$/.exec(text);
  if (shortcut) return `Could not register shortcut ${shortcut[1]}.`;
  return text;
}
function shortcutStatus(value) {
  const labels = {
    registered: ["Registrado", "Registered"],
    unregistered: ["Sin registrar", "Not registered"],
    disabled: ["Desactivado", "Disabled"],
    occupied: ["No disponible", "Unavailable"],
    AltGr: ["Reservado para AltGr", "Reserved for AltGr"],
  };
  return (
    labels[value]?.[state.preferences.language === "en" ? 1 : 0] ||
    errorText(value)
  );
}
function feedback(text, error = false) {
  $("feedback").textContent = text;
  $("feedback").classList.toggle("error", error);
}
const invoke = (command, args = {}) =>
  window.__TAURI__
    ? window.__TAURI__.core.invoke(command, args)
    : Promise.reject(t("offline"));
async function api(request) {
  return invoke("call", { request });
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function selectedProfiles() {
  return state.profiles.devices.filter(
    (p) =>
      selected === "all" ||
      (selected.startsWith("room:")
        ? p.room === selected.slice(5)
        : p.mac === selected),
  );
}
function active() {
  return selectedProfiles()[0];
}
function label(p) {
  return p.name || p.xiaomi_name || p.model;
}
function status() {
  const profiles = selectedProfiles(),
    values = profiles.map((p) => state.statuses[p.mac]);
  if (!values.length || values.some((v) => !v)) return undefined;
  if (values.length === 1) return values[0];
  const common = {};
  for (const key of Object.keys(values[0]))
    if (
      values.every(
        (v) => JSON.stringify(v[key]) === JSON.stringify(values[0][key]),
      )
    )
      common[key] = values[0][key];
  return common;
}
function groupReadingLabel() {
  const profiles = selectedProfiles();
  if (profiles.length < 2) return "";
  const values = profiles.map((p) => state.statuses[p.mac]);
  const partial = values.some((v) => !v);
  if (
    !partial &&
    values.every((v) => JSON.stringify(v) === JSON.stringify(values[0]))
  )
    return "";
  return state.preferences.language === "en"
    ? partial
      ? "Partial"
      : "Mixed"
    : partial
      ? "Parcial"
      : "Mixto";
}
function selectionFeatures(profiles) {
  const list = profiles.map((p) => {
    const family = p.model.replace("yeelink.light.", "");
    const fixed = ["mono1", "mono5", "monob"].includes(family);
    return {
      rgb: [
        "color",
        "color1",
        "color2",
        "color3",
        "color4",
        "color5",
        "color7",
        "colorc",
      ].includes(family),
      min:
        fixed || ["color2", "colorc", "ct_bulb", "ct2"].includes(family)
          ? 2700
          : 1700,
      max: fixed ? 2700 : 6500,
      effects: family === "color5",
    };
  });
  const min = Math.max(...list.map((f) => f.min), 1700),
    max = Math.min(...list.map((f) => f.max), 6500);
  return {
    rgb: list.length > 0 && list.every((f) => f.rgb),
    fixed: !list.length || min >= max,
    min,
    max,
    effects: list.length > 0 && list.every((f) => f.effects),
  };
}
function features() {
  return selectionFeatures(selectedProfiles());
}
function hex(rgb) {
  return (
    "#" +
    rgb
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}
function hsvRgb(h, s, v) {
  s /= 100;
  v /= 100;
  const c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c;
  const a =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return a.map((n) => Math.round((n + m) * 255));
}
function rgb(value) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error("HEX inválido");
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
}
function setMode(next) {
  mode = next;
  $("white-tab").classList.toggle("active", mode === "white");
  $("color-tab").classList.toggle("active", mode === "color");
  $("white-controls").hidden = mode !== "white";
  $("color-controls").hidden = mode !== "color";
  requestDraw();
}
function appearance() {
  document.documentElement.dataset.theme = state.preferences.light
    ? "light"
    : "dark";
  translate();
  renderDevices();
  renderScenes();
  renderStatus();
  requestDraw();
}
function renderDevices() {
  const picker = $("device");
  picker.replaceChildren();
  if (!state.profiles.devices.length) {
    picker.append(
      new Option(
        state.preferences.language === "en"
          ? "No bulbs yet"
          : "Ninguna bombilla",
        "",
      ),
    );
    selected = "";
  } else {
    for (const p of state.profiles.devices)
      picker.append(new Option(label(p), p.mac));
    if (state.profiles.devices.length > 1)
      picker.append(
        new Option(
          state.preferences.language === "en"
            ? "All lights"
            : "Todas las luces",
          "all",
        ),
      );
    for (const room of new Set(
      state.profiles.devices.map((p) => p.room).filter(Boolean),
    ))
      picker.append(new Option("▦ " + room, "room:" + room));
    if (![...picker.options].some((o) => o.value === selected))
      selected = state.profiles.active || state.profiles.devices[0].mac;
    picker.value = selected;
  }
  const p = active();
  $("light-name").textContent = p
    ? selected === "all"
      ? state.preferences.language === "en"
        ? "All lights"
        : "Todas las luces"
      : selected.startsWith("room:")
        ? selected.slice(5)
        : label(p)
    : t("first_title");
  $("light-name").style.whiteSpace = "pre-line";
  $("guide-connect").hidden = !!p;
  $("light-description").textContent = p
    ? selected.startsWith("room:")
      ? state.profiles.devices.filter((d) => d.room === p.room).length +
        " " +
        (state.preferences.language === "en"
          ? "lights, one atmosphere."
          : "luces, un mismo ambiente.")
      : p.room || p.model
    : state.preferences.language === "en"
      ? en.first_description
      : original.get($("light-description"));
}
function renderStatus() {
  const p = active(),
    s = status(),
    f = features(),
    enabled = !!p && !selectionBusy;
  const powerMixed =
    selectedProfiles().length > 1 && typeof s?.is_on !== "boolean";
  $("power").setAttribute("role", powerMixed ? "checkbox" : "switch");
  $("power").setAttribute(
    "aria-checked",
    powerMixed ? "mixed" : (s?.is_on ?? false),
  );
  $("power").disabled = !enabled;
  $("art-toggle").disabled = !enabled;
  $("refresh").disabled = !enabled;
  $("brightness").disabled = !enabled;
  $("white-tab").disabled = !enabled || f.fixed;
  $("temperature").disabled = !enabled || f.fixed;
  $("color-tab").disabled = !enabled || !f.rgb;
  for (const id of ["color", "hex", "hue", "red", "green", "blue"])
    $(id).disabled = !enabled || !f.rgb;
  $("effect").disabled = !enabled || !f.effects;
  $("set-timer").disabled = !enabled || !f.effects;
  $("timer").disabled = !enabled || !f.effects;
  $("temperature").min = f.min;
  $("temperature").max = f.max;
  $("effects").hidden = !!p && !f.effects;
  $("capability-note").hidden = selectedProfiles().length < 2;
  $("capability-note").textContent =
    state.preferences.language === "en"
      ? "Only controls supported by every selected bulb are available."
      : "Solo están disponibles los controles comunes a todas las bombillas seleccionadas.";
  if (s) {
    $("power-label").textContent =
      typeof s.is_on === "boolean"
        ? t(s.is_on ? "on" : "off")
        : groupReadingLabel();
    $("connection-state").classList.add("online");
    $("connection-state").lastElementChild.textContent =
      groupReadingLabel() || t("connected");
    if (!pending && !visualBuffer.hasPending) {
      if (
        Number.isInteger(s.brightness) &&
        s.brightness >= 1 &&
        s.brightness <= 100
      )
        $("brightness").value = s.brightness;
      if (f.fixed) {
        $("temperature").value = f.min;
        setMode("white");
      }
      if (s.hsv && !s.rgb) {
        const value = hsvRgb(...s.hsv);
        $("color").value = hex(value);
        $("hex").value = hex(value);
        syncRgb(value);
        setMode("color");
      }
      if (s.color_temp) {
        $("temperature").value = s.color_temp;
        setMode("white");
      }
      if (s.rgb) {
        $("color").value = hex(s.rgb);
        $("hex").value = hex(s.rgb);
        syncRgb(s.rgb);
        setMode("color");
      }
      $("effect").value = s.color_flowing ? "Ciclo de color" : "";
      $("timer").value = s.delay_off;
    }
  } else {
    const group = selectedProfiles();
    const partial = group.some((p) => !state.statuses[p.mac]);
    $("power-label").textContent =
      group.length > 1
        ? state.preferences.language === "en"
          ? partial
            ? "Partial"
            : "Mixed"
          : partial
            ? "Parcial"
            : "Mixto"
        : p
          ? t("not_connected")
          : state.preferences.language === "en"
            ? en.connect_to_start
            : "Conecta para empezar";
    $("connection-state").classList.remove("online");
    $("connection-state").lastElementChild.textContent =
      group.length > 1
        ? $("power-label").textContent
        : state.preferences.language === "en"
          ? en.not_connected
          : "Sin conexión";
  }
  if (!pending && !visualBuffer.hasPending) {
    const group = selectedProfiles().length > 1;
    const effectMixed = group && typeof s?.color_flowing !== "boolean";
    $("effect-mixed").hidden = !effectMixed;
    $("effect-mixed").textContent = groupReadingLabel();
    if (effectMixed) $("effect").value = "__mixed";
    const timerMixed = group && !Number.isInteger(s?.delay_off);
    if (timerMixed) {
      $("timer").value = "";
      $("timer").setAttribute("placeholder", groupReadingLabel());
    } else $("timer").removeAttribute("placeholder");
  }
  previewValues();
}
function previewValues() {
  renderCurrentLight();
  $("brightness-output").textContent = $("brightness").value + " %";
  $("temperature-output").textContent = $("temperature").value + " K";
  $("preview-values").textContent = active()
    ? `${mode === "white" ? $("temperature").value + " K" : $("hex").value} / ${$("brightness").value} %`
    : "—";
  if (selectedProfiles().length > 1) {
    const s = status();
    $("brightness-output").textContent =
      Number.isInteger(s?.brightness) &&
      s.brightness >= 1 &&
      s.brightness <= 100
        ? s.brightness + " %"
        : "—";
    $("temperature-output").textContent =
      Number.isInteger(s?.color_temp) && s.color_temp > 0
        ? s.color_temp + " K"
        : "—";
    $("preview-values").textContent =
      groupReadingLabel() || $("preview-values").textContent;
    $("brightness").setAttribute(
      "aria-valuetext",
      $("brightness-output").textContent === "—"
        ? groupReadingLabel()
        : $("brightness-output").textContent,
    );
    $("temperature").setAttribute(
      "aria-valuetext",
      $("temperature-output").textContent === "—"
        ? groupReadingLabel()
        : $("temperature-output").textContent,
    );
  } else {
    $("brightness").removeAttribute("aria-valuetext");
    $("temperature").removeAttribute("aria-valuetext");
  }
  requestDraw();
}
function renderCurrentLight() {
  const s = status(),
    english = state.preferences.language === "en",
    swatch = $("current-light-swatch");
  let value = groupReadingLabel() || (english ? "No reading" : "Sin lectura"),
    color;
  if (s?.rgb || s?.hsv) {
    color = hex(s.rgb || hsvRgb(...s.hsv));
    value = "Color · " + color;
  } else if (s?.color_temp > 0) {
    color = "#FFFFFF";
    value = (english ? "White" : "Blanco") + " · " + s.color_temp + " K";
  } else if (
    s &&
    selectedProfiles().every((p) => /\.mono(?:1|5|b)$/.test(p.model))
  ) {
    color = "#FFFFFF";
    value = (english ? "White" : "Blanco") + " · " + features().min + " K";
  }
  $("current-light-value").textContent = value;
  swatch.hidden = !color;
  swatch.style.backgroundColor = color || "";
}
const commandQueue = new LuzCommandQueue(async ({ action, target, quiet }) => {
  try {
    const outcomes = await api({ op: "control", ...target, action });
    for (const o of outcomes)
      if (o.status) state.statuses[o.mac] = o.status;
      else if (o.error) delete state.statuses[o.mac];
    const failures = outcomes.filter((o) => o.error);
    if (!quiet) {
      feedback(
        failures.map((o) => errorText(o.error)).join("\n") || t("updated"),
        !!failures.length,
      );
      if (failures.length && outcomes.length > 1) {
        const retry = el("button", "small-button retry-button", t("retry"));
        retry.onclick = () => {
          retry.remove();
          for (const o of failures)
            control(o.retry || action, false, { mac: o.mac });
        };
        $("feedback").append(document.createElement("br"), retry);
      }
    }
    return outcomes;
  } catch (error) {
    if (!quiet) feedback(errorText(error), true);
  }
});
function control(action, quiet = false, targets = null) {
  flushSlider();
  const target =
    targets ||
    (selected === "all"
      ? { all: true }
      : selected.startsWith("room:")
        ? { room: selected.slice(5) }
        : { mac: selected });
  if (selectionBusy || !selected) return Promise.resolve();
  pending++;
  setPending();
  if (!quiet) {
    lastAction = Date.now();
    feedback(t("working"));
  }
  const visual = ["brightness", "white", "color"].includes(action.kind);
  return commandQueue
    .push(
      { action, target, quiet },
      visual ? JSON.stringify(target) + ":" + action.kind : null,
    )
    .finally(() => {
      pending--;
      setPending();
      if (!pending) renderStatus();
    });
}
function setPending() {
  for (const id of [
    "power",
    "art-toggle",
    "brightness",
    "temperature",
    "color",
    "hex",
    "hue",
  ])
    $(id).setAttribute("aria-busy", pending > 0);
}
const visualBuffer = new LuzVisualBuffer((action) => control(action));
function schedule(action) {
  visualBuffer.push(action);
}
function flushSlider() {
  visualBuffer.flush();
}
async function reload(epoch = null) {
  const next = await api({ op: "snapshot" });
  if (epoch !== null && !connectionCurrent(epoch)) return false;
  state = next;
  if (!selected) selected = state.profiles.active;
  appearance();
  return true;
}
function renderScenes() {
  $("scenes").replaceChildren();
  state.scenes.forEach((scene, index) => {
    const card = el("article", "scene");
    const art = el("canvas", "scene-art");
    art.width = 73;
    art.height = 83;
    art.setAttribute("aria-hidden", "true");
    const apply = el("button", "scene-apply");
    apply.append(
      el("strong", "", scene.name),
      el(
        "span",
        "",
        `${scene.mode === "white" ? scene.level + " K" : hex(scene.level)} / ${scene.brightness} %`,
      ),
    );
    apply.onclick = () => control({ kind: "scene", value: scene });
    const incompatible = scene.mode === "color" && !features().rgb;
    apply.disabled = !active() || selectionBusy || incompatible;
    if (incompatible) {
      const reason =
        state.preferences.language === "en"
          ? "Color scenes require RGB support on every selected bulb."
          : "Las escenas de color requieren RGB en todas las bombillas seleccionadas.";
      apply.title = reason;
      apply.append(el("small", "input-note", reason));
    }
    const edit = el("button", "scene-edit", "⋯");
    edit.setAttribute(
      "aria-label",
      (state.preferences.language === "en" ? "Edit " : "Editar ") + scene.name,
    );
    edit.onclick = () => openScene(index);
    card.append(art, apply, edit);
    $("scenes").append(card);
    drawScene(art, index);
  });
}
function openDialog(id) {
  dialogEpochs.set(id, (dialogEpochs.get(id) || 0) + 1);
  if (id === "connection-dialog") {
    $("discover").disabled = false;
    $("save-connection").disabled = false;
  }
  $(id).showModal();
}
function maybeShowConnectionGuide() {
  if (
    !state.profiles.devices.length &&
    !state.hidden_startup &&
    !document.querySelector("dialog[open]")
  )
    openDialog("connection-dialog");
}
document
  .querySelectorAll(".close-dialog")
  .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
$("connection-dialog").addEventListener("close", () => {
  connectionEpoch++;
  $("token").value = "";
  $("qr-image").removeAttribute("src");
  $("qr-image").hidden = true;
  $("cloud-devices").replaceChildren();
  $("discover-results").replaceChildren();
  $("connection-feedback").textContent = "";
  invoke("cancel_cloud").catch(() => {});
});
for (const id of ["scene-dialog", "preferences-dialog", "manage-dialog"])
  $(id).addEventListener("close", () =>
    dialogEpochs.set(id, (dialogEpochs.get(id) || 0) + 1),
  );
$("connect").onclick = () => openDialog("connection-dialog");
$("guide-connect").onclick = () => openDialog("connection-dialog");
$("connection-later").onclick = () => $("connection-dialog").close();
$("add-device").onclick = () => {
  $("manage-dialog").close();
  openDialog("connection-dialog");
};
$("help").onclick = () => openDialog("help-dialog");
$("theme").onclick = async () => {
  const preferences = { ...state.preferences, light: !state.preferences.light };
  try {
    await invoke("save_preferences", { preferences });
    state.preferences = preferences;
    appearance();
  } catch (error) {
    feedback(errorText(error), true);
  }
};
$("power").onclick = $("art-toggle").onclick = () =>
  control({ kind: "toggle" });
$("refresh").onclick = () => control({ kind: "status" });
$("brightness").oninput = () => {
  previewValues();
  schedule({ kind: "brightness", value: +$("brightness").value });
};
$("temperature").oninput = () => {
  previewValues();
  schedule({ kind: "white", value: +$("temperature").value });
};
$("white-tab").onclick = () => {
  setMode("white");
  control({ kind: "white", value: +$("temperature").value });
};
$("color-tab").onclick = () => {
  setMode("color");
  control({ kind: "color", value: rgb($("color").value) });
};
$("color").oninput = () => {
  $("hex").value = $("color").value.toUpperCase();
  syncRgb(rgb($("color").value));
  previewValues();
  schedule({ kind: "color", value: rgb($("color").value) });
};
$("hex").onchange = () => {
  try {
    const value = rgb($("hex").value);
    $("color").value = hex(value);
    syncRgb(value);
    previewValues();
    control({ kind: "color", value });
  } catch (error) {
    feedback(errorText(error), true);
  }
};
$("hue").oninput = () => {
  const h = +$("hue").value / 60,
    x = Math.round(255 * (1 - Math.abs((h % 2) - 1)));
  const value =
    h < 1
      ? [255, x, 0]
      : h < 2
        ? [x, 255, 0]
        : h < 3
          ? [0, 255, x]
          : h < 4
            ? [0, x, 255]
            : h < 5
              ? [x, 0, 255]
              : [255, 0, x];
  $("color").value = hex(value);
  $("hex").value = hex(value);
  syncRgb(value);
  previewValues();
  schedule({ kind: "color", value });
};
$("effect").onchange = () =>
  control({ kind: "flow", value: $("effect").value });
$("set-timer").onclick = () => {
  if ($("timer").value !== "")
    control({ kind: "timer", value: +$("timer").value });
};
$("device").onchange = async () => {
  if (selectionBusy) {
    $("device").value = selected;
    return;
  }
  const wanted = $("device").value;
  flushSlider();
  selectionBusy = true;
  $("device").disabled = true;
  renderStatus();
  renderScenes();
  try {
    await commandQueue.idle();
    if (wanted === "all" || wanted.startsWith("room:"))
      await api({ op: "select_target", target: wanted });
    else await api({ op: "select", mac: wanted });
    selected = wanted;
    await reload();
    selectionBusy = false;
    if (wanted === "all" || wanted.startsWith("room:"))
      await control({ kind: "status" }, true);
  } catch (error) {
    feedback(errorText(error), true);
    $("device").value = selected;
  } finally {
    selectionBusy = false;
    $("device").disabled = false;
    renderStatus();
    renderScenes();
  }
};
function connectionMode(qr) {
  connectionEpoch++;
  $("qr-image").removeAttribute("src");
  $("qr-image").hidden = true;
  $("cloud-devices").replaceChildren();
  $("discover-results").replaceChildren();
  $("connection-feedback").textContent = "";
  $("discover").disabled = false;
  $("save-connection").disabled = false;
  $("manual-connection").hidden = qr;
  $("qr-connection").hidden = !qr;
  $("manual-tab").classList.toggle("active", !qr);
  $("qr-tab").classList.toggle("active", qr);
  if (!qr) invoke("cancel_cloud").catch(() => {});
}
$("manual-tab").onclick = () => connectionMode(false);
$("qr-tab").onclick = () => connectionMode(true);
$("connection-form").onsubmit = async (event) => {
  event.preventDefault();
  const epoch = connectionEpoch;
  const token = $("token").value;
  $("save-connection").disabled = true;
  $("connection-feedback").textContent = t("working");
  try {
    await api({
      op: "connect",
      ip: $("ip").value.trim(),
      token,
      name: $("device-name").value,
      room: $("device-room").value,
    });
    if (!connectionCurrent(epoch)) return;
    selected = "";
    if (!(await reload(epoch))) return;
    if (!connectionCurrent(epoch)) return;
    $("connection-dialog").close();
    control({ kind: "status" });
  } catch (error) {
    if (connectionCurrent(epoch))
      $("connection-feedback").textContent = errorText(error);
  } finally {
    if (connectionCurrent(epoch)) $("save-connection").disabled = false;
  }
};
$("discover").onclick = async () => {
  const epoch = connectionEpoch;
  $("discover").disabled = true;
  $("connection-feedback").textContent = t("scanning");
  try {
    const found = await api({ op: "discover" });
    if (!connectionCurrent(epoch)) return;
    $("discover-results").replaceChildren();
    for (const device of found) {
      const b = el("button", "discovered-device", device.ip);
      b.type = "button";
      b.append(el("small", "", device.device_id));
      b.onclick = () => {
        if (!connectionCurrent(epoch)) return;
        $("ip").value = device.ip;
        $("token").focus();
      };
      $("discover-results").append(b);
    }
    $("connection-feedback").textContent = found.length ? "" : t("no_results");
  } catch (error) {
    if (connectionCurrent(epoch))
      $("connection-feedback").textContent = errorText(error);
  } finally {
    if (connectionCurrent(epoch)) $("discover").disabled = false;
  }
};
$("generate-qr").onclick = async () => {
  const epoch = ++connectionEpoch;
  $("qr-image").hidden = true;
  $("cloud-devices").replaceChildren();
  $("connection-feedback").textContent = t("waiting");
  try {
    await invoke("start_cloud", { region: $("region").value, epoch });
  } catch (error) {
    if (connectionCurrent(epoch))
      $("connection-feedback").textContent = errorText(error);
  }
};
function connectionCurrent(epoch) {
  return epoch === connectionEpoch && $("connection-dialog").open;
}
function cloudEvent(payload) {
  const { epoch, event } = payload;
  if (!connectionCurrent(epoch) || $("qr-connection").hidden) return;
  const { kind, data } = event;
  if (kind === "qr") {
    $("qr-image").src = data;
    $("qr-image").hidden = false;
    $("connection-feedback").textContent = t("waiting");
  }
  if (kind === "scanning") $("connection-feedback").textContent = t("scanning");
  if (kind === "error") $("connection-feedback").textContent = errorText(data);
  if (kind === "devices") {
    $("qr-image").hidden = true;
    $("cloud-devices").replaceChildren();
    $("connection-feedback").textContent = data.length ? "" : t("no_results");
    data.forEach((device, index) => {
      const b = el("button", "cloud-device", device.name);
      b.type = "button";
      b.append(el("small", "", device.model));
      b.onclick = async () => {
        if (!connectionCurrent(epoch)) return;
        b.disabled = true;
        try {
          await api({
            op: "cloud_select",
            index,
            room: $("device-room").value,
          });
          if (!connectionCurrent(epoch)) return;
          selected = "";
          if (!(await reload(epoch))) return;
          if (!connectionCurrent(epoch)) return;
          $("connection-dialog").close();
          control({ kind: "status" });
        } catch (error) {
          if (connectionCurrent(epoch)) {
            $("connection-feedback").textContent = errorText(error);
            b.disabled = false;
          }
        }
      };
      $("cloud-devices").append(b);
    });
  }
}
function openScene(index) {
  $("scene-feedback").textContent = "";
  editingScene = index;
  const scene = state.scenes[index];
  $("scene-name").value = scene.name;
  $("scene-mode").value = scene.mode;
  $("scene-brightness").value = scene.brightness;
  $("scene-level").value = scene.mode === "white" ? scene.level : 4400;
  $("scene-color").value =
    scene.mode === "color" ? hex(scene.level) : "#ffffff";
  sceneMode();
  openDialog("scene-dialog");
}
function sceneMode() {
  const color = $("scene-mode").value === "color";
  $("scene-level").hidden = color;
  $("scene-level").required = !color;
  $("scene-color").hidden = !color;
  document.querySelector('label[for="scene-level"]').hidden = color;
}
$("scene-mode").onchange = sceneMode;
function setScenePending(busy) {
  sceneMutationBusy = busy;
  for (const id of ["save-scene", "clear-scene", "import-scenes", "scene-file"])
    $(id).disabled = busy;
  $("scene-form").setAttribute("aria-busy", busy);
}
function sceneWriteBlocked() {
  if (!sceneMutationBusy) return false;
  if ($("scene-dialog").open) $("scene-feedback").textContent = t("scene_wait");
  else feedback(t("scene_wait"));
  return true;
}
$("scene-form").onsubmit = async (event) => {
  event.preventDefault();
  if (sceneWriteBlocked()) return;
  const epoch = dialogEpochs.get("scene-dialog");
  const scenes = structuredClone(state.scenes);
  scenes[editingScene] = {
    name: $("scene-name").value.trim(),
    mode: $("scene-mode").value,
    level:
      $("scene-mode").value === "white"
        ? +$("scene-level").value
        : rgb($("scene-color").value),
    brightness: +$("scene-brightness").value,
  };
  setScenePending(true);
  try {
    await api({ op: "save_scenes", scenes });
    state.scenes = scenes;
    renderScenes();
    if (dialogCurrent("scene-dialog", epoch)) {
      $("scene-dialog").close();
      feedback(t("saved"));
    }
  } catch (error) {
    if (dialogCurrent("scene-dialog", epoch))
      $("scene-feedback").textContent = errorText(error);
  } finally {
    setScenePending(false);
  }
};
$("clear-scene").onclick = async () => {
  if (sceneWriteBlocked()) return;
  if (!confirm(t("empty_confirm"))) return;
  const epoch = dialogEpochs.get("scene-dialog");
  const scenes = structuredClone(state.scenes);
  scenes[editingScene] = {
    name: state.preferences.language === "en" ? "White" : "Blanco",
    mode: "white",
    level: 4000,
    brightness: 100,
  };
  setScenePending(true);
  try {
    await api({ op: "save_scenes", scenes });
    state.scenes = scenes;
    renderScenes();
    if (dialogCurrent("scene-dialog", epoch)) $("scene-dialog").close();
  } catch (error) {
    if (dialogCurrent("scene-dialog", epoch))
      $("scene-feedback").textContent = errorText(error);
  } finally {
    setScenePending(false);
  }
};
$("export-scenes").onclick = async () => {
  try {
    if (await invoke("export_file", { kind: "scenes" })) feedback(t("saved"));
  } catch (error) {
    feedback(errorText(error), true);
  }
};
$("import-scenes").onclick = () => $("scene-file").click();
$("scene-file").onchange = async () => {
  if (sceneWriteBlocked()) return;
  const file = $("scene-file").files[0];
  if (!file) return;
  setScenePending(true);
  try {
    if (file.size > 65536) throw new Error("Archivo demasiado grande");
    state.scenes = await api({ op: "import_scenes", text: await file.text() });
    renderScenes();
    feedback(t("saved"));
  } catch (error) {
    feedback(errorText(error), true);
  } finally {
    $("scene-file").value = "";
    setScenePending(false);
  }
};
$("manage").onclick = () => {
  renderManage();
  openDialog("manage-dialog");
};
function renderManage() {
  $("manage-feedback").textContent = "";
  $("device-list").replaceChildren();
  for (const p of state.profiles.devices) {
    const entry = el("div", "device-entry");
    entry.append(el("p", "entry-title", p.model));
    const name = el("input");
    name.value = p.name;
    name.maxLength = 128;
    name.setAttribute(
      "aria-label",
      state.preferences.language === "en" ? "Name" : "Nombre",
    );
    const room = el("input");
    room.value = p.room;
    room.maxLength = 128;
    room.setAttribute(
      "aria-label",
      state.preferences.language === "en" ? "Room" : "Habitación",
    );
    const actions = el("div", "entry-actions"),
      save = el(
        "button",
        "small-button",
        state.preferences.language === "en" ? "Save" : "Guardar",
      ),
      remove = el("button", "quiet-button", t("remove"));
    save.onclick = async () => {
      const epoch = dialogEpochs.get("manage-dialog");
      try {
        await api({
          op: "rename",
          mac: p.mac,
          name: name.value,
          room: room.value,
        });
        await reload();
        if (dialogCurrent("manage-dialog", epoch)) feedback(t("saved"));
      } catch (error) {
        if (dialogCurrent("manage-dialog", epoch))
          $("manage-feedback").textContent = errorText(error);
      }
    };
    remove.onclick = async () => {
      if (!confirm(t("remove_confirm"))) return;
      const epoch = dialogEpochs.get("manage-dialog");
      try {
        await api({ op: "remove", mac: p.mac });
        selected = "";
        await reload();
        if (dialogCurrent("manage-dialog", epoch)) renderManage();
      } catch (error) {
        if (dialogCurrent("manage-dialog", epoch))
          $("manage-feedback").textContent = errorText(error);
      }
    };
    actions.append(remove, save);
    entry.append(name, room, actions);
    $("device-list").append(entry);
  }
}
const shortcutNames = {
  es: [
    "Encender / apagar",
    "Escena 1",
    "Escena 2",
    "Escena 3",
    "Subir brillo",
    "Bajar brillo",
    "Subir temperatura",
    "Bajar temperatura",
  ],
  en: [
    "Toggle power",
    "Scene 1",
    "Scene 2",
    "Scene 3",
    "Brightness up",
    "Brightness down",
    "Warmer / cooler +",
    "Warmer / cooler −",
  ],
};
$("preferences").onclick = () => {
  const p = state.preferences;
  $("language").value = p.language;
  $("light-theme").checked = p.light;
  $("startup").checked = p.startup;
  $("tray").checked = p.close_to_tray;
  $("brightness-step").value = p.brightness_step;
  $("shortcut-inputs").replaceChildren();
  p.shortcuts.forEach((key, index) => {
    const row = el("div", "shortcut-row"),
      label = el("label", "", shortcutNames[p.language][index]),
      input = el("input");
    input.id = "shortcut-" + index;
    input.value = key;
    input.maxLength = 40;
    label.htmlFor = input.id;
    const detail = el("small", "shortcut-status");
    detail.textContent =
      shortcutStatus(state.shortcut_status?.[index] || "—") +
      (state.shortcut_last?.[index]
        ? " / " + new Date(state.shortcut_last[index]).toLocaleTimeString()
        : "");
    row.append(label, input, detail);
    $("shortcut-inputs").append(row);
  });
  $("preferences-feedback").textContent = "";
  openDialog("preferences-dialog");
};
$("preferences-form").onsubmit = async (event) => {
  event.preventDefault();
  const epoch = dialogEpochs.get("preferences-dialog");
  const preferences = {
    language: $("language").value,
    light: $("light-theme").checked,
    startup: $("startup").checked,
    close_to_tray: $("tray").checked,
    brightness_step: +$("brightness-step").value,
    shortcuts: Array.from({ length: 8 }, (_, i) =>
      $("shortcut-" + i).value.trim(),
    ),
  };
  try {
    await invoke("save_preferences", { preferences });
    state.preferences = preferences;
    await reload();
    if (dialogCurrent("preferences-dialog", epoch)) {
      $("preferences-dialog").close();
      feedback(t("saved"));
    }
  } catch (error) {
    if (dialogCurrent("preferences-dialog", epoch))
      $("preferences-feedback").textContent = errorText(error);
  }
};
$("diagnostic").onclick = async () => {
  try {
    if (await invoke("export_file", { kind: "diagnostic" }))
      feedback(t("saved"));
  } catch (error) {
    feedback(errorText(error), true);
  }
};
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
let drawPending = false;
function requestDraw() {
  if (drawPending) return;
  drawPending = true;
  requestAnimationFrame(() => {
    drawPending = false;
    draw();
  });
}
function draw() {
  const canvas = $("light-art"),
    rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const scale = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(rect.width * scale),
    height = Math.round(rect.height * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const w = rect.width,
    h = rect.height,
    light = state.preferences.light,
    ink =
      mode === "color" && active() && !groupReadingLabel()
        ? rgb($("color").value).join(",")
        : light
          ? "22,22,22"
          : "243,243,243";
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.57,
    cy = h * 0.61,
    r = Math.min(w * 0.195, h * 0.22);
  const brightness =
    selectedProfiles().length > 1
      ? (status()?.brightness ?? 50) / 100
      : +$("brightness").value / 100;
  const isOn = status()?.is_on ?? true;
  const power = isOn ? 0.7 + brightness * 0.3 : 0.35;
  for (let y = 2; y < h; y += 3)
    for (let x = 2; x < w; x += 3) {
      const nx = (x - cx) / r,
        ny = (y - cy) / r,
        dist = Math.hypot(nx, ny);
      let density = 0;
      const halo = Math.exp(-Math.pow((dist - 1.28) / 0.36, 2)) * 0.24 * power;
      density += halo;
      const sphere = nx * nx + ny * ny < 1;
      if (sphere) {
        const normal = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const illumination = Math.max(0, -nx * 0.6 - ny * 0.55 + normal * 0.6);
        density = Math.pow(illumination, 1.4) * 0.78 * power + 0.035;
        const edge = Math.abs(dist - 1);
        if (edge < 0.035) density = 0.9;
      }
      const neck = Math.abs(nx) < 0.36 && ny > 0.83 && ny < 1.32;
      if (neck) {
        density = 0.32;
        if (Math.floor((ny - 0.83) * 35) % 6 < 2) density = 0.8;
      }
      if (Math.abs(nx) < 0.25 && ny > 1.32 && ny < 1.45) density = 0.55;
      if (y < h * 0.35 && x < w * 0.62) density *= 0.12;
      const threshold =
        (bayer[(Math.floor(y / 3) % 4) * 4 + (Math.floor(x / 3) % 4)] + 0.5) /
        16;
      if (density > threshold) {
        ctx.fillStyle = `rgba(${ink},${sphere ? 0.82 : 0.62})`;
        ctx.fillRect(x, y, 1.45, 1.45);
      }
    }
  for (let i = 0; i < 100; i++) {
    const x = ((((Math.sin(i * 127.1 + 6) * 43758.54) % 1) + 1) % 1) * w,
      y = ((((Math.sin(i * 311.7 + 4) * 9341.13) % 1) + 1) % 1) * h;
    if (x < w * 0.5 && y < h * 0.52) continue;
    const size = i % 17 === 0 ? 3 : 1;
    ctx.fillStyle = `rgba(${ink},${i % 7 === 0 ? 0.7 : 0.18})`;
    ctx.fillRect(Math.round(x), Math.round(y), size, size);
  }
  ctx.strokeStyle = `rgba(${ink},.08)`;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 1.95, r * 1.65, r * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();
}
function drawScene(canvas, index) {
  const ctx = canvas.getContext("2d"),
    ink = state.preferences.light ? "22,22,22" : "243,243,243";
  ctx.clearRect(0, 0, 73, 83);
  for (let y = 0; y < 83; y += 3)
    for (let x = 0; x < 73; x += 3) {
      const nx = (x - 36) / 26,
        ny = (y - 42) / 26;
      let density =
        index === 0
          ? Math.max(0, 1 - Math.hypot(nx, ny)) * 0.8
          : index === 1
            ? Math.max(0, 1 - Math.abs(Math.hypot(nx, ny) - 0.6) * 4) * 0.7
            : Math.max(0, 1 - Math.hypot(nx + 0.2, ny + 0.2)) * 0.5;
      if (index === 2 && Math.hypot(nx - 0.2, ny - 0.3) < 0.65) density = 0;
      if (density > (bayer[((y / 3) % 4) * 4 + ((x / 3) % 4)] + 0.5) / 16) {
        ctx.fillStyle = `rgba(${ink},.7)`;
        ctx.fillRect(x, y, 1.4, 1.4);
      }
    }
}
new ResizeObserver(requestDraw).observe($("light-art"));
window
  .matchMedia("(forced-colors: active)")
  .addEventListener("change", requestDraw);
async function init() {
  appearance();
  if (window.__TAURI__) {
    await window.__TAURI__.event.listen("cloud", (e) => cloudEvent(e.payload));
    await window.__TAURI__.event.listen("desktop-error", (e) =>
      feedback(errorText(e.payload), true),
    );
    await window.__TAURI__.event.listen("desktop-result", async (e) => {
      for (const o of e.payload)
        if (o.status) state.statuses[o.mac] = o.status;
        else if (o.error) delete state.statuses[o.mac];
      renderStatus();
      feedback(
        e.payload
          .filter((o) => o.error)
          .map((o) => errorText(o.error))
          .join("\n") || t("updated"),
      );
      const failed = e.payload.filter((o) => o.error && o.retry);
      if (failed.length) {
        const retry = el("button", "small-button retry-button", t("retry"));
        retry.onclick = () => {
          retry.remove();
          for (const o of failed) control(o.retry, false, { mac: o.mac });
        };
        $("feedback").append(document.createElement("br"), retry);
      }
    });
    try {
      await reload();
      if (state.legacy_available && !selected) {
        await api({ op: "migrate_legacy" });
        await reload();
      }
      if (selected) control({ kind: "status" }, true);
      maybeShowConnectionGuide();
    } catch (error) {
      feedback(errorText(error), true);
    }
  }
  setInterval(() => {
    if (
      !pending &&
      !selectionBusy &&
      selected &&
      !document.querySelector("dialog[open]")
    )
      control({ kind: "status" }, true);
  }, 60000);
}
init();

function syncColor(value, preserveAchromaticHue = true) {
  const [r, g, b] = value.map((v) => v / 255),
    max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  let hue = 0;
  if (d) {
    hue =
      max === r
        ? ((g - b) / d) % 6
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
  }
  if (d || !preserveAchromaticHue) $("hue").value = Math.round(hue) % 360;
  $("color").value = hex(value);
  $("hex").value = hex(value);
  ["red", "green", "blue"].forEach((id, i) => ($(id).value = value[i]));
}
function syncRgb(value) {
  syncColor(value);
}
function readRgbChannels() {
  const values = ["red", "green", "blue"].map((id) => String($(id).value));
  if (values.some((v) => !/^\d{1,3}$/.test(v) || +v > 255)) return null;
  return values.map(Number);
}
for (const id of ["red", "green", "blue"])
  $(id).onchange = () => {
    const value = readRgbChannels();
    if (!value) {
      feedback(
        state.preferences.language === "en"
          ? "Enter whole RGB numbers from 0 to 255."
          : "Introduce números RGB enteros de 0 a 255.",
        true,
      );
      return;
    }
    syncColor(value);
    previewValues();
    control({ kind: "color", value });
  };
$("paste-token").onclick = async () => {
  try {
    const text = (await navigator.clipboard.readText()).trim();
    if (text.length > 16384 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))
      throw new Error("Bloque copiado inválido");
    if (/^[0-9a-f]{32}$/i.test(text)) {
      $("token").value = text;
      return;
    }
    const tokens = [...text.matchAll(/^\s*TOKEN\s*:\s*([^\r\n]*)/gim)],
      ips = [...text.matchAll(/^\s*IP\s*:\s*([^\r\n]*)/gim)];
    if (
      tokens.length !== 1 ||
      ips.length > 1 ||
      !/^[0-9a-f]{32}$/i.test(tokens[0][1].trim())
    )
      throw new Error("Copia un token o el bloque de una sola bombilla");
    $("token").value = tokens[0][1].trim();
    if (ips.length) $("ip").value = ips[0][1].trim();
  } catch (error) {
    $("connection-feedback").textContent = errorText(error);
  }
};
$("resize-window").onmousedown = async (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  try {
    await window.__TAURI__.window
      .getCurrentWindow()
      .startResizeDragging("SouthEast");
  } catch {
    feedback(
      state.preferences.language === "en"
        ? "Could not resize the window. If full screen is active, press F11 and try again."
        : "No se pudo cambiar el tamaño. Si está en pantalla completa, pulsa F11 y vuelve a intentarlo.",
      true,
    );
  }
};
$("resize-window").onclick = (event) => {
  if (event.detail !== 0) return;
  feedback(
    state.preferences.language === "en"
      ? "To resize with the keyboard, press Alt+Space and choose Size."
      : "Para cambiar el tamaño con el teclado, pulsa Alt+Espacio y elige Tamaño.",
  );
};
document.addEventListener("keydown", async (event) => {
  if (event.key === "F11") {
    event.preventDefault();
    if (window.__TAURI__) {
      const win = window.__TAURI__.window.getCurrentWindow();
      await win.setFullscreen(!(await win.isFullscreen()));
    }
  } else if (
    event.key === "Escape" &&
    !document.querySelector("dialog[open]") &&
    window.__TAURI__
  ) {
    await window.__TAURI__.window.getCurrentWindow().setFullscreen(false);
  }
});
