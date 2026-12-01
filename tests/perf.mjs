// TEST_CHANNEL=msedge node tests/perf.mjs [live URL]
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

const server = process.argv[2] ? null : await startServer(0);
const base = process.argv[2] || `http://127.0.0.1:${server.address().port}/`;
const profiles = [
  { label: "Desktop 1440 × 900 @1x", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { label: "Desktop 1440 × 900 @2x", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { label: "Mobile 393 × 852 @3x (emulated)", viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
let browser;
try {
  browser = process.env.TEST_CHANNEL ? await chromium.launch({ channel: process.env.TEST_CHANNEL }) :
    await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch({ channel: "msedge" })).catch(() => chromium.launch());
  for (const { label, ...profile } of profiles) {
    const context = await browser.newContext(profile);
    await context.addInitScript(() => {
      const tasks = [];
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        new PerformanceObserver(entries => tasks.push(...entries.getEntries())).observe({ entryTypes: ["longtask"] });
      }
      const round = t => +t.toFixed(1);
      function measure(times, start, end) {
        const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
        const longTasks = tasks.filter(task => task.startTime < end && task.startTime + task.duration > start);
        return { frames: times.length, fps: round(1000 * gaps.length / (times.at(-1) - times[0])),
          p95Ms: round(gaps[Math.floor(gaps.length * .95)]), worstMs: round(gaps.at(-1)),
          longTasks: longTasks.map(task => round(task.duration)) };
      }
      window.measureIdle = () => new Promise(resolve => {
        const times = [];
        const tick = time => {
          times.push(time);
          if (time - times[0] < 1300) requestAnimationFrame(tick);
          else resolve(measure(times, times[0], time));
        };
        requestAnimationFrame(tick);
      });
      window.introTiming = new Promise(resolve => {
        const times = [];
        const tick = time => {
          if (document.documentElement?.hasAttribute("data-intro-running")) times.push(time);
          else if (times.length) {
            times.push(time);
            resolve({ elapsedMs: round(time - times[0]), ...measure(times, times[0], time) });
            return;
          }
          requestAnimationFrame(tick);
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
          setTimeout(() => flightResults.push({ level: event.detail.level, kind: event.detail.kind, plannedMs: event.detail.duration,
            elapsedMs: round(end - start), ...measure(times, start, end) }), 90);
        }, { once: true });
      });
    });
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForSelector('html[data-renderer="webgl2"]', { state: "attached" });
    const ready = await page.evaluate(() => {
      const canvas = document.querySelector("canvas");
      const gl = canvas.getContext("webgl2");
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      return { elapsedMs: Math.round(performance.now()), effectiveDpr: +(canvas.width / canvas.clientWidth).toFixed(2),
        gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "WebGL 2" };
    });
    await page.waitForSelector("html:not([data-intro])", { state: "attached" });
    const intro = await page.evaluate(() => window.introTiming);
    const idle = await page.evaluate(() => window.measureIdle());
    const plan = [
      ["universe-to-agent-lab", '[data-marker="agent-lab"]'],
      ["agent-lab-to-skill-hub", '[data-marker="skill-hub"]'],
      ["skill-hub-to-agent-workflows", '[data-marker="agent-workflows"]'],
      ["neighbor-back-to-body", null],
      ["body-back-to-galaxy", null],
      ["galaxy-to-galaxy", '[data-compass="trajectory"]'],
      ["back-to-agent-lab", null],
      ["back-to-universe", null],
      ["universe-to-trajectory", '[data-marker="trajectory"]'],
      ["trajectory-to-cards", '[data-marker="zjut"]'],
      ["trajectory-between-cards", '[data-marker="shu"]'],
    ];
    for (const [i, [, selector]] of plan.entries()) {
      if (selector) await page.locator(selector).evaluate(element => element.click());
      else await page.evaluate(() => history.back());
      await page.waitForFunction(count => window.flightResults.length === count, i + 1);
    }
    const flights = (await page.evaluate(() => flightResults)).map((flight, index) => ({ direction: plan[index][0], ...flight }));
    const cardsIdle = await page.evaluate(() => window.measureIdle());
    console.log(JSON.stringify({ label, browser: browser.version(), ready, intro, idle, cardsIdle, flights }));
    await context.close();
  }
} finally {
  await browser?.close();
  server?.close();
}
