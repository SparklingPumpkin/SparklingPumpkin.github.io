// Shared section-page behaviour: a site-wide pause for ambient motion, the
// scroll reveal, and the live planet in the next-star card. Effects start
// once the browser is idle; the text never waits for them.
const root = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const PAUSE_KEY = "distill:paused";
const listeners = new Set();
let paused = false;
try { paused = sessionStorage.getItem(PAUSE_KEY) === "1"; } catch { /* private mode */ }

export const motion = {
  reduced,
  get playing() { return !reduced.matches && !paused; },
  subscribe(listener) { listeners.add(listener); },
};
export const idle = callback => ("requestIdleCallback" in window ? requestIdleCallback(callback, { timeout: 900 }) : setTimeout(callback, 200));

function syncMotion() {
  root.dataset.motion = motion.playing ? "playing" : "paused";
  const button = document.querySelector(".motion-toggle");
  if (button) {
    button.hidden = false;
    button.disabled = reduced.matches;
    button.dataset.playing = motion.playing;
    button.querySelector(".motion-label").textContent = reduced.matches ? "Motion off" : paused ? "Resume motion" : "Pause motion";
  }
  listeners.forEach(listener => listener());
}
document.querySelector(".motion-toggle")?.addEventListener("click", () => {
  paused = !paused;
  try { sessionStorage.setItem(PAUSE_KEY, paused ? "1" : "0"); } catch { /* private mode */ }
  syncMotion();
});
reduced.addEventListener("change", syncMotion);
syncMotion();

function reveal() {
  if (!root.classList.contains("reveal-ready")) return;
  root.classList.add("reveal-live");
  if (reduced.matches || !("IntersectionObserver" in window)) {
    root.classList.remove("reveal-ready");
    return;
  }
  // Items entering together are staggered by 60 ms.
  const observer = new IntersectionObserver(entries => {
    let order = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const item = entry.target;
      item.style.setProperty("--i", order++);
      item.classList.add("is-revealed");
      setTimeout(() => item.classList.add("is-settled"), 900 + order * 60);
      observer.unobserve(item);
    }
  }, { rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll("[data-reveal]").forEach(item => observer.observe(item));
}
reveal();

idle(async () => {
  const card = document.querySelector(".next-star");
  if (!card) return;
  try {
    const { attachPlanetPreview } = await import("./next-star.js?v=1");
    attachPlanetPreview(card, Number(card.dataset.planet), reduced);
  } catch (error) {
    console.warn("Planet preview unavailable.", error);
  }
});
