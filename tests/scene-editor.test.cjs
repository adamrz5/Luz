"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { liveHarness } = require("./helpers/live-scene.cjs");
const { harness, deferred } = require("./helpers/frontend-dom.cjs");
test("scene editing uses main controls, saves draft then restores original bulb", async () => {
  const { h, original, device } = liveHarness();
  await h.run("openScene(1)");
  assert.equal(h.get("scene-dialog").open, false);
  assert.equal(h.get("scene-editor").hidden, false);
  assert.equal(h.get("device").disabled, true);
  h.get("brightness").value = 37;
  h.get("brightness").oninput();
  h.run("flushSlider()");
  await h.run("commandQueue.idle()");
  h.get("live-scene-name").value = "Live scene";
  await h.run("finishSceneEdit(true)");
  const saved = h.calls.find((c) => c.a?.request?.op === "save_scenes");
  assert.equal(saved.a.request.scenes[1].brightness, 37);
  assert.equal(saved.a.request.scenes[1].name, "Live scene");
  assert.deepEqual(device(), original);
  assert.equal(h.get("scene-editor").hidden, true);
});
test("cancel restores without persisting scenes", async () => {
  const { h, original, device } = liveHarness();
  await h.run("openScene(0)");
  await h.run("finishSceneEdit(false)");
  assert.deepEqual(device(), original);
  assert.equal(
    h.calls.some((c) => c.a?.request?.op === "save_scenes"),
    false,
  );
});
test("failed save preserves editable draft and preview until cancel", async () => {
  const x = liveHarness();
  await x.h.run("openScene(1)");
  x.failSave(true);
  x.h.get("live-scene-name").value = "Keep draft";
  await x.h.run("finishSceneEdit(true)");
  assert.equal(x.h.get("scene-editor").hidden, false);
  assert.equal(x.h.get("live-scene-name").value, "Keep draft");
  assert.match(
    x.h.get("live-scene-feedback").textContent,
    /replace|reemplazar/i,
  );
  await x.h.run("finishSceneEdit(false)");
  assert.deepEqual(x.device(), x.original);
});
test("failed restoration keeps session and can retry without saving twice", async () => {
  const x = liveHarness();
  await x.h.run("openScene(1)");
  x.failRestore(true);
  await x.h.run("finishSceneEdit(true)");
  assert.equal(x.h.get("scene-editor").hidden, false);
  assert.match(x.h.get("live-scene-feedback").textContent, /restor|restaur/i);
  x.failRestore(false);
  await x.h.run("finishSceneEdit(true)");
  assert.equal(
    x.h.calls.filter((c) => c.a?.request?.op === "save_scenes").length,
    1,
  );
  assert.deepEqual(x.device(), x.original);
});
test("running effect blocks preview before any mutation", async () => {
  const x = liveHarness();
  x.setDevice({ color_flowing: true });
  await x.h.run("openScene(1)");
  assert.equal(
    x.h.calls.filter(
      (c) =>
        c.a?.request?.op === "control" && c.a.request.action.kind !== "status",
    ).length,
    0,
  );
  assert.match(x.h.get("feedback").textContent, /effect|efecto/i);
});

test("failed initial reads clear stale confirmed status without previewing", async () => {
  for (const failure of ["error", "missing", "throw"]) {
    const h = harness();
    h.setHandler(async () => {
      if (failure === "throw") throw Error("La bombilla no respondió a tiempo");
      return failure === "missing"
        ? []
        : [
            {
              mac: "A",
              status: null,
              error: "La bombilla no respondió a tiempo",
            },
          ];
    });
    await h.run("openScene(1)");
    assert.equal(h.run("state.statuses.A"), undefined);
    assert.match(
      h.get("current-light-value").textContent,
      /Sin lectura|No reading/,
    );
    assert.match(
      h.get("connection-state").lastElementChild.textContent,
      /Sin conexión|Not connected/,
    );
    assert.equal(
      h.calls.filter(
        (c) =>
          c.a?.request?.op === "control" &&
          c.a.request.action.kind !== "status",
      ).length,
      0,
    );
  }
});

test("a partial initial read updates successful MACs and clears failed MACs", async () => {
  const h = harness();
  h.run(
    "state.profiles={active:'A',devices:[{mac:'A',model:'yeelink.light.color5'},{mac:'B',model:'yeelink.light.color5'}]};selected='all';state.statuses.B=structuredClone(state.statuses.A)",
  );
  h.setHandler(async () => [
    {
      mac: "A",
      status: {
        is_on: true,
        brightness: 27,
        color_temp: 3000,
        rgb: null,
        color_flowing: false,
        delay_off: 0,
      },
      error: null,
    },
    { mac: "B", status: null, error: "Offline" },
  ]);
  await h.run("openScene(0)");
  assert.equal(h.run("state.statuses.A.brightness"), 27);
  assert.equal(h.run("state.statuses.B"), undefined);
  assert.match(h.get("current-light-value").textContent, /Parcial|Partial/);
  assert.equal(
    h.calls.filter(
      (c) =>
        c.a?.request?.op === "control" && c.a.request.action.kind !== "status",
    ).length,
    0,
  );
});
test("HSV original without exact restoration support blocks preview", async () => {
  const x = liveHarness();
  x.setDevice({ rgb: null, color_temp: null, hsv: [240, 80, 50] });
  await x.h.run("openScene(1)");
  assert.equal(
    x.h.calls.filter(
      (c) =>
        c.a?.request?.op === "control" && c.a.request.action.kind !== "status",
    ).length,
    0,
  );
  assert.match(x.h.get("feedback").textContent, /Color.*White|Color.*Blanco/);
});
test("saving an untouched white scene preserves a temperature coerced by the slider step", async () => {
  const x = liveHarness();
  x.h.run("state.scenes[0].level=2691");
  await x.h.run("openScene(0)");
  x.h.get("temperature").value = 2700;
  await x.h.run("finishSceneEdit(true)");
  assert.equal(
    x.h.calls.find((c) => c.a?.request?.op === "save_scenes").a.request
      .scenes[0].level,
    2691,
  );
});
test("moving the temperature slider explicitly saves the new temperature", async () => {
  const x = liveHarness();
  x.h.run("state.scenes[0].level=2691");
  await x.h.run("openScene(0)");
  x.h.get("temperature").value = 2700;
  x.h.get("temperature").oninput();
  await x.h.run("finishSceneEdit(true)");
  assert.equal(
    x.h.calls.find((c) => c.a?.request?.op === "save_scenes").a.request
      .scenes[0].level,
    2700,
  );
});

test("Escape cancels the edit instead of leaving fullscreen", async () => {
  const x = liveHarness();
  await x.h.run("openScene(1)");
  await x.h.run("handleKeyboard({key:'Escape',preventDefault(){}})");
  assert.deepEqual(x.device(), x.original);
  assert.equal(x.h.get("scene-editor").hidden, true);
});
test("Escape while reading the original light prevents any later preview", async () => {
  const h = harness(),
    d = deferred();
  h.setHandler(() => d.promise);
  const opening = h.run("openScene(1)");
  const cancelling = h.run("handleKeyboard({key:'Escape',preventDefault(){}})");
  d.resolve([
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
      error: null,
    },
  ]);
  await Promise.all([opening, cancelling]);
  assert.equal(
    h.calls.filter(
      (c) =>
        c.a?.request?.op === "control" && c.a.request.action.kind !== "status",
    ).length,
    0,
  );
  assert.equal(h.get("scene-editor").hidden, true);
});
test("closing the window waits for restoration and keeps retry visible on failure", async () => {
  const x = liveHarness();
  await x.h.run("openScene(1)");
  x.failRestore(true);
  x.h.run("globalThis.closeCalls={prevented:0,closed:0,shown:0}");
  await x.h.run(
    "handleSceneClose({preventDefault(){closeCalls.prevented++}},{close:async()=>closeCalls.closed++,show:async()=>closeCalls.shown++})",
  );
  assert.equal(x.h.run("closeCalls.closed"), 0);
  assert.equal(x.h.run("closeCalls.shown"), 1);
  x.failRestore(false);
  await x.h.run(
    "handleSceneClose({preventDefault(){closeCalls.prevented++}},{close:async()=>closeCalls.closed++,show:async()=>closeCalls.shown++})",
  );
  assert.equal(x.h.run("closeCalls.closed"), 1);
  assert.deepEqual(x.device(), x.original);
});
test("cancel remains possible after invalid HEX input", async () => {
  const x = liveHarness();
  await x.h.run("openScene(1)");
  x.h.get("hex").value = "#invalid";
  await x.h.run("finishSceneEdit(false)");
  assert.deepEqual(x.device(), x.original);
});
test("fixed-white mono restores brightness and off state without a white command", async () => {
  const x = liveHarness();
  x.h.run("state.profiles.devices[0].model='yeelink.light.mono1'");
  x.setDevice({ is_on: false, brightness: 17, rgb: null, color_temp: null });
  await x.h.run("openScene(0)");
  const start = x.h.calls.length;
  await x.h.run("finishSceneEdit(false)");
  const actions = x.h.calls
    .slice(start)
    .filter((c) => c.a?.request?.op === "control")
    .map((c) => c.a.request.action);
  assert.deepEqual(
    actions.map((a) => a.kind),
    ["brightness", "power"],
  );
  assert.equal(actions.at(-1).value, false);
  assert.equal(x.device().brightness, 17);
  assert.equal(x.device().is_on, false);
  assert.equal(x.device().color_temp, null);
});
test("ordinary close preserves the configured tray policy", async () => {
  const h = harness();
  h.run("globalThis.prevented=0;state.preferences.close_to_tray=true");
  await h.run("handleSceneClose({preventDefault(){prevented++}},{})");
  assert.equal(h.run("prevented"), 1);
  h.run("state.preferences.close_to_tray=false");
  await h.run("handleSceneClose({preventDefault(){prevented++}},{})");
  assert.equal(h.run("prevented"), 1);
});
test("close during the initial read aborts preview before closing", async () => {
  const h = harness(),
    d = deferred();
  h.setHandler(() => d.promise);
  const opening = h.run("openScene(0)");
  h.run("globalThis.closed=0;globalThis.prevented=0");
  const closing = h.run(
    "handleSceneClose({preventDefault(){prevented++}},{close:async()=>closed++,show:async()=>{}})",
  );
  d.resolve([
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
      error: null,
    },
  ]);
  await Promise.all([opening, closing]);
  assert.equal(h.run("closed"), 1);
  assert.equal(h.run("prevented"), 1);
  assert.equal(
    h.calls.filter(
      (c) =>
        c.a?.request?.op === "control" && c.a.request.action.kind !== "status",
    ).length,
    0,
  );
});
test("changing the selector during a live edit cannot change its target", async () => {
  const x = liveHarness();
  await x.h.run("openScene(1)");
  x.h.get("device").value = "B";
  await x.h.get("device").onchange();
  assert.equal(x.h.run("selected"), "A");
  x.h.get("brightness").value = 71;
  x.h.get("brightness").oninput();
  x.h.run("flushSlider()");
  await x.h.run("commandQueue.idle()");
  assert.equal(
    x.h.calls.findLast((c) => c.a?.request?.action?.kind === "brightness").a
      .request.mac,
    "A",
  );
  await x.h.run("finishSceneEdit(false)");
});
test("a mixed group restores each MAC and puts original power last", async () => {
  const h = harness(),
    originals = {
      A: {
        is_on: false,
        brightness: 17,
        rgb: null,
        color_temp: 2700,
        color_flowing: false,
        delay_off: 0,
      },
      B: {
        is_on: true,
        brightness: 81,
        rgb: [0, 255, 0],
        color_temp: null,
        color_flowing: false,
        delay_off: 0,
      },
    };
  const devices = structuredClone(originals);
  h.run(
    "state.profiles={active:'A',devices:[{mac:'A',model:'yeelink.light.color5',room:'Lab'},{mac:'B',model:'yeelink.light.color5',room:'Lab'}]};selected='room:Lab'",
  );
  h.setHandler(async (c, args) => {
    const r = args.request;
    if (r.op !== "control") return;
    const keys = r.mac ? [r.mac] : ["A", "B"],
      a = r.action;
    for (const key of keys) {
      const s = devices[key];
      if (a.kind === "scene") {
        s.is_on = true;
        s.brightness = a.value.brightness;
        s.rgb = a.value.mode === "color" ? Array.from(a.value.level) : null;
        s.color_temp = a.value.mode === "white" ? a.value.level : null;
      } else if (a.kind === "brightness") s.brightness = a.value;
      else if (a.kind === "color") {
        s.rgb = Array.from(a.value);
        s.color_temp = null;
      } else if (a.kind === "white") {
        s.color_temp = a.value;
        s.rgb = null;
      } else if (a.kind === "power") s.is_on = a.value;
    }
    return keys.map((mac) => ({
      mac,
      status: structuredClone(devices[mac]),
      error: null,
    }));
  });
  await h.run("openScene(1)");
  await h.run("finishSceneEdit(false)");
  assert.deepEqual(devices, originals);
  for (const mac of ["A", "B"]) {
    const calls = h.calls.filter((c) => c.a?.request?.mac === mac);
    assert.equal(calls.at(-1).a.request.action.kind, "power");
    assert.equal(calls.at(-1).a.request.action.value, originals[mac].is_on);
  }
});
