// Installed in the head so pagereveal can configure the very first frame.
(() => {
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const base = new URL("../", document.currentScript.src);
  const pages = new Map([
    ["research", { color: "#6ff3e6", style: "research.css?v=8", image: "research/msr-3d-orange-cat.webp" }],
    ["experience", { color: "#8ab4ff", style: "experience.css?v=3" }],
    ["education", { color: "#a9bcd6", style: "education.css?v=4" }],
    ["beyond-research", { color: "#b48cff", style: "beyond.css?v=3" }],
  ]);
  const key = "distill:flight";
  let leaving, arriving, swapped;
  const warmed = new Set();

  function route(url) {
    if (!url) return null;
    const parsed = new URL(url, location.href);
    if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname)) return null;
    const section = parsed.pathname.slice(base.pathname.length).replace(/(?:\/|^)(?:index\.html)?$/, "");
    return !section ? "home" : pages.has(section) ? section : null;
  }

  const here = route(location.href);
  const connects = (from, to) => (from === "home" && pages.has(to)) || (to === "home" && pages.has(from));
  const navigationType = () => performance.getEntriesByType("navigation")[0]?.type;

  function remember(to) {
    try { sessionStorage.setItem(key, JSON.stringify({ from: here, to, at: Date.now() })); } catch { /* private mode */ }
  }

  function previous(traverse) {
    try {
      const state = JSON.parse(sessionStorage.getItem(key));
      if (state && (state.to === here || (traverse && state.to == null)) && Date.now() - state.at < 8000) return state.from;
    } catch { /* private mode */ }
    return null;
  }

  function clearMarker() {
    try { sessionStorage.removeItem(key); } catch { /* private mode */ }
  }

  function sectionLink(target) {
    const link = target.closest?.("a.planet-link, a.home-link, a.back-link");
    const to = route(link?.href);
    return link && !link.target && connects(here, to) ? { link, to } : null;
  }

  function hint(url, as) {
    const link = document.createElement("link");
    link.rel = as ? "preload" : "prefetch";
    if (as) link.as = as;
    link.href = url;
    link.fetchPriority = "low";
    document.head.append(link);
  }

  function warm({ link, to }) {
    if (warmed.has(to) || navigator.connection?.saveData) return;
    warmed.add(to);
    hint(link.href);
    const page = pages.get(to);
    if (!page) return;
    hint(new URL(`assets/${page.style}`, base), "style");
    if (page.image) hint(new URL(`assets/${page.image}`, base), "image");
  }

  for (const type of ["pointerover", "focusin", "pointerdown"]) {
    document.addEventListener(type, event => {
      const target = sectionLink(event.target);
      if (target) warm(target);
    }, { passive: true });
  }

  function overlay(section, anchor) {
    const layer = document.createElement("div");
    layer.className = "flight";
    layer.setAttribute("aria-hidden", "true");
    layer.style.setProperty("--flight-color", pages.get(section).color);
    layer.style.setProperty("--flight-x", anchor ? `${anchor.left + anchor.width / 2}px` : "50vw");
    layer.style.setProperty("--flight-y", anchor ? `${anchor.top + anchor.height / 2}px` : "46vh");
    layer.innerHTML = `<svg class="flight-lanes" viewBox="-200 -200 400 400" fill="none" stroke-linecap="round">
      <path stroke="currentColor" stroke-width=".65" d="M58 -116 87 -174 M132 -69 169 -88 M72 -20 174 -48
        M79 15 179 34 M75 50 114 76 M49 71 106 154 M15 102 23 157 M-22 60 -49 134
        M-68 71 -126 132 M-86 48 -159 89 M-69 -8 -173 -20 M-89 -44 -148 -73
        M-42 -53 -101 -127 M-14 -73 -31 -161 M11 -87 21 -167 M88 -90 113 -116"/>
      <path stroke="#eef8ff" stroke-width=".4" opacity=".8" d="M34 -107 54 -170 M67 -53 132 -104
        M106 -28 123 -32 M71 31 156 68 M89 71 126 100 M33 67 69 140 M-7 78 -15 168
        M-40 70 -75 131 M-111 31 -163 46 M-80 2 -176 4 M-71 -26 -158 -58 M-61 -63 -111 -114
        M-25 -53 -64 -137 M-3 -124 -4 -168"/>
    </svg>`;
    return layer;
  }

  function reset() {
    if (!leaving) return;
    clearTimeout(leaving.timer);
    leaving.layer.remove();
    leaving = undefined;
    root.classList.remove("is-diving");
    root.dispatchEvent(new Event("flightend"));
  }

  function markArrival() {
    root.dataset.flightIn = here;
    return () => {
      delete root.dataset.flightIn;
      root.dispatchEvent(new Event("flightsettled"));
    };
  }

  function fallback(from) {
    if (arriving || reduced.matches || !connects(from, here)) return;
    const layer = overlay(here === "home" ? from : here);
    layer.dataset.arrival = "";
    const clear = markArrival();
    const done = () => {
      if (arriving !== done) return;
      arriving = undefined;
      layer.remove();
      clear();
    };
    arriving = done;
    document.body.append(layer);
    layer.addEventListener("animationend", event => { if (event.target === layer) done(); });
    setTimeout(done, 550);
  }

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = sectionLink(event.target);
    if (!target) return;
    const { link, to } = target;
    warm(target);
    if (reduced.matches) return;
    event.preventDefault();
    if (leaving) return;
    const anchor = (here === "home" ? link.querySelector(".star") : document.querySelector(".celestial-world"))?.getBoundingClientRect();
    const visible = anchor && anchor.top >= 0 && anchor.bottom <= innerHeight;
    const layer = overlay(here === "home" ? to : here, visible ? anchor : null);
    if (to === "home") layer.dataset.return = "";
    const orb = document.createElement("div");
    orb.className = "flight-orb";
    layer.append(orb);
    root.classList.add("is-diving");
    root.dispatchEvent(new Event("flightstart"));
    document.body.append(layer);
    const navigate = () => {
      if (leaving?.layer !== layer || leaving.navigating) return;
      leaving.navigating = true;
      remember(to);
      location.assign(link.href);
    };
    const animation = orb.getAnimations?.()[0];
    animation?.finished.then(navigate, () => { /* animation removed on Back */ });
    leaving = { to, layer, navigate, timer: setTimeout(navigate, 460) };
  });

  addEventListener("pageswap", event => {
    const to = route(event.activation?.entry?.url) ?? leaving?.to;
    swapped = connects(here, to);
    if (swapped) remember(to);
    if (reduced.matches || !swapped) event.viewTransition?.skipTransition();
  });

  addEventListener("pagereveal", event => {
    reset();
    const from = route(window.navigation?.activation?.from?.url) ?? previous(navigationType() === "back_forward");
    clearMarker();
    if (reduced.matches || !connects(from, here)) {
      event.viewTransition?.skipTransition();
    } else if (event.viewTransition) {
      const clear = markArrival();
      event.viewTransition.finished.then(clear, clear);
    } else fallback(from);
  });

  addEventListener("pagehide", () => {
    if (!swapped && !leaving?.navigating) remember(null);
    swapped = false;
  });
  addEventListener("pageshow", event => {
    reset();
    // Older browsers have no pagereveal. On a BFCache restoration the event
    // order can differ, so leave a supported browser's reveal handler in charge.
    if ("onpagereveal" in window) return;
    const from = previous(event.persisted || navigationType() === "back_forward");
    clearMarker();
    fallback(from);
  });

  reduced.addEventListener("change", () => {
    if (!reduced.matches) return;
    leaving?.navigate();
    arriving?.();
  });
})();
