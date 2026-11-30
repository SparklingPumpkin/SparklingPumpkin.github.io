import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage, waitForRenderer, globeState, globeCenter, drag, angleDelta } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

const EAST_ASIA = 106 * Math.PI / 180;

test("home retains its East Asia globe and surrounds it with three three-core galaxies", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base);
  assert.equal(await waitForRenderer(page), "webgl");
  await page.waitForTimeout(1200);
  const state = await globeState(page);
  assert.ok(Math.abs(angleDelta(state.yaw, EAST_ASIA)) < .25, `starts on East Asia (yaw ${state.yaw})`);
  assert.ok(state.yawSpeed > 0, "rotates on its own");
  const layout = await page.evaluate(() => {
    const title = document.querySelector("#title").getBoundingClientRect();
    const field = document.querySelector(".field").getBoundingClientRect();
    const galaxies = [...document.querySelectorAll(".galaxy-link")].map(link => {
      const r = link.getBoundingClientRect();
      return { name: link.querySelector(".label-text").textContent, x: r.left + r.width / 2, y: r.top + r.height / 2,
        w: r.width, h: r.height, cores: [...link.querySelectorAll("[data-body]")].map(core => core.dataset.body) };
    });
    return { title, center: { x: field.left + field.width / 2, y: field.top + field.height / 2 }, galaxies,
      titleLines: Math.round(title.height / parseFloat(getComputedStyle(document.querySelector("#title")).lineHeight)),
      label: document.querySelector("#title").textContent.replace(/\s+/g, " ").includes("Distill the World") };
  });
  assert.equal(layout.titleLines, 1, "title stays on one line");
  assert.ok(layout.label, "title text remains readable to assistive tech");
  assert.ok(Math.abs(layout.title.left + layout.title.width / 2 - layout.center.x) < 2, "title crosses the globe centre");
  const [research, trajectory, beyond] = layout.galaxies;
  assert.deepEqual(layout.galaxies.map(p => p.name), ["Research", "Trajectory", "Beyond Research"]);
  assert.ok(research.x < layout.center.x && research.y < layout.center.y, "Research top left");
  assert.ok(trajectory.x > layout.center.x && trajectory.y < layout.center.y, "Trajectory top right");
  assert.ok(beyond.x > layout.center.x && beyond.y > layout.center.y, "Beyond Research bottom right");
  assert.deepEqual(layout.galaxies.map(g => g.cores), [["msr", "surface", "simulation"], ["zjut", "shu", "51world"], ["music", "painting", "photography"]]);
  for (const galaxy of layout.galaxies) assert.ok(galaxy.w >= 44 && galaxy.h >= 44, `${galaxy.name} target ≥ 44px`);
  assert.deepEqual(errors, []);
  await context.close();
});

test("the title does not block grabbing; slow drags settle and fast flicks coast", async () => {
  const { page, context } = await openPage(env.browser, env.base);
  await waitForRenderer(page);
  await page.keyboard.press("Escape"); // skip the entrance
  const c = await globeCenter(page);
  const title = await page.evaluate(() => { const r = document.querySelector("#title").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });

  const before = await globeState(page);
  await drag(page, title, { x: title.x + 120, y: title.y }, { steps: 30, stepMs: 40 });
  const slow = await globeState(page);
  assert.ok(angleDelta(slow.yaw, before.yaw) < -.3, "dragging from the title turns the globe");
  assert.equal(slow.yawSpeed, 0, "a slow drag settles without coasting");
  await page.waitForTimeout(300);
  const held = await globeState(page);
  assert.ok(Math.abs(angleDelta(held.yaw, slow.yaw)) < .01, "holds still briefly after a slow drag");
  await page.waitForTimeout(900);
  assert.ok((await globeState(page)).yawSpeed > 0, "ambient rotation resumes");

  await drag(page, { x: c.x - 100, y: c.y }, { x: c.x + 100, y: c.y }, { steps: 5, stepMs: 12 });
  const flick = await globeState(page);
  assert.ok(Math.abs(flick.yawSpeed) > .0015, `a fast flick coasts (speed ${flick.yawSpeed})`);
  await page.waitForTimeout(600);
  assert.ok(Math.abs((await globeState(page)).yawSpeed) > .00015, "still coasting after 0.6 s");
  await page.waitForTimeout(1700);
  const settled = await globeState(page);
  assert.ok(Math.abs(settled.yawSpeed - 2 * Math.PI / 100000) < .00003, "rejoins the ambient spin within ~2 s");

  await drag(page, { x: c.x, y: c.y - 60 }, { x: c.x, y: c.y + 400 }, { steps: 20, stepMs: 30 });
  assert.ok((await globeState(page)).pitch <= .92 + 1e-9, "pitch is limited");
  await context.close();
});

test("arrow keys rotate the focused globe and the pause button stops rotation", async () => {
  const { page, context } = await openPage(env.browser, env.base);
  await waitForRenderer(page);
  await page.focus(".field");
  const start = await globeState(page);
  await page.keyboard.press("ArrowLeft");
  assert.ok(angleDelta((await globeState(page)).yaw, start.yaw) > .15);
  const button = page.locator(".motion-toggle");
  await button.click();
  assert.equal((await button.textContent()).trim(), "Resume rotation");
  const paused = await globeState(page);
  await page.waitForTimeout(500);
  assert.ok(Math.abs(angleDelta((await globeState(page)).yaw, paused.yaw)) < 1e-6, "paused globe holds");
  assert.equal(await page.evaluate(() => document.querySelector(".composition").dataset.motion), "paused");
  await context.close();
});

test("the cursor paints the newest pointer position on the next frame and snaps with reduced motion", async () => {
  const { page, context } = await openPage(env.browser, `${env.base}?renderer=2d`, {
    init: () => sessionStorage.setItem("distill:intro", "1"),
  });
  await waitForRenderer(page);
  const pointCursor = (...points) => page.evaluate(async samples => {
    for (const [clientX, clientY] of samples) {
      document.body.dispatchEvent(new PointerEvent("pointermove", {
        bubbles: true, isPrimary: true, pointerType: "mouse", clientX, clientY,
      }));
    }
    await new Promise(resolve => requestAnimationFrame(resolve));
    const center = selector => {
      const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
      return [x + width / 2, y + height / 2];
    };
    return {
      opacity: getComputedStyle(document.querySelector(".cursor")).opacity,
      dot: center(".cursor-dot"),
      ring: center(".cursor-ring"),
    };
  }, points);

  assert.deepEqual(await pointCursor([100, 110]), { opacity: "1", dot: [100, 110], ring: [100, 110] });
  const frame = await pointCursor([130, 120], [370, 160], [500, 220]);
  assert.deepEqual(frame.dot, [500, 220]);
  assert.ok(Math.hypot(frame.ring[0] - 500, frame.ring[1] - 220) < Math.hypot(400, 110) * .6,
    "the decorative ring closes most of the gap in the first frame");

  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.deepEqual(await pointCursor([770, 250]), { opacity: "1", dot: [770, 250], ring: [770, 250] });
  await page.locator("body").dispatchEvent("pointermove", { pointerType: "touch", isPrimary: true });
  assert.equal(await page.locator(".cursor").evaluate(cursor => getComputedStyle(cursor).opacity), "0");
  await context.close();
});

test("the WebGL sky cancels pending frames while hidden and wakes when visible", async () => {
  const { page, context } = await openPage(env.browser, env.base);
  assert.equal(await waitForRenderer(page), "webgl");
  await page.waitForFunction(() => window.__globeStats.samples > 1);
  const { before, hidden } = await page.evaluate(async () => {
    const before = window.__globeStats.samples;
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const hidden = window.__globeStats.samples;
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
    return { before, hidden };
  });
  assert.equal(hidden, before);
  await page.waitForFunction(samples => window.__globeStats.samples > samples, before);
  await context.close();
});

test("old hashes and aliases still redirect to the section pages", async () => {
  const { page, context } = await openPage(env.browser);
  for (const [hash, path] of [["#research", "research/"], ["#experience", "trajectory/#51world"], ["#education", "trajectory/#zjut"],
    ["#beyond-research", "beyond-research/"], ["#work", "research/"], ["#background", "trajectory/#zjut"]]) {
    await page.goto(env.base + hash);
    await page.waitForURL(env.base + path);
  }
  await context.close();
});
