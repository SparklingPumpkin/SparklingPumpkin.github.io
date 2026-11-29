import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

test("Beyond Research keeps the approved sentence and only Go and drawing", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "beyond-research/");
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  assert.ok(text.includes("I enjoy playing Go and drawing digitally."));
  assert.deepEqual(await page.locator("main h2").allTextContents(), ["Go", "Digital drawing"]);
  assert.equal(await page.locator("main img").count(), 0, "no invented artwork");
  assert.equal(await page.locator(".frames").getAttribute("aria-hidden"), "true", "placeholders are hidden from assistive tech");
  assert.deepEqual(errors, []);
  await context.close();
});

test("the ink stroke follows the pointer and dries within two seconds", async () => {
  const { page, context } = await openPage(env.browser, env.base + "beyond-research/");
  await page.waitForFunction(() => document.querySelector(".pastime-drawing").ink);
  const box = await page.locator(".pastime-drawing").boundingBox();
  await page.mouse.move(box.x + 40, box.y + 60);
  for (let i = 1; i <= 20; i++) { await page.mouse.move(box.x + 40 + i * 20, box.y + 60 + (i % 5) * 8); await page.waitForTimeout(16); }
  const count = () => page.evaluate(() => document.querySelector(".pastime-drawing").ink.points.length);
  assert.ok(await count() > 10, "stroke recorded");
  const widths = await page.evaluate(() => document.querySelector(".pastime-drawing").ink.points.map(p => p.w));
  assert.ok(Math.max(...widths) - Math.min(...widths) > .5, "width varies with speed");
  await page.waitForTimeout(2300);
  assert.equal(await count(), 0, "ink has dried");
  await context.close();
});

test("reduced motion: no ink and a still board", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "beyond-research/", { reducedMotion: "reduce" });
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => document.querySelector(".pastime-drawing").ink), null);
  assert.equal((await page.locator(".motion-toggle").textContent()).trim(), "Motion off");
  assert.deepEqual(errors, []);
  await context.close();
});
