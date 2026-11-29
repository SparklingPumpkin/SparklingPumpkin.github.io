// Digital drawing: an ensō painted by a procedural brush (heavy start, dry
// brush at the end, ink bleeding into the paper) on a loop, until the reader
// moves a pointer or finger into the card; then the ink follows them.
import { seeded } from "./mat4.js?v=1";

const DRAW = 2.4, HOLD = 3, FADE = 1, REST = 4000, LIFE = 2000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ink = (t, alpha) => `rgba(${Math.round(243 - 38 * t)}, ${Math.round(238 - 49 * t)}, ${Math.round(230 + 25 * t)}, ${alpha})`;

function fit(canvas, context) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [w, h];
}

export function createEnso(canvas, motion) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const random = seeded(8);
  const BRISTLES = 30;
  const bristles = Array.from({ length: BRISTLES }, (_, i) => ({
    offset: (i / (BRISTLES - 1)) * 2 - 1 + (random() - .5) * .05,
    drain: .55 + random() * 1.1,          // how fast this bristle runs dry
    width: .5 + random() * 1.2,
    wave: 6 + random() * 14,
    phase: random() * 6.28,
  }));
  const wobble = random() * 6;
  let clock = 0, last = 0, frame = 0, drawn = 0, active = true, visible = false;

  const shape = (t, w, h) => {
    const cx = w * .5, cy = h * .5, radius = Math.min(w, h) * .32;
    const angle = -1.75 + t * Math.PI * 1.86;  // leaves a gap where the brush lifts
    const r = radius * (1 + .03 * Math.sin(angle * 2 + wobble) + .012 * Math.sin(angle * 5 + wobble * 2));
    return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r, nx: Math.cos(angle), ny: Math.sin(angle), radius };
  };
  // Brush width: pressed hard at the start, lifting off at the end.
  const pressure = t => (t < .05 ? .8 + t * 8 : 1.2 - .55 * t) * (t > .9 ? 1 - (t - .9) * 6 : 1);

  function paint(from, to, w, h) {
    context.lineCap = "round";
    context.shadowColor = "rgba(205, 189, 255, .35)";
    context.shadowBlur = 6;            // ink bleeding into the paper
    for (let t = from; t < to; t += .0025) {
      const a = shape(t, w, h), b = shape(Math.min(to, t + .0025), w, h);
      const half = a.radius * .13 * pressure(t);
      // The wet body of the stroke; it thins out as the brush dries.
      const body = clamp(1 - t * 1.25, 0, 1);
      if (body > .02) {
        context.strokeStyle = ink(t, .16 * body);
        context.lineWidth = half * 2 * (.75 + .25 * body);
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.stroke();
      }
      for (const bristle of bristles) {
        const load = clamp(1.15 - t * bristle.drain - Math.max(0, t - .55) * 1.4, 0, 1);
        if (load < .08 || random() < .04 + (1 - load) * .25) continue;  // dry gaps: paper shows through
        const o = (bristle.offset + Math.sin(t * bristle.wave + bristle.phase) * .06) * half;
        context.strokeStyle = ink(t, (.18 + load * .5) * (.75 + random() * .25));
        context.lineWidth = bristle.width * (.5 + load * .9);
        context.beginPath();
        context.moveTo(a.x + a.nx * o, a.y + a.ny * o);
        context.lineTo(b.x + b.nx * o, b.y + b.ny * o);
        context.stroke();
      }
    }
    context.shadowBlur = 0;
  }

  function bloom(t, w, h) {
    const { x, y, radius } = shape(0, w, h);
    const r = radius * (.12 + .1 * Math.min(1, t / 1.2));
    const g = context.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(243, 238, 230, .14)");
    g.addColorStop(1, "rgba(205, 189, 255, 0)");
    // "lighten" lets the blot spread without building up frame after frame.
    context.globalCompositeOperation = "lighten";
    context.fillStyle = g;
    context.fillRect(x - r, y - r, r * 2, r * 2);
    context.globalCompositeOperation = "source-over";
  }

  function step(now) {
    frame = 0;
    const [w, h] = fit(canvas, context);
    if (!w || !h) return;
    const dt = last ? Math.min(50, now - last) : 0;
    last = now;
    if (motion.reduced.matches) {
      context.clearRect(0, 0, w, h);
      paint(0, 1, w, h);
      canvas.style.opacity = 1;
      return;
    }
    if (motion.playing && active) clock += dt / 1000;
    const cycle = DRAW + HOLD + FADE;
    const t = clock % cycle;
    if (t < dt / 1000 || drawn > t / DRAW + .001) { context.clearRect(0, 0, w, h); drawn = 0; }
    const target = Math.min(1, t / DRAW);
    if (target > drawn) { paint(drawn, target, w, h); if (t < 1.4) bloom(t, w, h); drawn = target; }
    canvas.style.opacity = t > DRAW + HOLD ? (1 - (t - DRAW - HOLD) / FADE).toFixed(3) : 1;
    if (active && motion.playing && visible && !document.hidden) frame = requestAnimationFrame(step);
    else last = 0;
  }
  const request = () => { if (!frame) frame = requestAnimationFrame(step); };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; request(); }).observe(canvas);
  new ResizeObserver(() => { drawn = 1.1; request(); }).observe(canvas);
  motion.subscribe(() => { last = 0; request(); });
  request();
  return {
    stop() { active = false; canvas.style.opacity = 0; },
    resume() { active = true; clock = 0; drawn = 1.1; canvas.style.opacity = 1; request(); },
  };
}
// The follow brush: thins with speed (or uses pen pressure) and dries in 2 s.
// Entering the card hands the canvas over from the ensō demo.
export function createInk(area, canvas, motion, demo) {
  const context = canvas.getContext("2d");
  if (!context || motion.reduced.matches) return null;
  const points = [];
  let frame = 0, width = 10, resume = 0;

  const take = () => {
    clearTimeout(resume);
    demo?.stop();
    area.classList.add("is-drawing");
  };
  area.addEventListener("pointerenter", take);
  area.addEventListener("pointerdown", take);
  area.addEventListener("pointerleave", () => {
    if (points.length) points.at(-1).end = true;
    clearTimeout(resume);
    resume = setTimeout(() => demo?.resume(), REST);
  });
  area.addEventListener("pointermove", event => {
    if (motion.reduced.matches) return;
    take();
    const rect = canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top, t: performance.now() };
    const previous = points.at(-1);
    if (previous && !previous.end && point.t - previous.t < 400) {
      const speed = Math.hypot(point.x - previous.x, point.y - previous.y) / Math.max(1, point.t - previous.t);
      const force = event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 1 / (1 + speed * 1.6);
      width += (2 + 12 * force - width) * .35;
      point.w = width;
      point.joined = true;
    } else point.w = width = 6;
    points.push(point);
    if (!frame) frame = requestAnimationFrame(draw);
  }, { passive: true });

  function draw(now) {
    frame = 0;
    const [w, h] = fit(canvas, context);
    while (points.length && now - points[0].t > LIFE) points.shift();
    context.clearRect(0, 0, w, h);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.shadowColor = "rgba(205, 189, 255, .5)";
    context.shadowBlur = 10;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (!b.joined || a.end) continue;
      const age = (now - b.t) / LIFE;
      context.strokeStyle = ink(age, (1 - age) * .85);
      context.lineWidth = Math.max(.5, b.w * (1 - age * .6));
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    if (points.length) frame = requestAnimationFrame(draw);
  }
  return { points };
}
