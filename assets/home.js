const composition = document.querySelector(".composition");
const canvas = document.querySelector(".field");
const motionButton = document.querySelector(".motion-toggle");
const motionLabel = motionButton.querySelector(".motion-label");
const hint = document.querySelector(".globe-hint");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let paused = false;
let renderer;

function playing() {
  return !motion.matches && !paused;
}

function updateMotion() {
  composition.dataset.motion = playing() ? "playing" : "paused";
  motionLabel.textContent = motion.matches ? "Rotation off" : paused ? "Resume rotation" : "Pause rotation";
  motionButton.disabled = motion.matches;
  motionButton.dataset.playing = playing();
  renderer?.syncMotion();
}

function dismissHint() {
  hint.classList.add("is-dismissed");
}

for (const link of composition.querySelectorAll(".planet-link")) {
  link.addEventListener("click", dismissHint);
}
motion.addEventListener("change", updateMotion);
motionButton.addEventListener("click", () => {
  paused = !paused;
  updateMotion();
});
updateMotion();

async function loadGlobe() {
  try {
    const { createRenderer } = await import("./globe-renderer.js?v=2");
    renderer = createRenderer(canvas, { ambient: playing, onGesture: dismissHint });
    if (!renderer) return;
    canvas.hidden = false;
    renderer.resize();
    document.querySelector(".fallback-orbit").hidden = true;
    motionButton.hidden = false;
  } catch (error) {
    canvas.hidden = true;
    console.warn("The interactive globe could not load.", error);
  }
}
loadGlobe();
