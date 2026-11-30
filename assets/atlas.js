import { name, sectors, destination } from "./atlas-content.mjs";

const root = document.documentElement;
const canvas = document.querySelector(".universe-canvas");
const main = document.querySelector("#main");
const heading = document.querySelector("#view-title");
const kicker = document.querySelector("#view-kicker");
const description = document.querySelector("#view-description");
const instructions = document.querySelector("#view-instructions");
const map = document.querySelector(".compass");
const mapPosition = document.querySelector("#compass-position");
const earthControl = document.querySelector(".earth-control");
const zoomOut = document.querySelector("#zoom-out");
const status = document.querySelector("#navigation-status");
const motion = document.querySelector(".motion-toggle");
const leaders = document.querySelector("#leaders");
const sectorMarkers = document.querySelector("#sector-markers");
const landmarkMarkers = document.querySelector("#landmark-markers");
const viewfinder = document.querySelector(".viewfinder");
const sectorElements = [...document.querySelectorAll(".atlas-sector")];
const markers = new Map([...main.querySelectorAll("[data-marker], [data-landmark]")].map(link => {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const landmark = !!link.dataset.landmark;
  path.setAttribute("class", landmark ? "landmark-line" : "marker-line");
  leaders.append(path);
  return [landmark ? `landmark:${link.dataset.landmark}` : link.dataset.marker,
    { link, path, position: {}, x: 0, y: 0, width: 0, height: 0 }];
}));

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(pointer: coarse)");
const oldHashes = {
  research: "/research/", work: "/research/", experience: "/trajectory/#51world",
  education: "/trajectory/#zjut", background: "/trajectory/#zjut", "beyond-research": "/beyond-research/",
};
const clamp = (x, min, max) => Math.min(Math.max(x, min), Math.max(min, max));
const current = (link, active) => active ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current");
let renderer;
let route = readRoute();
let activeMarkers = [];
let measureMarkers = true;
let paused = false;
let pointer;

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

function reflectRoute(focusHeading) {
  const { sector, body } = route;
  const page = sector?.id ?? "home";
  root.dataset.route = page;
  root.dataset.level = body ? "body" : sector ? "galaxy" : "universe";
  root.dataset.focus = body?.id ?? "";
  main.style.setProperty("--sector-color", { research: "#79f6dc", trajectory: "#a9b9ff", "beyond-research": "#f1b6df" }[page] ?? "var(--cyan)");
  document.title = `${body?.name ?? sector?.name ?? "Distill the World"} — ${name}`;
  if (sector) heading.textContent = sector.name;
  else heading.innerHTML = "Distill the <em>World</em>";
  kicker.textContent = sector ? `Sector ${sector.number} / ${sector.field}` : "Celestial atlas / Portfolio";
  description.textContent = sector ? `3 bodies · ${sector.summary}` : "A spatial index of work, study & other curiosities.";
  zoomOut.hidden = !sector;
  zoomOut.href = urlFor(parentOf(route));
  zoomOut.querySelector("span").textContent = body ? "Back to sector" : "Universe";
  earthControl.hidden = Boolean(sector);
  sectorMarkers.hidden = Boolean(sector);
  landmarkMarkers.hidden = !sector || Boolean(body);
  mapPosition.textContent = sector ? sector.number : "00";

  const mobile = touch.matches || innerWidth < 680;
  instructions.textContent = body ? (mobile ? "Swipe sectors" : "Drag to orbit · Esc to return") :
    sector ? (mobile ? "Swipe sectors" : `${sector.coordinates} · Esc to return`) :
      (mobile ? "Swipe / Tap" : "Drag Earth · Select a sector to explore");
  for (const link of map.querySelectorAll("[data-compass]")) current(link, link.dataset.compass === page);

  for (const section of sectorElements) {
    section.hidden = section.id !== sector?.id;
    for (const row of section.querySelectorAll("[data-object]")) {
      const active = row.dataset.object === body?.id;
      row.hidden = Boolean(body) && !active;
      row.querySelector(".body-marker").hidden = Boolean(body);
      row.querySelector(".body-detail").hidden = !active;
    }
  }
  activeMarkers = body ? [] : sector ? [
    ...sector.bodies.map(item => item.id), "landmark:earth",
    ...sectors.filter(item => item !== sector).map(item => `landmark:${item.id}`),
  ] : sectors.map(item => item.id);
  const active = new Set(activeMarkers);
  for (const [id, marker] of markers) {
    marker.path.toggleAttribute("hidden", !active.has(id));
    if (id.startsWith("landmark:")) marker.link.hidden = !active.has(id);
  }
  measureMarkers = true;

  status.textContent = body ? `${body.name}, body in ${sector.name}` : sector ? `${sector.name}, galaxy` : "Universe overview";
  if (focusHeading) (body ? document.getElementById(body.id) : heading).focus({ preventScroll: true });
}

function move(next, { replace = false, focusHeading = true } = {}) {
  if (urlFor(next) === urlFor(route)) return;
  const state = { atlasPrevious: replace ? history.state?.atlasPrevious : urlFor(route) };
  history[replace ? "replaceState" : "pushState"](state, "", urlFor(next));
  activate(next, focusHeading);
}

function activate(next, focusHeading) {
  if (urlFor(next) === urlFor(route)) return;
  route = next;
  reflectRoute(focusHeading);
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
  dispatchEvent(new CustomEvent("atlasflightstart", { detail: { duration, level: root.dataset.level } }));
}

function endFlight() {
  if (!root.hasAttribute("data-flight")) return;
  delete root.dataset.flight;
  dispatchEvent(new CustomEvent("atlasflightend", { detail: { level: root.dataset.level } }));
}

function syncMotion() {
  motion.dataset.playing = String(!paused && !reduce.matches);
  motion.setAttribute("aria-pressed", String(paused || reduce.matches));
  motion.querySelector(".motion-label").textContent = reduce.matches ? "Reduced motion" : paused ? "Resume motion" : "Pause motion";
  motion.disabled = reduce.matches;
  root.toggleAttribute("data-motion-paused", paused || reduce.matches);
  renderer.setMotion(paused, reduce.matches);
}

function place(marker, x, y, width, height, point, margin, radiusFactor, fromAbove) {
  marker.x = Math.round(clamp(x, margin, width - marker.width - margin));
  marker.y = Math.round(clamp(y, margin, height - marker.height - margin));
  marker.link.style.transform = `translate3d(${marker.x}px,${marker.y}px,0)`;
  const left = point.x < marker.x + marker.width / 2;
  const targetX = fromAbove ? Math.round(clamp(point.x, marker.x + 14, marker.x + marker.width - 14)) :
    marker.x + (left ? 0 : marker.width);
  const targetY = fromAbove ? marker.y : marker.y + marker.height * .45;
  const px = clamp(point.x, 6, width - 6), py = clamp(point.y, 6, height - 6);
  const dx = targetX - px, dy = targetY - py;
  const r = Math.min(point.r * radiusFactor, Math.hypot(dx, dy) * .68);
  const length = Math.max(1, Math.hypot(dx, dy));
  const fromX = px + dx / length * r, fromY = py + dy / length * r;
  const start = `M${fromX.toFixed(1)} ${fromY.toFixed(1)}`;
  if (fromAbove) {
    const elbow = targetY - Math.min(19, Math.abs(dy) * .42);
    marker.path.setAttribute("d", `${start}L${targetX} ${elbow.toFixed(1)}V${targetY}`);
  } else {
    const elbow = targetX + (left ? -1 : 1) * Math.min(20, Math.abs(dx) * .44);
    marker.path.setAttribute("d", `${start}L${elbow.toFixed(1)} ${targetY.toFixed(1)}H${targetX}`);
  }
}

function drawHUD(project, width, height, flying) {
  if (flying || !activeMarkers.length) return;
  const mobile = width < 720 || width / height < .94;
  const margin = mobile ? 20 : 54;
  if (measureMarkers) {
    for (const id of activeMarkers) {
      const marker = markers.get(id);
      marker.width = marker.link.offsetWidth;
      marker.height = marker.link.offsetHeight;
    }
    measureMarkers = false;
  }

  const sector = route.sector;
  const center = sector ? project(sector.id, centerPoint) : null;
  if (sector) {
    for (const body of sector.bodies) project(body.id, markers.get(body.id).position);
  }
  for (const [i, id] of activeMarkers.entries()) {
    const marker = markers.get(id);
    const landmark = id.startsWith("landmark:");
    const point = project(landmark ? id.slice(9) : id, marker.position);
    let x, y;
    if (landmark) {
      if (mobile) continue;
      const slot = i - 3;
      const inset = width > 1100 ? 77 : 54;
      const left = point.x < width * .53;
      x = left ? inset : width - inset - marker.width;
      y = slot === 0 ? height * .63 : clamp(point.y - marker.height * .5, height * .31, height * (.66 + slot * .055));
      if (left && y < height * .48) y = height * .48;
    } else if (mobile) {
      x = i === 1 ? width - margin - marker.width : margin;
      y = height * (sector ? [.66, .75, .83][i] : [.64, .70, .80][i]);
    } else if (!sector) {
      x = point.x + [-point.r * .87 - marker.width, point.r * .65, -point.r * .87 - marker.width][i];
      y = point.y + [43, -point.r * .83, point.r * .40][i];
      y = clamp(y, height * (i === 1 ? .166 : .21), height * .79);
    } else {
      const gap = 28;
      const left = point.x - point.r - gap - marker.width;
      const right = point.x + point.r + gap;
      const sideY = point.y - marker.height * .45;
      const mid = point.x - marker.width * .5;
      const slots = [[left, sideY], [right, sideY], [mid, point.y + point.r + 24], [mid, point.y - point.r - marker.height - 18]];
      let best = Infinity;
      for (const [j, [slotX, slotY]] of slots.entries()) {
        const px = clamp(slotX, margin, width - marker.width - margin);
        const py = clamp(slotY, height * .15, height * .79 - marker.height);
        const prefersRight = point.x > center.x;
        let score = (j === Number(prefersRight) ? 0 : j < 2 ? 19 : 27) + .75 * (Math.abs(slotX - px) + Math.abs(slotY - py));
        if (px < width * .27 && py < height * .40) score += 290;
        if (px < width * .20 && py > height * .72) score += 90;
        for (const [k, item] of sector.bodies.entries()) {
          const other = markers.get(item.id);
          const nearX = clamp(other.position.x, px, px + marker.width);
          const nearY = clamp(other.position.y, py, py + marker.height);
          score += Math.max(0, other.position.r + 10 - Math.hypot(nearX - other.position.x, nearY - other.position.y)) * 7;
          if (k < i && px < other.x + other.width + 12 && px + marker.width + 12 > other.x &&
              py < other.y + other.height + 8 && py + marker.height + 8 > other.y) score += 180;
        }
        if (score < best) { best = score; x = px; y = py; }
      }
    }
    place(marker, x, y, width, height, point, margin, landmark ? (id.endsWith("earth") ? .89 : .38) : sector ? .93 : .49,
      mobile && Boolean(sector));
  }
}

const centerPoint = {};

function clickAt(x, y) {
  if (route.body || root.hasAttribute("data-flight")) return;
  let closest, score = Infinity;
  const objects = route.sector?.bodies ?? sectors;
  for (const object of objects) {
    const { x: px, y: py, r, visible } = renderer.project(object.id, {});
    const distance = Math.hypot(x - px, y - py);
    if (visible && distance < Math.max(23, r) && distance < score) {
      closest = object;
      score = distance;
    }
  }
  if (closest) move(route.sector ? { sector: route.sector, body: closest } : { sector: closest });
}

function swipe(delta) {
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
  if (link === zoomOut) stepOut();
  else move(readRoute(url));
}

function onKeydown(event) {
  if (!renderer) return;
  if (event.key === "Escape" && route.sector) {
    event.preventDefault();
    stepOut();
  } else if (event.target === earthControl || (route.body && event.target === document.getElementById(route.body.id))) {
    const delta = { ArrowLeft: [-17, 0], ArrowRight: [17, 0], ArrowUp: [0, -17], ArrowDown: [0, 17] }[event.key];
    if (delta) {
      event.preventDefault();
      renderer.drag(...delta);
    }
  }
}

function addControls() {
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeydown);
  addEventListener("popstate", () => { if (renderer) activate(readRoute(), true); });
  addEventListener("resize", () => { measureMarkers = true; });
  document.fonts.ready.then(() => { measureMarkers = true; renderer?.refresh(); });
  motion.addEventListener("click", () => { if (renderer) { paused = !paused; syncMotion(); } });
  reduce.addEventListener("change", () => { if (renderer) syncMotion(); });

  canvas.addEventListener("pointerdown", event => {
    if (!renderer || !event.isPrimary || event.button !== 0 || root.hasAttribute("data-flight")) return;
    pointer = { id: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x - pointer.dx;
    const dy = event.clientY - pointer.y - pointer.dy;
    pointer.dx += dx;
    pointer.dy += dy;
    if (pointer.type !== "touch" || Math.abs(pointer.dy) > Math.abs(pointer.dx) * 1.2) renderer?.drag(dx, dy);
  });
  canvas.addEventListener("pointerup", event => {
    if (pointer?.id !== event.pointerId) return;
    const { dx, dy, type } = pointer;
    pointer = undefined;
    if (!renderer) return;
    if (type === "touch" && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) swipe(dx);
    else if (Math.hypot(dx, dy) < 8) clickAt(event.clientX, event.clientY);
  });
  canvas.addEventListener("pointercancel", () => { pointer = undefined; });
}

function showFallback(error) {
  if (error) console.warn("The 3D atlas is unavailable; showing the portfolio as text.", error);
  renderer?.dispose();
  renderer = undefined;
  delete root.dataset.flight;
  root.dataset.renderer = "static";
  root.classList.remove("immersive");
  root.dataset.entry = route.sector?.id ?? "home";
  for (const { link } of markers.values()) link.style.removeProperty("transform");
  for (const item of [canvas, leaders, map, landmarkMarkers, viewfinder, motion, zoomOut, instructions, earthControl]) item.setAttribute("hidden", "");
  sectorMarkers.hidden = false;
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
  const context = canvas.getContext("webgl2", {
    alpha: false, antialias: false, depth: true, stencil: false, powerPreference: "high-performance",
  });
  if (!context) { showFallback(); return; }
  try {
    const { createUniverse } = await import("./atlas-scene.js");
    renderer = await createUniverse(canvas, context, {
      compact: innerWidth < 720 || touch.matches, onFrame: drawHUD, onFlightStart: startFlight, onFlightEnd: endFlight,
    });
    canvas.addEventListener("webglcontextlost", () => showFallback(), { once: true });
    route = readRoute();
    for (const item of [canvas, leaders, map, viewfinder, motion, instructions]) item.removeAttribute("hidden");
    root.classList.add("immersive");
    reflectRoute(false);
    syncMotion();
    renderer.setRoute(route, false);
    root.dataset.renderer = "webgl2";
    addControls();
  } catch (error) {
    showFallback(error);
  }
}

boot();
