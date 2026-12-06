// Darkroom gallery wall: albums hang as stacks of matted prints; opening one lays the prints out on the wall.
import { JPEG_EDGES, hasFormat, pick, srcset } from "./photo-data.js";

const main = document.querySelector("main");
const T = JSON.parse(main.dataset.i18n);
const wall = document.getElementById("wall");
const hang = wall.querySelector(".hang");
const viewEl = document.getElementById("album-view");
const dust = wall.querySelector(".dust");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const fine = matchMedia("(hover: hover) and (pointer: fine)");
const EASE = "cubic-bezier(.22, .9, .28, 1)";
const HASH = /^#photography\/([\w-]+)$/;
const UNDER_POSE = [{ x: -3, y: 1.5, r: -3.6 }, { x: 3.2, y: .6, r: 3.2 }, { x: -1.4, y: -1.2, r: -1.8 }];
// Edit mode is only ever offered by the local editor server, which also serves /_editor/photo-edit.mjs.
const editing = new URLSearchParams(location.search).has("edit");

let albums = [];
let current = null;
let lightbox = null;
let openedInPage = false;
let queue = Promise.resolve();

const el = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const frames = n => `${n} ${T.frames}`;

// A matted-print image: LQIP blur underneath, AVIF/WebP/JPEG picture on top, fixed aspect so nothing shifts.
function photoBox(album, photo, { sizes, maxEdge = 1600, eager = false, alt = pick(photo.alt) }) {
  const box = el("span", "ph");
  box.style.aspectRatio = `${photo.w} / ${photo.h}`;
  box.style.setProperty("--lqip", `url("${photo.lqip}")`);
  box.style.backgroundColor = photo.color;
  const picture = el("picture");
  for (const [ext, type] of [["avif", "image/avif"], ["webp", "image/webp"]]) {
    if (hasFormat(photo, ext)) picture.append(el("source", "", { type, srcset: srcset(album, photo, ext, maxEdge), sizes }));
  }
  const fallbackEdge = photo.sizes.filter(edge => JPEG_EDGES.includes(edge) && edge <= 960).pop();
  const img = el("img", "", {
    src: `/assets/photos/${album.id}/${photo.file}-${fallbackEdge}.jpg`,
    srcset: srcset(album, photo, "jpg", maxEdge), sizes, alt, width: photo.w, height: photo.h,
    decoding: "async", loading: eager ? "eager" : "lazy",
  });
  const ready = () => box.classList.add("ready");
  img.addEventListener("load", ready, { once: true });
  picture.append(img);
  box.append(picture);
  if (img.complete && img.naturalWidth) ready();
  return box;
}

// ---------- Wall ----------

function buildAlbum(album, index) {
  const cover = album.photos.find(photo => photo.file === album.cover) || album.photos[0];
  const unders = album.photos.filter(photo => photo !== cover).slice(0, 3);
  const name = pick(album.title) || album.id;
  const item = el("li", `album${index === 0 ? " feature" : ""}${cover ? "" : " empty"}`);
  item.dataset.album = album.id;
  item.style.setProperty("--ar", (cover ? cover.w / cover.h : 1.5).toFixed(4));
  item.style.setProperty("--i", index);

  const link = el("a", "album-link", {
    href: `#photography/${album.id}`,
    "aria-label": `${T.album}: ${name}, ${frames(album.photos.length)}. ${T.open}`,
  });
  const stack = el("span", "stack");
  const tilt = el("span", "tilt");
  const printFor = (photo, cls, n) => {
    const print = el("span", `print ${cls}`);
    print.style.setProperty("--n", n);
    if (photo) print.append(photoBox(album, photo, { sizes: "(max-width: 700px) 80vw, 36vw", maxEdge: 960, eager: n === 0 }));
    else print.append(el("span", "ph blank"));
    return print;
  };
  unders.slice().reverse().forEach((photo, k, all) => {
    const n = all.length - k;
    const print = printFor(photo, `under u${n}`, n);
    tilt.append(print);
  });
  tilt.append(printFor(cover, "top", 0));
  stack.append(tilt);

  const plaque = el("span", "plaque");
  const title = el("span", "plaque-title");
  title.append(el("span", "plaque-name"));
  title.firstChild.textContent = name;
  const sub = el("span", "plaque-sub");
  sub.textContent = pick(album.subtitle);
  const meta = el("span", "plaque-meta");
  meta.textContent = [pick(album.date), frames(album.photos.length)].filter(Boolean).join(" · ");
  const open = el("span", "plaque-open", { "aria-hidden": "true" });
  open.textContent = `${T.open} →`;
  plaque.append(title, sub, meta, open);

  link.append(el("span", "pool", { "aria-hidden": "true" }), el("span", "beam", { "aria-hidden": "true" }), stack, plaque);
  item.append(link);
  link.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (!fine.matches && !link.classList.contains("fanned")) {
      hang.querySelectorAll(".fanned").forEach(node => node.classList.remove("fanned"));
      link.classList.add("fanned");
      return;
    }
    openedInPage = true;
    location.hash = `photography/${album.id}`;
  });
  if (fine.matches) attachTilt(link, tilt);
  return item;
}

function attachTilt(link, tilt) {
  let rx = 0, ry = 0, tx = 0, ty = 0, frame = 0;
  const step = () => {
    rx += (tx - rx) * .14;
    ry += (ty - ry) * .14;
    tilt.style.transform = `perspective(1000px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`;
    frame = Math.abs(tx - rx) + Math.abs(ty - ry) > .01 ? requestAnimationFrame(step) : 0;
  };
  const aim = (x, y) => { tx = x; ty = y; if (!frame) frame = requestAnimationFrame(step); };
  link.addEventListener("pointermove", event => {
    if (reduced.matches || event.pointerType !== "mouse") return;
    const box = link.getBoundingClientRect();
    const nx = (event.clientX - box.left) / box.width * 2 - 1;
    const ny = (event.clientY - box.top) / box.height * 2 - 1;
    aim(-Math.max(-1, Math.min(1, ny)) * 6, Math.max(-1, Math.min(1, nx)) * 6);
  });
  link.addEventListener("pointerleave", () => aim(0, 0));
}

function observeEntry() {
  const io = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add("lit"); io.unobserve(entry.target); }
  }, { threshold: .3 });
  hang.querySelectorAll(".album").forEach(node => io.observe(node));
}

// Dust motes drifting inside each spotlight cone.
const motes = [];
let dustRunning = false;
const ctx = dust.getContext("2d");

function layoutDust() {
  const base = wall.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 1.5);
  dust.width = Math.max(1, Math.round(base.width * ratio));
  dust.height = Math.max(1, Math.round(base.height * ratio));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  motes.length = 0;
  hang.querySelectorAll(".beam").forEach(beam => {
    const box = beam.getBoundingClientRect();
    const cone = { x: box.left - base.left, y: box.top - base.top, w: box.width, h: box.height };
    for (let i = 0; i < 26; i++) {
      motes.push({ cone, u: Math.random(), v: Math.random() * .8, s: .6 + Math.random() * 1.3, a: .15 + Math.random() * .4, p: Math.random() * 6.28, sp: .004 + Math.random() * .01 });
    }
  });
  drawDust(0);
}

function drawDust(dt) {
  ctx.clearRect(0, 0, dust.width, dust.height);
  for (const m of motes) {
    m.v += m.sp * dt;
    m.p += dt * .0006;
    if (m.v > .88) m.v = 0;
    const width = m.cone.h * m.v * 1.15;
    const x = m.cone.x + m.cone.w / 2 + (m.u - .5) * width * .8 + Math.sin(m.p) * 6;
    const y = m.cone.y + m.cone.h * m.v;
    const fade = Math.sin(Math.min(1, m.v / .88) * Math.PI);
    ctx.fillStyle = `rgba(255, 226, 180, ${(m.a * fade).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, m.s, 0, 6.2832);
    ctx.fill();
  }
}

function dustLoop() {
  let last = performance.now();
  const tick = now => {
    if (!dustRunning) return;
    drawDust(Math.min(now - last, 50) / 16);
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function syncDust() {
  const run = wallVisible && !document.hidden && !current && !reduced.matches;
  if (run && !dustRunning) { dustRunning = true; dustLoop(); }
  if (!run) dustRunning = false;
}
let wallVisible = true;
const developed = new Set();

// ---------- Album view ----------

function layoutSlots(view, album) {
  const grid = view.querySelector(".av-grid");
  const slots = [...grid.children];
  const width = grid.clientWidth;
  const small = innerWidth < 700;
  const gap = 14;
  const mat = small ? 5 : 6;
  grid.style.setProperty("--mat", `${mat}px`);
  const pad = mat * 2;
  const place = (slot, x, y, w, h) => Object.assign(slot.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  const sizes = [];
  if (small) {
    const col = (width - gap) / 2;
    const heights = [0, 0];
    slots.forEach((slot, i) => {
      const photo = album.photos[i];
      const c = heights[0] <= heights[1] ? 0 : 1;
      const h = (col - pad) * photo.h / photo.w + pad;
      place(slot, c * (col + gap), heights[c], col, h);
      heights[c] += h + gap;
      sizes.push(col);
    });
    grid.style.height = `${Math.max(0, Math.max(...heights) - gap)}px`;
  } else {
    const target = Math.max(220, Math.min(innerHeight * .38, 440));
    let row = [];
    let y = 0;
    const ratioOf = i => album.photos[i].w / album.photos[i].h;
    const flush = justify => {
      const ratios = row.reduce((sum, i) => sum + ratioOf(i), 0);
      const free = width - gap * (row.length - 1) - pad * row.length;
      const h = justify ? free / ratios : target;
      let x = 0;
      for (const i of row) {
        const w = h * ratioOf(i) + pad;
        place(slots[i], x, y, w, h + pad);
        sizes.push(w);
        x += w + gap;
      }
      y += h + pad + gap;
      row = [];
    };
    const natural = () => row.reduce((sum, j) => sum + ratioOf(j), 0) * target + (gap + pad) * row.length - gap;
    album.photos.forEach((photo, i) => {
      row.push(i);
      if (natural() >= width) flush(true);
    });
    if (row.length) flush(natural() >= width * .7);
    grid.style.height = `${Math.max(0, y - gap)}px`;
  }
  return sizes;
}

function buildView(album) {
  viewEl.replaceChildren();
  const back = el("div", "av-back");
  const scroller = el("div", "av-scroll");
  const head = el("header", "av-head shell");
  const close = el("button", "av-close", { type: "button" });
  close.innerHTML = `<span aria-hidden="true">←</span> ${T.all}`;
  const kicker = el("p", "av-kicker");
  kicker.textContent = [pick(album.location), pick(album.date)].filter(Boolean).join(" · ");
  const title = el("h2", "av-title", { id: "av-title" });
  title.textContent = pick(album.title) || album.id;
  const sub = el("p", "av-sub");
  sub.textContent = [pick(album.subtitle), frames(album.photos.length)].filter(Boolean).join(" · ");
  head.append(close, kicker, title, sub);
  if (album.placeholder) {
    const note = el("p", "av-note");
    note.textContent = album.placeholderNote || "";
    note.hidden = !note.textContent;
    head.append(note);
  }
  const grid = el("div", "av-grid shell");
  album.photos.forEach((photo, index) => {
    const slot = el("button", "slot", { type: "button", "data-index": index });
    slot.append(photoBox(album, photo, { sizes: "50vw", maxEdge: 1600, eager: index < 12 }));
    slot.addEventListener("click", () => openLightbox(index));
    grid.append(slot);
  });
  scroller.append(head, grid);
  viewEl.append(back, scroller);
  viewEl.setAttribute("role", "region");
  viewEl.setAttribute("aria-labelledby", "av-title");
  return { back, scroller, head, grid, close };
}

function refreshSizes(state) {
  const sizes = layoutSlots(viewEl, state.album);
  [...state.grid.children].forEach((slot, i) => {
    const px = `${Math.ceil(sizes[i])}px`;
    slot.querySelectorAll("source, img").forEach(node => node.setAttribute("sizes", px));
  });
}

function stackPose(state, index) {
  const top = state.item.querySelector(".print.top .ph").getBoundingClientRect();
  const pose = index === 0 ? { x: 0, y: 0, r: 0 } : UNDER_POSE[(index - 1) % 3];
  return { cx: top.left + top.width / 2 + pose.x * top.width / 100, cy: top.top + top.height / 2 + pose.y * top.height / 100, w: top.width, r: pose.r };
}

function flightFrame(state, slot, index) {
  const from = stackPose(state, index);
  const box = slot.getBoundingClientRect();
  const scale = from.w / box.width;
  return `translate(${from.cx - (box.left + box.width / 2)}px, ${from.cy - (box.top + box.height / 2)}px) rotate(${from.r}deg) scale(${scale})`;
}

async function openAlbum(id) {
  const album = albums.find(item => item.id === id);
  const item = hang.querySelector(`[data-album="${id}"]`);
  if (!album || !item) return;
  item.classList.add("lit");
  const parts = buildView(album);
  const state = current = { album, item, ...parts };
  syncDust();
  viewEl.hidden = false;
  document.documentElement.classList.add("locked");
  wall.inert = true;
  document.querySelector(".site-header").inert = true;
  refreshSizes(state);
  announceView();
  wall.classList.add("dim");
  const slots = [...state.grid.children];

  if (reduced.matches) {
    viewEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
    state.close.focus({ preventScroll: true });
    return;
  }
  item.classList.add("open");
  const base = { duration: 840, easing: EASE, fill: "backwards" };
  state.back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, fill: "backwards" });
  state.head.querySelectorAll(":scope > *").forEach((node, k) => node.animate(
    [{ opacity: 0, transform: "translateY(36px)" }, { opacity: 1, transform: "none" }],
    { duration: 800, delay: 180 + k * 70, easing: EASE, fill: "backwards" }));
  slots.forEach((slot, i) => {
    const delay = i * 40;
    slot.animate([{ transform: flightFrame(state, slot, i), opacity: 1 }, { transform: "none", opacity: 1 }], { ...base, delay });
    slot.style.zIndex = slots.length - i;
    if (!developed.has(album.id)) {
      slot.querySelector(".ph").animate([
        { filter: "brightness(.07) contrast(.45) saturate(.25) sepia(1) hue-rotate(-42deg)" },
        { filter: "brightness(.5) contrast(.62) saturate(.4) sepia(.85) hue-rotate(-42deg)", offset: .5 },
        { filter: "brightness(1) contrast(1) saturate(1) sepia(0) hue-rotate(0deg)" }],
      { duration: 900, delay: delay + 360, easing: "ease-in-out", fill: "backwards" });
    }
  });
  developed.add(album.id);
  state.close.focus({ preventScroll: true });
  await wait(840 + slots.length * 40);
  slots.forEach(slot => { slot.style.zIndex = ""; });
}

async function closeAlbum() {
  const state = current;
  if (!state) return;
  if (lightbox) await closeLightbox(true);
  const { item, scroller } = state;
  const slots = [...state.grid.children];
  scroller.scrollTop = 0;
  if (reduced.matches) {
    await viewEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250 }).finished.catch(() => {});
  } else {
    state.back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, easing: "ease-in", fill: "forwards" });
    state.head.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "forwards" });
    const flights = slots.map((slot, i) => slot.animate(
      [{ transform: "none", opacity: 1 }, { transform: flightFrame(state, slot, i), opacity: 1 }],
      { duration: 520, delay: (slots.length - 1 - i) * 25, easing: "cubic-bezier(.5, 0, .75, .4)", fill: "forwards" }).finished);
    wall.classList.remove("dim");
    await Promise.all(flights.map(flight => flight.catch(() => {})));
  }
  item.classList.remove("open");
  item.classList.add("settle");
  viewEl.hidden = true;
  viewEl.replaceChildren();
  wall.inert = false;
  document.querySelector(".site-header").inert = false;
  wall.classList.remove("dim");
  document.documentElement.classList.remove("locked");
  current = null;
  if (editing) document.dispatchEvent(new CustomEvent("photowall:close"));
  item.querySelector(".album-link").focus({ preventScroll: true });
  setTimeout(() => item.classList.remove("settle"), 400);
  syncDust();
}

// ---------- Lightbox ----------

function fitRect(photo) {
  const small = innerWidth < 700;
  const padX = small ? 10 : 84, padTop = small ? 56 : 56, padBottom = small ? 108 : 84;
  const boxW = innerWidth - padX * 2, boxH = innerHeight - padTop - padBottom;
  const scale = Math.min(boxW / photo.w, boxH / photo.h);
  const w = photo.w * scale, h = photo.h * scale;
  return { left: (innerWidth - w) / 2, top: padTop + (boxH - h) / 2, w, h };
}

function lightboxItem(album, index) {
  const photo = album.photos[index];
  const rect = fitRect(photo);
  const node = el("div", "lb-item");
  Object.assign(node.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.w}px`, height: `${rect.h}px` });
  node.append(photoBox(album, photo, { sizes: `${Math.ceil(rect.w)}px`, maxEdge: 2400, eager: true }));
  return { node, rect };
}

function preloadNeighbors(album, index) {
  for (const d of [-1, 1]) {
    const photo = album.photos[(index + d + album.photos.length) % album.photos.length];
    const rect = fitRect(photo);
    if (document.querySelector(`link[data-preload="${photo.file}"]`)) continue;
    const ext = hasFormat(photo, "avif") ? "avif" : "webp";
    const link = el("link", "", { rel: "preload", as: "image", type: `image/${ext}`, imagesrcset: srcset(album, photo, ext, 2400), imagesizes: `${Math.ceil(rect.w)}px` });
    link.dataset.preload = photo.file;
    document.head.append(link);
  }
}

function openLightbox(index) {
  const state = current;
  if (!state || lightbox) return;
  const root = el("div", "lb", { role: "dialog", "aria-modal": "true", "aria-label": T.viewer });
  const backdrop = el("div", "lb-backdrop");
  const stage = el("div", "lb-stage");
  const count = el("p", "lb-count", { "aria-live": "polite" });
  const prev = el("button", "lb-btn lb-prev", { type: "button", "aria-label": T.prev });
  const next = el("button", "lb-btn lb-next", { type: "button", "aria-label": T.next });
  const close = el("button", "lb-btn lb-close", { type: "button", "aria-label": T.close });
  prev.textContent = "‹";
  next.textContent = "›";
  close.textContent = "×";
  root.append(backdrop, stage, count, prev, next, close);
  document.body.append(root);
  viewEl.inert = true;
  viewEl.classList.add("under-lb");

  const lb = lightbox = { root, stage, count, index, item: null, slot: null, busy: false, opener: document.activeElement };
  const setCount = () => { count.textContent = `${pick(state.album.title) || state.album.id} · ${lb.index + 1} / ${state.album.photos.length}`; };
  const slotOf = i => state.grid.children[i];

  const first = lightboxItem(state.album, index);
  lb.item = first.node;
  stage.append(first.node);
  setCount();
  lb.slot = slotOf(index);
  const from = lb.slot.getBoundingClientRect();
  lb.slot.style.visibility = "hidden";
  if (reduced.matches) {
    root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  } else {
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, fill: "backwards" });
    for (const node of [count, prev, next, close]) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 200, fill: "backwards" });
    first.node.style.transformOrigin = "0 0";
    first.node.animate([{ transform: `translate(${from.left - first.rect.left}px, ${from.top - first.rect.top}px) scale(${from.width / first.rect.w})` }, { transform: "none" }],
      { duration: 520, easing: "cubic-bezier(.2, .85, .2, 1)" });
  }
  preloadNeighbors(state.album, index);
  close.focus({ preventScroll: true });

  const go = async dir => {
    if (lb.busy) return;
    const n = state.album.photos.length;
    const target = (lb.index + dir + n) % n;
    lb.busy = true;
    lb.slot.style.visibility = "";
    lb.index = target;
    lb.slot = slotOf(target);
    lb.slot.style.visibility = "hidden";
    lb.slot.scrollIntoView({ block: "nearest" });
    const incoming = lightboxItem(state.album, target);
    const outgoing = lb.item;
    stage.append(incoming.node);
    lb.item = incoming.node;
    setCount();
    preloadNeighbors(state.album, target);
    const shift = reduced.matches ? 0 : 56 * dir;
    const timing = { duration: reduced.matches ? 200 : 380, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "both" };
    outgoing.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-shift}px)` }], timing);
    await incoming.node.animate([{ opacity: 0, transform: `translateX(${shift}px)` }, { opacity: 1, transform: "none" }], timing).finished.catch(() => {});
    outgoing.remove();
    lb.busy = false;
  };
  lb.go = go;

  const onKey = event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeLightbox(); }
    else if (event.key === "ArrowLeft") go(-1);
    else if (event.key === "ArrowRight") go(1);
    else if (event.key === "Tab") {
      const stops = [prev, next, close];
      const at = stops.indexOf(document.activeElement);
      event.preventDefault();
      stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    }
  };
  document.addEventListener("keydown", onKey, true);
  lb.dispose = () => document.removeEventListener("keydown", onKey, true);
  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  close.addEventListener("click", () => closeLightbox());

  // Swipe sideways to navigate, down to dismiss; a tap outside the photo closes.
  let drag = null;
  stage.addEventListener("pointerdown", event => {
    if (lb.busy || event.button > 0) return;
    drag = { x: event.clientX, y: event.clientY, dx: 0, dy: 0, id: event.pointerId, onPhoto: Boolean(event.target.closest(".lb-item")) };
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
    if (Math.abs(drag.dx) + Math.abs(drag.dy) < 6) return;
    const vertical = Math.abs(drag.dy) > Math.abs(drag.dx);
    lb.item.style.transform = vertical ? `translateY(${Math.max(0, drag.dy)}px)` : `translateX(${drag.dx * .6}px)`;
  });
  const release = async event => {
    if (!drag || event.pointerId !== drag.id) return;
    const { dx, dy, onPhoto } = drag;
    drag = null;
    if (Math.abs(dx) + Math.abs(dy) < 6) { if (!onPhoto) closeLightbox(); return; }
    lb.item.style.transform = "";
    if (Math.abs(dy) > Math.abs(dx) && dy > 90) closeLightbox();
    else if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
}

async function closeLightbox(quick = false) {
  const lb = lightbox;
  if (!lb || lb.closing) return;
  lb.closing = true;
  viewEl.classList.remove("under-lb");
  lb.dispose();
  const state = current;
  const to = lb.slot.getBoundingClientRect();
  const rect = lb.item.getBoundingClientRect();
  const visible = to.bottom > 0 && to.top < innerHeight;
  if (!reduced.matches && !quick && visible) {
    lb.item.style.transformOrigin = "0 0";
    lb.root.querySelectorAll(".lb-count, .lb-btn").forEach(node => node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" }));
    lb.root.querySelector(".lb-backdrop").animate([{ opacity: 1 }, { opacity: 0 }], { duration: 440, fill: "forwards" });
    await lb.item.animate([{ transform: "none" }, { transform: `translate(${to.left - rect.left}px, ${to.top - rect.top}px) scale(${to.width / rect.width})` }],
      { duration: 460, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" }).finished.catch(() => {});
  } else if (!quick) {
    await lb.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" }).finished.catch(() => {});
  }
  lb.slot.style.visibility = "";
  lb.root.remove();
  lightbox = null;
  if (state && current === state) {
    viewEl.inert = false;
    if (!quick) lb.slot.focus({ preventScroll: true });
  }
}

// ---------- Routing ----------

function sync() {
  queue = queue.then(async () => {
    const wanted = location.hash.match(HASH)?.[1] || null;
    if (current && current.album.id !== wanted) await closeAlbum();
    if (wanted && !current) await openAlbum(wanted);
    if (!wanted) openedInPage = false;
  }).catch(error => console.error(error));
}

function leaveAlbum() {
  if (openedInPage) history.back();
  else { history.replaceState(null, "", location.pathname + location.search); sync(); }
}

document.addEventListener("click", event => {
  if (event.target.closest(".av-close")) leaveAlbum();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && current && !lightbox) leaveAlbum();
});
addEventListener("hashchange", sync);

let resizeTimer = 0;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (current) refreshSizes(current);
    if (lightbox) {
      const next = lightboxItem(current.album, lightbox.index);
      lightbox.item.replaceWith(next.node);
      lightbox.item = next.node;
    }
    layoutDust();
  }, 120);
});
document.addEventListener("visibilitychange", syncDust);
reduced.addEventListener("change", syncDust);

function announceView() {
  if (editing && current) document.dispatchEvent(new CustomEvent("photowall:view", { detail: current }));
}

// Rebuilds the open album's grid in place (no flight animation); used after edit-mode changes.
function rerenderView() {
  if (!current) return;
  const scrollTop = current.scroller.scrollTop;
  const parts = buildView(current.album);
  Object.assign(current, parts);
  refreshSizes(current);
  current.scroller.scrollTop = scrollTop;
  announceView();
}

function renderWall(list) {
  albums = editing ? list : list.filter(album => album.photos?.length);
  hang.replaceChildren(...albums.map(buildAlbum));
  hang.dataset.count = wall.dataset.count = albums.length;
  hang.classList.add("instant");
  hang.querySelectorAll(".album").forEach(node => node.classList.add("lit"));
  if (current) {
    current.album = albums.find(album => album.id === current.album.id) || current.album;
    current.item = hang.querySelector(`[data-album="${current.album.id}"]`);
    current.item?.classList.add("open");
  }
  layoutDust();
  if (editing) document.dispatchEvent(new CustomEvent("photowall:wall", { detail: { albums, hang } }));
}

// ---------- Boot ----------

async function boot() {
  const response = await fetch("/photos/albums.json");
  albums = (await response.json()).albums;
  albums = editing ? albums : albums.filter(album => album.photos?.length);
  hang.replaceChildren(...albums.map(buildAlbum));
  hang.dataset.count = wall.dataset.count = albums.length;
  observeEntry();
  new IntersectionObserver(([entry]) => { wallVisible = entry.isIntersecting; syncDust(); }).observe(wall);
  await document.fonts?.ready;
  layoutDust();
  new ResizeObserver(() => layoutDust()).observe(hang);
  syncDust();
  if (editing) {
    window.photoWall = {
      get albums() { return albums; },
      get current() { return current; },
      render: renderWall,
      rerenderView,
      open: id => { location.hash = `photography/${id}`; },
      reduced: () => reduced.matches,
    };
    document.dispatchEvent(new CustomEvent("photowall:wall", { detail: { albums, hang } }));
  }
  sync();
  document.documentElement.classList.add("ready");
}

boot().catch(error => console.error(error));
