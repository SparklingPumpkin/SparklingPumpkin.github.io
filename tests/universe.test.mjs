import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, devices } from "playwright";
import { startServer } from "./serve.mjs";
import { sectors, destination } from "../assets/atlas-content.mjs";

let server, browser, base;

before(async () => {
  if (process.env.TEST_BASE) base = process.env.TEST_BASE.replace(/\/$/, "");
  else {
    server = await startServer(0);
    base = `http://127.0.0.1:${server.address().port}`;
  }
  if (process.env.TEST_CHANNEL) browser = await chromium.launch({ channel: process.env.TEST_CHANNEL });
  else {
    browser = await chromium.launch({ channel: "chrome" }).catch(() =>
      chromium.launch({ channel: "msedge" })).catch(() => chromium.launch());
  }
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function open(t, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  t.after(() => assert.deepEqual(errors, []));
  return { context, page };
}

async function load(page, path, level, sector = "home", body = "") {
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200);
  await page.waitForSelector('html[data-renderer="webgl2"]', { state: "attached" });
  await expectRoute(page, path, level, sector, body);
}

async function expectRoute(page, path, level, sector = "home", body = "") {
  await page.waitForURL(base + path);
  await page.waitForSelector(`html[data-level="${level}"][data-route="${sector}"][data-focus="${body}"]`, { state: "attached" });
}

const compass = (page, name) => page.getByRole("navigation", { name: "Star map" }).getByRole("link", { name, exact: true });
const inFlight = page => page.locator("html").getAttribute("data-flight");
const settled = page => page.waitForSelector("html:not([data-flight])", { state: "attached" });

test("direct loads and refresh cover the universe, three galaxies and all nine bodies", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/", "universe");
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "Distill the World");
  for (const sector of sectors) {
    await load(page, destination(sector), "galaxy", sector.id);
    assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), sector.name);
    assert.equal(await page.locator(".body-marker:visible").count(), 3);
    assert.equal(await page.locator('#leaders path:not([hidden])[d]').count(), 6);
    assert.equal(await compass(page, sector.name).getAttribute("aria-current"), "page");
    for (const body of sector.bodies) {
      await load(page, destination(sector, body), "body", sector.id, body.id);
      assert.equal(await page.getByRole("heading", { level: 3 }).textContent(), body.name);
      assert.match(await page.title(), /Jianan Fu$/);
    }
  }
  await page.reload();
  await expectRoute(page, "/beyond-research/?focus=photography", "body", "beyond-research", "photography");
});

test("legacy URL and hash links focus the equivalent Trajectory body", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  for (const [source, path, body] of [
    ["/education/", "/trajectory/#zjut", "zjut"],
    ["/education/#shu", "/trajectory/#shu", "shu"],
    ["/experience/", "/trajectory/#51world", "51world"],
    ["/#education", "/trajectory/#zjut", "zjut"],
    ["/#experience", "/trajectory/#51world", "51world"],
  ]) {
    await page.goto(base + source);
    await expectRoute(page, path, "body", "trajectory", body);
  }
  await page.goto(base + "/#work");
  await expectRoute(page, "/research/", "galaxy", "research");
});

test("click, cross-sector jump, Back and Forward retain the exact document and canvas", async t => {
  const { page } = await open(t);
  await load(page, "/", "universe");
  await page.evaluate(() => {
    window.atlasCanvas = document.querySelector("canvas");
    window.atlasContext = atlasCanvas.getContext("webgl2");
    window.flights = [];
    addEventListener("atlasflightstart", event => flights.push(["start", event.detail.level]));
    addEventListener("atlasflightend", event => flights.push(["end", event.detail.level]));
  });
  await page.getByRole("navigation", { name: "Portfolio sectors" }).getByRole("link", { name: /Research$/, exact: false }).first().click();
  await expectRoute(page, "/research/", "galaxy", "research");
  assert.equal(await inFlight(page), "true");
  await settled(page);
  await page.getByRole("link", { name: /Primary.*MSR-3D/ }).click();
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await settled(page);
  await compass(page, "Trajectory").click();
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  await settled(page);
  await page.goBack();
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  await settled(page);
  await page.goForward();
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  await settled(page);
  const result = await page.evaluate(() => ({
    sameCanvas: atlasCanvas === document.querySelector("canvas") && atlasContext === atlasCanvas.getContext("webgl2"),
    navigationEntries: performance.getEntriesByType("navigation").length, flights,
  }));
  assert.equal(result.sameCanvas, true);
  assert.equal(result.navigationEntries, 1);
  assert.deepEqual(result.flights, ["galaxy", "body", "galaxy", "body", "galaxy"].flatMap(level => [["start", level], ["end", level]]));
});

test("keyboard and back control step out one level; links remain native", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/", "universe");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Skip to content");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement.id), "main");
  const research = page.getByRole("link", { name: /01 \/ Publications Research/i });
  await research.focus();
  await page.keyboard.press("Enter");
  await expectRoute(page, "/research/", "galaxy", "research");
  assert.equal(await page.evaluate(() => document.activeElement.id), "view-title");
  const msr = page.getByRole("link", { name: /Primary.*MSR-3D/ });
  await msr.focus();
  await page.keyboard.press("Enter");
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  assert.equal(await page.evaluate(() => document.activeElement.id), "msr-3d");
  assert.equal(await page.getByRole("link", { name: "Project page" }).getAttribute("href"), "https://sparklingpumpkin.github.io/MSR-3D/");
  assert.equal(await page.getByRole("link", { name: "GitHub" }).getAttribute("href"), "https://github.com/SparklingPumpkin");
  assert.match(await page.getByRole("link", { name: "LinkedIn" }).getAttribute("href"), /^https:\/\/www.linkedin.com\/in\//);
  await page.keyboard.press("Escape");
  await expectRoute(page, "/research/", "galaxy", "research");
  await page.getByRole("link", { name: "← Universe" }).click();
  await expectRoute(page, "/", "universe");
  await page.getByRole("link", { name: "Globe credits" }).click();
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "Globe credits");
});

test("reduced motion cuts immediately and the pause control stops ambient rendering", async t => {
  const { page } = await open(t, { reducedMotion: "reduce" });
  await load(page, "/research/", "galaxy", "research");
  assert.equal(await page.getByRole("button", { name: "Reduced motion" }).isDisabled(), true);
  const label = page.locator('[data-marker="msr-3d"]');
  const markerPosition = () => label.evaluate(element => element.style.transform);
  const initial = await markerPosition();
  await page.waitForTimeout(300);
  assert.equal(await markerPosition(), initial);
  await compass(page, "Trajectory").click();
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  assert.equal(await inFlight(page), null);
  await compass(page, "Research").click();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(old => document.querySelector('[data-marker="msr-3d"]').style.transform !== old, initial);
  await page.getByRole("button", { name: "Pause motion" }).click();
  const pause = page.getByRole("button", { name: "Resume motion" });
  assert.equal(await pause.getAttribute("aria-pressed"), "true");
  await page.waitForTimeout(60);
  const paused = await markerPosition();
  await page.waitForTimeout(300);
  assert.equal(await markerPosition(), paused);
  await pause.click();
  await page.waitForFunction(old => document.querySelector('[data-marker="msr-3d"]').style.transform !== old, paused);
});

test("a hidden document suspends WebGL work and resumes without replacing the scene", async t => {
  const { page } = await open(t);
  await load(page, "/research/", "galaxy", "research");
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const clear = gl.clear.bind(gl);
    window.clearCount = 0;
    gl.clear = (...args) => { clearCount++; clear(...args); };
    window.setHidden = hidden => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });
  await page.waitForFunction(() => clearCount > 2);
  const count = await page.evaluate(() => { setHidden(true); return clearCount; });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => clearCount), count);
  await page.evaluate(() => setHidden(false));
  await page.waitForFunction(old => clearCount > old + 2, count);
});

test("WebGL disabled and JavaScript disabled keep the full portfolio legible", async t => {
  const { context, page } = await open(t);
  await context.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.startsWith("webgl") ? null : getContext.call(this, kind, ...args);
    };
  });
  await page.goto(base + "/trajectory/?focus=51world");
  await page.waitForSelector('html[data-renderer="static"]', { state: "attached" });
  assert.equal(await page.locator("canvas").isVisible(), false);
  assert.equal(await page.locator("main article:visible").count(), 9);
  assert.match(await page.locator("main").textContent(), /dynamic scene reconstruction and vehicle relighting/);
  assert.equal(await page.locator('[id="51world"]').getAttribute("data-selected"), "true");
  await page.getByRole("navigation", { name: "Portfolio sectors" }).getByRole("link", { name: /Publications Research/ }).click();
  await page.waitForURL(base + "/research/");
  assert.equal(await page.getByRole("link", { name: "Project page" }).isVisible(), true);

  const { page: noScripts } = await open(t, { javaScriptEnabled: false });
  await noScripts.goto(base + "/beyond-research/");
  assert.equal(await noScripts.locator("main article:visible").count(), 9);
  assert.equal(await noScripts.getByText("摄影", { exact: true }).isVisible(), true);
  await noScripts.goto(base + "/experience/");
  await noScripts.waitForURL(base + "/trajectory/#51world");
  assert.equal(await noScripts.locator('[id="51world"]').isVisible(), true);
});

test("mobile horizontal touches jump sectors and tapping a body opens its details", async t => {
  const { context, page } = await open(t, { ...devices["iPhone 13"], reducedMotion: "reduce" });
  await load(page, "/", "universe");
  const cdp = await context.newCDPSession(page);
  const swipe = async (x1, x2) => {
    const point = x => [{ x, y: 430 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x1) });
    for (let i = 1; i <= 5; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point(x1 + (x2 - x1) * i / 5) });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await swipe(280, 100);
  await expectRoute(page, "/research/", "galaxy", "research");
  await swipe(280, 100);
  await expectRoute(page, "/trajectory/", "galaxy", "trajectory");
  await swipe(100, 280);
  await expectRoute(page, "/research/", "galaxy", "research");
  const marker = page.locator('[data-marker="msr-3d"]');
  await marker.tap();
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  assert.equal(await page.getByRole("link", { name: "Project page" }).isVisible(), true);
  await page.goBack();
  await expectRoute(page, "/research/", "galaxy", "research");
  const path = await page.locator('#leaders .marker-line:not([hidden])').first().getAttribute("d");
  const [, x, y] = path.match(/^M([\d.]+) ([\d.]+)/);
  await page.touchscreen.tap(+x, +y - 4);
  await expectRoute(page, "/research/?focus=msr-3d", "body", "research", "msr-3d");
  assert.ok(await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    return canvas.width / innerWidth < 1.2 && document.documentElement.scrollWidth === innerWidth;
  }));
});
