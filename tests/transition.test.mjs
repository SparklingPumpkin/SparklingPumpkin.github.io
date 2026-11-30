import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage, waitForRenderer, globeState, angleDelta, SECTIONS } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

const routeSettled = (page, route) => page.waitForSelector(`html[data-route="${route}"]:not([data-transition])`, { state: "attached" });
const watch = page => page.evaluate(() => {
  window.flights = [];
  addEventListener("atlasflightstart", event => {
    const collect = selector => [...document.querySelectorAll(selector)].map(el => {
      const { x, y, width } = el.getBoundingClientRect();
      return [x, y, width];
    });
    const originals = event.detail.direction === "in" ? ".galaxy .is-travelling" : ".node-orbit .is-travelling";
    const destination = event.detail.direction === "in" ? ".node-orbit .is-travelling" : ".galaxy .is-travelling";
    const clones = ".transit-core .celestial";
    const result = { ...event.detail, source: collect(originals), firstFrame: collect(clones), lastFrame: [], target: collect(destination) };
    window.flights.push(result);
    const layers = document.querySelector(".transit-cores");
    if (layers) {
      const observer = new MutationObserver(() => {
        const frame = collect(clones);
        if (frame.length) result.lastFrame = frame;
      });
      observer.observe(layers, { subtree: true, attributes: true, attributeFilter: ["style"] });
      addEventListener("atlasflightend", () => observer.disconnect(), { once: true });
    }
  });
});

function assertMatch(actual, boxes, tolerance) {
  assert.equal(actual.length, 3);
  for (let i = 0; i < 3; i++)
    for (let axis = 0; axis < 3; axis++)
      assert.ok(Math.abs(actual[i][axis] - boxes[i][axis]) < tolerance, `${actual[i]} matches ${boxes[i]}`);
}

test("the same three bodies meet both endpoints in both directions and retain the globe angle", async () => {
  const { page, context, errors } = await openPage(env.browser, env.base);
  assert.equal(await waitForRenderer(page), "webgl");
  await page.getByRole("button", { name: "Pause rotation" }).click();
  const start = await globeState(page);
  await watch(page);
  const link = page.locator('.galaxy-link[data-system="research"]');
  await link.focus();
  await page.waitForFunction(() => performance.getEntriesByType("resource").some(r => r.name.includes("/orbit-flight.js")));
  await page.keyboard.press("Enter");
  await routeSettled(page, "research");
  assert.equal(page.url(), env.base + "research/");
  await page.goBack();
  await routeSettled(page, "home");
  assert.equal(await link.evaluate(el => el === document.activeElement), true);
  assert.equal(await page.getByRole("button", { name: "Resume rotation" }).count(), 1);
  assert.ok(Math.abs(angleDelta(start.yaw, (await globeState(page)).yaw)) < .01);
  const flights = await page.evaluate(() => window.flights);
  assert.deepEqual(flights.map(f => [f.mode, f.direction]), [["dive", "in"], ["dive", "out"]]);
  for (const flight of flights) {
    assertMatch(flight.firstFrame, flight.source, 1);
    assertMatch(flight.lastFrame, flight.target, 2);
  }
  assert.equal(await page.locator(".transit-sky, .transit-cores, .is-frozen").count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test("mobile history goes Back and Forward within the same document; the Home link reverses it", async () => {
  const { page, context } = await openPage(env.browser, env.base, {
    viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true,
  });
  await waitForRenderer(page);
  await watch(page);
  for (const section of SECTIONS) {
    await page.locator(`.galaxy-link[data-system="${section}"]`).click();
    await routeSettled(page, section);
    await page.locator(".back-link").click();
    await routeSettled(page, "home");
    await page.goForward();
    await routeSettled(page, section);
    await page.goBack();
    await routeSettled(page, "home");
  }
  assert.equal(await page.evaluate(() => window.flights.length), SECTIONS.length * 4);
  await context.close();
});

test("reduced motion and no-WebGL retain navigation, using only quick fades", async () => {
  for (const options of [{ reducedMotion: "reduce" }, { init: () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      return kind.startsWith("webgl") ? null : original.call(this, kind, ...args);
    };
  } }]) {
    const { page, context } = await openPage(env.browser, env.base, options);
    const renderer = await waitForRenderer(page);
    if (options.init) {
      assert.equal(renderer, "2d");
      const initial = await globeState(page);
      await page.focus(".field");
      await page.keyboard.press("ArrowRight");
      assert.ok(Math.abs(angleDelta(initial.yaw, (await globeState(page)).yaw)) > .1);
    } else {
      assert.equal(await page.getByRole("button", { name: "Rotation off" }).isDisabled(), true);
    }
    await watch(page);
    await page.locator('.galaxy-link[data-system="trajectory"]').click();
    await routeSettled(page, "trajectory");
    await page.goBack();
    await routeSettled(page, "home");
    const flights = await page.evaluate(() => window.flights);
    assert.equal(flights.length, 2);
    assert.ok(flights.every(f => f.mode === "fade" && f.duration <= 235 && f.source.length === 0));
    await context.close();
  }
});

test("modified clicks preserve real links", async () => {
  const { page, context } = await openPage(env.browser, env.base, { reducedMotion: "reduce" });
  const tab = context.waitForEvent("page");
  await page.locator('.galaxy-link[data-system="trajectory"]').click({ modifiers: ["ControlOrMeta"] });
  const opened = await tab;
  await routeSettled(opened, "trajectory");
  assert.equal(page.url(), env.base);
  await context.close();
});
