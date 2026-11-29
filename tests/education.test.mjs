import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

const track = page => page.evaluate(() => ({
  offset: parseFloat(getComputedStyle(document.querySelector(".track-lit")).strokeDashoffset),
  cy: Number(document.querySelector(".track-dot").getAttribute("cy")),
}));

test("Education keeps the approved copy for both stops", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "education/");
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  for (const phrase of ["Zhejiang University of Technology", "Bachelor’s in Mathematics and Applied Mathematics",
    "September 2020 – June 2024", "Completed", "Shanghai University", "Master’s in Artificial Intelligence",
    "September 2024 – June 2027 (expected)", "Currently enrolled."]) {
    assert.ok(text.includes(phrase), `contains “${phrase}”`);
  }
  assert.deepEqual(await page.locator("time").evaluateAll(t => t.map(x => x.getAttribute("datetime"))),
    ["2020-09", "2024-06", "2024-09", "2027-06"]);
  assert.equal(await page.locator('ol[aria-label="Education timeline"] > li').count(), 2);
  assert.deepEqual(errors, []);
  await context.close();
});

test("scrolling moves the light along the track from the first stop to the second", async () => {
  const { page, context } = await openPage(env.browser, env.base + "education/", { viewport: { width: 1440, height: 900 } });
  await page.waitForTimeout(800);
  const top = await track(page);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  const bottom = await track(page);
  assert.ok(top.offset > 0, `path not drawn at the top (offset ${top.offset})`);
  assert.ok(bottom.offset < 1, `path fully drawn at the end (offset ${bottom.offset})`);
  assert.ok(bottom.cy > top.cy + 100, "the light moved down the track");
  const markers = await page.locator(".stop-marker").evaluateAll(m => m.map(x => x.getBoundingClientRect().top));
  const dot = await page.locator(".track-dot").boundingBox();
  assert.ok(Math.abs(dot.y + dot.height / 2 - (markers[1] + 6)) < 8, "the light ends on the Shanghai University stop");
  const breathing = await page.locator(".breathing-dot").evaluate(el => getComputedStyle(el).animationName);
  assert.equal(breathing, "breathe");
  await context.close();
});

test("reduced motion shows the finished track and a still enrolment dot", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "education/", { reducedMotion: "reduce" });
  await page.waitForTimeout(800);
  assert.ok((await track(page)).offset < 1);
  assert.equal(await page.locator(".breathing-dot").evaluate(el => getComputedStyle(el).animationName), "none");
  assert.deepEqual(errors, []);
  await context.close();
});

test("Experience draws a timeline hairline beside the date on wide screens", async () => {
  const { page, context } = await openPage(env.browser, env.base + "experience/", { viewport: { width: 1440, height: 900 } });
  await page.waitForTimeout(2000);
  const line = await page.locator(".role-line").boundingBox();
  const card = await page.locator(".role-card").boundingBox();
  assert.ok(line && line.width <= 1.5 && Math.abs(line.y + line.height - (card.y + card.height)) < 2, "line runs to the card's bottom");
  await context.close();
});
