const { test } = require("node:test");
const assert = require("node:assert/strict");
const { harness } = require("./helpers/frontend-dom.cjs");
test("HSV hue keeps saturation and value of pastel and dark selections", () => {
  const h = harness();
  h.run("renderStatus();syncColor([128,64,64])");
  h.get("hue").value = "120";
  h.get("hue").oninput();
  assert.equal(h.get("hex").value, "#408040");
  h.run("flushSlider()");
});
test("HSV black retains hue and saturation until value returns", () => {
  const h = harness();
  h.run("renderStatus();syncColor([128,64,64]);applyColorSelection(0.5,0)");
  h.get("hue").value = "240";
  h.get("hue").oninput();
  h.run("applyColorSelection(colorSelection.s,0.5)");
  assert.equal(h.get("hex").value, "#404080");
  h.run("flushSlider()");
});
test("SV keyboard clamps and supports shift without changing physical brightness", () => {
  const h = harness();
  h.run("renderStatus();syncColor([255,0,0])");
  h.get("color-plane").onkeydown({
    key: "ArrowLeft",
    shiftKey: true,
    preventDefault() {},
  });
  assert.equal(h.get("hex").value, "#FF1919");
  assert.equal(+h.get("brightness").value, 50);
  h.run("flushSlider()");
});
test("SV pointer captures, clamps and cancel stops further edits", () => {
  const h = harness();
  h.run("renderStatus()");
  const p = h.get("color-plane");
  p.getBoundingClientRect = () => ({
    left: 10,
    top: 20,
    width: 100,
    height: 100,
  });
  let captured;
  p.setPointerCapture = (id) => (captured = id);
  p.releasePointerCapture = () => {};
  p.onpointerdown({
    button: 0,
    pointerId: 7,
    clientX: 60,
    clientY: 70,
    preventDefault() {},
  });
  assert.equal(captured, 7);
  assert.equal(h.get("hex").value, "#804040");
  p.onpointermove({ pointerId: 7, clientX: 300, clientY: -10 });
  assert.equal(h.get("hex").value, "#FF0000");
  p.onpointercancel({ pointerId: 7 });
  p.onpointermove({ pointerId: 7, clientX: 10, clientY: 120 });
  assert.equal(h.get("hex").value, "#FF0000");
  h.run("flushSlider()");
});
test("disabled SV ignores keyboard and pointer", () => {
  const h = harness();
  h.run("state.profiles.devices=[];renderStatus()");
  const before = h.get("hex").value;
  h.get("color-plane").onkeydown({ key: "ArrowLeft", preventDefault() {} });
  h.get("color-plane").onpointerdown({
    button: 0,
    pointerId: 1,
    preventDefault() {},
  });
  assert.equal(h.get("hex").value, before);
});

test("RGB Escape commits a valid focused draft exactly once and restores focus", () => {
  const h = harness();
  h.run("renderStatus()");
  const dialog = h.get("rgb-details");
  dialog.show = () => {
    dialog.open = true;
  };
  let focus = 0;
  h.get("rgb-details-toggle").focus = () => focus++;
  h.get("rgb-details-toggle").onclick();
  h.get("red").value = "123";
  dialog.onkeydown({
    key: "Escape",
    preventDefault() {},
    stopPropagation() {},
  });
  assert.equal(dialog.open, false);
  assert.equal(h.get("hex").value, "#7B0000");
  assert.equal(focus, 1);
  assert.equal(
    h.calls.filter((c) => c.a?.request?.action?.kind === "color").length,
    1,
  );
});
test("invalid RGB draft stays editable on Escape and does not emit a command", () => {
  const h = harness();
  h.run("renderStatus()");
  const d = h.get("rgb-details");
  d.show = () => {
    d.open = true;
  };
  h.get("rgb-details-toggle").onclick();
  h.get("red").value = "256";
  d.onkeydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
  assert.equal(d.open, true);
  assert.equal(h.get("red").value, "256");
  assert.match(h.get("feedback").textContent, /255/);
  assert.equal(h.calls.length, 0);
});
test("RGB Escape cannot bubble into live scene cancellation", () => {
  const h = harness();
  h.run("renderStatus()");
  const d = h.get("rgb-details");
  d.show = () => {
    d.open = true;
  };
  h.get("rgb-details-toggle").onclick();
  let stopped = false;
  d.onkeydown({
    key: "Escape",
    preventDefault() {},
    stopPropagation() {
      stopped = true;
    },
  });
  assert.equal(stopped, true);
});

test("invalid RGB blocks white mode without sending a white command", () => {
  const h = harness();
  h.run("renderStatus()");
  const d = h.get("rgb-details");
  d.show = () => {
    d.open = true;
  };
  h.get("rgb-details-toggle").onclick();
  h.get("red").value = "999";
  h.get("white-tab").onclick();
  assert.equal(h.run("mode"), "color");
  assert.equal(h.calls.length, 0);
  assert.equal(d.open, true);
});
test("black HSV readback retains its known hue and saturation", () => {
  const h = harness();
  h.run(
    "state.statuses.A={is_on:true,brightness:50,rgb:null,hsv:[120,60,0]};renderStatus();applyColorSelection(colorSelection.s,0.5)",
  );
  assert.equal(h.get("hex").value, "#338033");
  h.run("flushSlider()");
});

test("invalid RGB blocks scene save before touching the scene", async () => {
  const { h } = require("./helpers/live-scene.cjs").liveHarness();
  await h.run("openScene(1)");
  const before = h.calls.length;
  const d = h.get("rgb-details");
  d.show = () => {
    d.open = true;
  };
  h.get("rgb-details-toggle").onclick();
  h.get("red").value = "999";
  await h.run("finishSceneEdit(true)");
  assert.equal(d.open, true);
  assert.equal(h.calls.length, before);
  assert.equal(h.run("sceneEditSession.phase"), "editing");
});
