import { name, sectors, destination } from "./atlas-content.mjs?v=4";

const root = document.documentElement;
const canvas = document.querySelector(".universe-canvas");
const main = document.querySelector("#main");
const heading = document.querySelector("#view-title");
const instructions = document.querySelector("#view-instructions");
const map = document.querySelector(".compass");
const mapToggle = document.querySelector(".star-map-toggle");
const mapPosition = document.querySelector("#compass-position");
const earthControl = document.querySelector(".earth-control");
const earthLink = document.querySelector('[data-marker="earth"]');
const status = document.querySelector("#navigation-status");
const motion = document.querySelector(".motion-toggle");
const introSkip = document.querySelector(".intro-skip");
const sectorMarkers = document.querySelector("#sector-markers");
const header = document.querySelector(".site-header");
const footer = document.querySelector(".site-footer");
const homeTitle = document.querySelector("#home-title");
const homeGlobe = document.querySelector(".home-globe");
const homeHint = document.querySelector(".globe-hint");
const galaxySlots = [...sectorMarkers.querySelectorAll(".galaxy-slot")];
const galaxySizes = galaxySlots.map(slot => slot.querySelector(".galaxy-size"));
const sectorElements = [...document.querySelectorAll(".atlas-sector")];
const markers = new Map([...main.querySelectorAll(".body-marker, .landmark")].map(link => [link.dataset.marker, link]));
const notes = new Map([...main.querySelectorAll(".body-detail")].map(article => {
  const title = article.querySelector("h3");
  const longestWord = Math.max(...title.textContent.split(/\s+/).map(word => word.length));
  return [article.id, { title, longestWord, copy: article.querySelector(".body-notes"),
    cards: article.querySelector(".trajectory-cards") }];
}));

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(pointer: coarse)");
const finePointer = matchMedia("(pointer: fine) and (hover: hover)");
const compactLayout = matchMedia("(max-width: 700px)");
const smallMap = matchMedia("(max-width: 719px), (max-aspect-ratio: 94 / 100)");
const oldHashes = {
  research: "/research/", work: "/research/", experience: "/trajectory/#51world",
  education: "/trajectory/#zjut", background: "/trajectory/#zjut", "beyond-research": "/beyond-research/",
};
const current = (link, active) => active ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current");
let renderer, pointer, cursor;
let route = readRoute();
let activeMarkers = [];
let paused = false;
let previousHot;
let stageBottom = 0;
const dragThreshold = 5;
const velocityWindow = 80;

function box(element) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2, r: width / 2, height };
}

function measureHome() {
  const headerBottom = header.getBoundingClientRect().bottom;
  stageBottom = Math.min(innerHeight - 40, footer.getBoundingClientRect().top);
  if (route.sector) main.style.setProperty("--home-top", `calc(${headerBottom}px + ${compactLayout.matches ? ".5" : "1.125"}rem)`);
  const title = box(homeTitle);
  return {
    earth: box(homeGlobe), galaxies: galaxySizes.map(box), headerBottom, footerTop: stageBottom,
    title: [title.x, title.y, title.r * 1.4, Math.max(title.height * 1.5, 26)],
  };
}

function showMap(open) {
  map.classList.toggle("is-open", open);
  mapToggle.setAttribute("aria-expanded", String(open));
}

function readRoute(url = new URL(location.href)) {
  const hash = url.hash.slice(1);
  const pathname = url.pathname.endsWith("/index.html") ? url.pathname.slice(0, -10) : url.pathname;
  const sector = sectors.find(item => `/${item.id}/` === pathname || `/${item.id}` === pathname);
  const focus = url.searchParams.get("focus") || hash;
  const body = sector?.bodies.find(item => item.id === focus);
  return { sector, body };
}

function normalizeLegacy() {
  const hash = location.hash.slice(1);
  if ((location.pathname === "/" || location.pathname === "/index.html") && Object.hasOwn(oldHashes, hash)) {
    const url = new URL(oldHashes[hash], location.href);
    url.search = location.search;
    history.replaceState(history.state, "", url);
    route = readRoute(url);
  }
}

const urlFor = next => destination(next.sector, next.body);
const parentOf = next => next.body ? { sector: next.sector } : {};

function reflectMap() {
  mapToggle.hidden = Boolean(route.sector) && !smallMap.matches;
  showMap(false);
}

function reflectRoute(focusHeading) {
  const { sector, body } = route;
  const page = sector?.id ?? "home";
  root.dataset.route = page;
  root.dataset.level = body ? "body" : sector ? "galaxy" : "universe";
  root.dataset.focus = body?.id ?? "";
  main.style.setProperty("--sector-color", { research: "#79f6dc", trajectory: "#a9b9ff", "beyond-research": "#f1b6df" }[page] ?? "var(--cyan)");
  document.title = `${body?.name ?? sector?.name ?? "Distill the World"} — ${name}`;
  if (sector) heading.textContent = sector.name;
  earthControl.hidden = Boolean(sector);
  earthLink.hidden = !sector;
  sectorMarkers.inert = Boolean(sector);
  reflectMap();
  mapPosition.textContent = body ? `${sector.number}.0${sector.bodies.indexOf(body) + 1}` : sector?.number ?? "00";

  const mobile = touch.matches || smallMap.matches;
  instructions.textContent = body ? (mobile ? "Swipe sky to change body" : "← / → Change body   ·   Esc to return") :
    sector ? (mobile ? "Swipe sky to change galaxy" : `${sector.coordinates} · Esc to return`) : "";
  for (const link of map.querySelectorAll("[data-compass]")) current(link, link.dataset.compass === page);

  for (const section of sectorElements) {
    section.hidden = section.id !== sector?.id;
    for (const row of section.querySelectorAll("[data-object]")) {
      const active = row.dataset.object === body?.id;
      const marker = row.querySelector(".body-marker");
      marker.hidden = active;
      marker.classList.toggle("is-neighbor", Boolean(body));
      row.querySelector(".body-detail").hidden = !active;
    }
  }
  activeMarkers = sector ? ["earth", ...sector.bodies.filter(item => item !== body).map(item => item.id)] : [];
  status.textContent = body ? `${body.name}, body in ${sector.name}` : sector ? `${sector.name}, galaxy` : "Universe overview";
  if (focusHeading) (body ? document.getElementById(body.id) : sector ? heading : homeTitle).focus({ preventScroll: true });
}

function move(next, { replace = false, focusHeading = true } = {}) {
  if (urlFor(next) === urlFor(route)) return;
  const state = { atlasPrevious: replace ? history.state?.atlasPrevious : urlFor(route) };
  history[replace ? "replaceState" : "pushState"](state, "", urlFor(next));
  activate(next, focusHeading);
}

function activate(next, focusHeading) {
  if (urlFor(next) === urlFor(route)) return;
  if (pointer) {
    const { id, target } = pointer;
    pointer = undefined;
    if (target) renderer.release(target, 0, 0, 0);
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove("is-grabbing");
  }
  renderer.skipIntro();
  route = next;
  reflectRoute(focusHeading);
  renderer.relayout();
  renderer.setRoute(next);
}

function stepOut() {
  if (!route.sector) return;
  const parent = parentOf(route);
  if (history.state?.atlasPrevious === urlFor(parent)) history.back();
  else move(parent, { replace: true });
}

function startFlight(duration) {
  root.dataset.flight = "true";
  delete root.dataset.flightLanding;
  dispatchEvent(new CustomEvent("atlasflightstart", { detail: { duration, level: root.dataset.level } }));
}

function endFlight() {
  if (!root.hasAttribute("data-flight")) return;
  delete root.dataset.flight;
  delete root.dataset.flightLanding;
  dispatchEvent(new CustomEvent("atlasflightend", { detail: { level: root.dataset.level } }));
}

function endIntro() {
  delete root.dataset.intro;
  introSkip.hidden = true;
  sectorMarkers.inert = Boolean(route.sector);
  if (document.activeElement === introSkip) homeTitle.focus({ preventScroll: true });
}

function syncMotion() {
  const label = reduce.matches ? "Rotation disabled by reduced motion" : paused ? "Resume rotation" : "Pause rotation";
  motion.dataset.playing = String(!paused && !reduce.matches);
  motion.setAttribute("aria-pressed", String(paused || reduce.matches));
  motion.setAttribute("aria-label", label);
  motion.title = label;
  motion.disabled = reduce.matches;
  root.toggleAttribute("data-motion-paused", paused || reduce.matches);
  renderer.setMotion(paused, reduce.matches);
}

const hudPoint = {}, ringPoint = {};
const transformAt = (element, x, y) => {
  const transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  if (element.style.transform !== transform) element.style.transform = transform;
};
const sizeAt = (element, property, size) => {
  const value = `${size.toFixed(2)}px`;
  if (element.style.getPropertyValue(property) !== value) element.style.setProperty(property, value);
};

function drawHUD(project, width, _height, flying, landing, hot, hasFirstFrame) {
  if (!hasFirstFrame) {
    root.dataset.renderer = "webgl2";
    root.classList.remove("scene-loading");
  }
  root.toggleAttribute("data-flight-landing", flying && landing);
  if (!flying || landing) {
    for (const id of activeMarkers) {
      const element = markers.get(id);
      const point = project(id, hudPoint);
      element.classList.toggle("offscreen", !point.visible);
      if (point.visible) transformAt(element, point.x, point.y + point.r + (id === "earth" ? 6 : 12));
    }
    if (route.body) {
      const { title, longestWord, copy, cards } = notes.get(route.body.id);
      const point = project(route.body.id, hudPoint);
      const below = point.y + point.r + (width < 720 ? 19 : 25);
      const titleWidth = point.r * 1.80;
      transformAt(title, point.x, point.y);
      sizeAt(title, "--hero-width", titleWidth);
      // Allow for glyph advance and tracking without breaking a word across lines.
      sizeAt(title, "--hero-size", Math.min(point.r * (title.hasAttribute("data-long") ? .155 : .245),
        titleWidth / (longestWord * .80)));
      transformAt(copy, point.x, below);
      const space = `${Math.max(58, stageBottom - below - 7).toFixed(2)}px`;
      if (copy.style.maxHeight !== space) copy.style.maxHeight = space;
      if (cards) {
        transformAt(cards, point.x, point.y);
        sizeAt(cards, "--orbit-radius", point.r);
        sizeAt(cards, "--panel-room", stageBottom - point.y - 7);
      }
    }
  }
  if (hot !== previousHot) {
    markers.get(previousHot)?.classList.remove("is-hovered");
    markers.get(hot)?.classList.add("is-hovered");
    const sector = !route.sector && sectors.find(item => item.id === hot || item.bodies.some(body => body.id === hot));
    for (const slot of galaxySlots) slot.classList.toggle("is-hovered", slot.dataset.system === sector?.id);
    previousHot = hot;
  }
  canvas.classList.toggle("is-over-object", Boolean(hot));
  const id = !route.sector && hot !== "earth" ? sectors.find(item => item.id === hot || item.bodies.some(body => body.id === hot))?.id : hot;
  const clickable = id && id !== route.body?.id && id !== route.sector?.id && (id !== "earth" || route.sector);
  cursor?.setObject(clickable ? project(id, ringPoint) : undefined, Boolean(hot && hot !== "earth" && hot !== route.sector?.id));
}

function selectTarget(target) {
  if (!target || root.hasAttribute("data-flight")) return;
  if (target.kind === "earth") {
    if (route.sector) move({});
    return;
  }
  const { sector } = target;
  const body = target.kind === "body" && route.sector === sector ? sector.bodies.find(item => item.id === target.id) : undefined;
  if (target.kind !== "galaxy" || route.sector !== sector) move({ sector, body });
}

function stepBody(direction) {
  const { sector, body } = route;
  const index = (sector.bodies.indexOf(body) + direction + sector.bodies.length) % sector.bodies.length;
  move({ sector, body: sector.bodies[index] });
}

function swipe(delta) {
  if (route.body) { stepBody(delta < 0 ? 1 : -1); return; }
  const index = sectors.indexOf(route.sector);
  const next = index < 0 ? (delta < 0 ? 0 : sectors.length - 1) :
    (index + (delta < 0 ? 1 : -1) + sectors.length) % sectors.length;
  move({ sector: sectors[next] });
}

function onClick(event) {
  if (!renderer) return;
  const link = event.target.closest("a[href]");
  if (!link || link.target || link.hasAttribute("download") || event.defaultPrevented || event.button > 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.classList.contains("skip")) {
    event.preventDefault();
    main.focus();
    return;
  }
  const url = new URL(link.href);
  if (url.origin !== location.origin ||
      (url.pathname !== "/" && !sectors.some(item => url.pathname === destination(item))) ||
      (url.hash && !readRoute(url).body)) return;
  event.preventDefault();
  move(readRoute(url));
}

function onKeydown(event) {
  if (!renderer || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === "Escape") {
    if (root.hasAttribute("data-intro")) renderer.skipIntro();
    else if (map.classList.contains("is-open")) {
      showMap(false);
      mapToggle.focus();
    } else if (route.sector) stepOut();
    else return;
    event.preventDefault();
  } else if (route.body && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    stepBody(event.key === "ArrowRight" ? 1 : -1);
  } else if (event.target === earthControl || (route.body && event.target === document.getElementById(route.body.id))) {
    const delta = { ArrowLeft: [-17, 0], ArrowRight: [17, 0], ArrowUp: [0, -17], ArrowDown: [0, 17] }[event.key];
    if (!delta) return;
    event.preventDefault();
    renderer.drag({ id: route.body?.id ?? "earth" }, ...delta);
    if (!route.body) homeHint.classList.add("is-dismissed");
  }
}

const sampleOf = event => ({ x: event.clientX, y: event.clientY, time: event.timeStamp, angle: 0 });

function addControls() {
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeydown);
  addEventListener("popstate", () => { if (renderer) activate(readRoute(), true); });
  document.fonts.ready.then(() => renderer?.relayout());
  motion.addEventListener("click", () => { if (renderer) { paused = !paused; syncMotion(); } });
  introSkip.addEventListener("click", () => renderer?.skipIntro());
  mapToggle.addEventListener("click", () => showMap(!map.classList.contains("is-open")));
  smallMap.addEventListener("change", () => { if (renderer) reflectMap(); });
  reduce.addEventListener("change", () => { if (renderer) syncMotion(); });

  canvas.addEventListener("pointerdown", event => {
    if (!renderer || pointer || !event.isPrimary || event.button !== 0 || root.hasAttribute("data-flight")) return;
    const start = sampleOf(event);
    const target = renderer.pick(start.x, start.y);
    pointer = { id: event.pointerId, type: event.pointerType, start, samples: [start], target, dragging: false };
    if (target) renderer.hold(target);
    canvas.setPointerCapture(event.pointerId);
  });
  function record(sample) {
    const { start, target, samples } = pointer;
    const previous = samples.at(-1);
    if (sample.time < previous.time) return;
    sample.angle = previous.angle;
    if (!pointer.dragging && Math.hypot(sample.x - start.x, sample.y - start.y) >= dragThreshold) {
      pointer.dragging = true;
      if (target) {
        canvas.classList.add("is-grabbing");
        sample.angle += renderer.drag(target, sample.x - start.x, sample.y - start.y, start);
      } else if (pointer.type === "touch" && !route.sector &&
          Math.abs(sample.y - start.y) > Math.abs(sample.x - start.x) * 1.15) {
        pointer.scrolling = true;
        scrollBy(0, start.y - sample.y);
      }
      if (target?.kind === "earth" && !route.sector) homeHint.classList.add("is-dismissed");
    } else if (pointer.dragging && target) sample.angle += renderer.drag(target, sample.x - previous.x, sample.y - previous.y, previous);
    else if (pointer.scrolling) scrollBy(0, previous.y - sample.y);
    samples.push(sample);
    while (samples.length > 2 && sample.time - samples[1].time >= velocityWindow) samples.shift();
  }
  canvas.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId || !renderer) return;
    for (const coalesced of event.getCoalescedEvents?.() ?? []) record(sampleOf(coalesced));
    record(sampleOf(event));
  });
  function finishPointer(event) {
    if (pointer?.id !== event.pointerId) return;
    const clicked = event.type === "pointerup";
    if (clicked && renderer) record(sampleOf(event));
    const { start, samples, target, type, dragging, scrolling } = pointer;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    pointer = undefined;
    canvas.classList.remove("is-grabbing");
    if (!renderer) return;
    if (target) {
      const latest = samples.at(-1);
      const oldest = samples[0], next = samples[1] ?? oldest;
      const cutoff = latest.time - velocityWindow;
      const blend = cutoff > oldest.time ? (cutoff - oldest.time) / Math.max(1, next.time - oldest.time) : 0;
      const oldestX = oldest.x + (next.x - oldest.x) * blend;
      const oldestY = oldest.y + (next.y - oldest.y) * blend;
      const oldestAngle = oldest.angle + (next.angle - oldest.angle) * blend;
      renderer.release(target, latest.x - oldestX, latest.y - oldestY,
        clicked && dragging ? (latest.time - Math.max(cutoff, oldest.time)) / 1000 : 0, latest.angle - oldestAngle);
    }
    if (!clicked || scrolling) return;
    if (!target && type === "touch" && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) swipe(dx);
    else if (!dragging && Math.hypot(dx, dy) < dragThreshold) selectTarget(target);
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(type, finishPointer);
}

function addCursor() {
  const element = document.createElement("div");
  element.className = "cursor";
  element.setAttribute("aria-hidden", "true");
  element.innerHTML = '<span class="cursor-ring"></span><span class="cursor-dot"></span>';
  document.body.append(element);
  const [ring, dot] = element.children;
  let x = 0, y = 0, ringX = 0, ringY = 0, size = 34, last = 0, frame = 0, target, visible = false;
  let object, interactive;

  function draw(now) {
    frame = 0;
    const grabbing = canvas.classList.contains("is-grabbing");
    const selected = !grabbing && object;
    const gx = selected ? selected.x : x, gy = selected ? selected.y : y;
    const desiredSize = grabbing ? 18 : selected ? selected.r * 2.12 + 15 :
      interactive || target?.closest?.("a, button") ? 50 : 34;
    const dt = last ? Math.min(50, now - last) : 16;
    const snap = !visible || reduce.matches;
    const follow = snap ? 1 : 1 - Math.exp(-dt / (selected ? 29 : 19));
    ringX += (gx - ringX) * follow;
    ringY += (gy - ringY) * follow;
    size += (desiredSize - size) * (snap ? 1 : 1 - Math.exp(-dt / 28));
    const settling = Math.hypot(gx - ringX, gy - ringY, desiredSize - size) > .25;
    if (!settling) { ringX = gx; ringY = gy; size = desiredSize; }
    ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) scale(${size / 34})`;
    element.classList.toggle("is-galaxy", Boolean(selected || interactive));
    element.classList.toggle("is-grabbing", grabbing);
    root.classList.add("has-cursor");
    element.classList.add("is-visible");
    visible = true;
    last = settling ? now : 0;
    if (settling) frame = requestAnimationFrame(draw);
  }

  function hide() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    visible = false;
    target = undefined;
    root.classList.remove("has-cursor");
    element.classList.remove("is-visible");
    renderer?.hover();
  }

  function move(event) {
    if (!event.isPrimary) return;
    if (event.pointerType === "touch" || !finePointer.matches || document.hidden) { hide(); return; }
    target = event.target;
    x = event.clientX;
    y = event.clientY;
    dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    const label = target.closest?.("[data-marker]")?.dataset.marker;
    renderer?.hover(target === canvas || label ? { x, y, label, dragging: Boolean(pointer?.dragging) } : undefined);
    if (!frame) frame = requestAnimationFrame(draw);
  }

  for (const type of ["pointermove", "pointerover", "pointerdown", "pointerup"]) addEventListener(type, move, { passive: true });
  for (const type of ["pointercancel", "blur"]) addEventListener(type, hide);
  document.documentElement.addEventListener("pointerleave", hide);
  finePointer.addEventListener("change", () => { if (!finePointer.matches) hide(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); });
  return { setObject(next, clickable) {
    object = next;
    interactive = clickable;
    if (target && visible && !frame) frame = requestAnimationFrame(draw);
  } };
}

function showFallback(error) {
  if (error) console.warn("The 3D atlas is unavailable; showing the portfolio as text.", error);
  renderer?.dispose();
  renderer = undefined;
  endIntro();
  endFlight();
  root.dataset.renderer = "static";
  root.classList.remove("immersive", "scene-loading");
  root.dataset.entry = route.sector?.id ?? "home";
  for (const item of [canvas, map, mapToggle, earthLink, motion, instructions, earthControl]) item.hidden = true;
  sectorMarkers.inert = false;
  for (const section of sectorElements) {
    section.hidden = false;
    for (const item of section.querySelectorAll("[hidden]")) item.hidden = false;
  }
  if (route.sector) heading.textContent = route.sector.name;
  if (route.body) {
    const article = document.getElementById(route.body.id);
    article.dataset.selected = "true";
    article.scrollIntoView({ block: "center" });
  }
}

async function boot() {
  normalizeLegacy();
  cursor = addCursor();
  const context = canvas.getContext("webgl2", {
    alpha: false, antialias: false, depth: true, stencil: false, powerPreference: "high-performance",
  });
  if (!context) { showFallback(); return; }
  try {
    const { createUniverse } = await import("./atlas-scene.js?v=6");
    renderer = createUniverse(canvas, context, {
      compact: innerWidth <= 700 || touch.matches, measureHome,
      onFrame: drawHUD, onFlightStart: startFlight, onFlightEnd: endFlight, onIntroEnd: endIntro,
    });
    canvas.addEventListener("webglcontextlost", () => showFallback(), { once: true });
    route = readRoute();
    for (const item of [canvas, map, motion, instructions]) item.hidden = false;
    root.classList.add("immersive");
    reflectRoute(false);
    renderer.relayout();
    syncMotion();
    renderer.setRoute(route, false);
    if (!route.sector && !reduce.matches) {
      root.dataset.intro = "true";
      introSkip.hidden = false;
      sectorMarkers.inert = true;
      renderer.startIntro();
    }
    addControls();
  } catch (error) {
    showFallback(error);
  }
}

boot();
