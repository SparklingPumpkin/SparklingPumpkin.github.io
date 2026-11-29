import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, launchLargeText, openPage, waitForRenderer, SECTIONS } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

test("Chrome at a 32 px default font: no horizontal scrolling at 320×568 and 393×852", async () => {
  const large = await launchLargeText(32);
  try {
    const page = large.context.pages()[0] || await large.context.newPage();
    for (const viewport of [{ width: 320, height: 568 }, { width: 393, height: 852 }]) {
      await page.setViewportSize(viewport);
      for (const path of ["", ...SECTIONS.map(section => section + "/")]) {
        await page.goto(env.base + path);
        if (!path) await waitForRenderer(page);
        await page.waitForTimeout(150);
        const result = await page.evaluate(() => ({
          root: parseFloat(getComputedStyle(document.documentElement).fontSize),
          scroll: document.documentElement.scrollWidth,
          width: innerWidth,
        }));
        assert.equal(result.root, 32, "the browser font setting applies");
        assert.ok(result.scroll <= result.width, `/${path} at ${viewport.width}px: scrollWidth ${result.scroll}`);
      }
      // Every planet link stays reachable and inside the viewport.
      await page.goto(env.base);
      await waitForRenderer(page);
      const links = await page.evaluate(() => [...document.querySelectorAll(".planet-link")].map(link => {
        const r = link.getBoundingClientRect();
        return { left: r.left, right: r.right, height: r.height };
      }));
      for (const link of links) {
        assert.ok(link.left >= 0 && link.right <= viewport.width + .5, "planet link inside the viewport");
        assert.ok(link.height >= 44);
      }
      const title = await page.evaluate(() => {
        const el = document.querySelector("#title");
        return Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      });
      assert.equal(title, 1, "Distill the World stays on one line");
    }
  } finally {
    await large.close();
  }
});

test("keyboard order reaches every control with a visible focus indicator", async () => {
  const { page, context } = await openPage(env.browser, env.base);
  await waitForRenderer(page);
  const seen = [];
  for (let index = 0; index < 16; index++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (el === document.body) return null;
      const style = getComputedStyle(el);
      return { label: el.getAttribute("aria-label") || el.textContent.trim().replace(/\s+/g, " "),
        outline: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2 };
    });
    if (!info) break;
    seen.push(info.label);
    assert.ok(info.outline, `${info.label} shows a focus outline`);
  }
  for (const name of ["Skip to content", "Jianan Fu", "Interactive globe", "Research", "Experience", "Education",
    "Beyond Research", "Globe credits", "Pause rotation"]) {
    assert.ok(seen.some(label => label.startsWith(name)), `${name} is reachable (${seen.join(" | ")})`);
  }
  await context.close();
});

test("approved facts are unchanged on the section pages", async () => {
  const { page, context } = await openPage(env.browser);
  await page.goto(env.base + "research/");
  const research = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  assert.match(research, /First author · NeurIPS 2026/);
  assert.match(research, /Type “the orange cat” and MSR-3D finds it in a 3D scene, so you can see where it is as you change viewpoints\./);
  assert.match(research, /Surface Detail in 3D Graphics/);
  assert.match(research, /Submitted to AAAI/);
  assert.match(research, /How can a 3D surface retain fine visual details when viewed from a new angle\? This work explores that question for mesh-based scenes\./);
  assert.match(research, /Reconstructing Scenes for Driving Simulation/);
  assert.match(research, /Submitted to CVPR 2027/);
  assert.match(research, /This work explores how to reconstruct changing road scenes for use in driving simulators\./);
  await page.goto(env.base + "experience/");
  assert.match(await page.locator("main").innerText(), /51WORLD/);
  await page.goto(env.base + "education/");
  const education = await page.locator("main").innerText();
  assert.match(education, /Zhejiang University of Technology/);
  assert.match(education, /Mathematics and Applied Mathematics/);
  assert.match(education, /Shanghai University/);
  assert.match(education, /Master’s in Artificial Intelligence/);
  assert.match(education, /Currently enrolled/);
  await context.close();
});

test("no external requests: fonts, scripts and styles are self-hosted", async () => {
  const { page, context } = await openPage(env.browser);
  const external = [];
  page.on("request", request => { if (!request.url().startsWith(env.base) && !request.url().startsWith("data:")) external.push(request.url()); });
  await page.goto(env.base);
  await waitForRenderer(page);
  for (const section of SECTIONS) await page.goto(env.base + section + "/");
  assert.deepEqual(external, []);
  await context.close();
});
