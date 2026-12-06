// Hydrates the Beyond Research photography preview from photos/albums.json:
// one film-strip row per album, each linking straight to that album.
import { hasFormat, loadAlbums, pick, coverOf } from "./photo-data.js?v=4";

const root = document.querySelector("[data-photo-preview]");
const MAX_FRAMES = 8;

const make = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

// Smallest derivative only: a tiny WebP with a JPEG fallback, lazy-loaded over the LQIP.
function frame(album, photo, k) {
  const edge = photo.sizes[0];
  const base = `/assets/photos/${album.id}/${photo.file}-${edge}`;
  const box = make("span", "pp-frame");
  box.style.setProperty("--ar", (photo.w / photo.h).toFixed(4));
  box.style.setProperty("--k", k);
  if (photo.color) box.style.backgroundColor = photo.color;
  if (photo.lqip) box.style.setProperty("--lqip", `url("${photo.lqip}")`);
  const picture = make("picture");
  if (hasFormat(photo, "webp")) picture.append(make("source", "", { type: "image/webp", srcset: `${base}.webp` }));
  const img = make("img", "", { src: `${base}.jpg`, alt: "", width: photo.w, height: photo.h, decoding: "async", loading: k < 3 ? "eager" : "lazy" });
  const ready = () => box.classList.add("ready");
  img.addEventListener("load", ready, { once: true });
  picture.append(img);
  box.append(picture);
  if (img.complete && img.naturalWidth) ready();
  return box;
}

function row(album, prefix, fmtFrames) {
  const cover = coverOf(album);
  const photos = [cover, ...album.photos.filter(photo => photo !== cover)].slice(0, MAX_FRAMES);
  const title = pick(album.title) || album.id;
  const meta = [pick(album.date), fmtFrames(album.photos.length)].filter(Boolean).join(" · ");
  const link = make("a", "pp-row", { href: `${prefix}/photography/#photography/${album.id}`, "aria-label": `${title}, ${meta}` });
  link.style.setProperty("--first", (cover.w / cover.h).toFixed(4));
  const label = make("span", "pp-label");
  label.append(make("span", "pp-title"), make("span", "pp-sub"));
  label.firstChild.textContent = title;
  label.lastChild.textContent = meta;
  const track = make("span", "pp-track");
  photos.forEach((photo, k) => track.append(frame(album, photo, k)));
  const film = make("span", "pp-film", { "aria-hidden": "true" });
  film.append(track);
  link.append(label, film);
  return link;
}

function showFallback() {
  const prefix = root.dataset.prefix || "";
  const zh = prefix.startsWith("/zh");
  root.dataset.fallback = "";
  root.querySelector(".pp-count").textContent = zh ? "进入暗房" : "Enter the darkroom";
  const link = make("a", "pp-row pp-row-empty", { href: `${prefix}/photography/` });
  const label = make("span", "pp-label");
  label.append(make("span", "pp-title"));
  label.firstChild.textContent = zh ? "摄影" : "Photography";
  link.append(label, make("span", "pp-film", { "aria-hidden": "true" }));
  root.querySelector(".pp-rows").replaceChildren(link);
}

async function hydrate() {
  const albums = (await loadAlbums()).filter(album => album.photos?.length);
  if (!albums.length) { showFallback(); return; }
  const prefix = root.dataset.prefix || "";
  const fmtFrames = n => (root.dataset.fmtFrames || "{f} frames").replace("{f}", n);
  root.querySelector(".pp-rows").replaceChildren(...albums.map(album => row(album, prefix, fmtFrames)));
  const frames = albums.reduce((sum, album) => sum + album.photos.length, 0);
  const fmt = albums.length === 1 ? root.dataset.fmtOne : root.dataset.fmt;
  root.querySelector(".pp-count").textContent = fmt.replace("{a}", albums.length).replace("{f}", frames);
  root.dataset.ready = "";
}

if (root) hydrate().catch(error => { showFallback(); console.error(error); });
