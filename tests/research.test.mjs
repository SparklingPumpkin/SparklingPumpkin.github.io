import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });
const PROJECT = "https://sparklingpumpkin.github.io/MSR-3D/";
const VIEWPORTS = [[1440, 900], [1024, 680], [393, 852], [320, 640], [852, 393]];

test("Research shows exactly three papers; only MSR-3D links, to its project page", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "research/");
  const papers = await page.locator("main article").count();
  assert.equal(papers, 3);
  const links = await page.locator("main article a").evaluateAll(nodes => nodes.map(a => [a.href, a.target]));
  assert.deepEqual(links, [[PROJECT, ""]], "one same-tab link, in the MSR-3D block");
  assert.equal(await page.locator('a[href*="openreview"], a[href$=".pdf"]').count(), 0, "no separate paper button");
  for (const id of ["aaai-title", "cvpr-title"]) {
    const card = page.locator(`article[aria-labelledby="${id}"]`);
    assert.equal(await card.locator("a, button, [tabindex]").count(), 0, "static card has nothing interactive");
    assert.equal(await card.evaluate(el => getComputedStyle(el).cursor), "default");
  }
  // The whole MSR-3D card is the link's hit area: clicking the figure goes to the project.
  await page.route(PROJECT, route => route.fulfill({ body: "project", contentType: "text/html" }));
  await page.waitForSelector(".paper-feature.is-settled");
  // Every part of the card is the link: the scene canvas centre, the figure and all four corners.
  const card = await page.locator(".paper-feature").boundingBox();
  const canvas = await page.locator(".scene-stage canvas").boundingBox();
  const figure = await page.locator(".paper-figure img").boundingBox();
  const points = {
    "canvas centre": [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2],
    figure: [figure.x + figure.width / 2, figure.y + figure.height / 2],
    "top left": [card.x + 6, card.y + 6], "top right": [card.x + card.width - 6, card.y + 6],
    "bottom left": [card.x + 6, card.y + card.height - 6], "bottom right": [card.x + card.width - 6, card.y + card.height - 6],
  };
  for (const [name, [x, y]] of Object.entries(points)) {
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("a")?.href, [x, y]);
    assert.equal(hit, PROJECT, `${name} is covered by the link`);
    await Promise.all([page.waitForURL(PROJECT), page.mouse.click(x, y)]);
    await page.goBack();
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForSelector(".paper-feature.is-settled");
  }
  assert.equal(await page.locator(".paper-feature a").count(), 1, "one link, one focus stop");
  assert.deepEqual(errors, []);
  await context.close();
});

test("the link covers the scene canvas at 1346×1003 (reported case) and on phones", async () => {
  for (const [width, height] of [[1346, 1003], [1440, 900], [393, 852], [320, 640]]) {
    const { page, context } = await openPage(env.browser, env.base + "research/", { viewport: { width, height } });
    await page.waitForSelector(".paper-feature.is-settled");
    const canvas = await page.locator(".scene-stage canvas").boundingBox();
    const card = await page.locator(".paper-feature").boundingBox();
    const x = Math.min(Math.max(canvas.x + canvas.width / 2, card.x + 4), card.x + card.width - 4);
    const y = Math.min(Math.max(canvas.y + canvas.height / 2, card.y + 4), card.y + card.height - 4);
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("a")?.href, [x, y]);
    assert.equal(hit, PROJECT, `scene centre is the link at ${width}×${height}`);
    await context.close();
  }
});

test("First author and the MSR-3D link are visible without scrolling", async () => {
  for (const [width, height] of VIEWPORTS) {
    const { page, context } = await openPage(env.browser, env.base + "research/", { viewport: { width, height } });
    await page.waitForTimeout(1300);
    for (const selector of [".paper-feature .eyebrow", ".paper-link"]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${selector} on screen at ${width}×${height} (y ${box?.y})`);
      const opacity = await page.locator(selector).evaluate(el => {
        let node = el, value = 1;
        while (node) { value *= Number(getComputedStyle(node).opacity); node = node.parentElement; }
        return value;
      });
      assert.ok(opacity > .95, `${selector} fully revealed at ${width}×${height}`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await context.close();
  }
});

test("the scene plays through to the boxed query; reduced motion shows the end state at once", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base + "research/");
  await page.waitForFunction(() => document.querySelector(".query-text")?.textContent === "the orange cat", null, { timeout: 8000 });
  assert.ok(await page.locator(".scene-stage.is-typed").count());
  await context.close();

  const still = await openPage(env.browser, env.base + "research/", { reducedMotion: "reduce" });
  await still.page.waitForFunction(() => document.querySelector(".query-text")?.textContent === "the orange cat", null, { timeout: 3000 });
  const state = await still.page.evaluate(() => ({
    reveal: document.documentElement.classList.contains("reveal-ready"),
    label: document.querySelector(".motion-toggle").textContent.trim(),
  }));
  assert.deepEqual(state, { reveal: false, label: "Motion off" });
  assert.deepEqual([...errors, ...still.errors], []);
  await still.context.close();
});

test("without WebGL the Research text is complete and nothing breaks", async () => {
  const init = () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/.test(type) ? null : original.call(this, type, ...rest);
    };
  };
  const { page, context, errors } = await openPage(env.browser, env.base + "research/", { init });
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("main article").count(), 3);
  assert.ok(await page.locator(".paper-link").isVisible());
  assert.deepEqual(errors, []);
  await context.close();
});

test("the pause control stops the ambient scenes and persists across pages", async () => {
  const { page, context } = await openPage(env.browser, env.base + "research/");
  const button = page.locator(".motion-toggle");
  await button.click();
  assert.equal((await button.textContent()).trim(), "Resume motion");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), "paused");
  await page.goto(env.base);
  await page.waitForFunction(() => document.documentElement.dataset.renderer);
  assert.equal((await page.locator(".motion-toggle").textContent()).trim(), "Resume rotation");
  await context.close();
});
