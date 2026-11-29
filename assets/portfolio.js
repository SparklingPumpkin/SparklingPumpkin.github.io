const composition = document.querySelector(".composition");
const navigation = composition.querySelector(".sections");
const links = [...navigation.querySelectorAll("a")];
const reading = composition.querySelector(".reading");
const sections = [...reading.querySelectorAll(".section")];
const wide = matchMedia("(min-width: 1000px)");
const splitReading = matchMedia("(min-width: 1000px) and (min-height: 680px)");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const canvas = composition.querySelector(".field");
const motionButton = document.querySelector(".motion-toggle");
const motionLabel = motionButton.querySelector(".motion-label");
const hint = composition.querySelector(".globe-hint");
let activeSection;
let overviewLink;
let renderer;
let paused = false;

function getSection() {
  const fragment = location.hash.slice(1);
  const aliases = { work: "research", background: "education" };
  return sections.find(section => section.id === (aliases[fragment] || fragment));
}

function updateMotion() {
  composition.dataset.motion = motion.matches || paused || activeSection ? "paused" : "playing";
  motionLabel.textContent = motion.matches ? "Rotation off" : paused ? "Resume rotation" : "Pause rotation";
  motionButton.disabled = motion.matches || Boolean(activeSection);
  motionButton.dataset.playing = composition.dataset.motion === "playing";
  canvas.tabIndex = activeSection ? -1 : 0;
  renderer?.syncMotion();
}

function focusSection() {
  const heading = activeSection.querySelector("h2");
  heading.focus({ preventScroll: true });
  if (!splitReading.matches) heading.scrollIntoView({ block: "start" });
}

function showRoute() {
  const section = getSection();
  if (activeSection === section && composition.hasAttribute("data-mode")) return;

  const previous = activeSection;
  activeSection = section;
  if (!previous && section) overviewLink = links.find(link => link.hash === "#" + section.id);
  composition.dataset.mode = section ? "reading" : "overview";
  reading.hidden = !section;
  reading.scrollTop = 0;
  for (const item of sections) item.hidden = item !== section;
  for (const link of links) {
    if (section && link.hash === "#" + section.id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
  updateMotion();

  if (section) {
    focusSection();
  } else if (previous) {
    overviewLink.focus({ preventScroll: true });
    if (wide.matches) window.scrollTo(0, 0);
    else navigation.scrollIntoView({ block: "nearest" });
  }
}

function navigate(event, url) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (url.href !== location.href) history.pushState(null, "", url);
  showRoute();
}

function dismissHint() {
  hint.classList.add("is-dismissed");
}

for (const link of links) link.addEventListener("click", event => {
  dismissHint();
  navigate(event, new URL(link.href));
});
for (const link of document.querySelectorAll("[data-overview]")) {
  link.addEventListener("click", event => {
    const url = new URL(location.href);
    url.hash = "";
    navigate(event, url);
  });
}
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  composition.focus();
});
history.scrollRestoration = "manual";
addEventListener("popstate", () => showRoute());
function finishFragmentNavigation() {
  showRoute();
  // The browser may apply its own anchor focus after the route has opened.
  if (activeSection && document.activeElement === document.body) focusSection();
}
addEventListener("hashchange", finishFragmentNavigation);
addEventListener("load", finishFragmentNavigation, { once: true });
motion.addEventListener("change", updateMotion);
motionButton.addEventListener("click", () => {
  paused = !paused;
  updateMotion();
});

showRoute();

async function loadGlobe() {
  try {
    const { createRenderer } = await import("./globe-renderer.js?v=1");
    renderer = createRenderer(canvas, {
      ambient: () => !motion.matches && !paused && !activeSection,
      interactive: () => !activeSection,
      onGesture: dismissHint,
    });
    if (!renderer) return;
    canvas.hidden = false;
    renderer.resize();
    canvas.closest(".artwork").querySelector(".fallback-orbit").hidden = true;
    motionButton.hidden = false;
    updateMotion();
  } catch (error) {
    console.warn("The interactive globe could not load.", error);
  }
}
loadGlobe();
