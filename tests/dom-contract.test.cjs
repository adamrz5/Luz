"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("static UI controls exist exactly once in the shipped HTML", () => {
  const root = path.resolve(__dirname, "..");
  const html = fs.readFileSync(
    path.join(root, "src-tauri/frontend/index.html"),
    "utf8",
  );
  const script = fs.readFileSync(
    path.join(root, "src-tauri/frontend/app.js"),
    "utf8",
  );
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, "duplicate HTML control IDs");
  const declared = new Set(ids);
  const missing = [...script.matchAll(/\$\(["']([^"']+)["']\)/g)]
    .map((match) => match[1])
    .filter((id) => !declared.has(id));
  assert.deepEqual(
    [...new Set(missing)],
    [],
    "JavaScript references removed controls",
  );
});
