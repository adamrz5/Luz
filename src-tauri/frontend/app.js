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
  sceneEditSession = null,
  sceneEditStarting = false,
  pending = 0,
  selectionBusy = false,
  sceneMutationBusy = false,
  connectionEpoch = 0,
  lastAction = 0;
const operation = { pending: 0, failed: false, confirmed: false };
let feedbackIsError = false;
const colorSelection = { h: 252, s: 0.737, v: 1 };
let colorPointer = null;
let rgbDraft = "";
const en = {
  connect_step_power: "Turn on the bulb and add it in Xiaomi Home.",
  connect_step_network: "Connect the PC and bulb to the same local network.",
  connect_step_verify:
    "Choose QR or enter IP and token, then verify the connection.",
  purpose: "Your space, your light.",
  general: "General",
  appearance: "Appearance and language",
  behavior: "Behavior",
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
  choose_effect: "Choose an effect…",
  turn_off_after: "Turn off in",
  apply: "Apply",
  ready_connect: "It starts with a single bulb.",
  connect: "Connect a bulb",
  refresh: "Refresh status",
  scenes: "Scenes",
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
  refresh: "Actualizar estado",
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
  drawColorSelection();
  $("resize-window").title = $("resize-window").getAttribute("aria-label");
  $("refresh").title = t("refresh");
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
  feedbackIsError = error;
  $("feedback").textContent = text;
  $("feedback").classList.toggle("error", error);
  renderOperation();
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
  if (next !== "color" && !closeRgbDetails(false)) return false;
  mode = next;
  $("white-tab").classList.toggle("active", mode === "white");
  $("color-tab").classList.toggle("active", mode === "color");
  $("white-controls").hidden = mode !== "white";
  $("color-controls").hidden = mode !== "color";
  requestDraw();
  return true;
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
  $("connect").hidden = state.profiles.devices.length > 0;
  $("add-light").hidden = state.profiles.devices.length === 0;
  $("add-light").setAttribute(
    "aria-label",
    sceneText("Añadir otra bombilla", "Add another bulb"),
  );
  $("add-light").title = $("add-light").getAttribute("aria-label");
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
    enabled =
      !!p &&
      !selectionBusy &&
      !sceneEditStarting &&
      (!sceneEditSession || sceneEditSession.phase === "editing");
  const powerMixed =
    selectedProfiles().length > 1 && typeof s?.is_on !== "boolean";
  $("power").setAttribute("role", powerMixed ? "checkbox" : "switch");
  $("power").setAttribute(
    "aria-checked",
    powerMixed ? "mixed" : (s?.is_on ?? false),
  );
  $("power").disabled = !enabled || !!sceneEditSession;
  $("art-toggle").disabled = !enabled || !!sceneEditSession;
  $("refresh").disabled = !enabled;
  $("brightness").disabled = !enabled;
  $("white-tab").disabled = !enabled || f.fixed;
  $("temperature").disabled = !enabled || f.fixed;
  $("color-tab").disabled = !enabled || !f.rgb;
  for (const id of [
    "color",
    "hex",
    "hue",
    "red",
    "green",
    "blue",
    "rgb-details-toggle",
  ])
    $(id).disabled = !enabled || !f.rgb;
  $("color-plane").setAttribute("aria-disabled", String(!enabled || !f.rgb));
  $("color-plane").tabIndex = enabled && f.rgb ? 0 : -1;
  if (!enabled || !f.rgb) colorPointer = null;
  $("effect").disabled = !enabled || !f.effects || !!sceneEditSession;
  $("set-timer").disabled = !enabled || !f.effects || !!sceneEditSession;
  $("timer").disabled = !enabled || !f.effects || !!sceneEditSession;
  $("temperature").min = f.min;
  $("temperature").max = f.max;
  $("effects").hidden = !!p && !f.effects;
  $("effects").disabled = !enabled || !f.effects || !!sceneEditSession;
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
    if (!pending && !visualBuffer.hasPending && !sceneEditSession) {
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
        colorSelection.h = s.hsv[0];
        colorSelection.s = s.hsv[1] / 100;
        colorSelection.v = s.hsv[2] / 100;
        syncColor(value, true, true);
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
  if (!pending && !visualBuffer.hasPending && !sceneEditSession) {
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
  renderSceneEditor();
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
    color = hex(temperatureRgb(s.color_temp));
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
      operation.failed ||=
        !!failures.length ||
        !outcomes.length ||
        outcomes.some((o) => !o.status);
      operation.confirmed = !operation.failed;
    }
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
    if (!quiet) operation.failed = true;
    if (!quiet) feedback(errorText(error), true);
  }
});
function control(action, quiet = false, targets = null, internalScene = false) {
  if (
    !internalScene &&
    (sceneEditStarting ||
      (sceneEditSession && sceneEditSession.phase !== "editing"))
  )
    return Promise.resolve();
  if (
    sceneEditSession &&
    !internalScene &&
    ["scene", "flow", "timer", "toggle", "power"].includes(action.kind)
  )
    return Promise.resolve();
  flushSlider();
  const target =
    targets ||
    sceneEditSession?.target ||
    (selected === "all"
      ? { all: true }
      : selected.startsWith("room:")
        ? { room: selected.slice(5) }
        : { mac: selected });
  if (selectionBusy || !selected) return Promise.resolve();
  pending++;
  if (!quiet) {
    if (!operation.pending) operation.failed = operation.confirmed = false;
    operation.pending++;
  }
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
      if (!quiet) operation.pending--;
      setPending();
      if (!pending) renderStatus();
    });
}
function setPending() {
  renderOperation();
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
function renderOperation() {
  const phase = operation.pending
    ? "pending"
    : operation.failed || feedbackIsError || (operation.confirmed && !status())
      ? "error"
      : operation.confirmed
        ? "confirmed"
        : "idle";
  const copy = {
    pending: ["", ""],
    error: [
      "Sin confirmar. Revisa la conexión y vuelve a intentarlo.",
      "Not confirmed. Check the connection and try again.",
    ],
    confirmed: ["Confirmado por la bombilla.", "Confirmed by the bulb."],
    idle: ["", ""],
  };
  $("operation-state").dataset.phase = phase;
  document.documentElement.dataset.operationError = String(phase === "error");
  $("operation-state").textContent =
    phase === "error" && feedbackIsError
      ? $("feedback").textContent
      : copy[phase][state.preferences.language === "en" ? 1 : 0];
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
    apply.disabled =
      !active() ||
      selectionBusy ||
      incompatible ||
      sceneEditStarting ||
      !!sceneEditSession;
    if (incompatible) {
      const reason =
        state.preferences.language === "en"
          ? "Color scenes require RGB support on every selected bulb."
          : "Las escenas de color requieren RGB en todas las bombillas seleccionadas.";
      apply.title = reason;
      apply.append(el("small", "input-note", reason));
    }
    const edit = el("button", "scene-edit", "⋯");
    apply.setAttribute(
      "aria-label",
      (state.preferences.language === "en"
        ? "Apply scene "
        : "Aplicar escena ") + scene.name,
    );
    apply.append(
      el(
        "small",
        "scene-action-label",
        state.preferences.language === "en" ? "Apply scene" : "Aplicar escena",
      ),
    );
    edit.setAttribute(
      "aria-label",
      (state.preferences.language === "en" ? "Edit " : "Editar ") + scene.name,
    );
    edit.onclick = () => openScene(index);
    edit.disabled =
      sceneEditStarting || !!sceneEditSession || sceneMutationBusy;
    card.append(art, apply, edit);
    $("scenes").append(card);
    drawScene(art, index);
  });
}
function openDialog(id) {
  if (!closeRgbDetails(false)) return;
  dialogEpochs.set(id, (dialogEpochs.get(id) || 0) + 1);
  if (id === "effects-dialog") $("effects-feedback").textContent = "";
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
for (const id of ["preferences-dialog", "manage-dialog"])
  $(id).addEventListener("close", () =>
    dialogEpochs.set(id, (dialogEpochs.get(id) || 0) + 1),
  );
$("add-light").onclick = () => openDialog("connection-dialog");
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
  if (sceneEditSession) sceneEditSession.temperatureTouched = true;
  previewValues();
  schedule({ kind: "white", value: +$("temperature").value });
};
$("white-tab").onclick = () => {
  if (!setMode("white")) return;
  if (sceneEditSession) sceneEditSession.temperatureTouched = true;
  control({ kind: "white", value: +$("temperature").value });
};
$("color-tab").onclick = () => {
  if (!closeRgbDetails(false) || !setMode("color")) return;
  control({ kind: "color", value: rgb($("color").value) });
};
$("color").oninput = () => {
  if ($("color").disabled) return;
  $("hex").value = $("color").value.toUpperCase();
  syncRgb(rgb($("color").value));
  previewValues();
  schedule({ kind: "color", value: rgb($("color").value) });
};
$("hex").onchange = () => {
  if ($("hex").disabled) return;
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
  if ($("hue").disabled) return;
  colorSelection.h = +$("hue").value;
  applyColorSelection(colorSelection.s, colorSelection.v);
};
function drawColorSelection() {
  const { h, s, v } = colorSelection;
  $("hue").value = Math.round(h) % 360;
  $("color-plane").style.backgroundColor = hex(hsvRgb(h, 100, 100));
  $("color-plane-cursor").style.left = s * 100 + "%";
  $("color-plane-cursor").style.top = (1 - v) * 100 + "%";
  $("color-plane-values").textContent =
    sceneText("Saturación", "Saturation") +
    " " +
    Math.round(s * 100) +
    " %, " +
    sceneText("luminosidad", "value") +
    " " +
    Math.round(v * 100) +
    " %";
  $("color-plane").setAttribute(
    "aria-label",
    sceneText(
      "Saturación y luminosidad del color",
      "Color saturation and value",
    ),
  );
  $("color-plane-help").textContent = sceneText(
    "Flechas: saturación y luminosidad. Mayús: pasos de 10 %.",
    "Arrow keys: saturation and value. Shift: 10% steps.",
  );
}
function applyColorSelection(s, v) {
  if ($("hue").disabled) return;
  colorSelection.s = Math.max(0, Math.min(1, s));
  colorSelection.v = Math.max(0, Math.min(1, v));
  const value = hsvRgb(
    colorSelection.h,
    colorSelection.s * 100,
    colorSelection.v * 100,
  );
  syncColor(value, true, true);
  previewValues();
  schedule({ kind: "color", value });
}
function moveColorPointer(event) {
  const box = $("color-plane").getBoundingClientRect();
  if (!box.width || !box.height) return;
  applyColorSelection(
    (event.clientX - box.left) / box.width,
    1 - (event.clientY - box.top) / box.height,
  );
}
$("color-plane").onpointerdown = (event) => {
  if (event.button !== 0 || $("hue").disabled || colorPointer !== null) return;
  event.preventDefault();
  colorPointer = event.pointerId;
  $("color-plane").focus();
  $("color-plane").setPointerCapture(event.pointerId);
  moveColorPointer(event);
};
$("color-plane").onpointermove = (event) => {
  if (colorPointer === event.pointerId && !$("hue").disabled)
    moveColorPointer(event);
};
function endColorPointer(event) {
  if (colorPointer !== event.pointerId) return;
  colorPointer = null;
  if ($("color-plane").hasPointerCapture?.(event.pointerId))
    $("color-plane").releasePointerCapture(event.pointerId);
}
$("color-plane").onpointerup = endColorPointer;
$("color-plane").onpointercancel = endColorPointer;
$("color-plane").onlostpointercapture = endColorPointer;
$("color-plane").onkeydown = (event) => {
  if ($("hue").disabled) return;
  const step = event.shiftKey ? 0.1 : 0.01;
  const offsets = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, step],
    ArrowDown: [0, -step],
  };
  if (!offsets[event.key]) return;
  event.preventDefault();
  applyColorSelection(
    colorSelection.s + offsets[event.key][0],
    colorSelection.v + offsets[event.key][1],
  );
};
$("effects").onclick = () => openDialog("effects-dialog");
async function applyEffectAction(action, closeAfter = false) {
  const epoch = dialogEpochs.get("effects-dialog");
  $("effects-feedback").textContent = t("working");
  const results = await control(action);
  if (!dialogCurrent("effects-dialog", epoch)) return;
  const success = results?.length && results.every((result) => !result.error);
  const errors = results
    ?.filter((result) => result.error)
    .map((result) => errorText(result.error))
    .join("\n");
  const fallback = $("feedback").textContent;
  $("effects-feedback").textContent = success
    ? t("updated")
    : errors ||
      (fallback !== t("working") && fallback) ||
      sceneText(
        "No se pudo confirmar el cambio. Inténtalo de nuevo.",
        "The change could not be confirmed. Try again.",
      );
  $("effects-feedback").classList.toggle("error", !success);
  if (success && closeAfter) $("effects-dialog").close();
}
$("stop-effect").onclick = () =>
  applyEffectAction({ kind: "flow", value: "" }, true);
$("effect").onchange = () =>
  applyEffectAction(
    { kind: "flow", value: $("effect").value },
    $("effect").value === "",
  );
$("set-timer").onclick = () => {
  if ($("timer").value !== "")
    return applyEffectAction({ kind: "timer", value: +$("timer").value });
};
$("device").onchange = async () => {
  if (!closeRgbDetails(false)) {
    $("device").value = selected;
    return;
  }
  colorPointer = null;
  if (selectionBusy || sceneEditStarting || sceneEditSession) {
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
function connectionAdvice(error) {
  const message = String(error?.message || error);
  const english = state.preferences.language === "en";
  if (/token|autentic|authentic|relleno|padding/i.test(message))
    return english
      ? "Check the 32-character miIO token for this bulb. If it was reset, obtain its current token in Xiaomi Home."
      : "Comprueba el token miIO de 32 caracteres de esta bombilla. Si la has restablecido, obtén el token actual desde Xiaomi Home.";
  if (/identidad|identity/i.test(message))
    return english
      ? "This IP replied with a different bulb identity. Search again or check the IP in Xiaomi Home."
      : "Esta IP ha respondido con la identidad de otra bombilla. Busca de nuevo o comprueba la IP en Xiaomi Home.";
  if (/IP inv|invalid IP/i.test(message))
    return english
      ? "Enter the bulb's local IPv4 address, for example 192.168.1.42."
      : "Introduce la dirección IPv4 local de la bombilla, por ejemplo 192.168.1.42.";
  if (/tiempo|respon|conectar|timed|reply|reach/i.test(message))
    return english
      ? "Check that the bulb is powered on, its IP is current and the PC shares its local network. No reply alone does not identify the cause."
      : "Comprueba que esté encendida, que la IP sea actual y que el PC comparta su red local. La falta de respuesta por sí sola no identifica la causa.";
  return english
    ? "Check the bulb's local connection and try again. You can also use Search or Xiaomi QR."
    : "Revisa la conexión local e inténtalo de nuevo. También puedes usar Buscar o QR de Xiaomi.";
}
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
      $("connection-feedback").textContent =
        errorText(error) + " " + connectionAdvice(error);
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
let sceneOpeningPromise = null,
  sceneFinishingPromise = null,
  sceneCloseRequested = false,
  sceneOpeningCancelled = false;
const sceneText = (es, en) => (state.preferences.language === "en" ? en : es);
function sceneTarget() {
  return selected === "all"
    ? { all: true }
    : selected.startsWith("room:")
      ? { room: selected.slice(5) }
      : { mac: selected };
}
function renderSceneEditor() {
  const session = sceneEditSession,
    locked = sceneEditStarting || !!session;
  $("scene-editor").hidden = !session;
  $("scene-save-actions").hidden = !session;
  $("scene-edit-summary").hidden = !session;
  renderOperation();
  $("scene-save-hint").textContent = sceneText(
    "Guarda los cambios y recupera la luz anterior.",
    "Save your changes and restore the previous light.",
  );
  document.documentElement.dataset.sceneEditing = String(locked);
  for (const id of [
    "device",
    "manage",
    "add-light",
    "connect",
    "guide-connect",
    "import-scenes",
    "scene-file",
  ])
    $(id).disabled =
      locked ||
      (id === "device" && selectionBusy) ||
      (["import-scenes", "scene-file"].includes(id) && sceneMutationBusy);
  if (!session) return;
  $("scene-edit-title").textContent =
    sceneText("Editando ", "Editing ") +
    ($("live-scene-name").value.trim() || session.initialScene.name);
  $("scene-edit-note").textContent = sceneText(
    "Cambios sin guardar.",
    "Unsaved changes.",
  );
  const busy = session.phase === "finishing";
  $("scene-editor").setAttribute("aria-busy", busy);
  $("live-scene-label").textContent = sceneText(
    "Editando escena",
    "Editing scene",
  );
  $("live-scene-name").setAttribute(
    "aria-label",
    sceneText("Nombre de la escena", "Scene name"),
  );
  $("live-scene-name").disabled = session.phase !== "editing";
  $("save-live-scene").disabled = busy;
  $("cancel-live-scene").disabled = busy;
  $("save-live-scene").textContent =
    session.phase === "restore-failed"
      ? sceneText("Reintentar restauración", "Retry restoration")
      : sceneText("Guardar cambios", "Save changes");
  $("cancel-live-scene").textContent = sceneText("Cancelar", "Cancel");
  $("save-live-scene").hidden =
    session.phase === "restore-failed" && !session.saved;
  $("cancel-live-scene").hidden =
    session.phase === "restore-failed" && session.saved;
  if (session.phase === "restore-failed" && !session.saved)
    $("cancel-live-scene").textContent = sceneText(
      "Reintentar restauración",
      "Retry restoration",
    );
}
function openScene(index) {
  if (!closeRgbDetails(false)) return Promise.resolve(false);
  if (
    sceneEditStarting ||
    sceneEditSession ||
    sceneMutationBusy ||
    selectionBusy
  ) {
    feedback(
      sceneText(
        "Termina la edición actual antes de abrir otra escena.",
        "Finish the current edit before opening another scene.",
      ),
      true,
    );
    return Promise.resolve();
  }
  const task = beginSceneEdit(index);
  sceneOpeningPromise = task;
  return task.finally(() => {
    if (sceneOpeningPromise === task) sceneOpeningPromise = null;
  });
}
async function beginSceneEdit(index) {
  if (!active() || !state.scenes[index]) {
    feedback(
      sceneText(
        "Conecta una bombilla antes de editar la escena.",
        "Connect a bulb before editing the scene.",
      ),
      true,
    );
    return;
  }
  const target = sceneTarget(),
    profiles = structuredClone(selectedProfiles()),
    scene = structuredClone(state.scenes[index]);
  if (scene.mode === "color" && !features().rgb) {
    feedback(
      sceneText(
        "Esta escena de color necesita bombillas RGB.",
        "This color scene requires RGB bulbs.",
      ),
      true,
    );
    return;
  }
  sceneOpeningCancelled = false;
  flushSlider();
  sceneEditStarting = true;
  renderStatus();
  renderScenes();
  try {
    await commandQueue.idle();
    let outcomes;
    try {
      outcomes = await api({
        op: "control",
        ...target,
        action: { kind: "status" },
      });
    } catch (error) {
      for (const profile of profiles) delete state.statuses[profile.mac];
      throw error;
    }
    for (const profile of profiles) {
      const outcome = Array.isArray(outcomes)
        ? outcomes.find((o) => o.mac === profile.mac)
        : undefined;
      if (outcome?.status && !outcome.error)
        state.statuses[profile.mac] = outcome.status;
      else delete state.statuses[profile.mac];
    }
    const originals = profiles.map((profile) => {
      const outcome = Array.isArray(outcomes)
          ? outcomes.find((o) => o.mac === profile.mac)
          : undefined,
        s = outcome?.status;
      const fixed = selectionFeatures([profile]).fixed;
      if (
        outcome?.error ||
        !s ||
        typeof s.is_on !== "boolean" ||
        !Number.isInteger(s.brightness) ||
        s.brightness < 1 ||
        s.brightness > 100 ||
        !(s.color_temp > 0 || s.rgb || s.hsv || fixed)
      )
        throw Error(
          sceneText(
            "No se pudo leer la luz anterior. Actualiza el estado e inténtalo de nuevo.",
            "Could not read the previous light. Refresh its status and try again.",
          ),
        );
      if (s.color_flowing !== false || s.delay_off !== 0)
        throw Error(
          sceneText(
            "Detén el efecto o temporizador antes de editar una escena.",
            "Stop the effect or timer before editing a scene.",
          ),
        );
      if (s.hsv && !s.rgb)
        throw Error(
          sceneText(
            "Selecciona Color o Blanco antes de editar esta escena para poder restaurar la luz al terminar.",
            "Select Color or White before editing this scene so its previous light can be restored afterwards.",
          ),
        );
      return { profile, status: structuredClone(s) };
    });
    if (sceneCloseRequested || sceneOpeningCancelled) return;
    sceneEditSession = {
      index,
      target,
      originals,
      phase: "editing",
      saved: false,
      initialScene: scene,
      temperatureTouched: false,
    };
    document.querySelector(".control-panel").scrollTop = 0;
    $("live-scene-name").value = scene.name;
    $("live-scene-feedback").textContent = "";
    $("brightness").value = scene.brightness;
    if (scene.mode === "white") $("temperature").value = scene.level;
    else {
      $("color").value = hex(scene.level);
      $("hex").value = hex(scene.level);
      syncRgb(scene.level);
    }
    setMode(scene.mode);
    sceneEditStarting = false;
    renderStatus();
    renderScenes();
    const result = await control(
      { kind: "scene", value: scene },
      false,
      target,
      true,
    );
    if (!result?.length || result.some((o) => o.error))
      $("live-scene-feedback").textContent = sceneText(
        "No se pudo previsualizar la escena. Puedes corregirla o cancelar.",
        "Could not preview the scene. You can adjust it or cancel.",
      );
  } catch (error) {
    feedback(errorText(error), true);
  } finally {
    sceneEditStarting = false;
    renderStatus();
    renderScenes();
  }
}
function finishSceneEdit(save) {
  if (!closeRgbDetails(false)) return Promise.resolve(false);
  if (sceneFinishingPromise) return sceneFinishingPromise;
  const task = completeSceneEdit(save);
  sceneFinishingPromise = task;
  return task.finally(() => {
    if (sceneFinishingPromise === task) sceneFinishingPromise = null;
  });
}
function sceneDraft() {
  const session = sceneEditSession;
  return {
    name: $("live-scene-name").value.trim(),
    mode,
    level:
      mode === "white"
        ? !session.temperatureTouched && session.initialScene.mode === "white"
          ? session.initialScene.level
          : +$("temperature").value
        : rgb($("hex").value),
    brightness: +$("brightness").value,
  };
}
function sceneHasChanges() {
  if (!sceneEditSession || sceneEditSession.saved) return false;
  try {
    const draft = sceneDraft(),
      initial = sceneEditSession.initialScene;
    return (
      draft.name !== initial.name ||
      draft.mode !== initial.mode ||
      draft.brightness !== initial.brightness ||
      JSON.stringify(draft.level) !== JSON.stringify(initial.level)
    );
  } catch {
    return true;
  }
}
let sceneLeavePromise = null,
  sceneLeaveResolve = null;
function chooseSceneExit(choice) {
  $("scene-leave-dialog").close();
  sceneLeaveResolve?.(choice);
}
async function requestSceneExit() {
  if (!closeRgbDetails(false)) return false;
  if (sceneLeavePromise) return sceneLeavePromise;
  if (!sceneHasChanges() || sceneEditSession.phase !== "editing") {
    await finishSceneEdit(false);
    return !sceneEditSession;
  }
  $("scene-leave-title").textContent = sceneText(
    "¿Guardar los cambios de la escena?",
    "Save your scene changes?",
  );
  $("scene-leave-description").textContent = sceneText(
    "Guardar o descartar recuperará la luz anterior. Seguir editando conserva la vista previa.",
    "Saving or discarding restores the previous light. Keep editing preserves your preview.",
  );
  $("scene-leave-save").textContent = sceneText(
    "Guardar cambios",
    "Save changes",
  );
  $("scene-leave-discard").textContent = sceneText(
    "Descartar cambios",
    "Discard changes",
  );
  $("scene-keep-editing").textContent = sceneText(
    "Seguir editando",
    "Keep editing",
  );
  const decision = new Promise((resolve) => {
    sceneLeaveResolve = resolve;
  });
  $("scene-leave-dialog").showModal();
  sceneLeavePromise = (async () => {
    try {
      const choice = await decision;
      if (choice === "keep") return false;
      await finishSceneEdit(choice === "save");
      return !sceneEditSession;
    } finally {
      sceneLeavePromise = sceneLeaveResolve = null;
    }
  })();
  return sceneLeavePromise;
}
$("scene-leave-save").onclick = () => chooseSceneExit("save");
$("scene-leave-discard").onclick = () => chooseSceneExit("discard");
$("scene-keep-editing").onclick = () => chooseSceneExit("keep");
$("scene-leave-dialog").addEventListener("cancel", (event) => {
  event.preventDefault();
  chooseSceneExit("keep");
});
$("live-scene-name").oninput = () => renderSceneEditor();
async function completeSceneEdit(save) {
  const session = sceneEditSession;
  if (!session) return;
  const retryRestore = session.phase === "restore-failed";
  let draft;
  try {
    if (save && !session.saved && !retryRestore) draft = sceneDraft();
  } catch (error) {
    $("live-scene-feedback").textContent = errorText(error);
    return;
  }
  flushSlider();
  session.phase = "finishing";
  renderStatus();
  renderScenes();
  $("live-scene-feedback").textContent = "";
  try {
    await commandQueue.idle();
    if (save && !session.saved && !retryRestore) {
      if (!draft.name || Array.from(draft.name).length > 32)
        throw Error(
          sceneText(
            "El nombre debe tener entre 1 y 32 caracteres.",
            "The name must contain 1 to 32 characters.",
          ),
        );
      const scenes = structuredClone(state.scenes);
      scenes[session.index] = draft;
      await api({ op: "save_scenes", scenes });
      state.scenes = scenes;
      session.saved = true;
    }
  } catch (error) {
    session.phase = "editing";
    $("live-scene-feedback").textContent = errorText(error);
    renderStatus();
    renderScenes();
    return;
  }
  const failures = [];
  for (const { profile, status: s } of session.originals) {
    const actions = [];
    if (s.color_temp && !selectionFeatures([profile]).fixed)
      actions.push({ kind: "white", value: s.color_temp });
    else if (s.rgb || s.hsv)
      actions.push({ kind: "color", value: s.rgb || hsvRgb(...s.hsv) });
    actions.push(
      { kind: "brightness", value: s.brightness },
      { kind: "power", value: s.is_on },
    );
    for (const action of actions) {
      const result = await control(action, true, { mac: profile.mac }, true);
      if (!result?.length || result.some((o) => o.error))
        failures.push(profile.mac);
    }
  }
  if (failures.length) {
    session.phase = "restore-failed";
    $("live-scene-feedback").textContent = sceneText(
      "No se pudo restaurar toda la luz anterior. Reintenta la restauración antes de salir.",
      "Could not restore every previous light. Retry restoration before leaving.",
    );
  } else {
    sceneEditSession = null;
    feedback(
      session.saved
        ? sceneText(
            "Escena guardada. Luz anterior restaurada.",
            "Scene saved. Previous light restored.",
          )
        : sceneText(
            "Edición cancelada. Luz anterior restaurada.",
            "Edit cancelled. Previous light restored.",
          ),
    );
  }
  renderStatus();
  renderScenes();
}
$("save-live-scene").onclick = () => finishSceneEdit(true);
$("cancel-live-scene").onclick = () => requestSceneExit();
async function handleSceneClose(event, window) {
  if (!sceneEditStarting && !sceneEditSession && !sceneFinishingPromise) {
    // Tauri's JS close listener destroys the window unless it is prevented.
    if (state.preferences.close_to_tray) event.preventDefault();
    return;
  }
  event.preventDefault();
  sceneCloseRequested = true;
  try {
    if (sceneOpeningPromise) await sceneOpeningPromise;
    if (sceneFinishingPromise) await sceneFinishingPromise;
    if (sceneEditSession) await requestSceneExit();
    if (!sceneEditSession) await window.close();
    else await window.show();
  } finally {
    sceneCloseRequested = false;
  }
}
function setScenePending(busy) {
  sceneMutationBusy = busy;
  for (const id of ["import-scenes", "scene-file"]) $(id).disabled = busy;
}
function sceneWriteBlocked() {
  if (!sceneMutationBusy && !sceneEditStarting && !sceneEditSession)
    return false;
  feedback(t("scene_wait"));
  return true;
}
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
function preferenceTab(shortcuts) {
  $("general-preferences").hidden = shortcuts;
  $("shortcut-preferences").hidden = !shortcuts;
  $("general-tab").classList.toggle("active", !shortcuts);
  $("shortcuts-tab").classList.toggle("active", shortcuts);
  $("general-tab").setAttribute("aria-pressed", String(!shortcuts));
  $("shortcuts-tab").setAttribute("aria-pressed", String(shortcuts));
}
$("general-tab").onclick = () => preferenceTab(false);
$("shortcuts-tab").onclick = () => preferenceTab(true);
$("preferences").onclick = () => {
  preferenceTab(false);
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
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
let drawPending = false;
let artPointer = { x: 0, y: 0, strength: 0 };
let artSettling = false;
function previewRgb(value, light = false) {
  return value.map((channel) => Math.round(channel * (light ? 0.34 : 1)));
}
function temperatureRgb(kelvin, light = false) {
  // A visual warm-to-cool palette, not a display color-temperature calibration.
  const anchors = light
    ? [
        [1700, [150, 65, 12]],
        [2700, [145, 78, 25]],
        [4000, [126, 79, 38]],
        [6500, [18, 75, 156]],
      ]
    : [
        [1700, [255, 120, 25]],
        [2700, [255, 180, 100]],
        [4000, [255, 195, 115]],
        [6500, [135, 190, 255]],
      ];
  const value = Math.max(1700, Math.min(6500, Number(kelvin) || 4000));
  const end = anchors.findIndex(([temperature]) => temperature >= value);
  const [low, high] =
    end > 0 ? [anchors[end - 1], anchors[end]] : [anchors[0], anchors[0]];
  const amount = high[0] === low[0] ? 0 : (value - low[0]) / (high[0] - low[0]);
  return low[1].map((channel, index) =>
    Math.round(channel + (high[1][index] - channel) * amount),
  );
}
function artGeometry(width, height) {
  const r = Math.max(0, Math.min(width * 0.19, height / 4.2));
  return { cx: width / 2, cy: height / 2, r };
}
function requestDraw() {
  if (drawPending) return;
  drawPending = true;
  requestAnimationFrame(() => {
    drawPending = false;
    if (artSettling) {
      artPointer.strength *= 0.78;
      if (artPointer.strength < 0.01) {
        artPointer.strength = 0;
        artSettling = false;
      }
    }
    draw();
    if (artSettling) requestDraw();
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
      active() && !groupReadingLabel()
        ? (mode === "color"
            ? previewRgb(rgb($("color").value), light)
            : temperatureRgb($("temperature").value, light)
          ).join(",")
        : light
          ? "22,22,22"
          : "243,243,243";
  ctx.clearRect(0, 0, w, h);
  const { cx, cy, r } = artGeometry(w, h);
  $("art-toggle").style.left = `${(canvas.offsetLeft || 0) + cx}px`;
  $("art-toggle").style.top = `${(canvas.offsetTop || 0) + cy}px`;
  const brightness =
    selectedProfiles().length > 1
      ? (status()?.brightness ?? 50) / 100
      : +$("brightness").value / 100;
  const isOn = status()?.is_on ?? true;
  const power = isOn ? 0.7 + brightness * 0.3 : 0.35;
  const whiteOnLight = light && mode === "white";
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
      const threshold =
        (bayer[(Math.floor(y / 3) % 4) * 4 + (Math.floor(x / 3) % 4)] + 0.5) /
        16;
      if (density > threshold) {
        ctx.fillStyle = `rgba(${ink},${sphere ? (whiteOnLight ? 0.96 : 0.82) : whiteOnLight ? 0.78 : 0.62})`;
        const offset = artDotOffset(x, y);
        ctx.fillRect(
          x + offset.x,
          y + offset.y,
          sphere ? (whiteOnLight ? 2.05 : 1.6) : whiteOnLight ? 1.6 : 1.35,
          sphere ? (whiteOnLight ? 2.05 : 1.6) : whiteOnLight ? 1.6 : 1.35,
        );
      }
    }
  for (let i = 0; i < 100; i++) {
    const x = ((((Math.sin(i * 127.1 + 6) * 43758.54) % 1) + 1) % 1) * w,
      y = ((((Math.sin(i * 311.7 + 4) * 9341.13) % 1) + 1) % 1) * h;
    const size = i % 17 === 0 ? 3 : 1;
    ctx.fillStyle = `rgba(${ink},${i % 7 === 0 ? 0.7 : 0.18})`;
    ctx.fillRect(Math.round(x), Math.round(y), size, size);
  }
  ctx.strokeStyle = `rgba(${ink},.08)`;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 1.85, r * 1.45, r * 0.1, 0, 0, Math.PI * 2);
  ctx.stroke();
}
function drawScene(canvas, index) {
  const scene = state.scenes[index];
  const ctx = canvas.getContext("2d"),
    ink = scene
      ? (scene.mode === "color"
          ? previewRgb(scene.level, state.preferences.light)
          : temperatureRgb(scene.level, state.preferences.light)
        ).join(",")
      : state.preferences.light
        ? "22,22,22"
        : "243,243,243";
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
const artSpace = $("light-art").parentElement || $("light-art");
const reducedArtMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
function artDotOffset(x, y) {
  const dx = x - artPointer.x,
    dy = y - artPointer.y;
  const distance = Math.hypot(dx, dy);
  const amount =
    Math.pow(Math.max(0, 1 - distance / 90), 2) * 5 * artPointer.strength;
  return {
    x: distance ? (dx / distance) * amount : 0,
    y: distance ? (dy / distance) * amount : 0,
  };
}
function resetArtPointer() {
  if (reducedArtMotion.matches) artPointer.strength = 0;
  artSettling = artPointer.strength > 0;
  requestDraw();
}
artSpace.addEventListener("pointermove", (event) => {
  if (reducedArtMotion.matches || event.pointerType === "touch") return;
  const rect = $("light-art").getBoundingClientRect();
  artSettling = false;
  artPointer = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    strength: 1,
  };
  requestDraw();
});
artSpace.addEventListener("pointerleave", resetArtPointer);
reducedArtMotion.addEventListener("change", resetArtPointer);
new ResizeObserver(requestDraw).observe($("light-art"));
window
  .matchMedia("(forced-colors: active)")
  .addEventListener("change", requestDraw);
async function init() {
  appearance();
  if (window.__TAURI__) {
    const appWindow = window.__TAURI__.window.getCurrentWindow();
    if (typeof appWindow.onCloseRequested === "function")
      await appWindow.onCloseRequested((event) =>
        handleSceneClose(event, appWindow),
      );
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
      !sceneEditStarting &&
      !sceneEditSession &&
      selected &&
      !document.querySelector("dialog[open]")
    )
      control({ kind: "status" }, true);
  }, 60000);
}
init();

function syncColor(
  value,
  preserveAchromaticHue = true,
  preserveSelection = false,
) {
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
  if (!preserveSelection) {
    if (d || !preserveAchromaticHue) colorSelection.h = hue;
    if (max || !preserveAchromaticHue) colorSelection.s = max ? d / max : 0;
    colorSelection.v = max;
  }
  drawColorSelection();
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
    if ($(id).disabled) return false;
    const value = readRgbChannels();
    if (!value) {
      feedback(
        state.preferences.language === "en"
          ? "Enter whole RGB numbers from 0 to 255."
          : "Introduce números RGB enteros de 0 a 255.",
        true,
      );
      return false;
    }
    rgbDraft = value.join(",");
    if (hex(value) === $("color").value.toUpperCase()) return true;
    syncColor(value);
    previewValues();
    control({ kind: "color", value });
    return true;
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
async function handleKeyboard(event) {
  if (event.key === "Escape" && $("scene-leave-dialog").open) {
    event.preventDefault();
    chooseSceneExit("keep");
    return;
  }
  if (event.key === "Escape" && (sceneEditStarting || sceneEditSession)) {
    event.preventDefault();
    if (sceneEditStarting) sceneOpeningCancelled = true;
    if (sceneOpeningPromise) await sceneOpeningPromise;
    await requestSceneExit();
  } else if (event.key === "F11") {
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
}
document.addEventListener("keydown", handleKeyboard);

// A nonmodal dialog keeps RGB disclosure available on the minimum WebView2.

function closeRgbDetails(restoreFocus = true) {
  if (!$("rgb-details").open) return true;
  const values = ["red", "green", "blue"]
    .map((id) => String($(id).value))
    .join(",");
  if (values !== rgbDraft && $("red").onchange() === false) return false;
  $("rgb-details").close();
  $("rgb-details-toggle").setAttribute("aria-expanded", "false");
  if (restoreFocus) $("rgb-details-toggle").focus();
  return true;
}
$("rgb-details-toggle").onclick = () => {
  if ($("rgb-details-toggle").disabled) return;
  if ($("rgb-details").open) {
    closeRgbDetails();
    return;
  }
  rgbDraft = ["red", "green", "blue"]
    .map((id) => String($(id).value))
    .join(",");
  const rect = $("rgb-details-toggle").getBoundingClientRect();
  $("rgb-details").style.left =
    Math.max(12, Math.min(rect.right - 270, window.innerWidth - 282)) + "px";
  $("rgb-details").style.top =
    Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 154)) + "px";
  $("rgb-details").show();
  $("rgb-details-toggle").setAttribute("aria-expanded", "true");
  $("red").focus();
};
$("rgb-details-close").onclick = () => closeRgbDetails();
$("rgb-details").addEventListener("cancel", (event) => {
  event.preventDefault();
  closeRgbDetails();
});
$("rgb-details").onkeydown = (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeRgbDetails();
  }
};
document.addEventListener("pointerdown", (event) => {
  if (
    $("rgb-details").open &&
    !$("rgb-details").contains(event.target) &&
    !$("rgb-details-toggle").contains(event.target)
  )
    closeRgbDetails(false);
});
