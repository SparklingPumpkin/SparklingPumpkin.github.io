import { chromium, webkit } from "playwright";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "./serve.mjs";

export const SECTIONS = ["research", "experience", "education", "beyond-research"];

export async function setup() {
  const server = await startServer(0);
  const base = `http://127.0.0.1:${server.address().port}/`;
  // Prefer installed Chrome (real GPU); fall back to Playwright's Chromium.
  const browser = await chromium.launch({ channel: process.env.TEST_CHANNEL ?? "chrome" })
    .catch(() => chromium.launch());
  return { server, base, browser, async close() { await browser.close(); server.close(); } };
}

// Chrome with its default font size set to 32 px, like Settings > Appearance.
export async function launchLargeText(fontSize = 32) {
  const profile = await mkdtemp(join(tmpdir(), "distill-font-"));
  await mkdir(join(profile, "Default"), { recursive: true });
  await writeFile(join(profile, "Default", "Preferences"), JSON.stringify({
    webkit: { webprefs: { default_font_size: fontSize, default_fixed_font_size: Math.round(fontSize * .8125) } },
  }));
  const context = await chromium.launchPersistentContext(profile, {
    channel: process.env.TEST_CHANNEL ?? "chrome", headless: true, viewport: { width: 393, height: 852 },
  });
  return { context, async close() { await context.close(); await rm(profile, { recursive: true, force: true }); } };
}

export async function launchWebkit() {
  try { return await webkit.launch(); } catch { return null; }
}

export async function openPage(browser, url, options = {}) {
  const { viewport = { width: 1440, height: 900 }, reducedMotion = "no-preference", init, ...rest } = options;
  const context = await browser.newContext({ viewport, reducedMotion, ...rest });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  if (url) await page.goto(url);
  return { page, context, errors };
}

export const globeState = page => page.evaluate(() => document.querySelector(".field").globeState);

export async function waitForRenderer(page) {
  await page.waitForFunction(() => document.documentElement.dataset.renderer, null, { timeout: 15000 });
  return page.evaluate(() => document.documentElement.dataset.renderer);
}

export async function globeCenter(page) {
  return page.evaluate(() => {
    const r = document.querySelector(".field").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, radius: Math.min(r.width * .6, r.height * .741, 480) / 2 };
  });
}

// Dispatches a mouse drag with explicit timing so velocity is predictable.
export async function drag(page, from, to, { steps = 12, stepMs = 16 } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let index = 1; index <= steps; index++) {
    await page.mouse.move(from.x + (to.x - from.x) * index / steps, from.y + (to.y - from.y) * index / steps);
    await page.waitForTimeout(stepMs);
  }
  await page.mouse.up();
}

export const angleDelta = (a, b) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
