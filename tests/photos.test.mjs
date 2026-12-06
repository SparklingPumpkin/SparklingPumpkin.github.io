import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { variantFiles } from "../scripts/build-photos.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { albums } = JSON.parse(readFileSync(resolve(root, "photos/albums.json"), "utf8"));

test("every album photo has all generated variants, alt text and dimensions", () => {
  assert.ok(albums.length > 0);
  for (const album of albums) {
    if (!album.photos.length) continue;
    assert.ok(album.photos.some((p) => p.file === album.cover), `${album.id}: cover is in photos[]`);
    for (const photo of album.photos) {
      for (const lang of ["en", "zh"]) assert.ok(photo.alt?.[lang]?.length > 4, `${photo.file}: ${lang} alt`);
      assert.ok(photo.w > 0 && photo.h > 0, `${photo.file}: size`);
      for (const rel of variantFiles(album.id, photo)) {
        assert.ok(existsSync(resolve(root, rel)), `missing ${rel}`);
      }
    }
  }
});

test("generated photos carry no EXIF/GPS and stay within the size budget", async () => {
  let total = 0;
  for (const album of albums) {
    for (const photo of album.photos) {
      const files = variantFiles(album.id, photo).map((rel) => resolve(root, rel));
      for (const f of files) {
        total += statSync(f).size;
        assert.ok(statSync(f).size < 600 * 1024, `${f} is over 600 KB`);
      }
      const meta = await sharp(files[0]).metadata();
      assert.equal(meta.exif, undefined, `${files[0]} has EXIF`);
    }
  }
  assert.ok(total < 25 * 1024 * 1024, `assets are ${(total / 1048576).toFixed(1)} MB`);
});

test("normalizeAlbums tolerates old/new alt schemas and malformed data", async () => {
  const { normalizeAlbums, pick } = await import("../assets/photo-data.js");
  assert.deepEqual(normalizeAlbums(undefined), []);
  assert.deepEqual(normalizeAlbums({ albums: "x" }), []);
  const good = { file: "a", w: 2, h: 1, sizes: [480], alt: "plain" };
  const out = normalizeAlbums({ albums: [null, { photos: [good] }, { id: "old", photos: [good, null, { file: "b" }, { ...good, alt: { en: "E", zh: "" } }] }, { id: "none" }] });
  assert.deepEqual(out.map((a) => [a.id, a.photos.length]), [["old", 2], ["none", 0]]);
  assert.equal(pick(out[0].photos[0].alt, "zh"), "plain");
  assert.equal(pick(out[0].photos[1].alt, "zh"), "E");
});
