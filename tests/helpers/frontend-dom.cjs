"use strict";
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
class Element {
  constructor(id = "") {
    Object.assign(this, {
      id,
      value: "",
      textContent: "",
      hidden: false,
      disabled: false,
      open: false,
      children: [],
      attributes: {},
      style: {},
      listeners: {},
      width: 73,
      height: 83,
      options: [],
      dataset: {},
    });
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) {
    return this.attributes[k];
  }
  removeAttribute(k) {
    delete this.attributes[k];
  }
  addEventListener(k, fn) {
    this.listeners[k] = fn;
  }
  replaceChildren(...n) {
    this.children = n;
    this.options = this.children;
  }
  append(...n) {
    this.children.push(...n);
    this.options = this.children;
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.listeners.close?.();
  }
  focus() {}
  click() {}
  remove() {}
  getBoundingClientRect() {
    return { width: 0, height: 0 };
  }
  getContext() {
    return {
      clearRect() {},
      fillRect() {},
      scale() {},
      setTransform() {},
      beginPath() {},
      ellipse() {},
      stroke() {},
    };
  }
}
function harness() {
  const root = path.resolve(__dirname, "../.."),
    elements = new Map(),
    calls = [],
    events = {},
    frames = [];
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  const html = fs.readFileSync(
    path.join(root, "src-tauri/frontend/index.html"),
    "utf8",
  );
  const translated = [],
    labelled = [];
  for (const m of html.matchAll(
    /<([\w-]+)\b([^>]*(?:data-i18n|aria-label)="[^"]+"[^>]*)>([^<]*)/g,
  )) {
    const id = /\bid="([^"]+)"/.exec(m[2]);
    const e = id ? get(id[1]) : new Element(m[1]);
    for (const a of m[2].matchAll(/([\w-]+)="([^"]*)"/g)) {
      e.setAttribute(a[1], a[2]);
      if (a[1] === "data-i18n") e.dataset.i18n = a[2];
      if (a[1] === "value") e.value = a[2];
    }
    e.textContent = m[3].trim().replace(/\s+/g, " ");
    if (e.dataset.i18n) translated.push(e);
    if (e.getAttribute("aria-label")) labelled.push(e);
  }
  for (const m of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const e = get(m[1]);
    for (const a of m[0].matchAll(/([\w-]+)="([^"]*)"/g)) {
      e.setAttribute(a[1], a[2]);
      if (a[1] === "value") e.value = a[2];
    }
    e.hidden = /\bhidden\b/.test(m[0]);
    e.disabled = /\bdisabled\b/.test(m[0]);
  }
  get("connection-state").lastElementChild = new Element();
  const document = {
    getElementById: get,
    querySelectorAll(q) {
      if (q === "[data-i18n]") return translated;
      if (q === "[aria-label]") return labelled;
      return [];
    },
    querySelector(q) {
      return q === "dialog[open]"
        ? [...elements.values()].find((e) => e.open) || null
        : new Element();
    },
    createElement: (t) => new Element(t),
    documentElement: { dataset: {}, lang: "es" },
    addEventListener() {},
  };
  const snapshot = {
    profiles: {
      active: "A",
      devices: [{ mac: "A", model: "yeelink.light.color5", room: "Lab" }],
    },
    scenes: [],
    preferences: { language: "en", light: false, shortcuts: [] },
    statuses: {},
  };
  let handler = async (c, a) =>
    c === "call" && a.request.op === "snapshot"
      ? structuredClone(snapshot)
      : [];
  const context = vm.createContext({
    document,
    window: {
      matchMedia: () => ({ addEventListener() {} }),
      __TAURI__: {
        core: {
          invoke: (c, a) => {
            calls.push({ c, a });
            return handler(c, a);
          },
        },
        event: {
          listen: async (k, fn) => {
            events[k] = fn;
          },
        },
        window: { getCurrentWindow: () => ({ isVisible: async () => true }) },
      },
    },
    ResizeObserver: class {
      observe() {}
    },
    Option: class {
      constructor(text, value) {
        this.text = text;
        this.value = value;
      }
    },
    setTimeout,
    clearTimeout,
    setInterval() {},
    requestAnimationFrame: (f) => {
      frames.push(f);
      return frames.length;
    },
    devicePixelRatio: 1,
    structuredClone,
    console,
    navigator: { clipboard: {} },
    confirm: () => true,
  });
  const run = (s) => vm.runInContext(s, context);
  run(
    fs.readFileSync(
      path.join(root, "src-tauri/frontend/command-buffer.js"),
      "utf8",
    ),
  );
  run(
    fs
      .readFileSync(path.join(root, "src-tauri/frontend/app.js"), "utf8")
      .replace(/^init\(\);$/m, ""),
  );
  run(
    `state.profiles={active:'A',devices:[{mac:'A',model:'yeelink.light.color5',room:'Lab'}]};selected='A';state.statuses.A={is_on:true,brightness:50,rgb:[255,0,0],color_temp:null,color_flowing:false,delay_off:0};`,
  );
  return {
    get,
    run,
    calls,
    events,
    frames,
    snapshot,
    translated,
    labelled,
    setHandler: (f) => {
      handler = f;
    },
    frame: () => {
      const batch = frames.splice(0);
      batch.forEach((f) => f());
    },
  };
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
module.exports = { harness, deferred };
