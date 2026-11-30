import { mountHome } from "./home.js?v=8";

const root = document.documentElement;
const site = document.querySelector("#site");
const base = new URL("../", import.meta.url);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const sectors = {
  research: { tint: [.33, .77, .77], roll: -.43 },
  trajectory: { tint: [.36, .51, .89], roll: -.90 },
  "beyond-research": { tint: [.72, .37, .82], roll: .25 },
};
const cache = new Map();
const pending = new Map();
const entries = new Map();
let sequence = 0;
let sky, warmingSky, home, queued, inFlight;
let running = false;
let current = { view: site.firstElementChild, url: new URL(location.href), title: document.title,
  description: document.querySelector('meta[name="description"]')?.content,
  canonical: document.querySelector('link[rel="canonical"]')?.href };
const initialRoute = current.view.dataset.route;
const initialHome = initialRoute === "home";
cache.set(initialRoute, current);
root.dataset.route = initialRoute;

function route(url) {
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  const name = url.pathname.slice(base.pathname.length).replace(/(?:\/|^)(?:index\.html)?$/, "");
  return !name ? "home" : Object.hasOwn(sectors, name) ? name : null;
}

function homeStyle() {
  const href = new URL("assets/home.css?v=8", base).href;
  const existing = document.querySelector(`link[href="${href}"]`);
  if (existing?.sheet || initialHome) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = existing || document.createElement("link");
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", () => { link.remove(); reject(new Error("Could not load the home layout.")); }, { once: true });
    if (!existing) {
      link.rel = "stylesheet";
      link.href = href;
      document.head.append(link);
    }
  });
}

function prepare(name) {
  if (cache.has(name)) return Promise.resolve(cache.get(name));
  if (pending.has(name)) return pending.get(name);
  const url = new URL(name === "home" ? "./" : `${name}/`, base);
  const fetchView = async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${name}: HTTP ${response.status}`);
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    const view = doc.querySelector("#site > .site-view");
    if (view?.dataset.route !== name) throw new Error(`The document for ${name} has no atlas view.`);
    for (const link of view.querySelectorAll("a[href]:not([href^='#'])")) link.href = new URL(link.getAttribute("href"), url);
    for (const body of view.querySelectorAll("[data-body]")) {
      const art = new Image();
      art.src = new URL(`assets/celestial/${body.dataset.body}.webp`, base);
    }
    if (name === "home") await homeStyle();
    const result = { view, title: doc.title, description: doc.querySelector('meta[name="description"]')?.content,
      canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute("href") };
    cache.set(name, result);
    return result;
  };
  const task = fetchView().finally(() => pending.delete(name));
  pending.set(name, task);
  return task;
}

function warmSky() {
  if (warmingSky || running || reduced.matches || !home?.webgl) return;
  warmingSky = import("./orbit-flight.js?v=2").then(({ createFlightSky }) => {
    if (running) warmingSky = undefined;
    else sky = createFlightSky();
  })
    .catch(error => console.warn("Galaxy effects unavailable; using a crossfade.", error));
}

function warm(name) {
  if (!navigator.connection?.saveData) {
    prepare(name).then(next => {
      if (name === "home" && !home && !running && !reduced.matches) primeHome(next.view);
    }).catch(error => console.warn("Atlas prefetch failed.", error));
  }
  warmSky();
}

const idle = callback => {
  if ("requestIdleCallback" in window) requestIdleCallback(callback, { timeout: 1700 });
  else setTimeout(callback, 250);
};

function bindHome(view, url) {
  if (home) return;
  home = mountHome(view, url);
  home.ready.then(() => idle(warmSky));
}

function primeHome(view) {
  const main = view.querySelector("main");
  main.removeAttribute("id");
  view.classList.add("is-preparing");
  view.inert = true;
  site.append(view);
  bindHome(view, new URL("./", base));
  home.ready.then(() => requestAnimationFrame(() => {
    warmSky();
    if (view.classList.contains("is-preparing")) {
      view.remove();
      view.classList.remove("is-preparing");
      main.id = "main";
    }
  }));
}

function focusFragment(view, url) {
  if (!url.hash || url.hash === "#main") return false;
  const target = document.getElementById(url.hash.slice(1));
  if (!target || !view.contains(target)) return false;
  target.scrollIntoView({ block: "nearest", behavior: "instant" });
  if (target.tabIndex === -1) target.focus({ preventScroll: true });
  return true;
}

if (initialHome) {
  bindHome(current.view, current.url);
  home.show(true);
} else if (current.url.hash) {
  focusFragment(current.view, current.url);
}
idle(() => warm(initialHome ? "research" : "home"));

history.scrollRestoration = "manual";
let state = history.state?.atlas ? history.state : { atlas: true, id: ++sequence };
sequence = state.id;
current.returnFocus = !!state.returnFocus;
history.replaceState(state, "");

function linkIntent(event) {
  const link = event.target.closest?.("a[href]");
  if (!link || link.target || link.hasAttribute("download") || !current.view.contains(link)) return null;
  const url = new URL(link.href);
  const name = route(url);
  if (!name || name === current.view.dataset.route) return null;
  return { link, name, url };
}

for (const type of ["pointerover", "focusin", "touchstart"]) {
  site.addEventListener(type, event => {
    const intent = linkIntent(event);
    if (intent) warm(intent.name);
  }, { passive: true });
}

function toggleDetails(button, open) {
  const node = button.closest(".system-node");
  button.setAttribute("aria-expanded", String(open));
  node.classList.toggle("is-expanded", open);
  node.querySelector(".node-extra").hidden = !open;
  node.querySelector(".node-action").textContent = open ? "Close details −" : "Explore details +";
}

site.addEventListener("focusin", event => {
  const button = event.target.closest?.(".node-orbit button[aria-expanded]");
  if (button?.matches(":focus-visible")) toggleDetails(button, true);
});
site.addEventListener("keydown", event => {
  const button = event.target.closest?.(".node-orbit button[aria-expanded='true']");
  if (event.key === "Escape" && button) toggleDetails(button, false);
});
site.addEventListener("click", event => {
  const detail = event.target.closest?.(".node-orbit button[aria-expanded]");
  if (detail) toggleDetails(detail, detail.getAttribute("aria-expanded") === "false");
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.target.closest?.(".skip") && !running) {
    event.preventDefault();
    const main = current.view.querySelector("main");
    main.focus();
    main.scrollIntoView();
    return;
  }
  const intent = linkIntent(event);
  if (!intent) return;
  event.preventDefault();
  if (running) return;
  const keyboard = event.detail === 0;
  if (intent.name === "home" && state.fromHome) {
    history.go(-state.fromHome);
    return;
  }
  navigate({ ...intent, keyboard, push: true });
});

addEventListener("popstate", event => {
  const url = new URL(location.href);
  const name = route(url);
  if (!name) return location.reload();
  const next = { url, name, state: event.state };
  if (running) queued = next;
  else navigate(next);
});

function settle(next, previous, shouldFocus) {
  current = next;
  root.dataset.route = next.view.dataset.route;
  document.title = next.title;
  const description = document.querySelector('meta[name="description"]');
  if (description && next.description) description.content = next.description;
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical && next.canonical) canonical.href = next.canonical;
  if (next.view.dataset.route === "home") home.show(true);
  if (focusFragment(next.view, next.url)) return;
  const returnTo = previous.returnFocus && next.view.querySelector(`[data-system="${previous.view.dataset.route}"].galaxy-link`);
  if (returnTo) returnTo.focus({ preventScroll: true });
  else if (shouldFocus) next.view.querySelector("main").focus({ preventScroll: true });
}

async function navigate(intent) {
  const from = current;
  if (intent.name === from.view.dataset.route) {
    if (intent.state?.atlas) state = intent.state;
    from.url = intent.url;
    focusFragment(from.view, from.url);
    return;
  }
  running = true;
  try {
    const next = { ...await prepare(intent.name), url: intent.url };
    const oldY = scrollY;
    entries.set(state.id, oldY);
    if (intent.push) {
      const fromHome = from.view.dataset.route === "home" ? 1 : state.fromHome && state.fromHome + 1;
      state = { atlas: true, id: ++sequence, fromHome, returnFocus: !!intent.keyboard && fromHome === 1 };
      history.pushState(state, "", intent.url);
    } else {
      state = intent.state?.atlas ? intent.state : { atlas: true, id: ++sequence };
      sequence = Math.max(sequence, state.id);
      if (!intent.state?.atlas) history.replaceState(state, "");
    }
    next.returnFocus = !!state.returnFocus;

    if (from.view.dataset.route === "home") {
      home.leave();
      home.show(false);
    }
    await transition(from.view, next.view, next.url, oldY, entries.get(state.id) || 0);
    cache.set(intent.name, next);
    settle(next, from, true);
  } catch (error) {
    console.warn("Atlas navigation failed; loading the static document.", error);
    if (location.href === intent.url.href) location.reload();
    else location.assign(intent.url);
  } finally {
    running = false;
    if (queued) {
      const next = queued;
      queued = null;
      navigate(next);
    } else if (!warmingSky) idle(warmSky);
  }
}

const clamp = t => Math.max(0, Math.min(1, t));
const ease = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;
const box = element => {
  const r = element.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width, element };
};

function animateRoute(duration, draw) {
  return new Promise(resolve => {
    let frame;
    let start;
    const finish = () => {
      cancelAnimationFrame(frame);
      inFlight = undefined;
      draw(1);
      resolve();
    };
    const tick = time => {
      start ??= time;
      const t = (time - start) / duration;
      if (t >= 1) return finish();
      draw(t);
      frame = requestAnimationFrame(tick);
    };
    inFlight = finish;
    draw(0);
    frame = requestAnimationFrame(tick);
  });
}
addEventListener("resize", () => inFlight?.());
reduced.addEventListener("change", () => inFlight?.());
document.addEventListener("visibilitychange", () => { if (document.hidden) inFlight?.(); });

async function transition(from, to, url, oldY, targetY) {
  const forward = from.dataset.route === "home";
  const section = forward ? to : from;
  const homeView = forward ? from : to;
  const galaxy = homeView.querySelector(`.galaxy-link[data-system="${section.dataset.route}"] .galaxy`);
  const fromMain = from.querySelector("main");
  const wasHomeMounted = !!home;
  // Keep the old view in viewport coordinates while laying out the new view at its real scroll position.
  fromMain.removeAttribute("id");
  from.style.setProperty("--frozen-top", `${-oldY}px`);
  from.classList.add("is-frozen");
  from.inert = true;
  to.inert = true;
  if (to.classList.contains("is-preparing")) {
    to.classList.remove("is-preparing");
    to.querySelector("main").id = "main";
  }
  site.append(to);
  if (!wasHomeMounted && to.dataset.route === "home") {
    bindHome(to, url);
    home.show(false);
  } else if (to.dataset.route === "home") home.show(false);
  scrollTo({ top: targetY, behavior: "instant" });
  if (url.hash) {
    const node = document.getElementById(url.hash.slice(1));
    if (node && to.contains(node)) node.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  const origin = galaxy && box(galaxy);
  const canDive = !reduced.matches && sky?.available && home?.webgl && origin?.size;
  const mode = canDive ? "dive" : "fade";
  const duration = canDive ? 1220 : reduced.matches ? 140 : 235;
  const direction = forward ? "in" : to === homeView ? "out" : "across";
  const signal = { mode, direction, duration };
  root.classList.add("is-diving");
  root.dataset.transition = mode;

  try {
    if (canDive) {
      await dive(homeView, section, galaxy, origin, forward, signal);
    } else {
      to.style.zIndex = "2";
      dispatchEvent(new CustomEvent("atlasflightstart", { detail: signal }));
      await animateRoute(duration, t => { to.style.opacity = ease(0, 1, t); });
    }
  } finally {
    from.remove();
    fromMain.id = "main";
    from.classList.remove("is-frozen");
    from.style.removeProperty("--frozen-top");
    for (const view of [from, to]) {
      view.inert = false;
      view.style.removeProperty("z-index");
      view.style.removeProperty("opacity");
    }
    root.classList.remove("is-diving");
    delete root.dataset.transition;
    dispatchEvent(new CustomEvent("atlasflightend", { detail: signal }));
  }
}

async function dive(homeView, section, galaxy, origin, forward, signal) {
  // Move copies of the endpoint art, not substitutes; both originals stay hidden until handoff.
  const paths = [...galaxy.querySelectorAll(".celestial")].map(element => {
    const start = box(element);
    const end = box(section.querySelector(`.celestial[data-body="${element.dataset.body}"]`));
    const clone = element.cloneNode();
    const carry = document.createElement("div");
    carry.className = "transit-core";
    carry.style.width = `${end.size}px`;
    carry.append(clone);
    return { start, end, carry };
  });
  const hud = [...section.querySelectorAll("[data-hud], .node-orbit, .system-top, .system-foot")];
  const chrome = [...homeView.querySelectorAll(".site-header, .site-footer, #title, .globe-hint, .galaxy-link")];
  const camera = [...homeView.querySelectorAll(".sky, .artwork")];
  const pivots = camera.map(element => {
    const r = element.getBoundingClientRect();
    return `${origin.x - r.left}px ${origin.y - r.top}px`;
  });
  const selected = galaxy.closest("a");
  const layer = document.createElement("div");
  layer.className = "transit-cores";
  layer.setAttribute("aria-hidden", "true");
  for (const { start, end, carry } of paths) {
    start.element.classList.add("is-travelling");
    end.element.classList.add("is-travelling");
    layer.append(carry);
  }
  section.style.zIndex = "2";
  homeView.style.zIndex = "1";
  sky.size();
  document.body.append(sky.canvas, layer);
  const viewport = [innerWidth, innerHeight];
  const span = Math.hypot(...viewport);
  const { tint, roll } = sectors[section.dataset.route];
  const hint = selected.querySelector(".galaxy-label");

  const draw = elapsed => {
    const t = forward ? elapsed : 1 - elapsed;
    section.style.opacity = ease(.21, .60, t);
    const chart = ease(.105, .69, t);
    const center = [mix(origin.x, viewport[0] * .53, chart), mix(origin.y, viewport[1] * .47, chart)];
    const scale = mix(origin.size * 1.52, span * 2.29, ease(.035, .80, t));
    sky.draw(t, center, scale, roll, tint);
    hint.style.opacity = 1 - ease(0, .22, t);
    for (const element of chrome) {
      if (element === selected || element.classList.contains("globe-hint")) continue;
      element.style.opacity = 1 - ease(.02, .26, t);
    }
    const shift = ease(.075, .51, t);
    for (let i = 0; i < camera.length; i++) {
      camera[i].style.transformOrigin = pivots[i];
      camera[i].style.transform = `translate3d(${(center[0] - origin.x) * .84}px,${(center[1] - origin.y) * .84}px,0) scale(${1 + shift * 1.25})`;
    }
    selected.style.opacity = 1 - ease(.1, .34, t);
    for (let i = 0; i < hud.length; i++) {
      const delay = Math.min(i, 8) * .019;
      const show = ease(.57 + delay, .80 + delay, t);
      hud[i].style.opacity = show;
      if (hud[i].matches("[data-hud]")) hud[i].style.translate = `0 ${(1 - show) * 8}px`;
    }

    const turn = 1.73 * ease(0, .68, t);
    const sin = Math.sin(turn), cos = Math.cos(turn);
    const swell = 1 + 6.3 * ease(0, .56, t);
    paths.forEach(({ start, end, carry }, i) => {
      const q = ease(.23 + i * .025, 1, t);
      const x = start.x - origin.x, y = start.y - origin.y;
      const bulge = 1 + .19 * Math.sin(Math.PI * q);
      const size = mix(start.size * swell, end.size * bulge, q);
      const px = mix(center[0] + (x * cos - y * sin) * swell, end.x, q);
      const py = mix(center[1] + (x * sin + y * cos) * swell, end.y, q);
      carry.style.transform = `translate3d(${px - end.size / 2}px,${py - end.size / 2}px,0) scale(${size / end.size})`;
    });
  };
  try {
    draw(0);
    const animation = animateRoute(signal.duration, draw);
    dispatchEvent(new CustomEvent("atlasflightstart", { detail: signal }));
    await animation;
  } finally {
    sky.canvas.remove();
    layer.remove();
    hint.style.removeProperty("opacity");
    for (const element of chrome) element.style.removeProperty("opacity");
    for (const element of camera) {
      element.style.removeProperty("transform-origin");
      element.style.removeProperty("transform");
    }
    for (const node of hud) {
      node.style.removeProperty("opacity");
      node.style.removeProperty("translate");
    }
    for (const { start, end } of paths) {
      start.element.classList.remove("is-travelling");
      end.element.classList.remove("is-travelling");
    }
  }
}
