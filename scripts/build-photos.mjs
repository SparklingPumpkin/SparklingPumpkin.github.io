// Builds web-ready photo assets for one album and keeps photos/albums.json in sync.
//
//   node scripts/build-photos.mjs <source-folder> --id <album-id> [--order a,b,c] [--title "..."] [--cover <file>]
//
// Originals are only read, never copied. Output is re-encoded from decoded pixels with EXIF orientation applied,
// so every output file is free of EXIF/GPS/ICC metadata. Hand-written fields in albums.json (title, alt, ...)
// are preserved on re-runs; the script owns w, h, sizes and lqip.
import { mkdir, readdir, readFile, writeFile, rm } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const EDGES = [480, 960, 1600, 2400];
export const JPEG_EDGES = [480, 960, 1600];
export const FORMATS = { avif: { quality: 70, effort: 5 }, webp: { quality: 78, effort: 5 }, jpg: { quality: 78, mozjpeg: true } };
const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const MANIFEST = join(ROOT, "photos", "albums.json");

// Photos processed in the browser (edit mode) list the formats they actually have in `formats`.
export const variantFiles = (album, photo) => EDGES.flatMap(edge => photo.sizes.includes(edge)
  ? Object.keys(FORMATS)
    .filter(ext => (ext !== "jpg" || JPEG_EDGES.includes(edge)) && (!photo.formats || photo.formats.includes(ext)))
    .map(ext => `assets/photos/${album}/${photo.file}-${edge}.${ext}`)
  : []);

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) args[argv[i].slice(2)] = argv[++i];
    else args._.push(argv[i]);
  }
  return args;
}

async function build(source, id, args) {
  const names = (await readdir(source)).filter(name => /\.(jpe?g|png|tiff?|heic)$/i.test(name)).sort();
  if (!names.length) throw new Error(`No images in ${source}`);
  const outDir = join(ROOT, "assets", "photos", id);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const manifest = JSON.parse(await readFile(MANIFEST, "utf8").catch(() => '{"albums":[]}'));
  let album = manifest.albums.find(item => item.id === id);
  if (!album) {
    album = { id, placeholder: true, title: args.title || id, subtitle: "", date: "", location: "", cover: "", photos: [] };
    manifest.albums.push(album);
  }
  const previous = new Map(album.photos.map(photo => [photo.file, photo]));
  const fresh = [];
  for (const name of names) {
    const file = basename(name, extname(name));
    const image = sharp(join(source, name), { failOn: "none" }).rotate();
    const { width: w, height: h } = await sharp(await image.clone().toBuffer()).metadata();
    const long = Math.max(w, h);
    const sizes = EDGES.filter(edge => edge <= long);
    for (const edge of sizes) {
      const scale = edge / long;
      const resized = image.clone().resize(Math.round(w * scale), Math.round(h * scale), { kernel: "lanczos3" });
      for (const [ext, options] of Object.entries(FORMATS)) {
        if (ext === "jpg" && !JPEG_EDGES.includes(edge)) continue;
        await resized.clone()[ext === "jpg" ? "jpeg" : ext](options).toFile(join(outDir, `${file}-${edge}.${ext}`));
      }
    }
    const tiny = await image.clone().resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer();
    const { dominant } = await image.clone().resize(64, 64, { fit: "inside" }).stats();
    const color = `#${[dominant.r, dominant.g, dominant.b].map(v => v.toString(16).padStart(2, "0")).join("")}`;
    const old = previous.get(file) || {};
    fresh.push({ file, w, h, alt: old.alt || { en: "", zh: "" }, sizes, color, lqip: `data:image/webp;base64,${tiny.toString("base64")}` });
    console.log(`${name}: ${w}x${h} -> ${sizes.join("/")}`);
  }

  const order = (args.order ? args.order.split(",") : album.photos.map(photo => photo.file));
  const rank = file => { const i = order.indexOf(file); return i < 0 ? order.length : i; };
  album.photos = fresh.sort((a, b) => rank(a.file) - rank(b.file));
  if (args.cover) album.cover = args.cover;
  if (!album.cover) album.cover = album.photos[0].file;
  album.photos.filter(photo => !photo.alt?.en || !photo.alt?.zh).forEach(photo => console.warn(`Missing alt text: ${photo.file}`));
  await mkdir(join(ROOT, "photos"), { recursive: true });
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (!args._[0] || !args.id) {
    console.error("Usage: node scripts/build-photos.mjs <source-folder> --id <album-id> [--order a,b,c] [--cover file] [--title text]");
    process.exit(1);
  }
  await build(resolve(args._[0]), args.id, args);
}
