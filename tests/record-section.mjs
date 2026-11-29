// Real-speed walkthrough of a section page, entered by diving from home:
//   node tests/record-section.mjs <outDir> <section> <planetHref>
// Also writes key frames, 32 px narrow screenshots and a frame-rate probe.
import { chromium } from "playwright";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startServer } from "./serve.mjs";
import { launchLargeText } from "./helpers.mjs";

const [out = ".", section = "research", href = "research/"] = process.argv.slice(2);
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const wait = ms => new Promise(done => setTimeout(done, ms));
const smoothScroll = (page, y, ms) => page.evaluate(([y, ms]) => new Promise(done => {
  const start = scrollY, t0 = performance.now();
  const step = now => { const k = Math.min(1, (now - t0) / ms); scrollTo(0, start + (y - start) * (k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2)); k < 1 ? requestAnimationFrame(step) : done(); };
  requestAnimationFrame(step);
}), [y, ms]);
const browser = await chromium.launch({ channel: "chrome" });

for (const device of [
  { name: "1440x900", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: "393x852", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
]) {
  const { name, ...options } = device;
  const touch = !!device.hasTouch;
  const size = touch ? { width: 786, height: 1704 } : device.viewport;
  const context = await browser.newContext({ ...options, recordVideo: { dir: out, size } });
  const page = await context.newPage();
  const shot = label => page.screenshot({ path: join(out, `${name}-${label}.png`) });
  await page.goto(base);
  await wait(2600);
  const star = await page.locator(`.planet-link[href="${href}"] .star`).boundingBox();
  const at = [star.x + star.width / 2, star.y + star.height / 2];
  if (touch) await page.touchscreen.tap(...at);
  else { await page.mouse.move(...at, { steps: 20 }); await wait(500); await page.mouse.click(...at); }
  await page.waitForURL(`**/${href}`);
  for (const t of [300, 1500, 3000, 4600]) { await wait(t - (t === 300 ? 0 : 0)); await shot(`01-enter-${t}ms`); }
  await wait(2500);
  await shot("02-hero-settled");
  const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await smoothScroll(page, height * .5, 2600);
  await wait(900);
  await shot("03-mid");
  await smoothScroll(page, height, 2400);
  await wait(1200);
  await shot("04-bottom");
  if (!touch) {
    const next = await page.locator(".next-star").boundingBox();
    await page.mouse.move(next.x + next.width * .7, next.y + next.height / 2, { steps: 20 });
    await wait(1800);
    await shot("05-next-star-hover");
    await smoothScroll(page, 0, 2200);
    const card = await page.locator(".paper-feature, main .glass").first().boundingBox();
    await page.mouse.move(card.x + card.width * .3, card.y + card.height * .4, { steps: 20 });
    await wait(1400);
    await shot("06-feature-hover");
  } else {
    await smoothScroll(page, 0, 2200);
    await wait(1000);
  }
  const video = page.video();
  await context.close();
  await rename(await video.path(), join(out, `${section}-${name}.webm`));
}

// Reduced motion and no-WebGL end states.
for (const [label, options, init] of [["07-reduced-motion", { reducedMotion: "reduce" }],
  ["08-no-webgl", {}, () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(type) ? null : original.call(this, type, ...rest); };
  }]]) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  await page.goto(base + href);
  await wait(1800);
  await page.screenshot({ path: join(out, `1440x900-${label}.png`) });
  await context.close();
}

// Frame rate while the hero plays (ms between frames over 4 s).
const fps = [];
for (const [label, options, cpu] of [["1440×900 @1x", { viewport: { width: 1440, height: 900 } }],
  ["393×852 @3x, CPU ×4 slower", { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, 4]]) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  if (cpu) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpu });
  await page.goto(base + href);
  await wait(300);
  const result = await page.evaluate(() => new Promise(resolve => {
    const times = [];
    const tick = now => { times.push(now); if (now - times[0] < 4000) requestAnimationFrame(tick); else resolve(times); };
    requestAnimationFrame(tick);
  }));
  const gaps = result.slice(1).map((t, i) => t - result[i]).sort((a, b) => a - b);
  fps.push(`${label}: ${Math.round((result.length - 1) / ((result.at(-1) - result[0]) / 1000))} fps, p95 frame ${gaps[Math.floor(gaps.length * .95)].toFixed(1)} ms`);
  await context.close();
}
await writeFile(join(out, "perf.txt"), fps.join("\n") + "\n");
console.log(fps.join("\n"));
await browser.close();

const large = await launchLargeText(32);
const page = large.context.pages()[0];
for (const viewport of [{ width: 320, height: 568 }, { width: 393, height: 852 }]) {
  await page.setViewportSize(viewport);
  await page.goto(base + href);
  await wait(1800);
  await page.screenshot({ path: join(out, `${viewport.width}x${viewport.height}-09-font32-top.png`) });
  await page.mouse.wheel(0, 900);
  await wait(1200);
  await page.screenshot({ path: join(out, `${viewport.width}x${viewport.height}-09-font32-scrolled.png`) });
}
await large.close();
server.close();
