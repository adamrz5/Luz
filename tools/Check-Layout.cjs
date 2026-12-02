// Optional development-only browser QA. No bulb/network credentials or production backend.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require(
  process.env.LUZ_PLAYWRIGHT_MODULE || "playwright-core",
);
const root = path.resolve(__dirname, "../src-tauri/frontend");
const output = path.resolve(__dirname, "../tests/resultados/visual");

async function main() {
  await fs.mkdir(output, { recursive: true });
  const server = http.createServer(async (req, res) => {
    try {
      const file = path.resolve(
        root,
        "." +
          new URL(req.url, "http://localhost").pathname.replace(
            /\/$/,
            "/index.html",
          ),
      );
      if (!file.startsWith(root + path.sep))
        throw Error("Outside fixture root");
      const mime = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
      };
      res.setHeader(
        "Content-Type",
        mime[path.extname(file)] || "application/octet-stream",
      );
      res.end(await fs.readFile(file));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LUZ_CHROMIUM
      ? { executablePath: process.env.LUZ_CHROMIUM }
      : {}),
  });
  const results = [];
  try {
    for (const [width, height] of [
      [360, 640],
      [620, 500],
      [1120, 700],
      [1366, 768],
      [1920, 1080],
    ]) {
      for (const light of [false, true])
        for (const language of ["es", "en"]) {
          const page = await browser.newPage({
            viewport: { width, height },
            deviceScaleFactor: 1,
          });
          const errors = [];
          page.on("pageerror", (e) => errors.push(e.message));
          await page.addInitScript(
            ({ light, language }) => {
              const device = {
                is_on: true,
                brightness: 50,
                color_temp: 4000,
                rgb: null,
                hsv: null,
                color_flowing: false,
                delay_off: 0,
              };
              const snapshot = {
                profiles: {
                  active: "A",
                  devices: [
                    {
                      mac: "A",
                      name: "Bombilla del salón · yeelink.light.color5",
                      model: "yeelink.light.color5",
                      room: "Salón",
                    },
                  ],
                },
                statuses: { A: device },
                scenes: [
                  {
                    name: "Lectura",
                    mode: "white",
                    level: 4400,
                    brightness: 85,
                  },
                  {
                    name: "Cine",
                    mode: "color",
                    level: [106, 67, 255],
                    brightness: 22,
                  },
                  { name: "Noche", mode: "white", level: 2000, brightness: 12 },
                ],
                preferences: {
                  light,
                  language,
                  close_to_tray: true,
                  shortcuts: [],
                },
                shortcut_status: [],
              };
              window.colorCommandCalls = [];
              window.__TAURI__ = {
                core: {
                  invoke: async (command, args) => {
                    if (command !== "call") return;
                    const r = args.request;
                    if (r.op === "snapshot") return structuredClone(snapshot);
                    if (r.op === "save_scenes") {
                      snapshot.scenes = r.scenes;
                      return;
                    }
                    if (r.op === "control") {
                      const a = r.action;
                      if (a.kind === "color")
                        window.colorCommandCalls.push(a.value);
                      if (a.kind === "scene") {
                        device.brightness = a.value.brightness;
                        device.color_temp =
                          a.value.mode === "white" ? a.value.level : null;
                        device.rgb =
                          a.value.mode === "color" ? a.value.level : null;
                      }
                      if (a.kind === "brightness") device.brightness = a.value;
                      if (a.kind === "white") {
                        device.color_temp = a.value;
                        device.rgb = null;
                      }
                      if (a.kind === "color") {
                        device.rgb = a.value;
                        device.color_temp = null;
                      }
                      if (a.kind === "power") device.is_on = a.value;
                      return [{ mac: "A", status: structuredClone(device) }];
                    }
                    return [];
                  },
                },
                event: { listen: async () => () => {} },
                window: {
                  getCurrentWindow: () => ({
                    isVisible: async () => true,
                    onCloseRequested: async () => () => {},
                  }),
                },
              };
            },
            { light, language },
          );
          await page.goto(`http://127.0.0.1:${server.address().port}/`);
          await page.waitForFunction(
            () => document.getElementById("brightness").disabled === false,
          );
          const check = async (scenario) => {
            await page.evaluate(
              () =>
                new Promise((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
            );
            const findings = await page.evaluate(() => {
              const problems = [];
              for (const element of document.querySelectorAll(
                "h2, h3, .scene-apply strong, .scene-apply span, #preview-values, .control-panel label, .control-panel output, .panel-actions button",
              )) {
                if (
                  element.checkVisibility() &&
                  parseFloat(getComputedStyle(element).fontSize) < 14
                )
                  problems.push(
                    (element.id || element.className || element.tagName) +
                      " informative text smaller than 14px",
                  );
              }
              if (document.documentElement.scrollWidth > innerWidth + 1)
                problems.push("horizontal scroll");
              const desktop = innerWidth >= 1000 && innerHeight >= 700;
              const panelElement = document.querySelector(".control-panel");
              if (
                desktop &&
                panelElement.scrollHeight > panelElement.clientHeight + 1
              )
                problems.push("desktop main controls require scrolling");
              const panel = document
                .querySelector(".control-panel")
                .getBoundingClientRect();
              if (desktop && (panel.width > 328 || panel.width < 320))
                problems.push("inspector wider than its compact budget");
              const stage = document
                .querySelector(".stage")
                .getBoundingClientRect();
              const workspace = document.querySelector(".light-workspace");
              const stageElement = document.querySelector(".stage");
              if (
                stageElement.parentElement !== workspace ||
                panelElement.parentElement !== workspace ||
                !workspace.querySelector(":scope > .stage-top")
              )
                problems.push(
                  "lighting surface does not share its header, artwork and controls",
                );
              const panelStyle = getComputedStyle(panelElement);
              if (
                panelStyle.backgroundColor !== "rgba(0, 0, 0, 0)" ||
                parseFloat(panelStyle.borderTopWidth) !== 0
              )
                problems.push("inspector still has a separate card surface");
              const working = document.querySelector(
                '.operation-state[data-phase="pending"]',
              );
              if (working?.checkVisibility() && working.textContent.trim())
                problems.push("visible applying message");
              if (desktop) {
                const topbar = document
                  .querySelector(".topbar")
                  .getBoundingClientRect();
                const main = document
                  .querySelector("main")
                  .getBoundingClientRect();
                const appFooter = document
                  .querySelector(".app-footer")
                  .getBoundingClientRect();
                if (Math.abs(topbar.top - (innerHeight - appFooter.bottom)) > 2)
                  problems.push(
                    "application has unequal outer vertical margins",
                  );
                if (Math.abs(topbar.bottom - main.top) > 2)
                  problems.push("header is detached from the main composition");
                const settings = document
                  .querySelector(".light-settings")
                  .getBoundingClientRect();
                const footer = panelElement
                  .querySelector(".panel-footer")
                  .getBoundingClientRect();
                if (footer.top - settings.bottom > 28)
                  problems.push(
                    "effects and scene actions are detached from lighting controls",
                  );
                const artArea = document
                  .querySelector(".art-space")
                  .getBoundingClientRect();
                if (
                  Math.abs(
                    (panel.top + panel.bottom) / 2 -
                      (artArea.top + artArea.bottom) / 2,
                  ) > 24
                )
                  problems.push(
                    "lighting control group is not aligned with the bulb area",
                  );
                const frame = workspace.getBoundingClientRect();
                if (panel.top < frame.top || panel.bottom > frame.bottom + 1)
                  problems.push("lighting controls escape the shared frame");
              }
              if (!document.getElementById("color-controls").hidden) {
                const reading = document.querySelector(".current-light");
                if (getComputedStyle(reading).clipPath !== "inset(50%)")
                  problems.push("duplicate visible RGB confirmation");
              }
              if (
                desktop &&
                getComputedStyle(document.querySelector(".control-panel"))
                  .overflowY !== "auto"
              )
                for (const element of document.querySelector(".control-panel")
                  .children) {
                  if (!element.checkVisibility()) continue;
                  const bounds = element.getBoundingClientRect();
                  if (
                    bounds.bottom > panel.bottom + 1 ||
                    bounds.top < panel.top - 1
                  )
                    problems.push(
                      (element.id || element.className) +
                        " escapes its control panel",
                    );
                }
              if (
                desktop &&
                document.documentElement.scrollHeight > innerHeight + 1
              )
                problems.push("desktop vertical scroll");
              const ids = [
                "brightness",
                "current-light",
                "temperature",
                "hue",
                "scene-save-actions",
                "operation-state",
                "scene-edit-summary",
              ];
              for (const id of ids) {
                const e = document.getElementById(id);
                if (!e || !e.checkVisibility()) continue;
                const b = e.getBoundingClientRect();
                if (b.left < 0 || b.right > innerWidth + 1)
                  problems.push(id + " outside horizontal viewport");
                if (
                  desktop &&
                  !e.closest(".control-panel") &&
                  (b.top < 0 || b.bottom > innerHeight + 1)
                )
                  problems.push(id + " outside desktop viewport");
              }
              const art = document
                .getElementById("light-art")
                .getBoundingClientRect();
              const g = artGeometry(art.width, art.height);
              if (g.cy - g.r * 2 < -0.1 || g.cy + g.r * 1.96 > art.height + 0.1)
                problems.push("halo clipped");
              return problems;
            });
            if (findings.length || errors.length)
              await page.screenshot({
                path: path.join(
                  output,
                  `FAIL-${width}-${height}-${light}-${language}-${scenario}.png`,
                ),
                fullPage: true,
              });
            assert.deepEqual(
              [...findings, ...errors],
              [],
              `${width}x${height} ${light ? "light" : "dark"} ${language} ${scenario}`,
            );
            const inspector = await page
              .locator(".control-panel")
              .boundingBox();
            results.push({
              width,
              height,
              light,
              language,
              scenario,
              inspectorWidth: inspector.width,
              inspectorHeight: inspector.height,
              passed: true,
            });
          };
          await check("white");
          if (width === 1366 && light && language === "es")
            await page.screenshot({
              path: path.join(output, "white-warm-light.png"),
            });
          if (light) {
            await page.evaluate(() => {
              state.statuses.A.color_temp = 6500;
              renderStatus();
              requestDraw();
            });
            await check("white-cool");
            if (width === 1366 && language === "es")
              await page.screenshot({
                path: path.join(output, "white-cool-light.png"),
              });
          }
          await page.click("#color-tab");
          await check("color");
          if (language === "es")
            await page.screenshot({
              path: path.join(
                output,
                `color-${width}-${height}-${light ? "light" : "dark"}.png`,
              ),
            });
          await page.click("#rgb-details-toggle");
          await check("rgb-details");
          assert.equal(await page.locator("#rgb-details").isVisible(), true);
          await page.evaluate(() => (window.colorCommandCalls = []));
          await page.locator("#red").fill("123");
          await page.keyboard.press("Escape");
          assert.equal(await page.locator("#rgb-details").isVisible(), false);
          assert.equal(
            await page
              .locator("#rgb-details-toggle")
              .evaluate((e) => e === document.activeElement),
            true,
          );
          assert.equal(await page.locator("#red").inputValue(), "123");
          await page.evaluate(() => commandQueue.idle());
          assert.equal(
            await page.evaluate(() => window.colorCommandCalls.length),
            1,
          );
          await page.click("#rgb-details-toggle");
          await page.evaluate(() => (window.colorCommandCalls = []));
          await page.locator("#red").fill("124");
          await page.click("#rgb-details-close");
          await page.evaluate(() => commandQueue.idle());
          assert.equal(
            await page.evaluate(() => window.colorCommandCalls.length),
            1,
          );
          await page.click("#rgb-details-toggle");
          await page.locator("#green").fill("999");
          await page.keyboard.press("Escape");
          assert.equal(await page.locator("#rgb-details").isVisible(), true);
          assert.equal(await page.locator("#green").inputValue(), "999");
          await page.locator("#green").fill("67");
          await page.keyboard.press("Escape");
          await page.click("#rgb-details-toggle");
          await page.click("#white-tab");
          assert.equal(await page.locator("#rgb-details").isVisible(), false);
          await page.click("#color-tab");

          await page.evaluate(() => {
            operation.pending = true;
            renderOperation();
          });
          await check("pending-color");
          await page.evaluate(() => {
            operation.pending = false;
            operation.failed = true;
            feedback("La bombilla no respondió a tiempo", true);
          });
          await check("error-color");
          await page.evaluate(() => {
            operation.failed = false;
            feedback("", false);
            renderOperation();
          });
          assert.equal(await page.locator("#connect").isVisible(), false);
          await page.click("#effects");
          await check("effects-dialog");
          assert.equal(
            await page.locator("#effects-dialog").evaluate((e) => e.open),
            true,
          );
          await page.click("#stop-effect");
          await page.waitForFunction(
            () => !document.getElementById("effects-dialog").open,
          );
          await page.evaluate(() => openScene(1));
          await page.waitForFunction(() => !!sceneEditSession);
          await check("editor");
          assert.equal(await page.locator("#art-toggle").isVisible(), false);
          assert.equal(
            await page.locator("#save-live-scene").isVisible(),
            true,
          );
          if (width === 1366 && language === "es")
            await page.screenshot({
              path: path.join(output, `editor-${light ? "light" : "dark"}.png`),
            });
          await page.setViewportSize({
            width: Math.max(360, width - 80),
            height: Math.max(400, height - 40),
          });
          await check("resized-editor");
          await page.setViewportSize({ width, height });
          await page
            .locator("#live-scene-name")
            .fill(language === "en" ? "Movie preview" : "Cine editado");
          await page.click("#cancel-live-scene");
          await page.waitForFunction(
            () => document.getElementById("scene-leave-dialog").open,
          );
          await check("unsaved-dialog");
          await page.click("#scene-keep-editing");
          await page.waitForFunction(
            () => !document.getElementById("scene-leave-dialog").open,
          );
          await page.click("#save-live-scene");
          await page.waitForFunction(() => !sceneEditSession);
          await page.click("#preferences");
          await check("preferences-general");
          assert.equal(
            await page.locator("#shortcut-preferences").isVisible(),
            false,
          );
          await page
            .locator("#language")
            .selectOption(language === "es" ? "en" : "es");
          await page.locator("#shortcuts-tab").focus();
          await page.keyboard.press("Space");
          await check("preferences-shortcuts");
          assert.equal(
            await page.locator("#shortcut-preferences").isVisible(),
            true,
          );
          await page.locator("#general-tab").focus();
          await page.keyboard.press("Space");
          assert.equal(
            await page.locator("#language").inputValue(),
            language === "es" ? "en" : "es",
          );
          if (width === 1366 && language === "es")
            await page.screenshot({
              path: path.join(
                output,
                `preferences-${light ? "light" : "dark"}.png`,
              ),
            });
          await page.locator("#preferences-dialog .close-dialog").click();
          await page.click("#add-light");
          await check("guide");
          const dialog = await page.locator("#connection-dialog").boundingBox();
          assert.ok(
            dialog.y >= -1 && dialog.y + dialog.height <= height + 1,
            "connection dialog fits the viewport",
          );
          await page.close();
        }
    }
    await fs.writeFile(
      path.join(output, "results.json"),
      JSON.stringify(results, null, 2),
    );
    console.log(
      `${results.length} browser layout scenarios passed; evidence: ${output}`,
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
