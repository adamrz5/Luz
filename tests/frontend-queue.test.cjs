const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const context = vm.createContext({ setTimeout, clearTimeout });
vm.runInContext(
  fs.readFileSync(
    path.join(__dirname, "../src-tauri/frontend/command-buffer.js"),
    "utf8",
  ),
  context,
);
test("coalescing retains different controls and flushes before a discrete toggle", () => {
  const sent = [];
  const buffer = new context.LuzVisualBuffer((a) => sent.push(a), 1000);
  buffer.push({ kind: "brightness", value: 30 });
  buffer.push({ kind: "white", value: 4000 });
  buffer.push({ kind: "brightness", value: 70 });
  buffer.flush();
  sent.push({ kind: "toggle" });
  assert.deepEqual(sent, [
    { kind: "white", value: 4000 },
    { kind: "brightness", value: 70 },
    { kind: "toggle" },
  ]);
  buffer.flush();
  assert.equal(sent.length, 3);
});
test("a new segment never coalesces across a toggle", () => {
  const sent = [];
  const buffer = new context.LuzVisualBuffer((a) => sent.push(a), 1000);
  buffer.push({ kind: "brightness", value: 10 });
  buffer.flush();
  sent.push({ kind: "toggle" });
  buffer.push({ kind: "brightness", value: 20 });
  buffer.flush();
  assert.deepEqual(
    sent.map((a) => a.kind),
    ["brightness", "toggle", "brightness"],
  );
});
test("timer flushes the final value once", async () => {
  const sent = [];
  const buffer = new context.LuzVisualBuffer((a) => sent.push(a), 10);
  buffer.push({ kind: "white", value: 3000 });
  buffer.push({ kind: "white", value: 3100 });
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(sent, [{ kind: "white", value: 3100 }]);
});

test("continuous dragging sends current values before release and retains the final value", () => {
  let now = 0,
    nextId = 0;
  const timers = new Map();
  const clockContext = vm.createContext({
    setTimeout(callback, delay) {
      const id = ++nextId;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  });
  vm.runInContext(
    fs.readFileSync(
      path.join(__dirname, "../src-tauri/frontend/command-buffer.js"),
      "utf8",
    ),
    clockContext,
  );
  const advance = (duration) => {
    const until = now + duration;
    while (true) {
      const due = [...timers]
        .filter(([, entry]) => entry.at <= until)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at;
      timers.delete(due[0]);
      due[1].callback();
    }
    now = until;
  };
  const sent = [];
  const buffer = new clockContext.LuzVisualBuffer(
    (action) => sent.push({ at: now, value: action.value }),
    100,
  );
  for (let value = 1; value <= 12; value++) {
    buffer.push({ kind: "brightness", value });
    advance(20);
  }
  assert.deepEqual(sent, [
    { at: 100, value: 5 },
    { at: 200, value: 10 },
  ]);
  advance(60);
  assert.deepEqual(sent, [
    { at: 100, value: 5 },
    { at: 200, value: 10 },
    { at: 300, value: 12 },
  ]);
  advance(100);
  assert.equal(sent.length, 3);
});
test("frontend scripts parse without a browser", () => {
  new vm.Script(
    fs.readFileSync(
      path.join(__dirname, "../src-tauri/frontend/app.js"),
      "utf8",
    ),
  );
});
test("slow network retains only latest pending values and preserves a toggle barrier", async () => {
  const sent = [];
  let unblock;
  const gate = new Promise((resolve) => (unblock = resolve));
  const queue = new context.LuzCommandQueue(async (command) => {
    sent.push(command);
    if (sent.length === 1) await gate;
  });
  const results = [queue.push({ kind: "brightness", value: 1 }, "brightness")];
  for (let value = 2; value < 100; value++)
    results.push(queue.push({ kind: "brightness", value }, "brightness"));
  results.push(queue.push({ kind: "toggle" }));
  for (let value = 100; value < 200; value++)
    results.push(queue.push({ kind: "brightness", value }, "brightness"));
  results.push(queue.push({ kind: "white", value: 4000 }, "white"));
  unblock();
  await Promise.all(results);
  await queue.idle();
  assert.deepEqual(sent, [
    { kind: "brightness", value: 1 },
    { kind: "brightness", value: 99 },
    { kind: "toggle" },
    { kind: "brightness", value: 199 },
    { kind: "white", value: 4000 },
  ]);
});
