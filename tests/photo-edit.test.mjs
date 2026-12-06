import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { chromium } from "playwright";
import { startEditor } from "../_editor/server.mjs";

const ALBUM_ID = "test-roll";
const save = page => page.getByRole("button", { name: "Save", exact: true }).click()
  .then(() => page.waitForFunction(() => document.querySelector(".edit-status")?.textContent.startsWith("Saved")));
const albumsOnDisk = () => JSON.parse(readFileSync("photos/albums.json", "utf8")).albums;

test("photo wall edit mode: add album, upload, icon toolbar, cover, reorder, save, delete", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "pe-"));
  const backup = join(tmp, "albums.json");
  copyFileSync("photos/albums.json", backup);
  const make = async (name, w, h, color, extra = {}) => {
    const path = join(tmp, name);
    await sharp({ create: { width: w, height: h, channels: 3, background: color } }).jpeg().withMetadata(extra).toFile(path);
    return path;
  };
  const rotated = await make("rotated.jpg", 3000, 2000, "#a33", { orientation: 6, exif: { IFD0: { Copyright: "secret" } } });
  const plain = await make("plain.jpg", 2400, 1600, "#2a6");
  const plain2 = await make("plain2.jpg", 1800, 1200, "#36a");
  const small = await make("small.jpg", 300, 200, "#999");
  const text = join(tmp, "notes.txt");
  (await import("node:fs")).writeFileSync(text, "hello");

  const server = await startEditor({ port: 0 });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: "chrome" });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${base}/photography/?edit`, { waitUntil: "networkidle" });
    await page.waitForSelector(".pe-toolbar");

    await page.getByRole("button", { name: "+ Add album" }).click();
    const dialog = page.locator("dialog[open]");
    await dialog.getByLabel("Title (English)", { exact: true }).fill("Test Roll");
    await dialog.getByRole("button", { name: "Apply" }).click();
    await page.waitForSelector(`.album[data-album="${ALBUM_ID}"]`);
    await page.locator(`.album[data-album="${ALBUM_ID}"] .album-link`).click();
    await page.waitForSelector("#album-view:not([hidden]) .pe-empty");

    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add photos to this album" }).click()]);
    await chooser.setFiles([rotated, plain, plain2, small, text]);
    await page.waitForFunction(() => document.querySelectorAll(".pe-uploads li[data-done], .pe-uploads li[data-error]").length === 5, null, { timeout: 90000 });
    assert.equal(await page.locator(".pe-uploads li[data-done]").count(), 3);
    assert.equal(await page.locator(".pe-uploads li[data-error]").count(), 2, "non-image and tiny image are rejected");
    await page.getByRole("button", { name: "Clear finished uploads" }).click();

    const draft = () => page.evaluate(id => window.photoWall.albums.find(a => a.id === id).photos.map(p => ({ file: p.file, w: p.w, h: p.h })), ALBUM_ID);
    const first = await draft();
    assert.deepEqual([first[0].w, first[0].h], [2000, 3000], "EXIF orientation is applied");
    assert.equal(await page.evaluate(id => window.photoWall.albums.find(a => a.id === id).cover, ALBUM_ID), first[0].file, "first upload becomes the cover");

    const slots = page.locator("#album-view .slot");
    await slots.nth(2).hover();
    const pill = slots.nth(2).locator(".pe-slot-tools");
    assert.equal(await pill.locator(".pe-tool svg").count(), 5, "icon toolbar shows five actions");
    for (const label of ["Set as cover", "Move earlier", "Move later", "Edit alt text", "Delete photo"]) {
      assert.equal(await pill.locator(`[aria-label="${label}"][title="${label}"]`).count(), 1, label);
    }
    await pill.locator('[aria-label="Set as cover"]').click();
    await slots.nth(0).hover();
    await slots.nth(0).locator('[aria-label="Move later"]').click();
    await page.locator("#album-view .slot").nth(0).hover();
    await page.locator("#album-view .slot").nth(0).locator('[aria-label="Edit alt text"]').click();
    await page.locator('dialog[open] textarea[lang="en"]').fill("A red test card");
    await page.locator('dialog[open] textarea[lang="zh-CN"]').fill("一张红色测试卡");
    await page.locator("dialog[open]").getByRole("button", { name: "Apply" }).click();
    await save(page);

    const saved = albumsOnDisk().find(a => a.id === ALBUM_ID);
    assert.equal(saved.photos.length, 3);
    assert.equal(saved.cover, first[2].file, "chosen cover persists");
    assert.equal(saved.photos[1].file, first[0].file, "reorder persists");
    assert.deepEqual(saved.photos[0].alt, { en: "A red test card", zh: "一张红色测试卡" });
    for (const p of saved.photos) {
      assert.ok(existsSync(`assets/photos/${ALBUM_ID}/${p.file}-480.webp`) && existsSync(`assets/photos/${ALBUM_ID}/${p.file}-960.jpg`), p.file);
    }
    const meta = await sharp(`assets/photos/${ALBUM_ID}/${first[0].file}-960.jpg`).metadata();
    assert.ok(!meta.exif && meta.orientation === undefined && meta.width === 640, "no EXIF, 640px wide");

    const visitor = await context.newPage();
    await visitor.goto(`${base}/photography/`, { waitUntil: "networkidle" });
    assert.equal(await visitor.locator(".pe-toolbar").count(), 0, "no edit UI without ?edit");

    await page.keyboard.press("Escape");
    await page.waitForSelector("#album-view", { state: "hidden" });
    await page.locator(`.album[data-album="${ALBUM_ID}"] .pe-danger`).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Delete album" }).click();
    await save(page);
    assert.ok(!existsSync(`assets/photos/${ALBUM_ID}`), "album folder removed on save");
    assert.deepEqual(errors, []);
  } finally {
    copyFileSync(backup, "photos/albums.json");
    rmSync(`assets/photos/${ALBUM_ID}`, { recursive: true, force: true });
    rmSync("photo-edits.json", { force: true });
    rmSync(tmp, { recursive: true, force: true });
    await browser.close();
    server.close();
  }
});
