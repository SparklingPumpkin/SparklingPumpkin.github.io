// Home page: renderer choice, entrance, planets, custom cursor and the dive
// transition into a section page.
const root = document.documentElement;
const composition = document.querySelector(".composition");
const surface = document.querySelector(".field");
const sky = document.querySelector(".sky");
const motionButton = document.querySelector(".motion-toggle");
const motionLabel = motionButton.querySelector(".motion-label");
const hint = document.querySelector(".globe-hint");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(pointer: fine) and (hover: hover)");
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
  const { createRenderer } = await import("./globe-renderer.js?v=4");
  renderer = createRenderer(surface, { ambient: playing, onGesture: dismissHint });
  if (renderer && state) renderer.motion.restore(state.yaw, state.pitch);
  return renderer;
}

async function loadGlobe() {
  const requested = new URLSearchParams(location.search).get("renderer");
  try {
    if (requested !== "2d") {
      const { createGlRenderer } = await import("./globe-gl.js?v=4");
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

// Magnetic pull of up to 6 px towards a nearby pointer.
function magnet(x, y) {
  for (const planet of planets) {
    const { link, star } = planet;
    if (getComputedStyle(link).position !== "absolute" || reduced.matches) {
      link.style.removeProperty("--mx");
      link.style.removeProperty("--my");
      continue;
    }
    const rect = star.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 - (planet.mx || 0);
    const cy = rect.top + rect.height / 2 - (planet.my || 0);
    const dx = x - cx;
    const dy = y - cy;
    const distance = Math.hypot(dx, dy);
    const pull = distance < 96 ? Math.min(6, distance * .16) * (1 - distance / 96) * 2.2 : 0;
    planet.mx = distance ? Math.max(-6, Math.min(6, dx / distance * pull)) : 0;
    planet.my = distance ? Math.max(-6, Math.min(6, dy / distance * pull)) : 0;
    link.style.setProperty("--mx", `${planet.mx.toFixed(2)}px`);
    link.style.setProperty("--my", `${planet.my.toFixed(2)}px`);
  }
}
// Custom cursor for precise pointers: a dot and a lagging ring that wraps
// a hovered planet and tightens while the globe is grabbed.
function createCursor() {
  const cursor = document.createElement("div");
  cursor.className = "cursor";
  cursor.setAttribute("aria-hidden", "true");
  cursor.innerHTML = '<span class="cursor-ring"></span><span class="cursor-dot"></span>';
  document.body.append(cursor);
  const ring = cursor.firstElementChild;
  const dot = cursor.lastElementChild;
  const at = { x: -100, y: -100 };
  const ringAt = { x: -100, y: -100, size: 34 };
  let frame = 0;
  let last = 0;
  const draw = now => {
    frame = 0;
    const dt = last ? Math.min(50, now - last) : 16;
    last = now;
    const planet = planets.find(item => item.hovered && item.link.matches(":hover"));
    let goal = { x: at.x, y: at.y, size: 34 };
    if (planet) {
      const rect = planet.star.getBoundingClientRect();
      goal = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width * 1.08 + 18 };
    } else if (surface.classList.contains("is-grabbing")) goal.size = 16;
    else if (document.querySelector("a:hover, button:hover")) goal.size = 46;
    const ease = reduced.matches ? 1 : 1 - Math.exp(-dt / (planet ? 55 : 85));
    ringAt.x += (goal.x - ringAt.x) * ease;
    ringAt.y += (goal.y - ringAt.y) * ease;
    ringAt.size += (goal.size - ringAt.size) * (reduced.matches ? 1 : 1 - Math.exp(-dt / 70));
    dot.style.transform = `translate(${at.x}px, ${at.y}px)`;
    ring.style.transform = `translate(${ringAt.x}px, ${ringAt.y}px)`;
    ring.style.setProperty("--size", `${ringAt.size.toFixed(1)}px`);
    cursor.classList.toggle("is-planet", !!planet);
    cursor.classList.toggle("is-grabbing", surface.classList.contains("is-grabbing"));
    const moving = Math.abs(goal.x - ringAt.x) + Math.abs(goal.y - ringAt.y) + Math.abs(goal.size - ringAt.size) > .3;
    if (moving) frame = requestAnimationFrame(draw);
    else last = 0;
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(draw); };
  addEventListener("pointermove", event => {
    if (event.pointerType === "touch") return cursor.classList.remove("is-visible");
    at.x = event.clientX;
    at.y = event.clientY;
    if (!cursor.classList.contains("is-visible")) { ringAt.x = at.x; ringAt.y = at.y; }
    cursor.classList.add("is-visible");
    magnet(at.x, at.y);
    wake();
  }, { passive: true });
  addEventListener("pointerdown", wake, { passive: true });
  addEventListener("pointerup", wake, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => cursor.classList.remove("is-visible"));
  root.classList.add("has-cursor");
}
if (finePointer.matches) createCursor();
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
