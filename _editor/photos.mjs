import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { EDGES, variantFiles } from "../scripts/build-photos.mjs";

export const MAX_FILE_BYTES = 12 * 1024 * 1024;
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const FILE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const VARIANT = /^([A-Za-z0-9][A-Za-z0-9_-]{0,79})-(480|960|1600|2400)\.(avif|webp|jpg)$/;
const FIELDS = ["title", "subtitle", "date", "location"];
const FORMATS = ["avif", "webp", "jpg"];

export const revisionOf = source => createHash("sha256").update(source).digest("hex");
export const isId = value => typeof value === "string" && ID.test(value);

const text = (value, where) => {
  const pair = typeof value === "string" ? { en: value, zh: "" } : value;
  if (!pair || typeof pair !== "object" || typeof (pair.en ?? "") !== "string" || typeof (pair.zh ?? "") !== "string") {
    throw new Error(`${where}: expected text or { en, zh }.`);
  }
  const clean = { en: (pair.en ?? "").trim(), zh: (pair.zh ?? "").trim() };
  if (clean.en.length > 200 || clean.zh.length > 200) throw new Error(`${where}: text is too long.`);
  return clean;
};

// Validates and normalizes a posted manifest. Every photo's generated files must already exist on disk.
export async function normalizeManifest(input, root) {
  if (!Array.isArray(input?.albums) || input.albums.length > 100) throw new Error("albums must be a list of at most 100.");
  const ids = new Set();
  const albums = [];
  for (const album of input.albums) {
    if (!isId(album?.id) || ids.has(album.id)) throw new Error(`Invalid or duplicate album id: ${album?.id}`);
    ids.add(album.id);
    if (!Array.isArray(album.photos) || album.photos.length > 300) throw new Error(`${album.id}: photos must be a list of at most 300.`);
    const files = new Set();
    const photos = [];
    for (const photo of album.photos) {
      const where = `${album.id}/${photo?.file}`;
      if (typeof photo?.file !== "string" || !FILE.test(photo.file) || files.has(photo.file)) throw new Error(`${where}: invalid or duplicate file name.`);
      files.add(photo.file);
      if (!Number.isInteger(photo.w) || !Number.isInteger(photo.h) || photo.w < 1 || photo.h < 1 || photo.w > 30000 || photo.h > 30000) throw new Error(`${where}: invalid size.`);
      if (typeof (photo.alt ?? "") !== "string" || (photo.alt ?? "").length > 300) throw new Error(`${where}: invalid alt text.`);
      if (!Array.isArray(photo.sizes) || !photo.sizes.length || !photo.sizes.every(edge => EDGES.includes(edge))) throw new Error(`${where}: invalid sizes.`);
      if (!/^#[0-9a-f]{6}$/i.test(photo.color)) throw new Error(`${where}: invalid color.`);
      if (typeof photo.lqip !== "string" || photo.lqip.length > 4000 || !/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(photo.lqip)) throw new Error(`${where}: invalid LQIP.`);
      const entry = { file: photo.file, w: photo.w, h: photo.h, alt: (photo.alt ?? "").trim(), sizes: [...new Set(photo.sizes)].sort((a, b) => a - b), color: photo.color.toLowerCase(), lqip: photo.lqip };
      if (photo.formats) {
        if (!Array.isArray(photo.formats) || !photo.formats.every(f => FORMATS.includes(f)) || !photo.formats.includes("webp") || !photo.formats.includes("jpg")) throw new Error(`${where}: formats must include webp and jpg.`);
        entry.formats = FORMATS.filter(f => photo.formats.includes(f));
      }
      for (const rel of variantFiles(album.id, entry)) {
        try { await stat(resolve(root, rel)); } catch { throw new Error(`${where}: missing ${rel}`); }
      }
      photos.push(entry);
    }
    const out = { id: album.id };
    for (const field of FIELDS) out[field] = text(album[field], `${album.id}.${field}`);
    out.cover = photos.some(photo => photo.file === album.cover) ? album.cover : photos[0]?.file ?? "";
    out.photos = photos;
    albums.push(out);
  }
  return { albums };
}

export const pendingList = pending => {
  if (!Array.isArray(pending) || pending.length > 2000 || !pending.every(item => typeof item === "string" && /^[a-z0-9-]+\.(title|subtitle|date|location)\.(en|zh)$/.test(item))) {
    throw new Error("pending must be a list of album.field.language keys.");
  }
  return [...new Set(pending)];
};

// Writes one generated variant. The name must be `<file>-<edge>.<ext>` and the bytes must match the extension.
export async function writeVariant(root, album, name, bytes) {
  if (!isId(album) || !VARIANT.test(name)) throw new Error("Invalid album or file name.");
  const ext = name.split(".").pop();
  const head = bytes.subarray(0, 12);
  const ok = ext === "jpg" ? head[0] === 0xff && head[1] === 0xd8
    : ext === "webp" ? head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP"
      : head.toString("latin1", 4, 8) === "ftyp";
  if (!ok) throw new Error(`The data is not a valid .${ext} file.`);
  const directory = resolve(root, "assets/photos", album);
  await mkdir(directory, { recursive: true });
  const target = join(directory, name);
  const temporary = `${target}.${process.pid}.tmp`;
  try { await writeFile(temporary, bytes, { flag: "wx" }); await rename(temporary, target); }
  finally { await rm(temporary, { force: true }); }
}

// Deletes generated files (and whole album folders) that the manifest no longer references.
export async function removeOrphans(root, manifest) {
  const base = resolve(root, "assets/photos");
  const keep = new Set(manifest.albums.flatMap(album => album.photos.flatMap(photo => variantFiles(album.id, photo))).map(rel => resolve(root, rel)));
  const known = new Set(manifest.albums.map(album => album.id));
  let removed = 0;
  let folders;
  try { folders = await readdir(base, { withFileTypes: true }); } catch { return 0; }
  for (const folder of folders) {
    if (!folder.isDirectory() || !isId(folder.name)) continue;
    const directory = join(base, folder.name);
    if (!known.has(folder.name)) { await rm(directory, { recursive: true, force: true }); removed++; continue; }
    for (const file of await readdir(directory)) {
      if (VARIANT.test(file) && !keep.has(join(directory, file))) { await rm(join(directory, file), { force: true }); removed++; }
    }
  }
  return removed;
}

export async function readManifest(file) {
  const source = await readFile(file, "utf8");
  return { source, revision: revisionOf(source), manifest: JSON.parse(source) };
}

export const serialize = manifest => `${JSON.stringify(manifest, null, 2)}\n`;
