const { test } = require("node:test");
const assert = require("node:assert/strict");
const { harness, deferred } = require("./helpers/frontend-dom.cjs");
const fs = require("node:fs");
const path = require("node:path");

test("visible resize grip starts only a primary-button native resize", async () => {
  const h = harness();
  h.run(
    "globalThis.resizeCalls=[];window.__TAURI__.window.getCurrentWindow=()=>({startResizeDragging:async direction=>resizeCalls.push(direction)})",
  );
  assert.equal(typeof h.get("resize-window").onmousedown, "function");
  let prevented = 0;
  await h.get("resize-window").onmousedown({
    button: 2,
    preventDefault() {
      prevented++;
    },
  });
  assert.deepEqual(Array.from(h.run("resizeCalls")), []);
  await h.get("resize-window").onmousedown({
    button: 0,
    preventDefault() {
      prevented++;
    },
  });
  assert.deepEqual(Array.from(h.run("resizeCalls")), ["SouthEast"]);
  assert.equal(prevented, 1);
  const capability = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "../src-tauri/capabilities/default.json"),
      "utf8",
    ),
  );
  assert.ok(
    capability.permissions.includes("core:window:allow-start-resize-dragging"),
  );
});

test("resize grip explains keyboard resizing and reports native failures in ES and EN", async () => {
  const h = harness();
  assert.equal(typeof h.get("resize-window").onclick, "function");
  h.get("resize-window").onclick({ detail: 0 });
  assert.match(h.get("feedback").textContent, /Alt\+Espacio/);
  h.run(
    "state.preferences.language='en';translate();window.__TAURI__.window.getCurrentWindow=()=>({startResizeDragging:async()=>{throw new Error('denied')}})",
  );
  assert.equal(
    h.get("resize-window").getAttribute("aria-label"),
    "Drag to resize the window",
  );
  h.get("resize-window").onclick({ detail: 0 });
  assert.match(h.get("feedback").textContent, /Alt\+Space/);
  await h.get("resize-window").onmousedown({ button: 0, preventDefault() {} });
  assert.match(h.get("feedback").textContent, /Could not resize/);
});

test("a previous reply cannot reset a newer buffered slider preview", async () => {
  const h = harness(),
    firstReply = deferred();
  let calls = 0;
  h.run("renderStatus()");
  h.setHandler((command, args) => {
    if (command === "call" && args.request.op === "control") {
      calls++;
      return calls === 1
        ? firstReply.promise
        : Promise.resolve([
            {
              mac: "A",
              status: {
                is_on: true,
                brightness: args.request.action.value,
                rgb: [255, 0, 0],
              },
            },
          ]);
    }
    return Promise.resolve([]);
  });
  h.get("brightness").value = "40";
  h.get("brightness").oninput();
  h.run("flushSlider()");
  h.get("brightness").value = "70";
  h.get("brightness").oninput();
  firstReply.resolve([
    { mac: "A", status: { is_on: true, brightness: 40, rgb: [255, 0, 0] } },
  ]);
  await h.run("commandQueue.idle()");
  await Promise.resolve();
  await Promise.resolve();
  try {
    assert.equal(Number(h.get("brightness").value), 70);
    assert.equal(h.run("state.statuses.A.brightness"), 40);
    assert.equal(h.get("current-light-value").textContent, "Color · #FF0000");
  } finally {
    h.run("flushSlider()");
    await h.run("commandQueue.idle()");
  }
  assert.equal(h.run("state.statuses.A.brightness"), 70);
});

test("confirmed light reading stays visible for RGB, HSV and white in both languages", () => {
  const markup = fs.readFileSync(
    path.join(__dirname, "../frontend/index.html"),
    "utf8",
  );
  assert.ok(
    markup.indexOf('id="current-light-value"') <
      markup.indexOf('id="white-controls"'),
  );
  assert.match(
    markup,
    /class="current-light" role="status" aria-live="polite"/,
  );
  const h = harness();
  h.run("renderStatus()");
  assert.equal(h.get("current-light-value").textContent, "Color · #FF0000");
  assert.equal(h.get("current-light-swatch").style.backgroundColor, "#FF0000");
  h.run(
    "state.preferences.language='en';state.statuses.A={is_on:false,brightness:50,rgb:null,hsv:[120,100,50],color_temp:null};renderStatus()",
  );
  assert.equal(h.get("current-light-value").textContent, "Color · #008000");
  h.run(
    "state.statuses.A={is_on:true,brightness:50,rgb:null,hsv:null,color_temp:4000};renderStatus()",
  );
  assert.equal(h.get("current-light-value").textContent, "White · 4000 K");
  h.run("state.preferences.language='es';renderStatus()");
  assert.equal(h.get("current-light-value").textContent, "Blanco · 4000 K");
  h.run("delete state.statuses.A;renderStatus()");
  assert.equal(h.get("current-light-value").textContent, "Sin lectura");
  assert.equal(h.get("current-light-swatch").hidden, true);
  h.run(
    "state.profiles.devices[0].model='yeelink.light.mono1';state.statuses.A={is_on:true,brightness:50,color_temp:null,rgb:null,hsv:null};renderStatus()",
  );
  assert.equal(h.get("current-light-value").textContent, "Blanco · 2700 K");
});

test("confirmed light reading ignores pending previews and distinguishes mixed and partial groups", () => {
  const h = harness();
  h.run(
    "pending=1;setMode('white');$('temperature').value=5000;previewValues()",
  );
  assert.equal(h.get("current-light-value").textContent, "Color · #FF0000");
  h.run(
    "pending=0;selected='all';state.profiles.devices.push({mac:'B',model:'yeelink.light.color5'});state.statuses.B={...state.statuses.A,rgb:[0,0,255]};renderStatus()",
  );
  assert.equal(h.get("current-light-value").textContent, "Mixto");
  assert.equal(h.get("current-light-swatch").hidden, true);
  h.run(
    "state.preferences.language='en';delete state.statuses.B;renderStatus()",
  );
  assert.equal(h.get("current-light-value").textContent, "Partial");
  h.run("state.statuses.B={...state.statuses.A,brightness:1};renderStatus()");
  assert.equal(h.get("current-light-value").textContent, "Color · #FF0000");
});
test("F05 indeterminate effect and timer never claim no effect or a shared timer", () => {
  const h = harness();
  h.run(
    `selected='all';state.profiles.devices=[{mac:'A',model:'yeelink.light.color5'},{mac:'B',model:'yeelink.light.color5'}];state.statuses.B={...state.statuses.A,color_flowing:true,delay_off:10};renderStatus()`,
  );
  assert.equal(h.get("effect").value, "__mixed");
  assert.equal(h.get("effect-mixed").disabled, true);
  assert.equal(h.get("effect-mixed").textContent, "Mixto");
  assert.equal(h.get("timer").value, "");
  assert.equal(h.get("timer").getAttribute("placeholder"), "Mixto");
  h.get("set-timer").onclick();
  assert.equal(h.calls.length, 0);
  h.run(
    "state.preferences.language='en';delete state.statuses.B;renderStatus()",
  );
  assert.equal(h.get("effect-mixed").textContent, "Partial");
  assert.equal(h.get("timer").getAttribute("placeholder"), "Partial");
  h.run("state.statuses.B={...state.statuses.A};renderStatus()");
  assert.equal(h.get("effect").value, "");
  assert.equal(+h.get("timer").value, 0);
  assert.equal(h.get("effect-mixed").hidden, true);
});
test("F05 both off draw uses the off state despite different brightness", () => {
  const h = harness(),
    c = h.get("light-art");
  let fills = 0;
  c.getBoundingClientRect = () => ({ width: 160, height: 120 });
  const ctx = c.getContext();
  ctx.fillRect = () => fills++;
  c.getContext = () => ctx;
  h.run(
    "selected='all';state.profiles.devices=[{mac:'A',model:'yeelink.light.color5'},{mac:'B',model:'yeelink.light.mono1'}];state.statuses.A={is_on:false,brightness:50};state.statuses.B={is_on:false,brightness:1};draw()",
  );
  const off = fills;
  fills = 0;
  h.run("state.statuses.A.is_on=true;state.statuses.B.is_on=true;draw()");
  assert.ok(
    off < fills,
    `off ${off} should draw fewer light pixels than on ${fills}`,
  );
});
test("F05 group readings do not depend on order or previous individual preview", () => {
  for (const previous of ["A", "B"])
    for (const reverse of [false, true])
      for (const isOn of [false, true]) {
        const h = harness();
        h.run(
          `state.profiles.devices=[{mac:'A',model:'yeelink.light.color5'},{mac:'B',model:'yeelink.light.mono1'}];state.statuses.A={is_on:${isOn},brightness:50,rgb:[255,0,0],color_temp:null};state.statuses.B={is_on:${isOn},brightness:1,rgb:null,color_temp:2700};selected='${previous}';renderStatus();selected='all';${reverse ? "state.profiles.devices.reverse();" : ""}renderStatus()`,
        );
        assert.equal(
          h.get("power-label").textContent,
          isOn ? "Encendida" : "Apagada",
        );
        assert.equal(h.get("power").getAttribute("aria-checked"), String(isOn));
        assert.equal(h.get("brightness-output").textContent, "—");
        assert.equal(h.get("temperature-output").textContent, "—");
        assert.equal(h.get("preview-values").textContent, "Mixto");
        assert.equal(h.run("status().is_on"), isOn);
      }
});
test("F05 groups expose common brightness and explicit mixed power and partial readings", () => {
  const h = harness();
  h.run(
    `selected='all';state.profiles.devices=[{mac:'A',model:'yeelink.light.color5'},{mac:'B',model:'yeelink.light.color5'}];state.statuses.B={...state.statuses.A,is_on:false};renderStatus()`,
  );
  assert.equal(h.get("power-label").textContent, "Mixto");
  assert.equal(h.get("brightness-output").textContent, "50 %");
  assert.equal(h.get("power").getAttribute("aria-checked"), "mixed");
  assert.equal(h.get("power").getAttribute("role"), "checkbox");
  h.run("state.statuses.B.is_on=true;renderStatus()");
  assert.equal(h.get("power").getAttribute("role"), "switch");
  assert.equal(h.get("power").getAttribute("aria-checked"), "true");
  h.run("delete state.statuses.B;renderStatus()");
  assert.equal(h.get("preview-values").textContent, "Parcial");
  assert.equal(h.get("brightness-output").textContent, "—");
});
test("F08 scene writes cannot overwrite another pending scene snapshot", async () => {
  const h = harness(),
    d = deferred();
  h.run(
    "state.scenes=[{name:'A',mode:'white',level:4000,brightness:50},{name:'B',mode:'white',level:4000,brightness:50}];openScene(0)",
  );
  let writes = 0;
  h.setHandler(() => (++writes === 1 ? d.promise : Promise.resolve([])));
  h.get("scene-name").value = "A saved";
  const first = h.get("scene-form").onsubmit({ preventDefault() {} });
  h.get("scene-dialog").close();
  h.run("openScene(1)");
  h.get("scene-name").value = "B saved";
  await h.get("scene-form").onsubmit({ preventDefault() {} });
  assert.equal(h.calls.length, 1);
  assert.match(h.get("scene-feedback").textContent, /Espera/);
  d.resolve([]);
  await first;
  h.setHandler(async () => []);
  await h.get("scene-form").onsubmit({ preventDefault() {} });
  assert.deepEqual(
    Array.from(h.calls[1].a.request.scenes, (s) => s.name),
    ["A saved", "B saved"],
  );
});
test("F05 mixed mono RGB groups allow white scenes and explain blocked color", () => {
  const h = harness();
  h.run(
    `selected='all';state.profiles.devices=[{mac:'M',model:'yeelink.light.mono1'},{mac:'C',model:'yeelink.light.color5'}];state.scenes=[{name:'White',mode:'white',level:4000,brightness:50},{name:'Color',mode:'color',level:[255,0,0],brightness:50}]`,
  );
  for (const language of ["es", "en"])
    for (const reverse of [false, true]) {
      h.run(
        `state.preferences.language='${language}';${reverse ? "state.profiles.devices.reverse();" : ""}renderScenes()`,
      );
      const cards = h.get("scenes").children;
      assert.equal(cards[0].children[1].disabled, false);
      assert.equal(cards[1].children[1].disabled, true);
      assert.match(
        cards[1].children[1].title,
        language === "en" ? /every selected bulb/ : /todas las bombillas/,
      );
    }
});
test("T7 Spanish disconnected status is user copy", () => {
  const h = harness();
  h.run("state.statuses={};renderStatus()");
  assert.equal(h.get("power-label").textContent, "Sin conexión");
});
test("T7 current Rust user errors have ES and EN catalog coverage", () => {
  const h = harness(),
    root = path.resolve(__dirname, "..");
  const files = [
    "crates/luz-core/src/storage.rs",
    "crates/luz-core/src/model.rs",
    "crates/luz-core/src/controller.rs",
    "crates/luz-core/src/miio.rs",
    "crates/luz-core/src/cloud.rs",
    "src-tauri/src/service.rs",
    "src-tauri/src/commands.rs",
    "src-tauri/src/desktop.rs",
  ];
  const messages = new Set();
  for (const file of files) {
    const source = fs
      .readFileSync(path.join(root, file), "utf8")
      .split("#[cfg(test)]")[0];
    for (const m of source.matchAll(
      /(?:Err\(|ok_or\(|map_err\(\|_\|\s*)"([^"\n]+)"/g,
    ))
      messages.add(m[1]);
  }
  const missing = [],
    english = new Set([
      "Invalid RC4 key",
      "Invalid Xiaomi session",
      "Invalid Xiaomi nonce",
      "Selection locked",
    ]);
  for (const message of messages) {
    h.run("state.preferences.language='es'");
    assert.equal(h.run(`errorText(${JSON.stringify(message)})`), message);
    h.run("state.preferences.language='en'");
    if (
      !english.has(message) &&
      h.run(`errorText(${JSON.stringify(message)})`) === message
    )
      missing.push(message);
  }
  assert.deepEqual(missing, []);
});
test("F07 switching connection tabs clears invalidated QR presentation", () => {
  const h = harness();
  h.get("connection-dialog").showModal();
  h.get("qr-connection").hidden = false;
  h.run(
    "cloudEvent({epoch:0,event:{kind:'qr',data:'old QR'}});cloudEvent({epoch:0,event:{kind:'devices',data:[{name:'A',model:'color5'}]}})",
  );
  h.get("manual-tab").onclick();
  h.get("qr-tab").onclick();
  assert.equal(h.get("cloud-devices").children.length, 0);
  assert.equal(h.get("qr-image").hidden, true);
  assert.equal(h.get("connection-feedback").textContent, "");
});
test("F08 old scene save or clear never closes or reports into reopened draft", async () => {
  for (const clear of [false, true])
    for (const fail of [false, true]) {
      const h = harness(),
        d = deferred();
      h.run(
        "state.scenes=[{name:'A',mode:'white',level:4000,brightness:50},{name:'B',mode:'white',level:4000,brightness:50}];openScene(0)",
      );
      h.setHandler(() => d.promise);
      const p = clear
        ? h.get("clear-scene").onclick()
        : h.get("scene-form").onsubmit({ preventDefault() {} });
      h.get("scene-dialog").close();
      h.run("openScene(1)");
      h.get("scene-name").value = "new draft";
      if (fail) d.reject("old failure");
      else d.resolve([]);
      await p;
      assert.equal(h.get("scene-dialog").open, true);
      assert.equal(h.get("scene-name").value, "new draft");
      assert.equal(h.get("scene-feedback").textContent, "");
    }
});
test("F08 old preferences completion leaves reopened draft intact", async () => {
  const h = harness(),
    d = deferred();
  h.get("preferences").onclick();
  h.setHandler((c, a) =>
    c === "save_preferences" ? d.promise : Promise.resolve(h.snapshot),
  );
  const p = h.get("preferences-form").onsubmit({ preventDefault() {} });
  h.get("preferences-dialog").close();
  h.get("preferences").onclick();
  h.get("brightness-step").value = "17";
  d.resolve([]);
  await p;
  assert.equal(h.get("preferences-dialog").open, true);
  assert.equal(h.get("brightness-step").value, "17");
});
test("F08 old removal never replaces reopened management inputs", async () => {
  const h = harness(),
    d = deferred();
  h.get("manage").onclick();
  const remove = h.get("device-list").children[0].children[3].children[0];
  h.setHandler((c, a) =>
    a?.request?.op === "remove" ? d.promise : Promise.resolve(h.snapshot),
  );
  const p = remove.onclick();
  h.get("manage-dialog").close();
  h.get("manage").onclick();
  const name = h.get("device-list").children[0].children[1];
  name.value = "new draft";
  d.resolve([]);
  await p;
  assert.equal(h.get("device-list").children[0].children[1], name);
  assert.equal(name.value, "new draft");
});
test("F01 all color routes synchronize hue and gray preserves hue", () => {
  const h = harness();
  h.get("hue").value = "252";
  h.run("renderStatus()");
  assert.equal(+h.get("hue").value, 0);
  h.get("hex").value = "#00FF00";
  h.get("hex").onchange();
  assert.equal(+h.get("hue").value, 120);
  h.get("hex").value = "#808080";
  h.get("hex").onchange();
  assert.equal(+h.get("hue").value, 120);
});
test("F02 malformed RGB channels do not emit IPC or mutate color", () => {
  for (const bad of ["12.5", "", "NaN", "Infinity", "-1", "256", "1e2"]) {
    const h = harness();
    h.get("red").value = bad;
    h.get("green").value = "0";
    h.get("blue").value = "255";
    const old = h.get("color").value;
    assert.doesNotThrow(() => h.get("red").onchange());
    assert.equal(h.get("color").value, old, bad);
    assert.equal(h.calls.length, 0);
  }
});
test("F05 group features independent of profile order", () => {
  const h = harness();
  h.run(
    `selected='all';state.profiles.devices=[{mac:'M',model:'yeelink.light.mono1'},{mac:'C',model:'yeelink.light.color5'}]`,
  );
  const a = h.run("JSON.stringify(features())");
  h.run("state.profiles.devices.reverse()");
  assert.equal(h.run("JSON.stringify(features())"), a);
});
test("F07 discovery response cannot change reopened connection", async () => {
  const h = harness(),
    d = deferred();
  h.setHandler(() => d.promise);
  h.get("connection-dialog").showModal();
  const p = h.get("discover").onclick();
  h.get("connection-dialog").close();
  h.get("connection-dialog").showModal();
  h.get("connection-feedback").textContent = "new";
  d.resolve([{ ip: "127.0.0.1" }]);
  await p;
  assert.equal(h.get("connection-feedback").textContent, "new");
  assert.equal(h.get("discover-results").children.length, 0);
});
test("F08 scene save error remains visible inside its modal", async () => {
  const h = harness();
  h.run(
    `state.scenes=[{name:'A',mode:'white',level:4000,brightness:50}];openScene(0)`,
  );
  h.setHandler(async () => {
    throw "No se pudo reemplazar el archivo";
  });
  await h.get("scene-form").onsubmit({ preventDefault() {} });
  assert.match(h.get("scene-feedback").textContent, /archivo|file/);
  assert.equal(h.get("scene-dialog").open, true);
});
test("F09 selection blocks control before waiting for existing queue", async () => {
  const h = harness(),
    d = deferred();
  h.setHandler((c, a) =>
    a?.request?.op === "snapshot" ? Promise.resolve(h.snapshot) : d.promise,
  );
  const active = h.run(`control({kind:'brightness',value:40})`);
  h.get("device").value = "B";
  const selection = h.get("device").onchange();
  assert.equal(h.get("brightness").disabled, true);
  await h.run(`control({kind:'brightness',value:70})`);
  assert.equal(h.calls.length, 1);
  d.resolve([]);
  await active;
  await selection;
});
test("F03 cloud and desktop errors translated", () => {
  const h = harness();
  h.run(`state.preferences.language='en'`);
  h.get("connection-dialog").open = true;
  h.get("qr-connection").hidden = false;
  h.run(
    `cloudEvent({epoch:connectionEpoch,event:{kind:'error',data:'El QR ha caducado. Genera otro QR'}})`,
  );
  assert.match(h.get("connection-feedback").textContent, /expired/);
});
test("T7 empty visible startup opens connection without network", () => {
  const h = harness();
  h.run(`state.profiles.devices=[];maybeShowConnectionGuide()`);
  assert.equal(h.get("connection-dialog").open, true);
  assert.equal(h.calls.length, 0);
});
test("T7 guide respects profiles hidden startup and another modal", () => {
  for (const setup of [
    "",
    "state.profiles.devices=[];state.hidden_startup=true",
    "state.profiles.devices=[];$('scene-dialog').showModal()",
  ]) {
    const h = harness();
    h.run(setup);
    h.run("maybeShowConnectionGuide()");
    assert.equal(h.get("connection-dialog").open, false);
  }
});
test("F07 QR generation carries epoch and rejects old events", async () => {
  const h = harness();
  h.get("connection-dialog").showModal();
  h.get("qr-connection").hidden = false;
  await h.get("generate-qr").onclick();
  assert.equal(h.calls[0].a.epoch, 1);
  h.run(`cloudEvent({epoch:0,event:{kind:'qr',data:'stale'}})`);
  assert.notEqual(h.get("qr-image").src, "stale");
  h.run(`cloudEvent({epoch:1,event:{kind:'qr',data:'current'}})`);
  assert.equal(h.get("qr-image").src, "current");
});
test("T7 English errors preserve contextual details and normalize Error", () => {
  const h = harness();
  h.run("state.preferences.language='en'");
  assert.match(
    h.run("errorText(new Error('No se pudo reemplazar el archivo'))"),
    /replace.*file/i,
  );
  assert.equal(
    h.run("errorText('No se pudo registrar el atajo: Ctrl+Alt+8')"),
    "Could not register the shortcut: Ctrl+Alt+8",
  );
  assert.equal(
    h.run("errorText('unknown useful detail')"),
    "unknown useful detail",
  );
});
test("T7 effects, shortcut statuses and accessibility translate without changing values", () => {
  const h = harness();
  h.run("state.preferences.language='en';translate()");
  assert.equal(
    h.get("qr-image").getAttribute("alt"),
    "QR to authorize Xiaomi access",
  );
  const ocean = h.translated.find((e) => e.dataset.i18n === "ocean");
  assert.equal(ocean.textContent, "Ocean");
  assert.equal(ocean.value, "Océano");
  assert.equal(
    h.get("art-toggle").getAttribute("aria-label"),
    "Toggle bulb power",
  );
  assert.equal(h.run("shortcutStatus('occupied')"), "Unavailable");
  h.run("state.preferences.language='es';translate()");
  assert.equal(
    h.get("qr-image").getAttribute("alt"),
    "QR para autorizar el acceso a Xiaomi",
  );
  assert.equal(ocean.textContent, "Océano");
  assert.equal(h.run("shortcutStatus('registered')"), "Registrado");
});
test("F06 pending power stays confirmed and aria-busy clears on success and error", async () => {
  for (const reject of [false, true]) {
    const h = harness(),
      d = deferred();
    h.run("renderStatus()");
    const before = h.get("power").getAttribute("aria-checked");
    h.setHandler(() => d.promise);
    const p = h.run("control({kind:'toggle'})");
    assert.equal(before, "true");
    assert.equal(h.get("power").getAttribute("aria-checked"), before);
    assert.equal(h.get("power").getAttribute("aria-busy"), "true");
    if (reject) d.reject("network");
    else
      d.resolve([
        {
          mac: "A",
          status: {
            is_on: false,
            brightness: 50,
            rgb: [255, 0, 0],
            color_temp: null,
            color_flowing: false,
            delay_off: 0,
          },
        },
      ]);
    await p;
    assert.equal(h.get("power").getAttribute("aria-busy"), "false");
    assert.equal(
      h.get("power").getAttribute("aria-checked"),
      reject ? "true" : "false",
    );
  }
});
test("F01 color picker RGB hue and readback share synchronized channels", async () => {
  const h = harness();
  h.get("color").value = "#0000FF";
  h.get("color").oninput();
  assert.equal(+h.get("hue").value, 240);
  assert.equal(+h.get("blue").value, 255);
  h.get("red").value = "0";
  h.get("green").value = "255";
  h.get("blue").value = "0";
  h.get("green").onchange();
  assert.equal(+h.get("hue").value, 120);
  assert.equal(h.get("hex").value, "#00FF00");
  await h.run("commandQueue.idle()");
  await Promise.resolve();
  h.run("state.statuses.A.rgb=[255,0,0];renderStatus()");
  assert.equal(+h.get("hue").value, 0);
});
test("F05 group capabilities and mixed partial states are order independent", () => {
  const h = harness();
  h.run(
    `selected='all';state.profiles.devices=[{mac:'A',model:'yeelink.light.color5'},{mac:'B',model:'yeelink.light.ct2'}];state.statuses.B={...state.statuses.A,brightness:80};renderStatus()`,
  );
  assert.equal(h.get("color-tab").disabled, true);
  assert.equal(+h.get("temperature").min, 2700);
  assert.match(h.get("capability-note").textContent, /comunes/);
  assert.equal(h.get("power-label").textContent, "Encendida");
  assert.equal(h.get("connection-state").lastElementChild.textContent, "Mixto");
  h.run(
    "state.profiles.devices.reverse();delete state.statuses.B;renderStatus()",
  );
  assert.equal(h.get("power-label").textContent, "Parcial");
  assert.equal(h.get("color-tab").disabled, true);
  assert.equal(+h.get("temperature").min, 2700);
});
test("F07 old snapshot cannot replace state or close new modal", async () => {
  const h = harness(),
    d = deferred();
  let reading;
  const started = new Promise((resolve) => (reading = resolve));
  h.get("connection-dialog").showModal();
  h.get("token").value = "0".repeat(32);
  h.setHandler((c, a) => {
    if (a?.request?.op === "snapshot") {
      reading();
      return d.promise;
    }
    return Promise.resolve([]);
  });
  const p = h.get("connection-form").onsubmit({ preventDefault() {} });
  await started;
  h.get("connection-dialog").close();
  h.get("connection-dialog").showModal();
  h.get("connection-feedback").textContent = "new";
  d.resolve({ ...h.snapshot, profiles: { active: "OLD", devices: [] } });
  await p;
  assert.equal(h.run("state.profiles.active"), "A");
  assert.equal(h.get("connection-dialog").open, true);
  assert.equal(h.get("connection-feedback").textContent, "new");
});
test("T7 guide can be deferred and reopened using Connect", () => {
  const h = harness();
  h.run("state.profiles.devices=[];maybeShowConnectionGuide()");
  h.get("connection-later").onclick();
  assert.equal(h.get("connection-dialog").open, false);
  h.get("connect").onclick();
  assert.equal(h.get("connection-dialog").open, true);
  assert.equal(
    h.calls.filter(
      (c) => c.c === "start_cloud" || c.a?.request?.op === "discover",
    ).length,
    0,
  );
});
test("F07 deferred QR selection cannot close reopened dialog", async () => {
  const h = harness(),
    d = deferred();
  h.get("connection-dialog").showModal();
  h.get("qr-connection").hidden = false;
  h.run(
    "cloudEvent({epoch:0,event:{kind:'devices',data:[{name:'A',model:'color5'}]}})",
  );
  h.setHandler(() => d.promise);
  const p = h.get("cloud-devices").children[0].onclick();
  h.get("connection-dialog").close();
  h.get("connection-dialog").showModal();
  h.get("connection-feedback").textContent = "new";
  d.reject("old failure");
  await p;
  assert.equal(h.get("connection-feedback").textContent, "new");
  assert.equal(h.get("connection-dialog").open, true);
});
test("T8 DPR sets absolute transform and only resizes on size changes", () => {
  const h = harness(),
    c = h.get("light-art"),
    transforms = [];
  let resizes = 0;
  c.getBoundingClientRect = () => ({ width: 80, height: 60 });
  const ctx = c.getContext();
  ctx.setTransform = (...a) => transforms.push(a);
  c.getContext = () => ctx;
  for (const k of ["width", "height"]) {
    let v = k === "width" ? 80 : 60;
    Object.defineProperty(c, k, {
      get: () => v,
      set: (n) => {
        v = n;
        resizes++;
      },
    });
  }
  h.run("devicePixelRatio=2;draw();draw()");
  assert.equal(resizes, 2);
  assert.deepEqual(transforms, [
    [2, 0, 0, 2, 0, 0],
    [2, 0, 0, 2, 0, 0],
  ]);
  h.run("devicePixelRatio=1.25;draw()");
  assert.equal(resizes, 4);
  assert.equal(c.width, 100);
  assert.equal(c.height, 75);
});
test("T8 100 synchronous inputs coalesce to one frame", () => {
  const h = harness();
  let draws = 0,
    resizes = 0;
  const c = h.get("light-art");
  c.getBoundingClientRect = () => {
    draws++;
    return { width: 80, height: 60 };
  };
  for (const k of ["width", "height"]) {
    let v = k === "width" ? 80 : 60;
    Object.defineProperty(c, k, {
      get: () => v,
      set: (n) => {
        resizes++;
        v = n;
      },
    });
  }
  for (let i = 0; i < 100; i++) {
    h.get("brightness").value = String(i + 1);
    h.get("brightness").oninput();
  }
  assert.equal(draws, 0);
  h.frame();
  assert.equal(draws, 1);
  assert.equal(resizes, 0);
  assert.equal(h.get("brightness-output").textContent, "100 %");
});
