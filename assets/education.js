// Education: a light travels the track from the first stop to the second as
// the reader scrolls (stroke-dashoffset follows scroll progress), and the
// drawing beside it turns formulas into a network.
import { motion, idle } from "./section.js?v=1";

const path = document.querySelector(".orbit-path");
const svg = path?.querySelector(".track");
const base = svg?.querySelector(".track-base");
const lit = svg?.querySelector(".track-lit");
const dot = svg?.querySelector(".track-dot");
const markers = [...document.querySelectorAll(".stop-marker")];
let length = 0;
let progress = 0;
let morphs = [];
let frame = 0;

function layout() {
  if (!svg || markers.length < 2) return;
  const box = svg.getBoundingClientRect();
  const [a, b] = markers.map(marker => {
    const r = marker.getBoundingClientRect();
    return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
  });
  const bend = Math.min(16, box.width * .35);
  const d = `M ${a[0]} ${a[1]} C ${a[0] + bend} ${a[1] + (b[1] - a[1]) * .35}, ${b[0] - bend} ${a[1] + (b[1] - a[1]) * .65}, ${b[0]} ${b[1]}`;
  base.setAttribute("d", d);
  lit.setAttribute("d", d);
  length = lit.getTotalLength();
  lit.style.strokeDasharray = `${length} ${length}`;
  update();
}

// 0 at the top of the page (or when the first stop reaches mid-screen),
// 1 when the second stop reaches 60% of the viewport height.
function measure() {
  if (motion.reduced.matches) return 1;
  const [a, b] = markers.map(marker => marker.getBoundingClientRect().top + scrollY);
  const start = Math.max(0, a - innerHeight * .5);
  const end = Math.max(start + 1, b - innerHeight * .6);
  return Math.min(1, Math.max(0, (scrollY - start) / (end - start)));
}

function update() {
  frame = 0;
  if (!length) return;
  progress = measure();
  lit.style.strokeDashoffset = `${length * (1 - progress)}`;
  const point = lit.getPointAtLength(length * progress);
  dot.setAttribute("cx", point.x);
  dot.setAttribute("cy", point.y);
  path.style.setProperty("--progress", progress.toFixed(3));
  morphs.forEach(morph => morph.setProgress(progress));
}
const request = () => { if (!frame) frame = requestAnimationFrame(update); };

if (path) {
  layout();
  addEventListener("scroll", request, { passive: true });
  new ResizeObserver(layout).observe(path);
  document.fonts?.ready.then(layout);
  motion.reduced.addEventListener("change", request);
  idle(async () => {
    try {
      const { createMorph } = await import("./edu-art.js?v=1");
      morphs = [...document.querySelectorAll(".morph canvas")].map(canvas => createMorph(canvas, motion)).filter(Boolean);
      document.fonts?.ready.then(() => morphs.forEach(morph => morph.request()));
      update();
      addEventListener("scroll", () => morphs.forEach(morph => morph.request()), { passive: true });
    } catch (error) {
      console.warn("Education drawing unavailable.", error);
    }
  });
}
