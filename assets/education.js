// Education: a light travels an S-shaped track from the first stop to the
// second as the reader scrolls (stroke-dashoffset follows progress), with a
// comet tail that grows with scroll speed. The drawing beside it turns
// formulas into a network, and the graph paper behind bends into a surface.
import { motion, idle } from "./section.js?v=2";

const path = document.querySelector(".orbit-path");
const svg = path?.querySelector(".track");
const [base, glow, lit] = svg ? [".track-base", ".track-glow", ".track-lit"].map(s => svg.querySelector(s)) : [];
const dot = svg?.querySelector(".track-dot");
const halo = svg?.querySelector(".track-halo");
const tail = svg?.querySelector(".track-tail");
const markers = [...document.querySelectorAll(".stop-marker")];
const NS = "http://www.w3.org/2000/svg";
const TAIL = 7;
let length = 0, progress = 0, frame = 0, lastY = scrollY, tailLength = 0, morphs = [], paper;

for (let i = 0; i < TAIL && tail; i++) tail.append(document.createElementNS(NS, "circle"));

function layout() {
  if (!svg || markers.length < 2) return;
  const box = svg.getBoundingClientRect();
  const [a, b] = markers.map(marker => {
    const r = marker.getBoundingClientRect();
    return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
  });
  // A soft S: control points ±c give a maximum lateral offset of ~0.29c.
  const offset = Math.min(24, box.width * .4);
  const c = offset / .289;
  const h = b[1] - a[1];
  const d = `M ${a[0]} ${a[1]} C ${a[0] + c} ${a[1] + h / 3}, ${b[0] - c} ${a[1] + 2 * h / 3}, ${b[0]} ${b[1]}`;
  [base, glow, lit].forEach(p => p.setAttribute("d", d));
  length = lit.getTotalLength();
  for (const p of [glow, lit]) p.style.strokeDasharray = `${length} ${length}`;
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
  const at = length * progress;
  for (const p of [glow, lit]) p.style.strokeDashoffset = `${length - at}`;
  const point = lit.getPointAtLength(at);
  for (const c of [dot, halo]) { c.setAttribute("cx", point.x); c.setAttribute("cy", point.y); }
  // Tail length follows scroll speed and retracts when the page is still.
  const speed = Math.abs(scrollY - lastY);
  lastY = scrollY;
  const goal = motion.reduced.matches ? 0 : Math.min(70, speed * 2.2);
  tailLength += (goal - tailLength) * (goal > tailLength ? .5 : .12);
  [...tail.children].forEach((circle, i) => {
    const t = (i + 1) / TAIL;
    const p = lit.getPointAtLength(Math.max(0, at - tailLength * t));
    circle.setAttribute("cx", p.x);
    circle.setAttribute("cy", p.y);
    circle.setAttribute("r", (3.4 * (1 - t * .75)).toFixed(2));
    circle.setAttribute("opacity", (tailLength > 1 ? .55 * (1 - t) : 0).toFixed(2));
  });
  morphs.forEach(morph => morph.setProgress(progress));
  paper?.draw(progress);
  if (tailLength > .5) frame = requestAnimationFrame(update);
}
const request = () => { if (!frame) frame = requestAnimationFrame(update); };

// Graph paper: a faint 40 px grid that bends into a perspective surface.
function createPaper(canvas) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  return {
    draw(p) {
      const width = innerWidth, height = innerHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      context.strokeStyle = "rgba(255, 255, 255, .03)";
      context.lineWidth = 1;
      const bend = p * p * (3 - 2 * p);
      const tilt = bend * .55, focal = 900;
      const project = (x, y) => {
        // Bowl the plane, tilt it away, then project in perspective.
        const u = (x - width / 2) / (width / 2), v = (y - height / 2) / (height / 2);
        const z = bend * 220 * (u * u + .5 * v * v);
        const ry = (y - height / 2) * Math.cos(tilt) - z * Math.sin(tilt);
        const rz = (y - height / 2) * Math.sin(tilt) + z * Math.cos(tilt) + 0;
        const k = focal / (focal + rz);
        return [width / 2 + (x - width / 2) * k, height / 2 + ry * k];
      };
      const step = 40, seg = 24;
      context.beginPath();
      for (let x = (width / 2) % step; x <= width; x += step) {
        for (let i = 0; i <= seg; i++) { const [px, py] = project(x, height * i / seg); i ? context.lineTo(px, py) : context.moveTo(px, py); }
      }
      for (let y = (height / 2) % step; y <= height; y += step) {
        for (let i = 0; i <= seg; i++) { const [px, py] = project(width * i / seg, y); i ? context.lineTo(px, py) : context.moveTo(px, py); }
      }
      context.stroke();
    },
  };
}

if (path) {
  paper = createPaper(document.querySelector(".graph-paper"));
  layout();
  addEventListener("scroll", request, { passive: true });
  addEventListener("resize", () => paper?.draw(progress));
  new ResizeObserver(layout).observe(path);
  document.fonts?.ready.then(layout);
  motion.reduced.addEventListener("change", request);
  idle(async () => {
    try {
      const { createMorph } = await import("./edu-art.js?v=5");
      morphs = [...document.querySelectorAll(".morph canvas")].map(canvas => createMorph(canvas, motion)).filter(Boolean);
      update();
      addEventListener("scroll", () => morphs.forEach(morph => morph.request()), { passive: true });
    } catch (error) {
      console.warn("Education drawing unavailable.", error);
    }
  });
}
