// Real-speed demo of the Beyond Research ink brush: node tests/record-ink.mjs <outDir>
import { chromium } from "playwright";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { startServer } from "./serve.mjs";

const out = process.argv[2] || ".";
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const wait = ms => new Promise(done => setTimeout(done, ms));
const browser = await chromium.launch({ channel: "chrome" });
for (const device of [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "393x852", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
]) {
  const { name, ...options } = device;
  const touch = !!device.hasTouch;
  const context = await browser.newContext({ ...options, recordVideo: { dir: out, size: touch ? { width: 786, height: 1704 } : device.viewport } });
  const page = await context.newPage();
  const cdp = touch && await context.newCDPSession(page);
  await page.goto(base + "beyond-research/");
  await wait(9000); // watch the opening fall on the board
  await page.locator(".pastime-drawing").evaluate(el => el.scrollIntoView({ block: "center", behavior: "smooth" }));
  await wait(7600); // one full ensō: painted in 2.4 s, held 3 s, faded, repainted
  const box = await page.locator(".pastime-drawing").boundingBox();
  for (let stroke = 0; stroke < 3; stroke++) {
    const y0 = box.y + box.height * (.3 + stroke * .2);
    const path = i => [box.x + box.width * (.1 + .8 * i / 80), y0 + Math.sin(i / 80 * Math.PI * (2 + stroke)) * box.height * .12];
    if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: path(0)[0], y: path(0)[1] }] });
    for (let i = 0; i <= 80; i++) {
      const [x, y] = path(i);
      if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
      else await page.mouse.move(x, y);
      await wait(8 + (i % 20) * (stroke + 1));
    }
    if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await wait(900);
  }
  await wait(2500); // the ink dries
  const video = page.video();
  await context.close();
  await rename(await video.path(), join(out, `beyond-ink-${name}.webm`));
}
await browser.close();
server.close();
