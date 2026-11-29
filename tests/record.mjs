// Records the home walkthrough at real speed: node tests/record.mjs <outDir>
import { chromium } from "playwright";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { startServer } from "./serve.mjs";

const out = process.argv[2] || ".";
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const wait = ms => new Promise(done => setTimeout(done, ms));

async function touchDrag(cdp, from, to, steps, stepMs) {
  const point = p => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(from) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }) });
    await wait(stepMs);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

for (const device of [
  { name: "home-1440x900", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: "home-393x852", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
]) {
  const browser = await chromium.launch({ channel: "chrome" });
  const { name, ...options } = device;
  const size = device.viewport.width < 500 ? { width: 786, height: 1704 } : device.viewport;
  const context = await browser.newContext({ ...options, recordVideo: { dir: out, size } });
  const page = await context.newPage();
  const touch = device.hasTouch && await context.newCDPSession(page);
  await page.goto(base);
  await wait(5200); // first five seconds untouched
  const title = await page.locator("#title").boundingBox();
  const start = { x: title.x + title.width * .3, y: title.y + title.height / 2 };
  const move = touch
    ? (a, b, steps, ms) => touchDrag(touch, a, b, steps, ms)
    : async (a, b, steps, ms) => {
        await page.mouse.move(a.x, a.y); await page.mouse.down();
        for (let i = 1; i <= steps; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); await wait(ms); }
        await page.mouse.up();
      };
  if (!touch) { await page.mouse.move(start.x - 200, start.y + 140, { steps: 12 }); await wait(500); await page.mouse.move(start.x, start.y, { steps: 20 }); await wait(400); }
  await move(start, { x: start.x + (touch ? 110 : 180), y: start.y + (touch ? 0 : 24) }, 40, 35);   // slow drag, settles
  await wait(1800);
  await move({ x: start.x + 60, y: start.y }, { x: start.x - (touch ? 140 : 220), y: start.y }, 6, 12); // fast flick
  await wait(500);
  if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
  else { await page.mouse.move(start.x, start.y); await page.mouse.down(); }   // catch it
  await wait(700);
  if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  else await page.mouse.up();
  await wait(1500);
  if (!touch) {
    for (const href of ["research/", "experience/", "beyond-research/", "education/"]) {
      const box = await page.locator(`.planet-link[href="${href}"] .star`).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 25 });
      await wait(1100);
    }
  }
  const research = await page.locator('.planet-link[href="research/"] .star').boundingBox();
  if (!touch) { await page.mouse.move(research.x + research.width / 2, research.y + research.height / 2, { steps: 20 }); await wait(500); }
  if (touch) await page.touchscreen.tap(research.x + research.width / 2, research.y + research.height / 2);
  else await page.mouse.click(research.x + research.width / 2, research.y + research.height / 2);
  await page.waitForURL("**/research/");
  await wait(2600);
  await page.goBack();
  await wait(3200);
  const video = page.video();
  await context.close();
  await rename(await video.path(), join(out, `${name}.webm`));
  await browser.close();
  console.log("recorded", name);
}
server.close();
