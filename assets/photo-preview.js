// Hydrates the Beyond Research photography preview from photos/albums.json.
import { coverOf, hasFormat, loadAlbums, pick, totals } from "./photo-data.js?v=4";

const root = document.querySelector("[data-photo-preview]");

const make = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

// Smallest derivative only: a tiny WebP with a JPEG fallback, lazy-loaded.
function image(album, photo, { alt = "", eager = false } = {}) {
  const edge = photo.sizes[0];
  const base = `/assets/photos/${album.id}/${photo.file}-${edge}`;
  const picture = make("picture");
  if (hasFormat(photo, "webp")) picture.append(make("source", "", { type: "image/webp", srcset: `${base}.webp` }));
  picture.append(make("img", "", { src: `${base}.jpg`, alt, width: photo.w, height: photo.h, decoding: "async", loading: eager ? "eager" : "lazy" }));
  return picture;
}

function showFallback() {
  const zh = (root.dataset.prefix || "").startsWith("/zh");
  root.dataset.fallback = "";
  root.querySelector(".pp-count").textContent = zh ? "进入暗房" : "Enter the darkroom";
  root.querySelector(".pp-strip").replaceChildren();
}

async function hydrate() {
  const albums = (await loadAlbums()).filter(album => album.photos?.length);
  if (!albums.length) { showFallback(); return; }
  const prefix = root.dataset.prefix || "";
  const hashFor = album => `${prefix}/photography/#photography/${album.id}`;
  const featured = albums[0];
  const cover = coverOf(featured);
  const rest = featured.photos.filter(photo => photo !== cover);

  const stack = root.querySelector(".pp-stack");
  stack.href = hashFor(featured);
  stack.style.setProperty("--ar", (cover.w / cover.h).toFixed(4));
  const fill = (node, photo) => {
    const box = make("span", "pp-img");
    box.style.setProperty("--c", photo.color);
    box.append(image(featured, photo, { eager: node.classList.contains("pp-top") }));
    node.replaceChildren(box);
  };
  fill(stack.querySelector(".pp-top"), cover);
  if (rest[0]) fill(stack.querySelector(".pp-u1"), rest[0]);
  if (rest[1]) fill(stack.querySelector(".pp-u2"), rest[1]);

  // Strip: pick frames round-robin across albums, skipping the stack's own cover.
  const pool = albums.map(album => album.photos.filter(photo => photo !== cover).map(photo => ({ album, photo })));
  const picks = [];
  for (let i = 0; picks.length < 5 && pool.some(list => list[i]); i++) {
    for (const list of pool) if (list[i] && picks.length < 5) picks.push(list[i]);
  }
  const track = make("div", "pp-track");
  picks.forEach(({ album, photo }, k) => {
    const thumb = make("a", "pp-thumb", { href: hashFor(album), "aria-label": pick(photo.alt) || album.id });
    thumb.style.setProperty("--ar", (photo.w / photo.h).toFixed(4));
    thumb.style.setProperty("--c", photo.color);
    thumb.style.setProperty("--k", k);
    thumb.append(image(album, photo, { alt: "" }));
    track.append(thumb);
  });
  root.querySelector(".pp-strip").replaceChildren(track);

  const { albums: a, frames: f } = totals(albums);
  const fmt = a === 1 ? root.dataset.fmtOne : root.dataset.fmt;
  root.querySelector(".pp-count").textContent = fmt.replace("{a}", a).replace("{f}", f);
  root.dataset.ready = "";
}

if (root) hydrate().catch(error => { showFallback(); console.error(error); });
