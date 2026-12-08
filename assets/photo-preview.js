// Photography preview for the Beyond Research card.
// One frame is lit at a time; a quiet stack behind it and the counter say the rest are still there.
import { hasFormat, loadAlbums, pick, srcset } from "./photo-data.js?v=4";

const root = document.querySelector("[data-photo-preview]");
const INTERVAL = 4800;
const SWAP = 900;
const SIZES = "(max-width: 700px) 86vw, 30rem";

const make = (tag, cls, attrs = {}) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

const pad = n => String(n).padStart(2, "0");

// One layer: the photograph with its album printed along the lower edge.
function layer() {
  const frame = make("div", "pp-print");
  const shot = make("span", "pp-shot");
  const picture = make("picture");
  const img = make("img", "", { alt: "", decoding: "async" });
  picture.append(img);
  shot.append(picture);
  const caption = make("span", "pp-cap");
  caption.append(make("span", "pp-name"), make("span", "pp-info"));
  // Registration marks at the four corners: invisible at a glance, there on a second look.
  const marks = make("span", "pp-marks");
  marks.setAttribute("aria-hidden", "true");
  marks.append(make("i", "tl"), make("i", "tr"), make("i", "bl"), make("i", "br"));
  frame.append(shot, marks, caption);
  return frame;
}

function load(node, frame) {
  const { album, photo, title, meta } = frame;
  const base = `/assets/photos/${album.id}/${photo.file}`;
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", `${title}, ${meta}`);

  const shot = node.querySelector(".pp-shot");
  shot.style.backgroundColor = photo.color || "#0a0e15";
  shot.style.setProperty("--lqip", photo.lqip ? `url("${photo.lqip}")` : "none");
  shot.classList.remove("ready");

  const img = node.querySelector("img");
  const webp = hasFormat(photo, "webp") ? srcset(album, photo, "webp", 1600) : "";
  img.src = `${base}-${photo.sizes[1] ?? photo.sizes[0]}.jpg`;
  img.srcset = srcset(album, photo, "jpg", 1600);
  img.sizes = SIZES;
  img.width = photo.w;
  img.height = photo.h;
  const ready = () => shot.classList.add("ready");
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
}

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
    album.photos.forEach((photo) => {
      frames.push({ album, photo, title, meta: [date, `${album.photos.length} ${zh ? "张" : "frames"}`].filter(Boolean).join(" · ") });
    });
  }
  if (!frames.length) return;

  const stage = root.querySelector(".pp-stage");
  const sheets = make("span", "pp-sheets");
  sheets.setAttribute("aria-hidden", "true");
  sheets.append(make("i"), make("i"));
  const layers = [layer(), layer()];
  const prev = make("button", "pp-nav pp-prev", { type: "button", "aria-label": label("prevLabel", "Previous photo") });
  const next = make("button", "pp-nav pp-next", { type: "button", "aria-label": label("nextLabel", "Next photo") });
  prev.append(make("span", "", { "aria-hidden": "true" }));
  next.append(make("span", "", { "aria-hidden": "true" }));
  const bar = make("span", "pp-bar");
  bar.setAttribute("aria-hidden", "true");
  bar.append(make("i"));
  stage.append(sheets, layers[0], layers[1], prev, next, bar);
  stage.style.setProperty("--swap", `${SWAP}ms`);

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
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Position in the whole set, so the panel always admits how much is behind it.
  const showCount = () => { count.textContent = `${pad(index + 1)} / ${pad(total)}`; };

  function paint(from, to, direction, animated) {
    // A second click mid-swap settles the first one at once, so the panel never stacks states.
    if (pending) { const finish = pending; pending = null; finish(); }
    load(layers[to], frames[index]);
    layers[from].classList.add(`out-${direction}`);
    layers[to].classList.add(`in-${direction}`);
    layers[from].removeAttribute("inert");
    layers[to].removeAttribute("inert");
    if (!animated) return settle(from, to);
    const done = () => {
      if (pending !== done) return;
      pending = null;
      layers[to].removeEventListener("animationend", done);
      clearTimeout(fallback);
      settle(from, to);
    };
    pending = done;
    layers[to].addEventListener("animationend", done);
    // Fallback in case the animation is skipped.
    const fallback = setTimeout(done, SWAP + 160);
  }

  function settle(from, to) {
    layers[from].className = "pp-print";
    layers[from].setAttribute("inert", "");
    layers[to].className = "pp-print is-live";
    layers[to].removeAttribute("inert");
    live = to;
    restartBar();
  }

  function restartBar() {
    const i = bar.firstChild;
    i.style.animation = "none";
    void i.offsetWidth;
    i.style.animation = "";
  }

  function advance(step) {
    const to = 1 - live;
    const direction = step > 0 ? "next" : "prev";
    index = (index + step + total) % total;
    showCount();
    all.href = `${prefix}/photography/#photography/${frames[index].album.id}`;
    paint(live, to, direction, !calm);
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (paused || calm || total < 2) return;
    timer = setTimeout(() => advance(1), INTERVAL);
  }

  prev.addEventListener("click", () => advance(-1));
  next.addEventListener("click", () => advance(1));

  const pause = () => {
    paused = true;
    stage.dataset.paused = "";
    schedule();
  };
  const resume = () => {
    paused = false;
    delete stage.dataset.paused;
    restartBar();
    schedule();
  };
  root.addEventListener("pointerenter", pause);
  root.addEventListener("pointerleave", resume);
  root.addEventListener("focusin", pause);
  root.addEventListener("focusout", event => { if (!root.contains(event.relatedTarget)) resume(); });
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : resume()));

  // Keyboard: arrows move the set, without stealing the page's own arrow keys outside the panel.
  root.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    advance(event.key === "ArrowRight" ? 1 : -1);
  });

  load(layers[0], frames[0]);
  layers[0].className = "pp-print is-live";
  layers[1].setAttribute("inert", "");
  showCount();
  all.href = `${prefix}/photography/#photography/${frames[0].album.id}`;
  const fmt = albums.length === 1 ? root.dataset.fmtOne : root.dataset.fmt;
  root.querySelector(".pp-count").textContent = (fmt || "{a} albums · {f} frames")
    .replace("{a}", albums.length).replace("{f}", total);
  root.dataset.ready = "";
  schedule();
}

if (root) hydrate().catch(error => console.error(error));
