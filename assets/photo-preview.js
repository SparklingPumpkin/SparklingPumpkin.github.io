// Photography preview for the Beyond Research card.
// One photograph at a time, shown whole (never cropped). Its edges break into grain and drift
// off as specks of light, so the print dissolves into the same starfield as the planets.
import { hasFormat, loadAlbums, pick, srcset } from "./photo-data.js?v=4";

const root = document.querySelector("[data-photo-preview]");
const INTERVAL = 5200;
const SWAP = 900;
const SIZES = "(max-width: 700px) 86vw, 30rem";
const SPILL = 40; // how far the dust canvas reaches past the stage, in CSS px
const MARGIN = 22; // room kept around the print for dust to drift into

const make = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};
const pad = n => String(n).padStart(2, "0");
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---------- Dissolving edge ----------
// An alpha mask, solid in the middle, that breaks into ever sparser grain towards the border.
const masks = new Map();
function dissolveMask(w, h) {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const key = `${w}x${h}@${scale}`;
  if (masks.has(key)) return masks.get(key);
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext("2d");
  const image = context.createImageData(W, H);
  const band = Math.max(18, Math.min(44, Math.min(w, h) * .15)) * scale;
  // A clean rounded-rectangle falloff: even on every side, no ragged wobble.
  const r0 = .5;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ax = Math.min(x, W - 1 - x) / band;
      const ay = Math.min(y, H - 1 - y) / band;
      const cx = ax - r0, cy = ay - r0;
      const d = cx > 0 && cy > 0 ? r0 + Math.hypot(cx, cy) : Math.min(ax, ay);
      const t = Math.max(0, Math.min(1, (d - .52) / .46));
      image.data[(y * W + x) * 4 + 3] = 255 * t * t * (3 - 2 * t);
    }
  }
  context.putImageData(image, 0, 0);
  // Fine grain across the dissolving band: dense where the picture is solid, thinning toward the edge.
  const specks = Math.round((W + H) * 5.2 / scale);
  for (let i = 0; i < specks; i++) {
    const side = hash(i, 1.3) * 4 | 0;
    const along = hash(i, 2.7);
    const depth = band * (.18 + .62 * hash(i, 4.1) ** .7);
    const x = side < 2 ? along * W : side === 2 ? depth : W - depth;
    const y = side === 0 ? depth : side === 1 ? H - depth : along * H;
    const near = depth / band;
    context.globalAlpha = .2 + .8 * near;
    context.beginPath();
    context.arc(x, y, (.22 + hash(i, 6.6) ** 3 * .45) * scale, 0, Math.PI * 2);
    context.fill();
  }
  const url = `url("${canvas.toDataURL("image/png")}")`;
  masks.set(key, url);
  return url;
}

// ---------- Layers ----------
function layer() {
  const frame = make("div", "pp-print");
  const pane = make("span", "pp-window");
  const shot = make("span", "pp-shot");
  const picture = make("picture");
  const img = make("img", "", { alt: "", decoding: "async" });
  picture.append(img);
  shot.append(picture);
  pane.append(shot);
  const caption = make("span", "pp-cap");
  caption.append(make("span", "pp-name"), make("span", "pp-info"));
  frame.append(pane, caption);
  return frame;
}

// Fit the whole photograph inside the window, then cut its dissolving mask to that exact size.
function fit(node) {
  const frame = node._frame;
  if (!frame) return;
  const pane = node.querySelector(".pp-window");
  const shot = node.querySelector(".pp-shot");
  const W = pane.clientWidth, H = pane.clientHeight;
  if (!W || !H) return;
  const room = { w: W - MARGIN * 2, h: H - MARGIN };
  const ratio = frame.photo.w / frame.photo.h;
  const wide = room.w / room.h > ratio;
  const w = Math.round(wide ? room.h * ratio : room.w);
  const h = Math.round(wide ? room.h : room.w / ratio);
  shot.style.width = `${w}px`;
  shot.style.height = `${h}px`;
  const mask = dissolveMask(w, h);
  shot.style.webkitMaskImage = mask;
  shot.style.maskImage = mask;
  node.style.setProperty("--inset", `${Math.round((W - w) / 2)}px`);
  node._rect = { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

function load(node, frame) {
  const { album, photo, title, meta } = frame;
  node._frame = frame;
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", `${title}, ${meta}`);

  const shot = node.querySelector(".pp-shot");
  shot.style.backgroundColor = photo.color || "#0a0e15";
  shot.style.setProperty("--lqip", photo.lqip ? `url("${photo.lqip}")` : "none");
  shot.classList.remove("ready");

  const img = node.querySelector("img");
  const webp = hasFormat(photo, "webp") ? srcset(album, photo, "webp", 1600) : "";
  img.src = `/assets/photos/${album.id}/${photo.file}-${photo.sizes[1] ?? photo.sizes[0]}.jpg`;
  img.srcset = srcset(album, photo, "jpg", 1600);
  img.sizes = SIZES;
  img.width = photo.w;
  img.height = photo.h;
  const ready = () => {
    shot.classList.add("ready");
    node.dispatchEvent(new CustomEvent("pp-ready"));
  };
  img.addEventListener("load", ready, { once: true });
  let source = node.querySelector("source");
  if (webp) {
    if (!source) { source = make("source"); node.querySelector("picture").prepend(source); }
    source.type = "image/webp";
    source.srcset = webp;
    source.sizes = SIZES;
  } else if (source) source.remove();
  if (img.complete && img.naturalWidth) ready();

  node.querySelector(".pp-name").textContent = title;
  node.querySelector(".pp-info").textContent = meta;
  fit(node);
}

// ---------- Dust ----------
// Specks shed from the print's border, coloured by the pixels they leave from.
function createDust(stage, calm) {
  const canvas = make("canvas", "pp-dust", { "aria-hidden": "true" });
  stage.append(canvas);
  const context = canvas.getContext("2d");
  const sampler = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  let palette = null, rect = null, frame = 0, last = 0, ratio = 1, width = 0, height = 0;
  const specks = [];
  const TARGET = 470;

  function resize() {
    ratio = Math.min(2, window.devicePixelRatio || 1);
    width = stage.clientWidth + SPILL * 2;
    height = stage.clientHeight + SPILL * 2;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }

  function sample(img) {
    try {
      const w = 32, h = Math.max(8, Math.round(32 * img.naturalHeight / img.naturalWidth));
      sampler.canvas.width = w;
      sampler.canvas.height = h;
      sampler.drawImage(img, 0, 0, w, h);
      palette = { w, h, data: sampler.getImageData(0, 0, w, h).data };
    } catch { palette = null; }
  }

  function colourAt(u, v) {
    if (!palette) return [224, 214, 246];
    const x = Math.min(palette.w - 1, Math.max(0, Math.floor(u * palette.w)));
    const y = Math.min(palette.h - 1, Math.max(0, Math.floor(v * palette.h)));
    const i = (y * palette.w + x) * 4;
    // Lift toward white so specks read as light, not as chips of the picture.
    return [0, 1, 2].map(k => Math.round(palette.data[i + k] * .55 + 255 * .45));
  }

  // Each speck sits some distance outside the print's edge; distances follow an exponential,
  // so the field is thick against the picture and thins to single stars further out.
  function spawn(age = 0) {
    if (!rect) return;
    const side = Math.random() * (2 * rect.w + 2 * rect.h);
    let u, v, nx, ny;
    if (side < rect.w) { u = side / rect.w; v = 0; nx = 0; ny = -1; }
    else if (side < 2 * rect.w) { u = (side - rect.w) / rect.w; v = 1; nx = 0; ny = 1; }
    else if (side < 2 * rect.w + rect.h) { u = 0; v = (side - 2 * rect.w) / rect.h; nx = -1; ny = 0; }
    else { u = 1; v = (side - 2 * rect.w - rect.h) / rect.h; nx = 1; ny = 0; }
    const out = -7 + -Math.log(1 - Math.random() * .992) * 5.5;
    const slide = (Math.random() - .5) * Math.min(18, out * .8);
    const x = SPILL + rect.x + u * rect.w + nx * out + ny * slide;
    const y = SPILL + rect.y + v * rect.h + ny * out + nx * slide;
    const [r, g, b] = colourAt(u, v);
    const far = Math.max(0, out) / 40;
    specks.push({
      x, y, vx: nx * (1.5 + Math.random() * 4), vy: ny * (1.5 + Math.random() * 4),
      life: 3 + Math.random() * 4, age, size: (.28 + Math.random() ** 3 * .7) * (1 - Math.min(.5, far * .5)),
      peak: (.6 + Math.random() * .4) * Math.exp(-Math.max(0, out) / 24), twinkle: Math.random() * 6.3,
      colour: `${r},${g},${b}`,
    });
  }

  function draw(time) {
    frame = 0;
    const dt = Math.min(.05, last ? (time - last) / 1000 : 0);
    last = time;
    while (specks.length < TARGET) spawn(Math.random() * 4);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.globalCompositeOperation = "lighter";
    for (let i = specks.length - 1; i >= 0; i--) {
      const s = specks[i];
      s.age += dt;
      if (s.age >= s.life) { specks.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const t = s.age / s.life;
      const alpha = Math.sin(Math.PI * t) ** 1.2 * s.peak * (.7 + .3 * Math.sin(time / 300 + s.twinkle));
      context.fillStyle = `rgba(${s.colour},${alpha.toFixed(3)})`;
      context.beginPath();
      context.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      context.fill();
    }
    if (running()) frame = requestAnimationFrame(draw);
  }

  let visible = true;
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(stage);
  const focus = () => document.documentElement.dataset.focus;
  const running = () => !calm && visible && !document.hidden && (!focus() || focus() === "photography");
  function wake() {
    if (frame || !running()) return;
    last = 0;
    frame = requestAnimationFrame(draw);
  }
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ["data-focus"] });
  document.addEventListener("visibilitychange", wake);

  resize();
  return {
    resize,
    // Point the dust at the print now on stage; existing specks finish their drift.
    follow(node) {
      rect = node._rect || rect;
      const img = node.querySelector("img");
      if (img.complete && img.naturalWidth) sample(img);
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
  const frames = [];
  for (const album of albums) {
    const title = pick(album.title) || album.id;
    const date = pick(album.date).replace(/^(Photographed|拍摄于)\s*/i, "");
    const meta = [date, `${album.photos.length} ${zh ? "张" : "frames"}`].filter(Boolean).join(" · ");
    album.photos.forEach(photo => frames.push({ album, photo, title, meta }));
  }
  if (!frames.length) return;

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = root.querySelector(".pp-stage");
  const layers = [layer(), layer()];
  const prev = make("button", "pp-nav pp-prev", { type: "button", "aria-label": label("prevLabel", "Previous photo") });
  const next = make("button", "pp-nav pp-next", { type: "button", "aria-label": label("nextLabel", "Next photo") });
  prev.append(make("span", "", { "aria-hidden": "true" }));
  next.append(make("span", "", { "aria-hidden": "true" }));
  stage.append(layers[0], layers[1]);
  const dust = createDust(stage, calm);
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

  const total = frames.length;
  let index = 0, live = 0, timer = 0, paused = false, pending = null;
  const showCount = () => { count.textContent = `${pad(index + 1)} / ${pad(total)}`; };

  layers.forEach(node => node.addEventListener("pp-ready", () => { if (node === layers[live] || node.classList.contains("in-next") || node.classList.contains("in-prev")) dust.follow(node); }));
  new ResizeObserver(() => { layers.forEach(fit); dust.resize(); dust.follow(layers[live]); }).observe(stage);

  function settle(from, to) {
    layers[from].className = "pp-print";
    layers[from].setAttribute("inert", "");
    layers[to].className = "pp-print is-live";
    layers[to].removeAttribute("inert");
    live = to;
  }

  function paint(from, to, direction) {
    // A second click mid-swap settles the first one at once, so the panel never stacks states.
    if (pending) { const finish = pending; pending = null; finish(); }
    layers[to].className = `pp-print in-${direction}`;
    load(layers[to], frames[index]);
    dust.follow(layers[to]);
    if (calm) return settle(from, to);
    layers[from].className = `pp-print out-${direction}`;
    const done = () => {
      if (pending !== done) return;
      pending = null;
      clearTimeout(fallback);
      settle(from, to);
    };
    pending = done;
    layers[to].addEventListener("animationend", done, { once: true });
    const fallback = setTimeout(done, SWAP + 160);
  }

  function advance(step) {
    index = (index + step + total) % total;
    showCount();
    all.href = `${prefix}/photography/#photography/${frames[index].album.id}`;
    paint(live, 1 - live, step > 0 ? "next" : "prev");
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

  // Arrow keys move the set while focus is inside the panel, without reaching the page's own handler.
  root.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    advance(event.key === "ArrowRight" ? 1 : -1);
  });

  load(layers[0], frames[0]);
  layers[0].className = "pp-print is-live";
  layers[1].setAttribute("inert", "");
  dust.follow(layers[0]);
  showCount();
  all.href = `${prefix}/photography/#photography/${frames[0].album.id}`;
  const fmt = albums.length === 1 ? root.dataset.fmtOne : root.dataset.fmt;
  root.querySelector(".pp-count").textContent = (fmt || "{a} albums · {f} frames")
    .replace("{a}", albums.length).replace("{f}", total);
  root.dataset.ready = "";
  schedule();
}

if (root) hydrate().catch(error => console.error(error));
