import { sectors, destination, bodyNumber, pageCopy, pageMetadata } from "./content.mjs?v=7";

const root = document.documentElement;
const canvas = document.querySelector(".universe-canvas");
const main = document.querySelector("#main");
const heading = document.querySelector("#view-title");
const description = document.querySelector("#view-description");
const instructions = document.querySelector("#view-instructions");
const [instruction, instructionSeparator, instructionBack] = instructions.children;
const metaDescription = document.querySelector('meta[name="description"]');
const pageTitle = document.querySelector("title");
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
const heroTitles = new Map([...main.querySelectorAll(".body-detail")].map(article => [article.id, article.querySelector(".planet-title")]));
const venueTags = [...main.querySelectorAll(".venue-tag")];
const venueSizes = new Map();
let headerBottom = 0;
const venueObserver = typeof ResizeObserver === "function" ? new ResizeObserver(entries => {
  for (const entry of entries) venueSizes.set(entry.target, entry.contentRect.height);
}) : undefined;
for (const tag of venueTags) venueObserver?.observe(tag);
const languageControl = document.querySelector(".language-switch");
const languages = [...document.querySelectorAll("[data-language]")];
const routeLinks = [...document.querySelectorAll("[data-destination]")];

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
let lang, copy, languageQuery, leaving;
let activeMarkers = [];
let paused = false;
let previousHot;
let languageSwap;
let simulationLabel;
const languageMotion = new Set();
const dragThreshold = 5;
const velocityWindow = 80;

function box(element) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2, r: width / 2, height };
}

function measureHome() {
  const headerEdge = header.getBoundingClientRect().bottom;
  headerBottom = headerEdge;
  const footerTop = Math.min(innerHeight - 40, footer.getBoundingClientRect().top);
  const bodyStageBottom = Math.max(headerEdge + 48,
    Math.min(footerTop - 114, headerEdge + Math.min(innerWidth * .66, innerHeight * .42)));
  const bodySplit = Math.min(innerWidth * .554, innerWidth * .5 + 110);
  if (route.sector) {
    main.style.setProperty("--home-top", `calc(${headerEdge}px + ${compactLayout.matches ? ".5" : "1.125"}rem)`);
    main.style.setProperty("--header-bottom", `${headerEdge}px`);
    main.style.setProperty("--footer-top", `${footerTop}px`);
    main.style.setProperty("--body-stage-bottom", `${bodyStageBottom}px`);
    main.style.setProperty("--body-split", `${bodySplit}px`);
  }
  if (route.sector?.id === "research" && route.body && route.body.id !== "simulation") {
    const marker = markers.get("simulation");
    const text = marker.querySelector(".marker-name");
    simulationLabel = { width: marker.offsetWidth, height: text.offsetHeight + 2 * text.offsetTop,
      top: headerEdge, bottom: smallMap.matches ? bodyStageBottom : footerTop };
  } else simulationLabel = undefined;
  const title = box(homeTitle);
  return {
    earth: box(homeGlobe), galaxies: galaxySizes.map(box), headerBottom: headerEdge, footerTop, bodyStageBottom, bodySplit,
    title: [title.x, title.y, title.r * 1.4, Math.max(title.height * 1.5, 26)],
  };
}

function showMap(open) {
  map.classList.toggle("is-open", open);
  mapToggle.setAttribute("aria-expanded", String(open));
}

function readRoute(url = new URL(location.href)) {
  const hash = url.hash.slice(1);
  const pathname = url.pathname.replace(/^\/zh(?=\/|$)/, "").replace(/\/index\.html$/, "/");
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

const routeKey = next => destination(next.sector, next.body);
function withCurrentQuery(path) {
  const url = new URL(path, location.origin);
  for (const [key, value] of new URLSearchParams(location.search)) {
    if (key !== "lang" && key !== "focus") url.searchParams.append(key, value);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
const urlFor = next => withCurrentQuery(destination(next.sector, next.body, languageQuery));
const parentOf = next => next.body ? { sector: next.sector } : {};

function storedLanguage(value) {
  try {
    if (value) localStorage.setItem("atlas-language", value);
    else return localStorage.getItem("atlas-language");
  } catch (error) {
    console.warn("Could not access the atlas language preference.", error);
  }
}

const validLanguage = value => value === "en" || value === "zh";

function languageFromURL() {
  const url = new URL(location.href);
  const query = url.searchParams.get("lang");
  const explicit = validLanguage(query) ? query : /^\/zh(?:\/|$)/.test(url.pathname) ? "zh" : undefined;
  const preference = explicit ?? storedLanguage();
  languageQuery = explicit ?? (preference === "zh" ? "zh" : undefined);
  if (explicit) storedLanguage(explicit);
  return validLanguage(preference) ? preference : "en";
}

function syncLinks() {
  for (const link of routeLinks) {
    const [sectorId, bodyId] = link.dataset.destination.split("/");
    const sector = sectors.find(item => item.id === sectorId);
    const body = sector?.bodies.find(item => item.id === bodyId);
    link.href = urlFor({ sector, body });
  }
  for (const link of languages) {
    link.href = withCurrentQuery(destination(route.sector, route.body, link.dataset.language));
    if (link.dataset.language === lang) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
  document.querySelector("[data-credits]").href = withCurrentQuery(lang === "zh" ? "/zh/credits/" : "/assets/world/credits.html");
}

function updateLanguage(next) {
  lang = next;
  copy = pageCopy(lang);
  root.lang = lang === "zh" ? "zh-CN" : "en";
  for (const element of document.querySelectorAll("[data-l10n]")) element.textContent = copy[element.dataset.l10n];
  for (const element of document.querySelectorAll("[data-l10n-label]")) {
    element.setAttribute("aria-label", copy[element.dataset.l10nLabel]);
  }
  syncLinks();
  reflectCopy();
  if (renderer) {
    reflectMotion();
    renderer.relayout();
  }
}

function stopLanguageMotion(commit = false) {
  const pending = languageSwap;
  languageSwap = undefined;
  for (const animation of languageMotion) animation.cancel();
  languageMotion.clear();
  if (commit) pending?.commit();
  delete languageControl.dataset.pendingLanguage;
}

function languageText() {
  return [...document.querySelectorAll([
    ".identity :is(.brand, .intro)", "#home-title", ".globe-hint", ".galaxy-label > span",
    ".body-marker > span", ".landmark", ".planet-title > :is(.hero-title, .planet-venue)", ".body-notes > p",
    ".body-link", ".body-card > :is(h4, p)", ".compass-title", ".site-footer [data-credits] .link-text", "#view-instructions",
  ].join(","))].filter(element => {
    const box = element.getBoundingClientRect();
    const panel = element.closest(".body-panel")?.getBoundingClientRect();
    return box.width && box.height && box.bottom > (panel?.top ?? 0) && box.top < (panel?.bottom ?? innerHeight) &&
      getComputedStyle(element).visibility === "visible" && !element.closest(".is-dismissed");
  });
}

function animateCopy(element, id, keyframes, timing) {
  const animation = element.animate(keyframes, timing);
  animation.id = id;
  languageMotion.add(animation);
  if (timing.fill !== "forwards") animation.onfinish = () => languageMotion.delete(animation);
  return animation.finished;
}

function chooseLanguage(next) {
  if (languageSwap?.next === next) return;
  stopLanguageMotion();
  const commit = () => {
    languageQuery = next;
    storedLanguage(next);
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    history.replaceState(history.state, "", url);
    if (lang !== next) updateLanguage(next);
    else syncLinks();
  };
  if (reduce.matches || !renderer || !languageControl.animate || next === lang ||
      root.hasAttribute("data-flight") || root.hasAttribute("data-intro")) {
    commit();
    return;
  }
  const pending = languageSwap = { next, commit };
  languageControl.dataset.pendingLanguage = next;
  const exits = languageText().map(element => animateCopy(element, "locale-out",
    [{ opacity: 1, filter: "blur(0px)" }, { opacity: 0, filter: "blur(3px)" }],
    { duration: 86, easing: "ease-in", fill: "forwards" }));
  Promise.all(exits).then(() => {
    if (languageSwap !== pending) return;
    const sizes = route.body ? [...document.getElementById(route.body.id).querySelectorAll(".body-panel, .body-notes, .body-links, .body-card")]
      .map(element => [element, element.getBoundingClientRect().height]) : [];
    stopLanguageMotion(true);
    const updates = sizes.map(([element, start]) => [element, start, element.getBoundingClientRect().height]);
    languageText().forEach((element, index) => {
      const rise = getComputedStyle(element).translate === "none";
      animateCopy(element, "locale-in", [
        { opacity: 0, filter: "blur(3px)", ...(rise && { translate: "0 5px" }) },
        { opacity: 1, filter: "blur(0px)", ...(rise && { translate: "0 0" }) },
      ], { duration: 181, delay: Math.min(42, index * 6), easing: "cubic-bezier(.19,.73,.23,1)", fill: "backwards" })
        .catch(ignoreAnimationCancellation);
    });
    for (const [element, start, end] of updates) {
      if (Math.abs(start - end) < .5) continue;
      animateCopy(element, "locale-size", [{ height: `${start}px` }, { height: `${end}px` }],
        { duration: 214, easing: "cubic-bezier(.19,.73,.23,1)", fill: "backwards" }).catch(ignoreAnimationCancellation);
    }
  }).catch(ignoreAnimationCancellation);
}

function ignoreAnimationCancellation(error) {
  if (error.name !== "AbortError") {
    stopLanguageMotion(true);
    console.error("Could not animate the language switch.", error);
  }
}

function reflectCopy() {
  const { sector, body } = route;
  const sectorPath = sector ? `sectors.${sector.id}` : "ui";
  const bodyPath = body ? `${sectorPath}.bodies.${body.id}` : sectorPath;
  const metadata = pageMetadata(lang, sector, body);
  const field = (node, path, text) => {
    node.dataset.field = path;
    node.textContent = text;
  };
  field(pageTitle, `${bodyPath}.pageTitle`, metadata.title);
  metaDescription.dataset.field = sector ? `${bodyPath}.description` : "ui.homeDescription";
  metaDescription.content = metadata.description;
  document.querySelector('meta[property="og:title"]').content = metadata.title;
  document.querySelector('meta[property="og:description"]').content = metadata.description;
  document.querySelector('meta[property="og:locale"]').content = lang === "zh" ? "zh_CN" : "en_US";
  field(heading, sector ? `${sectorPath}.name` : "ui.world", sector?.name[lang] ?? copy.world);
  const summary = document.createElement("span");
  field(summary, sector ? `${sectorPath}.summary` : "ui.homeSummary",
    sector ? copy[`${sector.id}.summary`] : copy.homeSummary);
  if (sector) {
    const count = document.createElement("span");
    field(count, "ui.bodies", copy.bodies);
    description.replaceChildren(count, " · ", summary);
  } else description.replaceChildren(summary);
  const mobile = touch.matches || smallMap.matches;
  const instructionKey = body ? (mobile ? "swipeBody" : "stepBody") : mobile ? "swipeGalaxy" : null;
  const coordinates = sector && !body && !mobile;
  field(instruction, coordinates ? `${sectorPath}.coordinates` : `ui.${instructionKey ?? "swipeGalaxy"}`,
    coordinates ? sector.coordinates[lang] : sector ? copy[instructionKey] : "");
  instructionSeparator.hidden = instructionBack.hidden = !coordinates;
  field(instructionBack, "ui.back", copy.back);
  status.textContent = body ? `${body.name[lang]} · ${sector.name[lang]}`
    : sector ? `${sector.name[lang]} · ${copy.galaxy}` : copy.overview;
}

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
  main.style.setProperty("--sector-color",
    { research: "#79f6dc", trajectory: "#a9b9ff", "beyond-research": "#f1b6df", "agent-lab": "#f6be7b" }[page] ?? "var(--cyan)");
  reflectCopy();
  syncLinks();
  earthControl.hidden = Boolean(sector);
  earthLink.hidden = !sector;
  sectorMarkers.inert = Boolean(sector);
  reflectMap();
  mapPosition.textContent = body ? bodyNumber(sector, sector.bodies.indexOf(body)) : sector?.number ?? "00";
  map.classList.toggle("has-bodies", Boolean(body));
  for (const link of map.querySelectorAll("[data-compass]")) current(link, link.dataset.compass === page);
  for (const list of map.querySelectorAll("[data-compass-sector]")) list.hidden = !body || list.dataset.compassSector !== page;
  for (const link of map.querySelectorAll("[data-compass-body]")) current(link, link.dataset.compassBody === body?.id);

  for (const section of sectorElements) {
    section.hidden = section.id !== sector?.id;
    for (const row of section.querySelectorAll("[data-object]")) {
      const active = row.dataset.object === body?.id;
      const marker = row.querySelector(".body-marker");
      marker.hidden = active;
      marker.classList.toggle("is-neighbor", Boolean(body));
      const article = row.querySelector(".body-detail");
      article.hidden = !active && article !== leaving;
      article.inert = !active;
      article.querySelector(".body-panel").tabIndex = active ? 0 : -1;
    }
  }
  activeMarkers = sector ? ["earth", ...sector.bodies.filter(item => item !== body).map(item => item.id)] : [];
  if (focusHeading) (body ? document.getElementById(body.id) : sector ? heading : homeTitle).focus({ preventScroll: true });
}

function move(next, { replace = false, focusHeading = true } = {}) {
  if (routeKey(next) === routeKey(route)) return;
  stopLanguageMotion(true);
  const state = { atlasPrevious: replace ? history.state?.atlasPrevious : routeKey(route) };
  history[replace ? "replaceState" : "pushState"](state, "", urlFor(next));
  activate(next, focusHeading);
}

function activate(next, focusHeading) {
  if (routeKey(next) === routeKey(route)) return;
  if (pointer) {
    const { id, target } = pointer;
    pointer = undefined;
    if (target) renderer.release(target, 0, 0, 0);
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove("is-grabbing");
  }
  renderer.skipIntro();
  clearLeaving();
  if (route.body && next.body && route.sector === next.sector && !reduce.matches &&
      (!root.hasAttribute("data-flight") || root.hasAttribute("data-body-switch"))) {
    leaving = document.getElementById(route.body.id);
    leaving.dataset.leaving = "";
  }
  route = next;
  reflectRoute(focusHeading);
  if (route.body) document.querySelector(`#${CSS.escape(route.body.id)} .body-panel`).scrollTop = 0;
  renderer.relayout();
  renderer.setRoute(next);
}

function stepOut() {
  if (!route.sector) return;
  const parent = parentOf(route);
  if (history.state?.atlasPrevious === routeKey(parent)) history.back();
  else move(parent, { replace: true });
}

function startFlight(duration, kind = "camera") {
  root.dataset.flight = "true";
  root.toggleAttribute("data-body-switch", kind === "body-switch");
  delete root.dataset.flightLanding;
  dispatchEvent(new CustomEvent("atlasflightstart", { detail: { duration, level: root.dataset.level, kind } }));
}

function clearLeaving() {
  if (!leaving) return;
  leaving.hidden = true;
  delete leaving.dataset.leaving;
  leaving = undefined;
}

function endFlight() {
  if (!root.hasAttribute("data-flight")) return;
  delete root.dataset.flight;
  delete root.dataset.flightLanding;
  delete root.dataset.bodySwitch;
  clearLeaving();
  dispatchEvent(new CustomEvent("atlasflightend", { detail: { level: root.dataset.level } }));
}

function endIntro() {
  const restoreFocus = document.activeElement === introSkip;
  delete root.dataset.intro;
  delete root.dataset.introRunning;
  introSkip.hidden = true;
  sectorMarkers.inert = Boolean(route.sector);
  if (restoreFocus) homeTitle.focus({ preventScroll: true });
}

function reflectMotion() {
  const key = reduce.matches ? "motionOff" : paused ? "resume" : "pause";
  const label = copy[key];
  motion.dataset.playing = String(!paused && !reduce.matches);
  motion.setAttribute("aria-pressed", String(paused || reduce.matches));
  motion.setAttribute("aria-label", label);
  motion.dataset.fieldAriaLabel = `ui.${key}`;
  motion.title = label;
  motion.disabled = reduce.matches;
  root.toggleAttribute("data-motion-paused", paused || reduce.matches);
}

function syncMotion() {
  reflectMotion();
  renderer.setMotion(paused, reduce.matches);
}

const hudPoint = {}, ringPoint = {}, nearbyPoint = {};
const transformAt = (element, x, y) => {
  const transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  if (element.style.transform !== transform) element.style.transform = transform;
};
function placeTitle(project, id) {
  const point = project(id, hudPoint);
  const title = heroTitles.get(id);
  transformAt(title, point.x, point.y);
  const radius = `${point.r.toFixed(2)}px`;
  if (title.style.getPropertyValue("--hero-radius") !== radius) title.style.setProperty("--hero-radius", radius);
  placeVenue(title.querySelector(".planet-venue"), point);
}
// The tag floats above the planet's top limb, lifted just far enough to clear the header.
function venueGap(tag, point) {
  const headroom = point.y - point.r - headerBottom;
  const height = venueSizes.get(tag) ?? 26;
  const preferred = Math.min(Math.max(point.r * .13, 9), 26);
  const gap = Math.max(3, Math.min(preferred, headroom - height - 6));
  const value = `${gap.toFixed(1)}px`;
  if (tag.style.getPropertyValue("--venue-gap") !== value) tag.style.setProperty("--venue-gap", value);
  return gap;
}
function placeVenue(tag, point) {
  if (!tag) return;
  const gap = venueGap(tag, point);
  const rise = `${(point.r * 2 + 12 + gap).toFixed(1)}px`;
  if (tag.style.getPropertyValue("--venue-rise") !== rise) tag.style.setProperty("--venue-rise", rise);
}
function drawHUD(project, width, _height, flying, landing, hot, hasFirstFrame) {
  if (!hasFirstFrame) {
    root.dataset.renderer = "webgl2";
    root.classList.remove("scene-loading");
  }
  root.toggleAttribute("data-flight-landing", flying && landing);
  if (route.body) placeTitle(project, route.body.id);
  if (leaving) placeTitle(project, leaving.id);
  if (!flying || landing) {
    for (const id of activeMarkers) {
      const element = markers.get(id);
      const point = project(id, hudPoint);
      element.classList.toggle("offscreen", !point.visible);
      if (point.visible) {
        if (id === "simulation" && simulationLabel?.width) placeSimulationLabel(element, point, project, width);
        else transformAt(element, point.x, point.y + point.r + (id === "earth" ? 6 : 12));
        if (id !== "earth") placeVenue(element.querySelector(".marker-venue"), point);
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
  canvas.classList.toggle("is-over-object", Boolean(hot && anchorsAreDraggable(hot)));
  const id = !route.sector && hot !== "earth" ? sectors.find(item => item.id === hot || item.bodies.some(body => body.id === hot))?.id : hot;
  const clickable = id && id !== route.body?.id && id !== route.sector?.id && (id !== "earth" || route.sector);
  cursor?.setObject(clickable ? project(id, ringPoint) : undefined, Boolean(hot && hot !== "earth" && hot !== route.sector?.id));
}

function placeSimulationLabel(element, point, project, viewportWidth) {
  const { width, height, top, bottom } = simulationLabel;
  const half = width / 2;
  const clampX = x => Math.max(half + 4, Math.min(x, viewportWidth - half - 4));
  const x = clampX(point.x);
  const y = point.y + point.r + 12;
  const fits = (center, upper) => {
    if (center - half < 4 || center + half > viewportWidth - 4 || upper < top || upper + height > bottom) return false;
    for (const id of [route.body.id, ...activeMarkers]) {
      if (id === "simulation") continue;
      const { x, y, r, visible } = project(id, nearbyPoint);
      if (visible && Math.hypot(
        x - Math.max(center - half, Math.min(x, center + half)),
        y - Math.max(upper, Math.min(y, upper + height)),
      ) < r + 4) return false;
    }
    return true;
  };
  // Keep the label attached to its planet when there is no room directly below it.
  const options = [[x, y], [clampX(x - width / 4), y], [clampX(x + width / 4), y],
    [x, point.y - point.r - height - 12],
    [point.x - point.r - half - 12, point.y - height / 2],
    [point.x + point.r + half + 12, point.y - height / 2]];
  transformAt(element, ...(options.find(([x, y]) => fits(x, y)) ?? options[0]));
}

const anchorsAreDraggable = id => !sectors.some(sector => sector.id === id);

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

function stepGalaxy(direction) {
  const index = sectors.indexOf(route.sector);
  const next = index < 0 ? (direction > 0 ? 0 : sectors.length - 1) :
    (index + direction + sectors.length) % sectors.length;
  move({ sector: sectors[next] });
}

function swipe(delta) {
  const direction = delta < 0 ? 1 : -1;
  if (route.body) stepBody(direction);
  else stepGalaxy(direction);
}

function onClick(event) {
  const link = event.target.closest("a[href]");
  if (!link || link.target || link.hasAttribute("download") || event.defaultPrevented || event.button > 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const nextLanguage = link.dataset.language;
  if (nextLanguage) {
    event.preventDefault();
    chooseLanguage(nextLanguage);
    return;
  }
  if (!renderer) return;
  if (link.classList.contains("skip")) {
    event.preventDefault();
    main.focus({ preventScroll: true });
    return;
  }
  const url = new URL(link.href);
  if (url.origin !== location.origin || !link.dataset.destination) return;
  event.preventDefault();
  move(readRoute(url));
}

function onKeydown(event) {
  if (!renderer || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key === "Escape") {
    if (root.hasAttribute("data-intro")) renderer.skipIntro();
    else if (map.classList.contains("is-open")) {
      showMap(false);
      mapToggle.focus({ preventScroll: true });
    } else if (route.sector) stepOut();
    else return;
    event.preventDefault();
  } else if (route.sector && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    if (route.body) stepBody(direction);
    else stepGalaxy(direction);
  } else if (event.target === earthControl || (route.body && event.target === document.getElementById(route.body.id))) {
    const delta = { ArrowLeft: [-17, 0], ArrowRight: [17, 0], ArrowUp: [0, -17], ArrowDown: [0, 17] }[event.key];
    if (!delta) return;
    event.preventDefault();
    renderer.drag({ id: route.body?.id ?? "earth" }, ...delta);
    if (!route.body) homeHint.classList.add("is-dismissed");
  }
}

const sampleOf = event => ({ x: event.clientX, y: event.clientY, time: event.timeStamp });

function addControls() {
  document.addEventListener("keydown", onKeydown);
  document.fonts.ready.then(() => renderer?.relayout());
  motion.addEventListener("click", () => { if (renderer) { paused = !paused; syncMotion(); } });
  introSkip.addEventListener("click", () => renderer?.skipIntro());
  mapToggle.addEventListener("click", event => {
    const open = !map.classList.contains("is-open");
    showMap(open);
    if (open && event.detail === 0) {
      map.querySelector(".compass-chart [aria-current]")?.focus({ preventScroll: true });
    }
  });
  main.addEventListener("dragstart", event => {
    if (renderer && event.target.closest?.(".galaxy-label, .body-marker, .landmark, .compass a")) event.preventDefault();
  });
  smallMap.addEventListener("change", () => { if (renderer) { reflectMap(); reflectCopy(); } });
  reduce.addEventListener("change", () => {
    if (reduce.matches) stopLanguageMotion(true);
    if (renderer) syncMotion();
  });

  canvas.addEventListener("pointerdown", event => {
    if (!renderer || pointer || !event.isPrimary || event.button !== 0 || root.hasAttribute("data-flight")) return;
    // A touch-generated mousedown after pointerup would blur the new route target.
    if (event.pointerType === "touch") event.preventDefault();
    const start = sampleOf(event);
    const target = renderer.pick(start.x, start.y);
    const draggable = target && target.kind !== "galaxy";
    pointer = { id: event.pointerId, type: event.pointerType, start, samples: [start], target, draggable, dragging: false };
    if (draggable) renderer.hold(target);
    canvas.setPointerCapture(event.pointerId);
  });
  function record(sample) {
    const { start, target, draggable, samples } = pointer;
    const previous = samples.at(-1);
    if (sample.time < previous.time) return;
    if (!pointer.dragging && Math.hypot(sample.x - start.x, sample.y - start.y) >= dragThreshold) {
      pointer.dragging = true;
      if (draggable) {
        canvas.classList.add("is-grabbing");
        renderer.drag(target, sample.x - start.x, sample.y - start.y);
      } else if (pointer.type === "touch" && !route.sector &&
          Math.abs(sample.y - start.y) > Math.abs(sample.x - start.x) * 1.15) {
        pointer.scrolling = true;
        scrollBy(0, start.y - sample.y);
      }
      if (target?.kind === "earth" && !route.sector) homeHint.classList.add("is-dismissed");
    } else if (pointer.dragging && draggable) renderer.drag(target, sample.x - previous.x, sample.y - previous.y);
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
    const { start, samples, target, draggable, type, dragging, scrolling } = pointer;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    pointer = undefined;
    canvas.classList.remove("is-grabbing");
    if (!renderer) return;
    if (draggable) {
      const latest = samples.at(-1);
      const oldest = samples[0], next = samples[1] ?? oldest;
      const cutoff = latest.time - velocityWindow;
      const blend = cutoff > oldest.time ? (cutoff - oldest.time) / Math.max(1, next.time - oldest.time) : 0;
      const oldestX = oldest.x + (next.x - oldest.x) * blend;
      const oldestY = oldest.y + (next.y - oldest.y) * blend;
      renderer.release(target, latest.x - oldestX, latest.y - oldestY,
        clicked && dragging ? (latest.time - Math.max(cutoff, oldest.time)) / 1000 : 0);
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
    if (event.pointerType === "touch" || !finePointer.matches || document.hidden || !renderer) { hide(); return; }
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
    for (const item of section.querySelectorAll("[inert]")) item.inert = false;
  }
  if (route.body) {
    const article = document.getElementById(route.body.id);
    article.dataset.selected = "true";
    article.scrollIntoView({ block: "center" });
  }
}

async function boot() {
  normalizeLegacy();
  updateLanguage(languageFromURL());
  document.addEventListener("click", onClick);
  addEventListener("popstate", () => {
    stopLanguageMotion();
    const nextLanguage = languageFromURL();
    const nextRoute = readRoute();
    if (renderer) activate(nextRoute, true);
    else route = nextRoute;
    if (nextLanguage !== lang) updateLanguage(nextLanguage);
    else syncLinks();
  });
  cursor = addCursor();
  const context = canvas.getContext("webgl2", {
    alpha: false, antialias: false, depth: true, stencil: false, powerPreference: "high-performance",
  });
  if (!context) { showFallback(); return; }
  try {
    const { createUniverse } = await import("./atlas-scene.js?v=21");
    renderer = createUniverse(canvas, context, {
      compact: innerWidth <= 700 || touch.matches, measureHome,
      onFrame: drawHUD, onFlightStart: startFlight, onFlightEnd: endFlight,
      onIntroStart: () => { root.dataset.introRunning = ""; }, onIntroEnd: endIntro,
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
