// Home page: renderer choice, entrance, planets, custom cursor and the dive
// transition into a section page.
const root = document.documentElement;
const composition = document.querySelector(".composition");
const sections = composition.querySelector(".sections");
const surface = document.querySelector(".field");
const sky = document.querySelector(".sky");
const motionButton = document.querySelector(".motion-toggle");
const motionLabel = motionButton.querySelector(".motion-label");
const hint = document.querySelector(".globe-hint");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(pointer: fine) and (hover: hover)");
const orbitGrid = matchMedia("(max-width: 24em)");
const STATE_KEY = "distill:globe";
const DIVE_KEY = "distill:dive";

const store = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
};

const entry = root.dataset.entry || "none";
const saved = store.get(STATE_KEY);
// One pause setting for the whole site (also read by the section pages).
let paused = entry === "return" && !!saved?.paused;
try { paused ||= sessionStorage.getItem("distill:paused") === "1"; } catch { /* private mode */ }
let renderer;
let diving = false;

const planets = [...document.querySelectorAll(".planet-link")].map((link, index) => ({
  link, index,
  star: link.querySelector(".star"),
  text: link.querySelector(".label-text"),
  color: link.dataset.color,
}));

function playing() {
  return !reduced.matches && !paused;
}

function updateMotion() {
  composition.dataset.motion = playing() ? "playing" : "paused";
  root.dataset.motion = composition.dataset.motion;
  motionLabel.textContent = reduced.matches ? "Rotation off" : paused ? "Resume rotation" : "Pause rotation";
  motionButton.disabled = reduced.matches;
  motionButton.dataset.playing = playing();
  renderer?.syncMotion();
}

function dismissHint() {
  hint.classList.add("is-dismissed");
}
// Entrance -----------------------------------------------------------------
const title = document.querySelector("#title");
function splitTitle() {
  const words = [["Distill", false], ["the", false], ["World", true]];
  let index = 0;
  const art = document.createElement("span");
  art.className = "title-art";
  art.setAttribute("aria-hidden", "true");
  words.forEach(([word, italic], position) => {
    const group = document.createElement(italic ? "em" : "span");
    group.className = "title-word";
    for (const letter of word) {
      const span = document.createElement("span");
      span.className = "title-letter";
      span.style.setProperty("--i", index++);
      span.textContent = letter;
      group.append(span);
    }
    art.append(group);
    if (position < words.length - 1) art.append(" ");
  });
  const label = document.createElement("span");
  label.className = "visually-hidden";
  label.textContent = "Distill the World";
  title.replaceChildren(label, art);
}
splitTitle();

function skipIntro() {
  if (!root.classList.contains("is-intro")) return;
  root.classList.add("intro-skipped");
  renderer?.skipIntro?.();
}
if (entry === "intro") {
  for (const type of ["pointerdown", "keydown", "wheel"]) addEventListener(type, skipIntro, { once: true, passive: true });
  setTimeout(() => root.classList.remove("is-intro"), 2600);
}

// Renderer -----------------------------------------------------------------
async function useCanvas2d(state) {
  sky.hidden = true;
  const { createRenderer } = await import("./globe-renderer.js?v=5");
  renderer = createRenderer(surface, { ambient: playing, onGesture: dismissHint });
  if (renderer && state) renderer.motion.restore(state.yaw, state.pitch);
  return renderer;
}

async function loadGlobe() {
  const requested = new URLSearchParams(location.search).get("renderer");
  try {
    if (requested !== "2d") {
      const { createGlRenderer } = await import("./globe-gl.js?v=5");
      renderer = createGlRenderer(sky, surface, {
        ambient: playing, onGesture: dismissHint, intro: entry, title,
        planets: planets.map(({ star }) => ({ star })),
        fixedTier: new URLSearchParams(location.search).has("tier"),
        onLost: () => {
          const state = renderer?.motion.state;
          root.dataset.renderer = "2d";
          useCanvas2d(state);
        },
      });
    }
  } catch (error) {
    console.warn("WebGL globe unavailable; using the 2D globe.", error);
    renderer = null;
  }
  try {
    if (!renderer) await useCanvas2d();
  } catch (error) {
    console.warn("The interactive globe could not load.", error);
  }
  if (!renderer) return;
  if (entry === "return" && saved) renderer.motion.restore(saved.yaw, saved.pitch);
  root.dataset.renderer = renderer.kind;
  renderer.resize();
  document.querySelector(".fallback-orbit").hidden = true;
  motionButton.hidden = false;
  updateMotion();
}
// Planets ------------------------------------------------------------------
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+/<>";
function scramble(planet) {
  if (reduced.matches) return;
  const target = planet.text.textContent;
  let overlay = planet.link.querySelector(".label-scramble");
  if (!overlay) {
    overlay = document.createElement("span");
    overlay.className = "label-scramble";
    overlay.setAttribute("aria-hidden", "true");
    planet.text.after(overlay);
  }
  cancelAnimationFrame(planet.scrambleFrame);
  const start = performance.now();
  planet.link.classList.add("is-scrambling");
  const tick = now => {
    const progress = (now - start) / 220;
    if (progress >= 1) {
      planet.link.classList.remove("is-scrambling");
      overlay.textContent = "";
      return;
    }
    overlay.textContent = [...target].map((letter, index) =>
      letter === " " || index < progress * target.length ? letter : GLYPHS[Math.random() * GLYPHS.length | 0]).join("");
    planet.scrambleFrame = requestAnimationFrame(tick);
  };
  planet.scrambleFrame = requestAnimationFrame(tick);
}

function setHover(planet, on) {
  if (planet.hovered === on) return;
  planet.hovered = on;
  planet.link.classList.toggle("is-hovered", on);
  renderer?.setHover?.(planet.index, on);
  if (on) scramble(planet);
}

for (const planet of planets) {
  const { link } = planet;
  link.addEventListener("pointerenter", event => { if (event.pointerType !== "touch") setHover(planet, true); });
  link.addEventListener("pointerleave", () => { if (!link.matches(":focus-visible")) setHover(planet, false); });
  link.addEventListener("focus", () => setHover(planet, true));
  link.addEventListener("blur", () => setHover(planet, false));
  link.addEventListener("click", event => onPlanetClick(event, planet));
}

function setMagnet(planet, x, y) {
  if ((planet.mx || 0) === x && (planet.my || 0) === y) return;
  planet.mx = x;
  planet.my = y;
  planet.link.style.setProperty("--mx", `${x}px`);
  planet.link.style.setProperty("--my", `${y}px`);
}

function magnet(x, y) {
  if (reduced.matches || orbitGrid.matches) {
    planets.forEach(planet => setMagnet(planet, 0, 0));
    return;
  }
  const { left, top } = sections.getBoundingClientRect();
  // Layout offsets are the untransformed orbit centres. Read them all before
  // writing any of the magnetic transforms.
  const pulls = planets.map(({ link }) => {
    const dx = x - left - link.offsetLeft;
    const dy = y - top - link.offsetTop;
    const distance = Math.hypot(dx, dy);
    const pull = distance > 0 && distance < 96 ? Math.min(6, Math.min(6, distance * .16) * (1 - distance / 96) * 2.2) / distance : 0;
    return [dx * pull, dy * pull];
  });
  pulls.forEach(([mx, my], index) => setMagnet(planets[index], Math.round(mx * 100) / 100, Math.round(my * 100) / 100));
}

function createCursor() {
  const cursor = document.createElement("div");
  cursor.className = "cursor";
  cursor.setAttribute("aria-hidden", "true");
  cursor.innerHTML = '<span class="cursor-ring"></span><span class="cursor-dot"></span>';
  document.body.append(cursor);
  const ring = cursor.firstElementChild;
  const dot = cursor.lastElementChild;
  const ringAt = { x: 0, y: 0, size: 34 };
  let x = 0, y = 0;
  let target;
  let active = false;
  let moved = false;
  let visible = false;
  let frame = 0;
  let last = 0;
  const draw = now => {
    frame = 0;
    if (!active || document.hidden) return;
    const grabbing = surface.classList.contains("is-grabbing");
    const link = target.closest?.("a, button");
    const planet = !grabbing && planets.find(item => item.link === link);
    let gx = x, gy = y, size = grabbing ? 16 : link ? 46 : 34;
    if (planet) {
      const rect = planet.star.getBoundingClientRect();
      gx = rect.left + rect.width / 2;
      gy = rect.top + rect.height / 2;
      size = rect.width * 1.08 + 18;
    }
    const dt = last ? Math.min(50, now - last) : 16;
    const snap = !visible || reduced.matches;
    const follow = snap ? 1 : 1 - Math.exp(-dt / (planet ? 32 : 20));
    ringAt.x += (gx - ringAt.x) * follow;
    ringAt.y += (gy - ringAt.y) * follow;
    ringAt.size += (size - ringAt.size) * (snap ? 1 : 1 - Math.exp(-dt / 30));
    const settling = Math.hypot(gx - ringAt.x, gy - ringAt.y, size - ringAt.size) > .25;
    if (!settling) { ringAt.x = gx; ringAt.y = gy; ringAt.size = size; }

    if (moved) {
      moved = false;
      magnet(x, y);
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    ring.style.transform = `translate3d(${ringAt.x}px, ${ringAt.y}px, 0) scale(${ringAt.size / 34})`;
    cursor.classList.toggle("is-planet", !!planet);
    cursor.classList.toggle("is-grabbing", grabbing);
    if (!visible) {
      visible = true;
      root.classList.add("has-cursor");
      cursor.classList.add("is-visible");
    }
    last = settling ? now : 0;
    if (settling) frame = requestAnimationFrame(draw);
  };
  const wake = () => { if (active && !frame) frame = requestAnimationFrame(draw); };
  const hide = () => {
    active = visible = false;
    cancelAnimationFrame(frame);
    frame = last = 0;
    root.classList.remove("has-cursor");
    cursor.classList.remove("is-visible");
    planets.forEach(planet => setMagnet(planet, 0, 0));
  };
  const move = event => {
    if (!event.isPrimary) return;
    if (event.pointerType === "touch" || !finePointer.matches || document.hidden) return hide();
    target = event.target;
    x = event.clientX;
    y = event.clientY;
    active = moved = true;
    wake();
  };
  const reposition = () => { moved = true; wake(); };
  for (const type of ["pointermove", "pointerover", "pointerdown", "pointerup"]) {
    addEventListener(type, move, { passive: true });
  }
  document.documentElement.addEventListener("pointerleave", hide);
  addEventListener("pointercancel", hide);
  addEventListener("blur", hide);
  addEventListener("scroll", reposition, { passive: true });
  addEventListener("resize", reposition);
  document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); });
  finePointer.addEventListener("change", () => { if (!finePointer.matches) hide(); });
  reduced.addEventListener("change", reposition);
}
createCursor();
// Dive transition ------------------------------------------------------------
function saveState(extra = {}) {
  const state = renderer?.motion.state;
  const previous = store.get(STATE_KEY) || {};
  store.set(STATE_KEY, { ...previous, yaw: state?.yaw, pitch: state?.pitch, paused, ...extra });
}

const overlay = document.createElement("div");
overlay.className = "dive";
overlay.setAttribute("aria-hidden", "true");
document.body.append(overlay);

function onPlanetClick(event, planet) {
  dismissHint();
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  saveState({ planet: planet.index, keyboard: event.detail === 0 });
  if (reduced.matches || diving) return;
  event.preventDefault();
  diving = true;
  const rect = planet.star.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const reach = Math.max(Math.hypot(x, y), Math.hypot(innerWidth - x, y),
    Math.hypot(x, innerHeight - y), Math.hypot(innerWidth - x, innerHeight - y));
  overlay.style.setProperty("--x", `${x}px`);
  overlay.style.setProperty("--y", `${y}px`);
  overlay.style.setProperty("--reach", `${Math.ceil(reach)}px`);
  overlay.style.setProperty("--color", planet.color);
  // Start where the planet's surface will be once the camera has closed in.
  overlay.style.setProperty("--r0", `${Math.round(rect.width * 2.4)}px`);
  root.classList.add("is-diving");
  overlay.getBoundingClientRect();
  renderer?.dive?.(planet.index);
  store.set(DIVE_KEY, { color: planet.color, at: Date.now() });
  setTimeout(() => overlay.classList.add("is-expanding"), 380);
  setTimeout(() => overlay.classList.add("is-flashing"), 820);
  setTimeout(() => location.assign(planet.link.href), 900);
}

function settleReturn(fromCache) {
  diving = false;
  overlay.classList.remove("is-expanding", "is-flashing");
  root.classList.remove("is-diving");
  if (fromCache) renderer?.replayReturn?.();
  const state = store.get(STATE_KEY);
  const planet = planets[state?.planet];
  if (planet && state.keyboard) planet.link.focus({ preventScroll: true });
}

addEventListener("pageshow", event => {
  if (event.persisted) {
    root.classList.remove("is-intro");
    settleReturn(true);
  }
});
addEventListener("pagehide", () => saveState());

reduced.addEventListener("change", updateMotion);
motionButton.addEventListener("click", () => {
  paused = !paused;
  updateMotion();
  saveState();
  try { sessionStorage.setItem("distill:paused", paused ? "1" : "0"); } catch { /* private mode */ }
});
updateMotion();
loadGlobe().then(() => { if (entry === "return") settleReturn(false); });
