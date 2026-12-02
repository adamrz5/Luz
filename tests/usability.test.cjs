const test = require("node:test");
const assert = require("node:assert/strict");
const { liveHarness } = require("./helpers/live-scene.cjs");
const { deferred } = require("./helpers/frontend-dom.cjs");

test("dirty scene exit keeps the draft until an explicit decision", async () => {
  const { h } = liveHarness();
  await h.run("openScene(0)");
  h.get("live-scene-name").value = "Nueva lectura";
  const leave = h.run("requestSceneExit()");
  assert.equal(h.get("scene-leave-dialog").open, true);
  h.get("scene-keep-editing").onclick();
  assert.equal(await leave, false);
  assert.equal(h.get("live-scene-name").value, "Nueva lectura");
  assert.ok(h.run("sceneEditSession"));
});
test("save from the exit prompt persists the draft and restores the bulb", async () => {
  const { h, device, original } = liveHarness();
  await h.run("openScene(0)");
  h.get("brightness").value = 34;
  const leave = h.run("requestSceneExit()");
  h.get("scene-leave-save").onclick();
  assert.equal(await leave, true);
  assert.deepEqual(device(), original);
  assert.equal(
    h.calls.find((c) => c.a?.request?.op === "save_scenes").a.request.scenes[0]
      .brightness,
    34,
  );
});
test("pending indicator never confirms an unsuccessful command", async () => {
  const { h } = liveHarness();
  const d = deferred();
  h.setHandler(() => d.promise);
  const task = h.run("control({kind:'brightness',value:20})");
  assert.equal(h.get("operation-state").dataset.phase, "pending");
  d.resolve([{ mac: "A", error: "La bombilla no respondió a tiempo" }]);
  await task;
  assert.equal(h.get("operation-state").dataset.phase, "error");
  assert.match(
    h.get("operation-state").textContent,
    /confirm|respuesta|respond|tiempo/i,
  );
});
test("connection help distinguishes authentication and timeout without claiming an unverified cause", () => {
  const { h } = liveHarness();
  assert.match(
    h.run("connectionAdvice('La bombilla no autenticó la respuesta')"),
    /token/i,
  );
  assert.match(
    h.run("connectionAdvice('La bombilla no respondió a tiempo')"),
    /encendida.*IP|IP.*encendida/i,
  );
  h.run("state.preferences.language='en'");
  assert.match(
    h.run("connectionAdvice('La identidad de la bombilla no coincide')"),
    /IP|identity/,
  );
});
test("a successful read confirms only after the command completes", async () => {
  const { h } = liveHarness();
  await h.run("control({kind:'brightness',value:20})");
  assert.equal(h.get("operation-state").dataset.phase, "confirmed");
  h.run("state.preferences.language='en';renderOperation()");
  assert.match(h.get("operation-state").textContent, /Confirmed/);
});
test("discard from the prompt restores without persisting modified scene", async () => {
  const { h, device, original } = liveHarness();
  await h.run("openScene(0)");
  h.get("brightness").value = 12;
  const leave = h.run("requestSceneExit()");
  h.get("scene-leave-discard").onclick();
  assert.equal(await leave, true);
  assert.deepEqual(device(), original);
  assert.equal(
    h.calls.some((c) => c.a?.request?.op === "save_scenes"),
    false,
  );
});
test("unchanged scene detection does not depend on JSON property order", async () => {
  const { h } = liveHarness();
  h.run(
    "state.scenes[0]={brightness:85,level:4400,mode:'white',name:'Lectura'}",
  );
  await h.run("openScene(0)");
  assert.equal(h.run("sceneHasChanges()"), false);
});
test("closing a dirty editor can keep editing without restoring or closing", async () => {
  const { h } = liveHarness();
  await h.run("openScene(0)");
  h.get("live-scene-name").value = "Keep this draft";
  h.run("globalThis.closed=0;globalThis.shown=0");
  const close = h.run(
    "handleSceneClose({preventDefault(){}},{close:async()=>closed++,show:async()=>shown++})",
  );
  assert.equal(h.get("scene-leave-dialog").open, true);
  h.get("scene-keep-editing").onclick();
  await close;
  assert.equal(h.run("closed"), 0);
  assert.equal(h.run("shown"), 1);
  assert.ok(h.run("sceneEditSession"));
});
test("failed save chosen on exit preserves the draft and keeps the window open", async () => {
  const x = liveHarness();
  await x.h.run("openScene(0)");
  x.h.get("live-scene-name").value = "Keep after failure";
  x.failSave(true);
  const leave = x.h.run("requestSceneExit()");
  x.h.get("scene-leave-save").onclick();
  assert.equal(await leave, false);
  assert.equal(x.h.get("live-scene-name").value, "Keep after failure");
  assert.ok(x.h.run("sceneEditSession"));
});
test("a failed quiet read removes a previous confirmed indicator", async () => {
  const { h } = liveHarness();
  await h.run("control({kind:'brightness',value:20})");
  h.setHandler(async () => [
    { mac: "A", error: "La bombilla no respondió a tiempo" },
  ]);
  await h.run("control({kind:'status'},true)");
  assert.equal(h.get("operation-state").dataset.phase, "error");
});

test("connected bulbs use the top add action and hide initial connection CTA", () => {
  const { h } = liveHarness();
  h.run("renderDevices()");
  assert.equal(h.get("connect").hidden, true);
  assert.equal(h.get("add-light").hidden, false);
  h.get("add-light").onclick();
  assert.equal(h.get("connection-dialog").open, true);
});

test("explicit no-effect action closes even when effect was already none", async () => {
  const { h } = liveHarness();
  h.get("effect").value = "";
  h.get("effects").onclick();
  assert.equal(h.get("effects-dialog").open, true);
  await h.get("stop-effect").onclick();
  assert.equal(h.get("effects-dialog").open, false);
});

test("preference sections switch without discarding edited inputs", () => {
  const { h } = liveHarness();
  h.get("preferences").onclick();
  assert.equal(h.get("shortcut-preferences").hidden, true);
  h.get("language").value = "en";
  h.get("shortcuts-tab").onclick();
  assert.equal(h.get("general-preferences").hidden, true);
  h.get("general-tab").onclick();
  assert.equal(h.get("language").value, "en");
});
test("effect failures remain visible inside the open modal", async () => {
  const { h } = liveHarness();
  h.setHandler(async () => [
    { mac: "A", error: "La bombilla no respondió a tiempo" },
  ]);
  h.get("effects").onclick();
  await h.get("stop-effect").onclick();
  assert.equal(h.get("effects-dialog").open, true);
  assert.match(
    h.get("effects-feedback").textContent,
    /tiempo|timed|reply|respond/i,
  );
});
test("old no-effect completion cannot close a reopened effect dialog", async () => {
  const { h } = liveHarness();
  const response = deferred();
  h.setHandler(() => response.promise);
  h.get("effects").onclick();
  const task = h.get("stop-effect").onclick();
  h.get("effects-dialog").close();
  h.get("effects").onclick();
  response.resolve([
    {
      mac: "A",
      status: {
        is_on: true,
        brightness: 50,
        rgb: [255, 0, 0],
        color_temp: null,
        color_flowing: false,
        delay_off: 0,
      },
    },
  ]);
  await task;
  assert.equal(h.get("effects-dialog").open, true);
});

test("specific command errors use the single operation row", () => {
  const { h } = liveHarness();
  h.run(
    "operation.failed=true;feedback('La bombilla no respondió a tiempo',true);renderOperation()",
  );
  assert.equal(
    h.get("operation-state").textContent,
    "La bombilla no respondió a tiempo",
  );
  assert.equal(
    h.run("document.documentElement.dataset.operationError"),
    "true",
  );
});
