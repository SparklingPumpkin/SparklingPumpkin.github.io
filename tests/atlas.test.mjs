import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup, openPage, SECTIONS } from "./helpers.mjs";

let env;
before(async () => { env = await setup(); });
after(async () => { await env.close(); });

test("direct loads and reloads show the current sector and exactly three mapped bodies", async () => {
  const { page, context, errors } = await openPage(env.browser);
  for (const [section, bodies] of SECTIONS.map((name, i) => [name, [
    ["msr", "surface", "simulation"], ["zjut", "shu", "51world"], ["music", "painting", "photography"],
  ][i]])) {
    await page.goto(env.base + section + "/");
    await page.reload();
    assert.equal(await page.locator("main .system-node").count(), 3);
    assert.deepEqual(await page.locator("#main .celestial").evaluateAll(nodes => nodes.map(node => node.dataset.body)), bodies);
    assert.equal(await page.locator("nav [aria-current=page]").getAttribute("href"), `../${section}/`);
    const sizes = await page.locator("#main .celestial").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
    assert.ok(sizes.every(width => width >= 100), `${section} has three large bodies`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("Research star targets link to MSR-3D or reveal real details without navigation", async () => {
  const { page, context } = await openPage(env.browser, env.base + "research/", { viewport: { width: 393, height: 852 } });
  const project = page.getByRole("link", { name: "MSR-3D project page" });
  assert.equal(await project.getAttribute("href"), "https://sparklingpumpkin.github.io/MSR-3D/");
  assert.equal(await page.locator("#main a").count(), 1);
  await project.focus();
  await page.keyboard.press("Tab");
  const surface = page.getByRole("button", { name: "Surface Detail in 3D Graphics details" });
  assert.equal(await surface.getAttribute("aria-expanded"), "true");
  assert.ok(await page.locator("#surface-info").isVisible());
  assert.equal(await surface.evaluate(el => getComputedStyle(el).outlineWidth), "2px");
  await page.keyboard.press("Escape");
  assert.equal(await surface.getAttribute("aria-expanded"), "false");
  await page.getByRole("button", { name: "Reconstructing Scenes for Driving Simulation details" }).click();
  assert.ok(await page.locator("#simulation-info").isVisible());
  assert.equal(page.url(), env.base + "research/");
  await context.close();
});

test("legacy URLs resolve to the right star and keep query strings", async () => {
  const { page, context } = await openPage(env.browser);
  for (const [old, target] of [["education/", "zjut"], ["education/#shu", "shu"], ["experience/", "51world"]]) {
    const [path, fragment] = old.split("#");
    await page.goto(env.base + path + "?ref=legacy" + (fragment ? "#" + fragment : ""));
    await page.waitForURL(env.base + `trajectory/?ref=legacy#${target}`);
    assert.equal(await page.evaluate(() => document.activeElement.id), target);
  }
  const timeline = await page.locator("main time").evaluateAll(times => times.map(time => time.dateTime));
  assert.deepEqual(timeline, ["2020-09", "2024-06", "2024-09", "2027-06", "2026-06", "2026-09"]);
  const internship = await page.locator('[id="51world"]').innerText();
  assert.match(internship, /Algorithm intern · Simulation team/);
  assert.match(internship, /dynamic scene reconstruction and vehicle relighting for SimOne/);
  await context.close();
});

test("the three creative entries are placeholders rather than links or fake content", async () => {
  const { page, context } = await openPage(env.browser, env.base + "beyond-research/", { javaScriptEnabled: false });
  assert.deepEqual(await page.locator("main h2").allTextContents(), ["Music", "Painting", "Photography"]);
  assert.deepEqual(await page.locator("main [lang=zh]").allTextContents(), ["音乐", "绘画", "摄影"]);
  assert.deepEqual(await page.locator(".node-description").allTextContents(), Array(3).fill("Coming soon."));
  assert.equal(await page.locator("main :is(a, button, canvas)").count(), 0);
  await context.close();
});
