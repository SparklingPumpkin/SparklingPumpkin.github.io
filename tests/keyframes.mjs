// Key-frame screenshots for review: node tests/keyframes.mjs <outDir>
import { chromium } from "playwright";
import { join } from "node:path";
import { startServer } from "./serve.mjs";
import { launchLargeText } from "./helpers.mjs";

const out = process.argv[2] || ".";
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const wait = ms => new Promise(done => setTimeout(done, ms));
const browser = await chromium.launch({ channel: "chrome" });
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.png`) });

for (const [label, options] of [["1440x900", { viewport: { width: 1440, height: 900 } }],
  ["393x852", { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }]]) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const t0 = Date.now();
  await page.goto(base);
  for (const t of [450, 900, 1400, 1900]) { await wait(Math.max(0, t - (Date.now() - t0))); await shot(page, `${label}-01-intro-${t}ms`); }
  await wait(5000 - (Date.now() - t0));
  await shot(page, `${label}-02-settled-5s`);
  if (!options.hasTouch) {
    for (const [index, href] of ["research/", "experience/", "education/", "beyond-research/"].entries()) {
      const box = await page.locator(`.planet-link[href="${href}"] .star`).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
      await wait(450);
      await shot(page, `${label}-03-hover-${index + 1}-${href.replace("/", "")}`);
    }
    const c = await page.locator(".field").boundingBox();
    await page.mouse.move(c.x + c.width / 2 - 60, c.y + c.height / 2 - 40, { steps: 10 });
    await wait(500);
    await shot(page, `${label}-04-pointer-dust`);
    await page.mouse.down();
    for (let i = 0; i < 6; i++) { await page.mouse.move(c.x + c.width / 2 - 60 + i * 30, c.y + c.height / 2 - 40); await wait(16); }
    await shot(page, `${label}-05-drag-trail`);
    await page.mouse.up();
    await wait(1800);
  }
  const box = await page.locator('.planet-link[href="research/"] .star').boundingBox();
  const d0 = Date.now();
  if (options.hasTouch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  for (const t of [120, 330, 520]) {
    await wait(Math.max(0, t - (Date.now() - d0)));
    if (Date.now() - d0 < 760) await shot(page, `${label}-06-dive-${t}ms`);
  }
  await page.waitForURL("**/research/");
  await shot(page, `${label}-07-arrive-research`);
  await wait(900);
  await shot(page, `${label}-08-research-page`);
  await page.goBack();
  await wait(350);
  await shot(page, `${label}-09-return-350ms`);
  await wait(1200);
  await shot(page, `${label}-10-return-settled`);
  await context.close();
}

const fallback = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await fallback.addInitScript(() => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : original.call(this, type, ...rest); };
});
const fallbackPage = await fallback.newPage();
await fallbackPage.goto(base);
await wait(2000);
await shot(fallbackPage, "1440x900-11-no-webgl-2d-fallback");
await fallback.close();

const reduced = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const reducedPage = await reduced.newPage();
await reducedPage.goto(base);
await wait(1200);
await shot(reducedPage, "1440x900-12-reduced-motion");
await reduced.close();
await browser.close();

const large = await launchLargeText(32);
const page = large.context.pages()[0];
for (const viewport of [{ width: 320, height: 568 }, { width: 393, height: 852 }]) {
  await page.setViewportSize(viewport);
  await page.goto(base);
  await wait(2800);
  await shot(page, `${viewport.width}x${viewport.height}-13-font32-top`);
  await page.mouse.wheel(0, 600);
  await wait(500);
  await shot(page, `${viewport.width}x${viewport.height}-13-font32-planets`);
}
await large.close();
server.close();
