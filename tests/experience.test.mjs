import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

test("Experience keeps the approved 51WORLD copy and adds no metrics", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "experience/");
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  for (const phrase of ["Experience", "June–September 2026", "51WORLD", "Algorithm intern · Simulation team",
    "I worked on dynamic scene reconstruction and vehicle relighting for SimOne, 51WORLD’s driving simulation platform."]) {
    assert.ok(text.includes(phrase), `contains “${phrase}”`);
  }
  assert.ok(!/\d+\s*(hours?|minutes?|小时|分钟)|→/.test(text), "no time-saving metric");
  assert.deepEqual(await page.locator("time").evaluateAll(t => t.map(x => x.getAttribute("datetime"))), ["2026-06", "2026-09"]);
  assert.deepEqual(errors, []);
  await context.close();
});

test("the date column stays in view while the entry scrolls (wide layout)", async () => {
  const { page, context } = await openPage(env.browser, env.base + "experience/", { viewport: { width: 1440, height: 600 } });
  await page.waitForTimeout(1200);
  const position = await page.locator(".role-period").evaluate(el => getComputedStyle(el).position);
  assert.equal(position, "sticky");
  const card = await page.locator(".role-card").boundingBox();
  await page.evaluate(y => scrollBy(0, y), card.y - 40);
  await page.waitForTimeout(300);
  const date = await page.locator(".role-period").boundingBox();
  assert.ok(date.y >= 0 && date.y < 120, `date pinned near the top (y ${date.y})`);
  await context.close();
});

test("company and dates are on the first screen; the scene degrades cleanly", async () => {
  for (const [width, height] of [[1440, 900], [1024, 680], [393, 852], [320, 640]]) {
    const { page, context } = await openPage(env.browser, env.base + "experience/", { viewport: { width, height } });
    await page.waitForTimeout(1300);
    for (const selector of [".role-period", "#experience-company"]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y + box.height <= height, `${selector} visible at ${width}×${height}`);
    }
    await context.close();
  }
  const init = () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : original.call(this, type, ...rest); };
  };
  const { page, context, errors } = await openPage(env.browser, env.base + "experience/", { init });
  await page.waitForSelector(".lidar-stage.no-scene", { state: "attached" });
  assert.ok(await page.locator("#experience-company").isVisible());
  assert.deepEqual(errors, []);
  await context.close();
  const still = await openPage(env.browser, env.base + "experience/", { reducedMotion: "reduce" });
  await still.page.waitForTimeout(800);
  assert.equal(await still.page.evaluate(() => document.documentElement.classList.contains("reveal-ready")), false);
  assert.equal((await still.page.locator(".motion-toggle").textContent()).trim(), "Motion off");
  await still.context.close();
});
