import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage, waitForRenderer, globeState, angleDelta, SECTIONS } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

test("clicking a planet dives into its page in the same tab; Back restores the globe angle", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base);
  await waitForRenderer(page);
  await page.keyboard.press("Escape");
  await page.focus(".field");
  for (let index = 0; index < 4; index++) await page.keyboard.press("ArrowRight");
  const angle = await globeState(page);
  const pages = context.pages().length;
  const started = Date.now();
  await page.locator('.planet-link[href="research/"]').click();
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("is-diving")), "dive plays");
  await page.waitForURL(env.base + "research/");
  const took = Date.now() - started;
  assert.ok(took > 500 && took < 2500, `dive takes about 0.8 s (${took} ms)`);
  assert.equal(context.pages().length, pages, "same tab");
  assert.equal(await page.locator("h1").innerText(), "Research");
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("arriving")), false, "veil clears");
  assert.ok(await page.evaluate(() => document.activeElement === document.body), "focus starts at the top of the new page");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Skip to content");

  await page.goBack();
  await page.waitForURL(env.base);
  await waitForRenderer(page);
  await page.waitForTimeout(300);
  const back = await globeState(page);
  assert.ok(Math.abs(angleDelta(back.yaw, angle.yaw)) < .2, `angle restored (${back.yaw} vs ${angle.yaw})`);
  assert.ok(Math.abs(back.pitch - angle.pitch) < .01);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("is-diving")), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test("keyboard activation returns focus to the planet on Back and keeps the pause setting", async () => {
  const { page, context } = await openPage(env.browser, env.base);
  await waitForRenderer(page);
  await page.locator(".motion-toggle").click();
  await page.locator('.planet-link[href="education/"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(env.base + "education/");
  await page.goBack();
  await page.waitForURL(env.base);
  await waitForRenderer(page);
  await page.waitForFunction(() => document.activeElement?.getAttribute("href") === "education/");
  assert.equal((await page.locator(".motion-toggle").textContent()).trim(), "Resume rotation");
  await context.close();
});

test("modified clicks keep normal link behaviour", async () => {
  const { page, context } = await openPage(env.browser, env.base);
  await waitForRenderer(page);
  const opened = context.waitForEvent("page");
  await page.locator('.planet-link[href="experience/"]').click({ modifiers: ["Control"] });
  const tab = await opened;
  await tab.waitForLoadState();
  assert.equal(new URL(tab.url()).pathname, "/experience/");
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("is-diving")), false);
  await context.close();
});

test("reduced motion: no entrance or dive, rotation off, settled first frame", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base, { reducedMotion: "reduce" });
  assert.equal(await waitForRenderer(page), "webgl");
  const state = await page.evaluate(() => ({
    entry: document.documentElement.dataset.entry,
    intro: document.documentElement.classList.contains("is-intro"),
    label: document.querySelector(".motion-toggle").textContent.trim(),
    disabled: document.querySelector(".motion-toggle").disabled,
    letters: [...document.querySelectorAll(".title-letter")].every(el => getComputedStyle(el).animationName === "none"),
  }));
  assert.deepEqual(state, { entry: "none", intro: false, label: "Rotation off", disabled: true, letters: true });
  const first = await globeState(page);
  await page.waitForTimeout(600);
  assert.equal((await globeState(page)).yaw, first.yaw, "does not rotate");
  await page.locator('.planet-link[href="research/"]').click();
  await page.waitForURL(env.base + "research/");
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("arriving")), false, "no veil");
  assert.deepEqual(errors, []);
  await context.close();
});

test("without WebGL2 the 2D globe is used and still rotates and drags", async () => {
  const init = () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" || type === "webgl" ? null : original.call(this, type, ...rest);
    };
  };
  const { page, context, errors } = await openPage(env.browser, env.base, { init });
  assert.equal(await waitForRenderer(page), "2d");
  assert.equal(await page.locator(".field-canvas").count(), 1);
  assert.equal(await page.locator(".sky").isHidden(), true);
  const nonBlank = await page.evaluate(() => {
    const canvas = document.querySelector(".field-canvas");
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    for (let i = 0; i < data.length; i += 4 * 97) if (data[i] + data[i + 1] + data[i + 2] > 60) lit++;
    return lit;
  });
  assert.ok(nonBlank > 50, "2D globe painted");
  const a = await globeState(page);
  await page.waitForTimeout(500);
  assert.ok(angleDelta((await globeState(page)).yaw, a.yaw) > 0, "rotates");
  assert.deepEqual(errors.filter(e => !/WebGL globe unavailable/.test(e)), []);
  await context.close();
});

test("section pages load directly, survive refresh and mark the current page", async () => {
  const { page, context, errors } = await openPage(env.browser);
  for (const section of SECTIONS) {
    const response = await page.goto(env.base + section + "/");
    assert.equal(response.status(), 200);
    await page.reload();
    const current = await page.locator('.section-nav [aria-current="page"]').getAttribute("href");
    assert.equal(current, `../${section}/`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});
