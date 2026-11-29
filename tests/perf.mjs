// Frame-rate probe: node tests/perf.mjs. Measures rAF cadence for 5 s after
// the entrance in several emulated device profiles on this machine.
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const profiles = [
  { name: "desktop 1440×900 @1x", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: "desktop 1440×900 @2x", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: "desktop 1440×900 @1x, CPU ×4 slower", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, cpu: 4 },
  { name: "phone 393×852 @3x, CPU ×4 slower", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, cpu: 4 },
  { name: "desktop 1440×900 @1x, software GPU", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, software: true },
  { name: "phone 393×852 @3x, CPU ×6, software GPU", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, cpu: 6, software: true },
];
for (const { name, cpu, software, ...options } of profiles) {
  const browser = await chromium.launch({ channel: "chrome", args: software ? ["--use-angle=swiftshader", "--disable-gpu"] : [] });
  const context = await browser.newContext(options);
  const page = await context.newPage();
  if (cpu) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: cpu });
  await page.goto(base);
  await page.waitForTimeout(3500);
  const result = await page.evaluate(() => new Promise(resolve => {
    const times = [];
    const tick = now => { times.push(now); if (now - times[0] < 5000) requestAnimationFrame(tick); else done(); };
    const done = () => {
      const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
      resolve({ fps: Math.round((times.length - 1) / ((times.at(-1) - times[0]) / 1000) * 10) / 10,
        p95: Math.round(gaps[Math.floor(gaps.length * .95)] * 10) / 10 });
    };
    requestAnimationFrame(tick);
  }));
  const gl = await page.evaluate(() => {
    const c = document.querySelector(".sky");
    return { renderer: document.documentElement.dataset.renderer, backing: `${c.width}×${c.height}` };
  });
  const stats = await page.evaluate(() => window.__globeStats);
  console.log(`${name}: ${result.fps} fps, p95 frame ${result.p95} ms, ${gl.renderer}, canvas ${gl.backing}`, stats ? `tier ${stats.tier}, ${stats.particles} particles` : "");
  await browser.close();
}
server.close();
