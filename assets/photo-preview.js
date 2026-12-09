// Photography preview for the Beyond Research card.
// One album at a time, shown as a print under its own light: the photograph stays crisp and whole,
// its edges melt a few pixels into the dark, and a few grains of dust drift in the beam.
import { loadAlbums, pick, srcset } from "./photo-data.js?v=4";

const root = document.querySelector("[data-photo-preview]");
const INTERVAL = 6000;
const SWAP = 900;
const SIZES = "(max-width: 700px) 86vw, 34rem";
const SPILL = 40;   // how far the dust canvas reaches past the stage

const make = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};
const pad = n => String(n).padStart(2, "0");

// ---------- Layers ----------
function layer() {
  const frame = make("div", "pp-print");
  const pane = make("span", "pp-window");
  const glow = make("span", "pp-glow");
  glow.setAttribute("aria-hidden", "true");
  const shot = make("span", "pp-shot");
  const picture = make("picture");
  const img = make("img", "", { alt: "", decoding: "async" });
  picture.append(img);
  shot.append(picture);
  pane.append(glow, shot);
  const caption = make("span", "pp-cap");
  caption.append(make("span", "pp-name"), make("span", "pp-info"));
  frame.append(pane, caption);
  frame._shot = shot;
  frame._img = img;
  frame._pane = pane;
  return frame;
}

function load(node, album) {
  const cover = album.cover;
  const ratio = cover.w / cover.h;
  const pane = node._pane;
  const W = pane.clientWidth, H = pane.clientHeight;
  if (!W || !H) return;
  const room = { w: W - 26, h: H - 14 };
  const wide = room.w / room.h > ratio;
  const w = Math.round(wide ? room.h * ratio : room.w);
  const h = Math.round(wide ? room.h : room.w / ratio);
  const shot = node._shot;
  shot.style.width = `${w}px`;
  shot.style.height = `${h}px`;
  shot.style.backgroundColor = cover.color || "#0a0e15";
  shot.style.setProperty("--lqip", cover.lqip ? `url("${cover.lqip}")` : "none");
  shot.classList.remove("ready");
  node._box = { x: (W - w) / 2, y: (H - h) / 2, w, h };
  node.style.setProperty("--inset", `${Math.round((W - w) / 2)}px`);
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", `${album.title}, ${album.meta}`);
  node.querySelector(".pp-name").textContent = album.title;
  node.querySelector(".pp-info").textContent = album.meta;

  const img = node._img;
  img.sizes = SIZES;
  img.srcset = srcset(album, cover, "jpg", 1600);
  img.src = `/assets/photos/${album.id}/${cover.file}-${cover.sizes[1] ?? cover.sizes[0]}.jpg`;
  img.width = cover.w;
  img.height = cover.h;
  const ready = () => {
    shot.classList.add("ready");
    node.dispatchEvent(new CustomEvent("pp-ready"));
  };
  img.addEventListener("load", ready, { once: true });
  if (img.complete && img.naturalWidth) ready();
}

// ---------- Dust ----------
// Grains drifting in the print's light: sparse, slow, coloured by the picture's own edge.
function createDust(stage) {
  const canvas = make("canvas", "pp-dust", { "aria-hidden": "true" });
  stage.append(canvas);
  const context = canvas.getContext("2d");
  const reader = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const grains = [];
  const TARGET = 90;
  let palette = null, box = null, frame = 0, last = 0, ratio = 1, width = 0, height = 0, visible = true;

  function resize() {
    ratio = Math.min(2, window.devicePixelRatio || 1);
    width = stage.clientWidth + SPILL * 2;
    height = stage.clientHeight + SPILL * 2;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }

  function sample(image) {
    try {
      const w = 40, h = Math.max(10, Math.round(40 * image.naturalHeight / image.naturalWidth));
      reader.canvas.width = w;
      reader.canvas.height = h;
      reader.drawImage(image, 0, 0, w, h);
      palette = { w, h, data: reader.getImageData(0, 0, w, h).data };
    } catch { palette = null; }
  }

  function colourAt(u, v) {
    if (!palette) return [222, 224, 240];
    const x = Math.min(palette.w - 1, Math.max(0, Math.floor(u * palette.w)));
    const y = Math.min(palette.h - 1, Math.max(0, Math.floor(v * palette.h)));
    const i = (y * palette.w + x) * 4;
    return [0, 1, 2].map(k => Math.round(palette.data[i + k] * .55 + 255 * .45));
  }

  function spawn(age = 0) {
    if (!box) return;
    const side = Math.random() * (2 * box.w + 2 * box.h);
    let u, v, nx, ny;
    if (side < box.w) { u = side / box.w; v = 0; nx = 0; ny = -1; }
    else if (side < 2 * box.w) { u = (side - box.w) / box.w; v = 1; nx = 0; ny = 1; }
    else if (side < 2 * box.w + box.h) { u = 0; v = (side - 2 * box.w) / box.h; nx = -1; ny = 0; }
    else { u = 1; v = (side - 2 * box.w - box.h) / box.h; nx = 1; ny = 0; }
    // Grains sit just off the print's edge and drift outward, thinning as they go.
    const out = -4 + Math.abs((Math.random() - .5) * 34) * Math.random();
    const [r, g, b] = colourAt(u, v);
    grains.push({
      x: SPILL + box.x + u * box.w + nx * out,
      y: SPILL + box.y + v * box.h + ny * out,
      vx: nx * (.4 + Math.random() * 1.4), vy: ny * (.4 + Math.random() * 1.4) - .12 - Math.random() * .3,
      life: 4 + Math.random() * 5, age,
      size: .28 + Math.random() ** 2.6 * .8,
      peak: (.28 + Math.random() * .5) * Math.exp(-out / 18),
      twinkle: Math.random() * 6.3, colour: `${r},${g},${b}`,
    });
  }

  function draw(time) {
    frame = 0;
    const dt = Math.min(.05, last ? (time - last) / 1000 : 0);
    last = time;
    while (grains.length < TARGET) spawn(Math.random() * 4);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = "lighter";
    for (let i = grains.length - 1; i >= 0; i--) {
      const s = grains[i];
      s.age += dt;
      if (s.age >= s.life) { grains.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const t = s.age / s.life;
      const alpha = Math.sin(Math.PI * t) ** 1.4 * s.peak * (.65 + .35 * Math.sin(time / 340 + s.twinkle));
      context.fillStyle = `rgba(${s.colour},${Math.max(0, alpha).toFixed(3)})`;
      context.beginPath();
      context.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      context.fill();
    }
    if (running()) frame = requestAnimationFrame(draw);
  }

  const running = () => !calm && visible && !document.hidden && document.documentElement.dataset.focus === "photography";
  function wake() {
    if (frame || !running()) return;
    last = 0;
    frame = requestAnimationFrame(draw);
  }
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(stage);
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ["data-focus"] });
  document.addEventListener("visibilitychange", wake);

  resize();
  return {
    resize,
    follow(node) {
      box = node._box || box;
      const img = node._img;
      if (img && img.complete && img.naturalWidth) sample(img);
      wake();
    },
  };
}

// ---------- Panel ----------
async function hydrate() {
  const albums = (await loadAlbums()).filter(album => album.photos?.length);
  if (!albums.length) return;

  const prefix = root.dataset.prefix || "";
  const zh = prefix.startsWith("/zh");
  const label = (key, fallback) => root.dataset[key] || fallback;
  const list = albums.map(album => {
    const title = pick(album.title) || album.id;
    const date = pick(album.date).replace(/^(Photographed|拍摄于)\s*/i, "");
    const meta = [date, `${album.photos.length} ${zh ? "张" : "frames"}`].filter(Boolean).join(" · ");
    return { ...album, title, meta, cover: album.photos.find(p => p.file === album.cover) || album.photos[0] };
  });
  const total = list.length;

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = root.querySelector(".pp-stage");
  const layers = [layer(), layer()];
  stage.append(layers[0], layers[1]);
  const dust = createDust(stage);
  const prev = make("button", "pp-nav pp-prev", { type: "button", "aria-label": label("prevLabel", "Previous album") });
  const next = make("button", "pp-nav pp-next", { type: "button", "aria-label": label("nextLabel", "Next album") });
  prev.append(make("span", "", { "aria-hidden": "true" }));
  next.append(make("span", "", { "aria-hidden": "true" }));
  stage.append(prev, next);
  stage.style.setProperty("--swap", `${SWAP}ms`);
  stage.style.setProperty("--spill", `${SPILL}px`);

  const foot = make("div", "pp-foot");
  const count = make("span", "pp-index");
  const all = make("a", "pp-all", { href: `${prefix}/photography/` });
  all.append(make("span"), make("span", "", { "aria-hidden": "true" }));
  all.firstChild.textContent = label("allLabel", "View full album");
  all.lastChild.textContent = "↗";
  foot.append(count, all);
  root.append(foot);

  let index = 0, live = 0, timer = 0, paused = false;
  const showCount = () => { count.textContent = `${pad(index + 1)} / ${pad(total)}`; };
  const albumLink = () => `${prefix}/photography/#photography/${list[index].id}`;

  function settle(from, to) {
    layers[from].className = "pp-print";
    layers[from].setAttribute("inert", "");
    layers[to].className = "pp-print is-live";
    layers[to].removeAttribute("inert");
    live = to;
  }

  function paint(direction) {
    const from = live, to = 1 - live;
    layers[to].className = `pp-print in-${direction}`;
    load(layers[to], list[index]);
    dust.follow(layers[to]);
    if (calm) return settle(from, to);
    layers[from].className = `pp-print out-${direction}`;
    const done = () => { layers[to].removeEventListener("animationend", done); clearTimeout(fallback); settle(from, to); };
    layers[to].addEventListener("animationend", done, { once: true });
    const fallback = setTimeout(done, SWAP + 180);
  }

  function advance(step) {
    index = (index + step + total) % total;
    showCount();
    all.href = albumLink();
    paint(step > 0 ? "next" : "prev");
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (paused || calm || total < 2) return;
    timer = setTimeout(() => advance(1), INTERVAL);
  }

  prev.addEventListener("click", () => advance(-1));
  next.addEventListener("click", () => advance(1));

  const pause = () => { paused = true; schedule(); };
  const resume = () => { paused = false; schedule(); };
  root.addEventListener("pointerenter", pause);
  root.addEventListener("pointerleave", resume);
  root.addEventListener("focusin", pause);
  root.addEventListener("focusout", event => { if (!root.contains(event.relatedTarget)) resume(); });
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : resume()));
  root.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    advance(event.key === "ArrowRight" ? 1 : -1);
  });

  load(layers[0], list[0]);
  layers[0].className = "pp-print is-live";
  layers[1].setAttribute("inert", "");
  dust.follow(layers[0]);
  showCount();
  all.href = albumLink();
  const fmt = total === 1 ? root.dataset.fmtOne : root.dataset.fmt;
  const frames = list.reduce((sum, album) => sum + album.photos.length, 0);
  root.querySelector(".pp-count").textContent = (fmt || "{a} albums · {f} frames")
    .replace("{a}", total).replace("{f}", frames);
  root.dataset.ready = "";
  schedule();
}

if (root) hydrate().catch(error => console.error(error));
