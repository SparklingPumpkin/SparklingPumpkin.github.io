import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import { startEditor } from "../_editor/server.mjs";
import { writeModule } from "../_editor/content.mjs";
import { startServer } from "./serve.mjs";
import { name, profiles, ui, sectors } from "../assets/content.mjs";

const exec = promisify(execFile);
const bodyPath = "sectors.research.bodies.msr-3d";
const cardPath = `${bodyPath}.cards`;
const linkPath = `${bodyPath}.links`;
const route = "/research/?focus=msr-3d&lang=zh&edit";
const capture = async (page, name) => {
  if (process.env.EDITOR_SCREENSHOTS) await page.screenshot({ path: join(process.env.EDITOR_SCREENSHOTS, `${name}.png`) });
};

test("in-place editing saves body links, cards, venues and hidden copy on the same atlas route", async t => {
  const root = await mkdtemp(join(tmpdir(), "atlas-editor-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all(["assets", "scripts"].map(dir => cp(dir, join(root, dir), { recursive: true })));
  const source = await readFile(join(root, "assets/content.mjs"), "utf8");
  assert.equal(writeModule(source, { name, profiles, ui, sectors }), source, "Saving preserves original formatting");
  await exec(process.execPath, ["scripts/generate-atlas.mjs"], { cwd: root });
  const editor = await startEditor({ root, port: 0 });
  t.after(() => editor.close());
  const base = `http://127.0.0.1:${editor.address().port}`;
  assert.doesNotMatch(await (await fetch(base)).text(), /\/_editor\//);
  assert.match(await (await fetch(`${base}/?edit`)).text(), /\/_editor\/inline-edit\.mjs/);
  assert.equal((await fetch(`${base}/_editor/`)).status, 404);
  assert.equal((await fetch(`${base}/content-edits.json`)).status, 404);
  const forbidden = await fetch(`${base}/_editor/content`, {
    method: "POST", headers: { Origin: "https://example.com", "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(forbidden.status, 403);

  const browser = await (process.env.TEST_CHANNEL ? chromium.launch({ channel: process.env.TEST_CHANNEL }) :
    chromium.launch({ channel: "chrome" }).catch(() => chromium.launch({ channel: "msedge" })).catch(() => chromium.launch()));
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}${route}`);
  await page.locator('html[data-inline-editor][data-renderer="webgl2"][data-focus="msr-3d"]').waitFor({ state: "attached" });
  const field = key => page.locator(`[data-field="${cardPath}.${key}"]`);
  const linkLabel = i => page.locator(`[data-field="${linkPath}.${i}.label"]`);
  const toolbar = page.getByLabel("Edit mode", { exact: true });
  const venueYear = page.locator(`#msr-3d .planet-venue [data-field="${bodyPath}.venue.year"]`);
  const { cards: before, links: originalLinks } = sectors[0].bodies[0];
  assert.equal(await field("0.text").textContent(), before[0].text.zh);
  await field("0.text").hover();
  await page.locator(".edit-tooltip").filter({ hasText: `${cardPath}.0.text` }).waitFor();
  assert.equal(await field("0.text").evaluate(element => getComputedStyle(element).outlineStyle), "dashed");
  await capture(page, "01-hover-outline");

  await page.locator('[data-field="sectors.research.bodies.msr-3d.name"].hero-title').click();
  await page.keyboard.press("Escape");
  assert.equal(new URL(page.url()).searchParams.get("focus"), "msr-3d");
  await field("0.text").click();
  assert.equal(await field("0.text").getAttribute("contenteditable"), "plaintext-only");
  await field("0.text").fill("编辑测试：中国语句，含有「引号」。");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.insertText("第二行。");
  await capture(page, "02-editing-card");
  await page.keyboard.press("Enter");
  const changedText = "编辑测试：中国语句，含有「引号」。\n第二行。";
  assert.equal(await field("0.text").textContent(), changedText);
  assert.equal(await field("0.text").getAttribute("data-edit-mark"), "EN pending");
  assert.match(await toolbar.textContent(), /1 unsaved change/);
  await capture(page, "03-english-pending-and-toolbar");

  const cards = page.locator("#msr-3d .body-cards");
  await cards.getByRole("button", { name: "Reorder card 1" }).dragTo(field("1.title"));
  assert.equal(await field("1.text").textContent(), changedText);
  await cards.getByRole("button", { name: "Delete card 1" }).click();
  assert.equal(await field("0.text").textContent(), changedText);
  await cards.getByRole("button", { name: "Add card" }).click();
  assert.equal(await field("2.title").textContent(), "");
  assert.equal(await field("2.title").getAttribute("contenteditable"), "plaintext-only");
  await field("2.title").fill("新增卡片");
  await page.keyboard.press("Enter");
  assert.equal(await cards.getByRole("link").count(), 0);
  const links = page.locator("#msr-3d .body-links");
  assert.equal(await linkLabel(0).textContent(), originalLinks[0].label.zh);
  await links.getByRole("button", { name: "Add body link" }).click();
  await page.getByRole("textbox", { name: "Link label (ZH)" }).fill("论文");
  const url = page.getByRole("textbox", { name: "Link URL" });
  await url.fill("not a URL");
  await page.getByRole("button", { name: "Apply link" }).click();
  assert.equal(await url.evaluate(input => input.validity.valid), false);
  assert.equal(await linkLabel(1).count(), 0);
  await url.fill("https://example.com/paper");
  await page.getByRole("button", { name: "Apply link" }).click();
  assert.equal(await linkLabel(1).textContent(), "论文");
  assert.equal(await linkLabel(1).getAttribute("data-edit-mark"), "EN pending");
  await capture(page, "04-add-reorder-and-link");

  await venueYear.click();
  await venueYear.fill("20x6");
  await venueYear.press("Enter");
  assert.match(await toolbar.getByRole("status").textContent(), /four-digit venue year/);
  assert.equal(await venueYear.textContent(), "2026");
  await venueYear.click();
  await venueYear.fill("2028");
  await venueYear.press("Enter");
  assert.match(await page.locator("#msr-3d .body-meta").textContent(), /NeurIPS 2028$/);

  await toolbar.getByRole("button", { name: "Open hidden text" }).click();
  const hidden = page.getByRole("region", { name: "Hidden text" });
  await hidden.locator('[data-group="research"] > summary').click();
  const hiddenPath = `${bodyPath}.description`;
  await hidden.locator(`[data-hidden-field="${hiddenPath}.en"]`).fill("A custom search description.");
  const statusPath = "sectors.research.bodies.surface.venue.status";
  await hidden.locator(`[data-hidden-field="${statusPath}"]`).selectOption("submitted");
  const surfaceTag = page.locator("#surface .planet-venue");
  assert.equal(await surfaceTag.getAttribute("hidden"), null);
  assert.equal(await surfaceTag.getAttribute("data-venue-status"), "submitted");
  assert.match(await surfaceTag.textContent(), /AAAI 2027 (Under review|投递中)$/);
  assert.match(await hidden.locator(`[data-edit-badge="${hiddenPath}"]`).textContent(), /pending/);
  await capture(page, "05-hidden-text-panel");

  await toolbar.getByRole("button", { name: "Save" }).click();
  await toolbar.getByRole("status").filter({ hasText: "Saved and regenerated" }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("focus"), "msr-3d");
  assert.equal(new URL(page.url()).searchParams.get("lang"), "zh");
  assert.ok(new URL(page.url()).searchParams.has("edit"));
  assert.equal(await field("0.text").getAttribute("data-edit-mark"), "EN pending");

  const modules = pathToFileURL(join(root, "assets/content.mjs")).href;
  const history = () => readFile(join(root, "content-edits.json"), "utf8").then(JSON.parse);
  const { sectors: saved } = await import(modules);
  const body = saved[0].bodies[0];
  assert.equal(body.cards.length, 3);
  assert.deepEqual(body.cards[0].text, { en: before[0].text.en, zh: changedText });
  assert.deepEqual(body.cards[1], before[2]);
  assert.deepEqual(body.cards[2], { title: { en: "", zh: "新增卡片" }, text: { en: "", zh: "" } });
  assert.deepEqual(body.links, [...originalLinks, { label: { en: "", zh: "论文" }, url: "https://example.com/paper" }]);
  assert.deepEqual(body.venue, { name: "NeurIPS", year: "2028", status: "accepted" });
  assert.equal(saved[0].bodies[1].venue.status, "submitted");
  assert.equal(body.description.en, "A custom search description.");
  const logged = await history();
  assert.ok(logged.changes.some(entry => entry.fieldPath === `${bodyPath}.venue.year` &&
    entry.side === "shared" && entry.old === "2026" && entry.new === "2028"));
  const log = logged.changes.find(entry => entry.fieldPath === `${cardPath}.0.text` && entry.side === "zh");
  assert.deepEqual(log, { fieldPath: `${cardPath}.0.text`, side: "zh", old: before[0].text.zh, new: changedText,
    timestamp: new Date(log.timestamp).toISOString(), needsEnglishUpdate: true });
  assert.deepEqual(logged.pendingEnglish, [`${cardPath}.0.text`, `${cardPath}.2.title`, `${linkPath}.1.label`]);
  assert.deepEqual(logged.pendingChinese, [hiddenPath]);
  assert.ok(logged.changes.some(entry => entry.fieldPath === `${cardPath}.1.position` && entry.old === 2 && entry.new === 1));
  assert.ok(logged.changes.some(entry => entry.fieldPath === `${cardPath}.1.position` && entry.old === 1 && entry.new === null));
  assert.match(await readFile(join(root, "zh/research/index.html"), "utf8"), /新增卡片/);

  await toolbar.getByRole("button", { name: "Close hidden text" }).click();
  await page.locator('[data-language="en"]').click();
  assert.equal(await field("0.text").textContent(), before[0].text.en);
  assert.equal(await venueYear.textContent(), "2028");
  assert.equal(await linkLabel(1).textContent(), "论文", "Untranslated links keep an accessible label");
  await linkLabel(1).click();
  assert.equal(await url.inputValue(), "https://example.com/paper");
  await page.getByRole("textbox", { name: "Link label (EN)" }).fill("Paper");
  await url.fill("/paper/");
  await page.getByRole("button", { name: "Apply link" }).click();
  await links.getByRole("button", { name: "Delete body link 1" }).click();
  assert.equal(await linkLabel(0).textContent(), "Paper");
  assert.equal(await linkLabel(1).count(), 0);
  assert.equal(await page.locator('meta[name="description"]').getAttribute("content"), "A custom search description.");
  await field("0.text").click();
  await field("0.text").fill("Canceled draft");
  await page.keyboard.press("Escape");
  assert.equal(await field("0.text").textContent(), before[0].text.en);
  await field("0.text").click();
  await field("0.text").fill("Synced English");
  await toolbar.locator("strong").click();
  assert.equal(await field("0.text").getAttribute("data-edit-mark"), "•");
  await toolbar.getByRole("button", { name: "Save" }).click();
  await toolbar.getByRole("status").filter({ hasText: "Saved and regenerated" }).waitFor();
  await field("0.text").filter({ hasText: "Synced English" }).waitFor();
  assert.deepEqual((await history()).pendingEnglish, [`${cardPath}.2.title`]);
  assert.deepEqual((await history()).pendingChinese, [hiddenPath]);
  const { sectors: updated } = await import(`${modules}?after=2`);
  assert.deepEqual(updated[0].bodies[0].links, [{ label: { en: "Paper", zh: "论文" }, url: "/paper/" }]);
  assert.match(await readFile(join(root, "research/index.html"), "utf8"), /class="body-link" href="\/paper\/"/);

  await field("0.text").click();
  await field("0.text").fill("Unsaved draft");
  await page.keyboard.press("Enter");
  const wouldLeave = () => page.evaluate(() => dispatchEvent(new Event("beforeunload", { cancelable: true })));
  assert.equal(await wouldLeave(), false);
  await toolbar.getByRole("button", { name: "Discard" }).click();
  assert.equal(await field("0.text").textContent(), "Synced English");
  assert.equal(await wouldLeave(), true);

  await page.keyboard.press("ArrowRight");
  await page.locator('html[data-focus="surface"]').waitFor({ state: "attached" });
  assert.equal(await page.locator("#surface .planet-venue").isVisible(), true);
  assert.match(await page.locator("#surface .planet-venue").textContent(), /AAAI 2027 (Under review|投递中)/);
  assert.match(await page.locator("#surface .body-meta").textContent(), /AAAI 2027$/);
  assert.ok(new URL(page.url()).searchParams.has("edit"));
  await page.keyboard.press("Escape");
  await page.locator('html[data-level="galaxy"]').waitFor({ state: "attached" });
  await page.locator('[data-compass="trajectory"] .chart-dot').click();
  await page.locator('html[data-route="trajectory"]').waitFor({ state: "attached" });
  await page.locator('[data-compass="home"] .chart-dot').click();
  await page.locator('html[data-level="universe"]').waitFor({ state: "attached" });
  const earth = await page.locator(".home-globe").boundingBox();
  await page.mouse.move(earth.x + earth.width / 2, earth.y + earth.height * 0.62);
  await page.mouse.down();
  await page.mouse.move(earth.x + earth.width * 0.72, earth.y + earth.height * 0.62, { steps: 4 });
  await page.locator("canvas.is-grabbing").waitFor();
  await page.mouse.up();
  assert.equal(new URL(page.url()).pathname, "/");
  assert.ok(new URL(page.url()).searchParams.has("edit"));
});

test("the public site neither links nor serves editor assets, API, or change history", async t => {
  const server = process.env.TEST_BASE ? null : await startServer();
  t.after(() => server?.close());
  const base = process.env.TEST_BASE ?? `http://127.0.0.1:${server.address().port}`;
  const home = await fetch(new URL("/?edit", base));
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.doesNotMatch(html, /\/_editor\/|content-edits\.json/);
  assert.match(html, /data-field="ui\.world"/);
  for (const path of ["/_editor/", "/_editor/inline-edit.mjs", "/_editor/inline-edit.css", "/_editor/server.mjs",
    "/_editor/content.mjs", "/_editor/content", "/content-edits.json"]) {
    assert.equal((await fetch(new URL(path, base))).status, 404, path);
  }
});
