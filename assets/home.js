// The home view stays alive off-document so returning preserves the globe.
const root = document.documentElement;
export function mountHome(view, url) {
  const composition = view.querySelector(".composition");
  const sections = composition.querySelector(".sections");
  const surface = view.querySelector(".field");
  const sky = view.querySelector(".sky");
  const motionButton = view.querySelector(".motion-toggle");
  const motionLabel = motionButton.querySelector(".motion-label");
  const hint = view.querySelector(".globe-hint");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(pointer: fine) and (hover: hover)");
  const orbitGrid = matchMedia("(max-width: 24em)");
  const STATE_KEY = "distill:globe";

  const store = {
    get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
  };

  const entry = root.dataset.entry || "none";
  const saved = store.get(STATE_KEY);
  let paused = entry === "return" && !!saved?.paused;
  try { paused ||= sessionStorage.getItem("distill:paused") === "1"; } catch { /* private mode */ }
  let renderer;
  let active = false;

  const galaxies = [...sections.querySelectorAll(".galaxy-link")].map(link => ({
    link,
    art: link.querySelector(".galaxy"),
    text: link.querySelector(".label-text"),
  }));

  function playing() {
    return active && !reduced.matches && !paused;
  }

  function updateMotion() {
    composition.dataset.motion = playing() ? "playing" : "paused";
    if (active) root.dataset.motion = composition.dataset.motion;
    motionLabel.textContent = reduced.matches ? "Rotation off" : paused ? "Resume rotation" : "Pause rotation";
    motionButton.disabled = reduced.matches;
    motionButton.dataset.playing = playing();
    renderer?.syncMotion();
  }

  function dismissHint() {
    hint.classList.add("is-dismissed");
  }
  // Entrance -----------------------------------------------------------------
  const title = view.querySelector("#title");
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
    const { createRenderer } = await import("./globe-renderer.js?v=6");
    renderer = createRenderer(surface, { ambient: playing, onGesture: dismissHint });
    if (renderer && state) renderer.motion.restore(state.yaw, state.pitch);
    return renderer;
  }

  async function loadGlobe() {
    const requested = url.searchParams.get("renderer");
    try {
      if (requested !== "2d") {
        const { createGlRenderer } = await import("./globe-gl.js?v=6");
        renderer = createGlRenderer(sky, surface, {
          ambient: playing, onGesture: dismissHint, intro: entry, title,
          visible: () => !view.classList.contains("is-frozen") && !root.classList.contains("is-diving"),
          fixedTier: url.searchParams.has("tier"),
          tier: url.searchParams.get("tier"),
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
    view.querySelector(".fallback-orbit").hidden = true;
    motionButton.hidden = false;
    updateMotion();
  }
  // Galaxy labels ------------------------------------------------------------
  const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+/<>";
  function scramble(galaxy) {
    if (reduced.matches) return;
    const target = galaxy.text.textContent;
    let overlay = galaxy.link.querySelector(".label-scramble");
    if (!overlay) {
      overlay = document.createElement("span");
      overlay.className = "label-scramble";
      overlay.setAttribute("aria-hidden", "true");
      galaxy.text.after(overlay);
    }
    cancelAnimationFrame(galaxy.scrambleFrame);
    const start = performance.now();
    galaxy.link.classList.add("is-scrambling");
    const tick = now => {
      const progress = (now - start) / 220;
      if (progress >= 1) {
        galaxy.link.classList.remove("is-scrambling");
        overlay.textContent = "";
        return;
      }
      overlay.textContent = [...target].map((letter, index) =>
        letter === " " || index < progress * target.length ? letter : GLYPHS[Math.random() * GLYPHS.length | 0]).join("");
      galaxy.scrambleFrame = requestAnimationFrame(tick);
    };
    galaxy.scrambleFrame = requestAnimationFrame(tick);
  }

  function setHover(galaxy, on) {
    if (galaxy.hovered === on) return;
    galaxy.hovered = on;
    galaxy.link.classList.toggle("is-hovered", on);
    if (on) scramble(galaxy);
  }

  for (const galaxy of galaxies) {
    const { link } = galaxy;
    link.addEventListener("pointerenter", event => { if (event.pointerType !== "touch") setHover(galaxy, true); });
    link.addEventListener("pointerleave", () => { if (!link.matches(":focus-visible")) setHover(galaxy, false); });
    link.addEventListener("focus", () => setHover(galaxy, true));
    link.addEventListener("blur", () => setHover(galaxy, false));
  }

  function setMagnet(galaxy, x, y) {
    if ((galaxy.mx || 0) === x && (galaxy.my || 0) === y) return;
    galaxy.mx = x;
    galaxy.my = y;
    galaxy.link.style.setProperty("--mx", `${x}px`);
    galaxy.link.style.setProperty("--my", `${y}px`);
  }

  function magnet(x, y) {
    if (reduced.matches || orbitGrid.matches) {
      galaxies.forEach(galaxy => setMagnet(galaxy, 0, 0));
      return;
    }
    const { left, top } = sections.getBoundingClientRect();
    // Layout offsets are the untransformed orbit centres. Read them all before
    // writing any of the magnetic transforms.
    const pulls = galaxies.map(({ link }) => {
      const dx = x - left - link.offsetLeft;
      const dy = y - top - link.offsetTop;
      const distance = Math.hypot(dx, dy);
      const pull = distance > 0 && distance < 96 ? Math.min(6, Math.min(6, distance * .16) * (1 - distance / 96) * 2.2) / distance : 0;
      return [dx * pull, dy * pull];
    });
    pulls.forEach(([mx, my], index) => setMagnet(galaxies[index], Math.round(mx * 100) / 100, Math.round(my * 100) / 100));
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
      const galaxy = !grabbing && galaxies.find(item => item.link === link);
      let gx = x, gy = y, size = grabbing ? 16 : link ? 46 : 34;
      if (galaxy) {
        const rect = galaxy.art.getBoundingClientRect();
        gx = rect.left + rect.width / 2;
        gy = rect.top + rect.height / 2;
        size = rect.width * 1.08 + 18;
      }
      const dt = last ? Math.min(50, now - last) : 16;
      const snap = !visible || reduced.matches;
      const follow = snap ? 1 : 1 - Math.exp(-dt / (galaxy ? 32 : 20));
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
      cursor.classList.toggle("is-galaxy", !!galaxy);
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
    const hide = (reset = true) => {
      active = visible = false;
      cancelAnimationFrame(frame);
      frame = last = 0;
      root.classList.remove("has-cursor");
      cursor.classList.remove("is-visible");
      if (reset) galaxies.forEach(galaxy => setMagnet(galaxy, 0, 0));
    };
    const move = event => {
      if (!event.isPrimary || view.inert || !view.isConnected) return;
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
    for (const type of ["pointercancel", "blur"]) addEventListener(type, () => hide());
    document.documentElement.addEventListener("pointerleave", () => hide());
    addEventListener("scroll", reposition, { passive: true });
    addEventListener("resize", reposition);
    document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); });
    finePointer.addEventListener("change", () => { if (!finePointer.matches) hide(); });
    reduced.addEventListener("change", reposition);
    return hide;
  }
  const hideCursor = createCursor();
  function saveState() {
    const state = renderer?.motion.state;
    if (state) store.set(STATE_KEY, { yaw: state.yaw, pitch: state.pitch, paused });
  }

  addEventListener("pagehide", () => saveState());
  reduced.addEventListener("change", updateMotion);
  motionButton.addEventListener("click", () => {
    paused = !paused;
    updateMotion();
    saveState();
    try { sessionStorage.setItem("distill:paused", paused ? "1" : "0"); } catch { /* private mode */ }
  });
  updateMotion();
  return {
    ready: loadGlobe(),
    get webgl() { return renderer?.kind === "webgl"; },
    show(playing) {
      active = playing;
      if (!playing) hideCursor(false);
      if (playing) renderer?.resize();
      updateMotion();
    },
    leave() {
      skipIntro();
      dismissHint();
      saveState();
    },
  };
}
