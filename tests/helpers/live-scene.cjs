"use strict";
const { harness } = require("./frontend-dom.cjs");
const copy = (value) => JSON.parse(JSON.stringify(value));
function liveHarness() {
  const h = harness();
  let device = {
    is_on: true,
    brightness: 50,
    rgb: [255, 0, 0],
    color_temp: null,
    hsv: null,
    color_flowing: false,
    delay_off: 0,
  };
  const original = copy(device);
  let failSave = false,
    failRestore = false,
    saveHook = null;
  h.setHandler(async (command, args) => {
    const r = args?.request;
    if (command !== "call") return;
    if (r.op === "save_scenes") {
      if (failSave) throw Error("No se pudo reemplazar el archivo");
      if (saveHook) return saveHook(r);
      return;
    }
    if (r.op !== "control") return [];
    const a = r.action;
    if (failRestore && a.kind === "color" && a.value[0] === 255)
      return [{ mac: "A", error: "Restore failed", status: null }];
    if (a.kind === "scene") {
      device.brightness = a.value.brightness;
      device.is_on = true;
      device.rgb = a.value.mode === "color" ? copy(a.value.level) : null;
      const fixed = /\.mono(?:1|5|b)$/.test(
        h.run("state.profiles.devices[0].model"),
      );
      device.color_temp =
        !fixed && a.value.mode === "white" ? a.value.level : null;
    } else if (a.kind === "brightness") device.brightness = a.value;
    else if (a.kind === "color") {
      device.rgb = copy(a.value);
      device.color_temp = null;
    } else if (a.kind === "white") {
      device.rgb = null;
      device.color_temp = a.value;
    } else if (a.kind === "power") device.is_on = a.value;
    return [{ mac: "A", status: copy(device), error: null }];
  });
  return {
    h,
    original,
    device: () => copy(device),
    failSave: (v) => {
      failSave = v;
    },
    failRestore: (v) => {
      failRestore = v;
    },
    setDevice: (v) => {
      device = { ...device, ...v };
    },
    onSave: (fn) => {
      saveHook = fn;
    },
  };
}

module.exports = { liveHarness };
