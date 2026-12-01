import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { startEditor } from "../_editor/server.mjs";
import { writeModule } from "../_editor/content.mjs";
import { startServer } from "./serve.mjs";
import { name, profiles, ui, sectors } from "../assets/content.mjs";

test("the content editor loads, saves bilingual changes and card operations, and regenerates the preview", async t => {
  const root = await mkdtemp(join(tmpdir(), "atlas-editor-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all([
    cp("assets", join(root, "assets"), { recursive: true }),
    cp("scripts", join(root, "scripts"), { recursive: true }),
  ]);
  const source = await readFile(join(root, "assets/content.mjs"), "utf8");
  assert.equal(writeModule(source, { name, profiles, ui, sectors }), source, "Saving preserves the original formatting");
  await mkdir(join(root, "research"));
  await cp("research/index.html", join(root, "research/index.html"));
  const editor = await startEditor({ root, port: 0 });
  t.after(() => editor.close());
  const base = `http://127.0.0.1:${editor.address().port}`;
  assert.equal((await fetch(`${base}/content-edits.json`)).status, 404);
  const browser = await (process.env.TEST_CHANNEL ? chromium.launch({ channel: process.env.TEST_CHANNEL }) :
    chromium.launch({ channel: "chrome" }).catch(() => chromium.launch({ channel: "msedge" })).catch(() => chromium.launch()));
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(`${base}/_editor/`);
  const path = "sectors.research.bodies.msr-3d.cards";
  const getField = key => page.locator(`[data-field="${path}.${key}"]`);
  const zh = getField("0.text").getByRole("textbox", { name: "text (zh)" });
  const en = getField("0.text").getByRole("textbox", { name: "text (en)" });
  const original = sectors[0].bodies[0].cards[0].text;
  assert.equal(await zh.inputValue(), original.zh);
  assert.equal(await en.inputValue(), original.en);
  await zh.fill("编辑测试：中国语句，含有「引号」。");
  const panel = zh.locator("xpath=ancestor::details[1]");
  await panel.getByRole("button", { name: "Move card down 1" }).click();
  await panel.getByRole("button", { name: "Remove card 1" }).click();
  await panel.getByRole("button", { name: /Add card/ }).click();
  await getField("2.title").getByRole("textbox", { name: "title (zh)" }).fill("新增卡片");
  await getField("2.text").getByRole("textbox", { name: "text (en)" }).fill("Added note");
  await getField("2.link").getByRole("textbox").fill("https://example.com/note");
  await page.getByRole("button", { name: /Save & regenerate/ }).click();
  await page.getByRole("status").filter({ hasText: "Saved and regenerated" }).waitFor();
  const { sectors: saved } = await import(pathToFileURL(join(root, "assets/content.mjs")));
  const cards = saved[0].bodies[0].cards;
  assert.equal(cards.length, 3);
  assert.equal(cards[0].text.en, original.en);
  assert.equal(cards[0].text.zh, "编辑测试：中国语句，含有「引号」。");
  assert.equal(cards[1].title.en, sectors[0].bodies[0].cards[2].title.en);
  assert.equal(cards[2].link, "https://example.com/note");
  const history = () => readFile(join(root, "content-edits.json"), "utf8").then(JSON.parse);
  const edits = await history();
  const log = edits.changes.find(entry => entry.fieldPath === `${path}.0.text` && entry.side === "zh");
  assert.deepEqual(log, { fieldPath: `${path}.0.text`, side: "zh", old: original.zh, new: cards[0].text.zh,
    timestamp: new Date(log.timestamp).toISOString(), needsEnglishUpdate: true });
  assert.deepEqual(edits.pendingEnglish, [`${path}.0.text`, `${path}.2.title`]);
  assert.ok(edits.changes.some(entry => entry.fieldPath === `${path}.1.position` && entry.old === 2 && entry.new === 1));
  assert.ok(edits.changes.some(entry => entry.fieldPath === `${path}.1.position` && entry.old === 1 && entry.new === null));
  assert.ok(await getField("0.text").getAttribute("data-pending") !== null);
  assert.match(await readFile(join(root, "zh/research/index.html"), "utf8"), /新增卡片/);
  const preview = page.frameLocator("#preview").locator("#msr-3d .body-card").first();
  await preview.filter({ hasText: cards[0].text.zh }).waitFor();
  await page.locator("#lang").selectOption("en");
  await preview.filter({ hasText: original.en }).waitFor();
  await getField("0.text").getByRole("textbox", { name: "text (en)" }).fill("Synced English");
  await page.getByRole("button", { name: /Save & regenerate/ }).click();
  await preview.filter({ hasText: "Synced English" }).waitFor();
  assert.deepEqual((await history()).pendingEnglish, [`${path}.2.title`]);
  const lab = sectors.find(sector => sector.id === "agent-lab");
  const labPanel = page.locator('[data-group="sectors.agent-lab"]');
  await labPanel.locator(":scope > summary").click();
  for (const body of lab.bodies) {
    const bodyPanel = labPanel.locator(`[data-group="sectors.agent-lab.bodies.${body.id}"]`);
    await bodyPanel.locator(":scope > summary").click();
    assert.equal(await bodyPanel.getByRole("textbox", { name: "text (zh)" }).inputValue(), body.cards[0].text.zh);
    assert.equal(await bodyPanel.getByRole("textbox", { name: "text (en)" }).inputValue(), body.cards[0].text.en);
  }
  await page.locator("#page").selectOption("/agent-lab/?focus=skill-hub");
  const skillPreview = page.frameLocator("#preview").locator("#skill-hub .body-card");
  await skillPreview.filter({ hasText: lab.bodies[0].cards[0].text.en }).waitFor();
  await labPanel.locator('[data-field="sectors.agent-lab.bodies.skill-hub.cards.0.text"]')
    .getByRole("textbox", { name: "text (en)" }).fill("Edited Skill Hub placeholder");
  await page.getByRole("button", { name: /Save & regenerate/ }).click();
  await skillPreview.filter({ hasText: "Edited Skill Hub placeholder" }).waitFor();
  assert.match(await readFile(join(root, "agent-lab/index.html"), "utf8"), /Edited Skill Hub placeholder/);
  const forbidden = await fetch(`${base}/_editor/content`, {
    method: "POST", headers: { Origin: "https://example.com", "Content-Type": "application/json" }, body: "{}",
  });
  assert.equal(forbidden.status, 403);
});

test("the public site neither links nor serves editor assets, API, or change history", async t => {
  const server = process.env.TEST_BASE ? null : await startServer();
  t.after(() => server?.close());
  const base = process.env.TEST_BASE ?? `http://127.0.0.1:${server.address().port}`;
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.doesNotMatch(await home.text(), /\/_editor\/|content-edits\.json/);
  for (const path of ["/_editor/", "/_editor/editor.js", "/_editor/server.mjs", "/_editor/content", "/content-edits.json"]) {
    assert.equal((await fetch(new URL(path, base))).status, 404, path);
  }
});
