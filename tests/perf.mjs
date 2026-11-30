// Real-time flight probe: TEST_CHANNEL=msedge node tests/perf.mjs [site URL]
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

const server = process.argv[2] ? null : await startServer(0);
const base = process.argv[2] || `http://127.0.0.1:${server.address().port}/`;
const profiles = [
  { name: "Desktop 1440 × 900 @1x", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: "Desktop 1440 × 900 @2x", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: "Mobile 393 × 852 @3x (emulated)", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
let browser;
try {
  browser = await chromium.launch({ channel: process.env.TEST_CHANNEL ?? "chrome" }).catch(() => chromium.launch());
  for (const { name, ...profile } of profiles) {
    const context = await browser.newContext(profile);
    await context.addInitScript(() => {
      const tasks = [];
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        new PerformanceObserver(entries => tasks.push(...entries.getEntries())).observe({ entryTypes: ["longtask"] });
      }
      const measure = times => {
        const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
        const round = t => Math.round(t * 10) / 10;
        return { frames: times.length, fps: round(1000 * gaps.length / (times.at(-1) - times[0])),
          p95Ms: round(gaps[Math.floor(gaps.length * .95)]), worstMs: round(gaps.at(-1)) };
      };
      window.measureGlobe = () => new Promise(resolve => {
        const times = [];
        const tick = time => {
          times.push(time);
          if (time - times[0] < 1300) requestAnimationFrame(tick);
          else resolve(measure(times));
        };
        requestAnimationFrame(tick);
      });
      window.flightResults = [];
      addEventListener("atlasflightstart", event => {
        const times = [];
        const start = performance.now();
        let frame;
        const tick = time => { times.push(time); frame = requestAnimationFrame(tick); };
        frame = requestAnimationFrame(tick);
        addEventListener("atlasflightend", () => {
          cancelAnimationFrame(frame);
          const end = performance.now();
          setTimeout(() => {
            const longTasks = tasks.filter(task => task.startTime < end && task.startTime + task.duration > start);
            window.flightResults.push({ mode: event.detail.mode, direction: event.detail.direction,
              ...measure(times), longTasks: longTasks.map(task => +task.duration.toFixed(1)) });
          }, 75);
        }, { once: true });
      });
    });
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForSelector("html[data-renderer]", { state: "attached" });
    await page.waitForTimeout(2700);
    const gpu = await page.evaluate(() => {
      const canvas = document.querySelector(".sky");
      const gl = canvas.getContext("webgl2");
      const debug = gl?.getExtension("WEBGL_debug_renderer_info");
      return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : document.documentElement.dataset.renderer;
    });
    const globe = await page.evaluate(() => window.measureGlobe());
    const link = page.locator('.galaxy-link[data-system="research"]');
    await link.focus();
    await page.waitForTimeout(170);
    await link.click();
    await page.waitForSelector('html[data-route="research"]', { state: "attached" });
    await page.goBack();
    await page.waitForSelector('html[data-route="home"]', { state: "attached" });
    await page.waitForFunction(() => window.flightResults.length === 2);
    console.log(JSON.stringify({ name, browser: browser.version(), gpu, globe, flights: await page.evaluate(() => flightResults) }));
    await context.close();
  }
} finally {
  await browser?.close();
  server?.close();
}
