"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { harness } = require("./helpers/frontend-dom.cjs");

function paint(temperature, light = false) {
  const h = harness();
  const paints = [];
  const ctx = {
    setTransform() {},
    clearRect() {},
    beginPath() {},
    ellipse() {},
    stroke() {},
    fillRect() {
      paints.push(this.fillStyle);
    },
  };
  const canvas = h.get("light-art");
  canvas.getBoundingClientRect = () => ({ width: 600, height: 320 });
  canvas.getContext = () => ctx;
  canvas.offsetTop = 130;
  canvas.offsetLeft = 12;
  h.run(
    `mode='white';state.preferences.light=${light};document.getElementById('temperature').value=${temperature};document.getElementById('brightness').value=50;draw();`,
  );
  return { h, paints };
}

test("white bulb pixels follow warm/cool temperature rather than neutral ink", () => {
  const warm = paint(1700).paints[0];
  const cool = paint(6500).paints[0];
  assert.notEqual(warm, cool);
  const channels = (value) =>
    value
      .match(/rgba\((\d+),(\d+),(\d+),/)
      .slice(1)
      .map(Number);
  const [r, g, b] = channels(warm);
  assert.ok(r > g && g > b, "warm preview is visibly orange");
  const [cr, cg, cb] = channels(cool);
  assert.ok(cb >= cg && cg >= cr, "cool preview is white with a cool tint");
});

test("temperature pixels remain visible on a light background", () => {
  const dark = paint(2700).paints[0];
  const light = paint(2700, true).paints[0];
  assert.notEqual(dark, light);
  const channels = light
    .match(/rgba\((\d+),(\d+),(\d+),/)
    .slice(1)
    .map(Number);
  assert.ok(Math.max(...channels) < 160);
  assert.ok(channels[0] > channels[1] && channels[1] > channels[2]);
});

test("bulb geometry contains its neck and ground ellipse and aligns the power button", () => {
  const { h } = paint(2700);
  for (const [w, height] of [
    [600, 320],
    [330, 180],
    [900, 700],
  ]) {
    const geometry = h.run(`artGeometry(${w},${height})`);
    assert.ok(geometry.cy - geometry.r >= 0);
    assert.ok(
      geometry.cy - geometry.r * 2 >= 0,
      "the upper halo fits without a rectangular cut",
    );
    assert.ok(geometry.cy + geometry.r * 1.96 <= height);
    assert.ok(geometry.cx - geometry.r * 1.6 >= 0);
    assert.ok(geometry.cx + geometry.r * 1.6 <= w);
  }
  const geometry = h.run("artGeometry(600,320)");
  assert.equal(h.get("art-toggle").style.left, `${12 + geometry.cx}px`);
  assert.equal(h.get("art-toggle").style.top, `${130 + geometry.cy}px`);
});

test("scene art uses the scene temperature or RGB color", () => {
  const h = harness();
  h.run(
    "state.scenes=[{mode:'white',level:1700},{mode:'white',level:6500},{mode:'color',level:[60,120,200]}]",
  );
  const strokes = [];
  const canvas = {
    getContext: () => ({
      clearRect() {},
      fillRect() {
        strokes.push(this.fillStyle);
      },
    }),
  };
  h.run("globalThis.testSceneCanvas=null");
  h.get("light-art").getContext = canvas.getContext;
  const colors = [];
  for (let index = 0; index < 3; index++) {
    strokes.length = 0;
    h.run(`drawScene(document.getElementById('light-art'),${index})`);
    colors.push(strokes[0]);
  }
  assert.notEqual(colors[0], colors[1]);
  assert.equal(colors[2], "rgba(60,120,200,.7)");
});

test("canvas and power control share an isolated layout area outside the title", () => {
  const html = fs.readFileSync(
    path.join(__dirname, "../src-tauri/frontend/index.html"),
    "utf8",
  );
  const area = /<div class="art-space">([\s\S]*?)<\/div>/.exec(html)?.[1];
  assert.ok(area?.includes('id="light-art"'));
  assert.ok(area?.includes('id="art-toggle"'));
  assert.ok(!area?.includes('id="light-name"'));
  assert.equal([...html.matchAll(/id="art-toggle"/g)].length, 1);
  assert.equal([...html.matchAll(/id="light-art"/g)].length, 1);
});

test("pointer art is bounded, stops on leave and respects reduced motion", () => {
  const h = harness();
  const canvas = h.get("light-art");
  canvas.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 600,
    height: 320,
  });
  canvas.listeners.pointermove({
    clientX: 600,
    clientY: 320,
    pointerType: "mouse",
  });
  assert.equal(h.run("artPointer.strength"), 1);
  assert.ok(h.run("Math.hypot(...Object.values(artDotOffset(605,325)))") <= 5);
  assert.ok(Math.abs(h.run("artDotOffset(0,0).x")) === 0);
  canvas.listeners.pointerleave();
  for (let i = 0; i < 30; i++) h.frame();
  assert.equal(h.run("artPointer.strength"), 0);
  assert.equal(h.frames.length, 0, "settled artwork schedules no idle frames");
  h.run("reducedArtMotion.matches=true");
  canvas.listeners.pointermove({
    clientX: 600,
    clientY: 320,
    pointerType: "mouse",
  });
  assert.equal(h.run("artPointer.strength"), 0);
});

test("bright RGB previews gain light-theme contrast without changing control values", () => {
  const h = harness();
  for (const value of [
    [255, 255, 255],
    [255, 255, 0],
  ]) {
    assert.deepEqual(
      Array.from(h.run(`previewRgb(${JSON.stringify(value)}, true)`)),
      value.map((c) => Math.round(c * 0.34)),
    );
    assert.deepEqual(
      Array.from(h.run(`previewRgb(${JSON.stringify(value)}, false)`)),
      value,
    );
  }
});

test("warm and cool light-theme essential dots have strong composited contrast", () => {
  const linear = (value) =>
    (value /= 255) <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  const luminance = (values) =>
    values.reduce(
      (sum, value, index) =>
        sum + linear(value) * [0.2126, 0.7152, 0.0722][index],
      0,
    );
  for (const temperature of [1700, 4000, 6500]) {
    const ink = paint(temperature, true).paints.find((value) =>
      value.endsWith(",0.96)"),
    );
    assert.ok(ink, "all white temperatures use the same strong sphere alpha");
    const channels = ink
      .match(/rgba\((\d+),(\d+),(\d+),/)
      .slice(1)
      .map(Number);
    const composite = channels.map((value) => value * 0.96 + 250 * 0.04);
    assert.ok(
      (luminance([250, 250, 250]) + 0.05) / (luminance(composite) + 0.05) >= 5,
    );
    if (temperature === 6500)
      assert.ok(
        channels[2] > channels[0] * 3,
        "cool light has a distinct blue ink",
      );
  }
});

test("chrome uses plain scene heading and omits slogans and diagnostics action", () => {
  const html = fs.readFileSync(
    path.join(__dirname, "../src-tauri/frontend/index.html"),
    "utf8",
  );
  assert.ok(!html.includes("En tu red. A tu ritmo."));
  assert.ok(!html.includes("Un ambiente para cada momento"));
  assert.ok(!html.includes('id="diagnostic"'));
  assert.match(html, /data-i18n="scenes">\s*Escenas/);
});
