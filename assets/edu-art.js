// Education drawing: mathematical symbols drift apart and condense into a
// small neural network as the reader moves from the first stop to the
// second. Decorative; driven by scroll progress, with a gentle idle motion.
import { seeded } from "./mat4.js?v=1";

const TOKENS = ["∫", "∑", "∂", "∇", "λ", "π", "θ", "μ", "σ", "∞", "f(x)", "x²", "lim", "dx", "ℝⁿ", "≈"];
const LAYERS = [3, 5, 5, 3];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createMorph(canvas, motion) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const random = seeded(2020);
  const nodes = [];
  LAYERS.forEach((count, layer) => {
    for (let i = 0; i < count; i++) nodes.push({ bx: (layer + .5) / LAYERS.length, by: (i + .5) / count, layer });
  });
  nodes.forEach((node, index) => {
    node.ax = .1 + random() * .8;
    node.ay = .08 + random() * .84;
    node.token = TOKENS[index % TOKENS.length];
    node.size = 18 + random() * 16;
    node.phase = random() * Math.PI * 2;
  });
  const edges = [];
  for (let a = 0; a < nodes.length; a++) {
    for (let b = 0; b < nodes.length; b++) if (nodes[b].layer === nodes[a].layer + 1) edges.push([a, b, random()]);
  }
  let progress = 0, clock = 0, last = 0, frame = 0;

  function draw(now) {
    frame = 0;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    const dt = last ? Math.min(50, now - last) : 0;
    last = now;
    if (motion.playing) clock += dt / 1000;
    const p = motion.reduced.matches ? 1 : progress;
    const morph = smooth(.18, .82, p);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const pad = Math.min(width, height) * .08;
    const place = node => {
      const float = (1 - morph) * 6;
      return [pad + (width - 2 * pad) * (node.ax + (node.bx - node.ax) * morph) + Math.sin(clock * .6 + node.phase) * float,
        pad + (height - 2 * pad) * (node.ay + (node.by - node.ay) * morph) + Math.cos(clock * .5 + node.phase) * float];
    };
    const points = nodes.map(place);

    const edgeAlpha = smooth(.45, .9, p) * .32;
    if (edgeAlpha > .005) {
      context.lineWidth = 1;
      context.strokeStyle = `rgba(138, 180, 255, ${edgeAlpha})`;
      context.beginPath();
      for (const [a, b] of edges) { context.moveTo(...points[a]); context.lineTo(...points[b]); }
      context.stroke();
      // Signals travel forward through the network once it has formed.
      const signal = smooth(.7, 1, p);
      if (signal > 0) {
        context.fillStyle = `rgba(200, 255, 248, ${signal * .9})`;
        for (const [a, b, seed] of edges) {
          if (seed > .35) continue;
          const t = (clock * .45 + seed * 7) % 1;
          context.beginPath();
          context.arc(points[a][0] + (points[b][0] - points[a][0]) * t, points[a][1] + (points[b][1] - points[a][1]) * t, 1.6, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
    const glyphAlpha = 1 - smooth(.3, .68, p);
    const nodeAlpha = smooth(.38, .78, p);
    context.textAlign = "center";
    context.textBaseline = "middle";
    nodes.forEach((node, index) => {
      const [x, y] = points[index];
      if (glyphAlpha > .01) {
        const size = node.size * (1 - .55 * morph);
        context.font = `italic ${size.toFixed(1)}px "Instrument Serif", "Cambria Math", "STIX Two Math", "Times New Roman", serif`;
        context.fillStyle = `rgba(200, 214, 236, ${glyphAlpha * .8})`;
        context.fillText(node.token, x, y);
      }
      if (nodeAlpha > .01) {
        const glow = context.createRadialGradient(x, y, 0, x, y, 12);
        glow.addColorStop(0, `rgba(111, 243, 230, ${nodeAlpha * .45})`);
        glow.addColorStop(1, "rgba(111, 243, 230, 0)");
        context.fillStyle = glow;
        context.fillRect(x - 12, y - 12, 24, 24);
        context.fillStyle = `rgba(214, 255, 250, ${nodeAlpha})`;
        context.beginPath();
        context.arc(x, y, 3.2, 0, Math.PI * 2);
        context.fill();
      }
    });
    if (motion.playing && visible() && !document.hidden) frame = requestAnimationFrame(draw);
    else last = 0;
  }
  const visible = () => canvas.offsetParent !== null && canvas.getBoundingClientRect().bottom > 0 && canvas.getBoundingClientRect().top < innerHeight;
  const request = () => { if (!frame) frame = requestAnimationFrame(draw); };
  motion.subscribe(() => { last = 0; request(); });
  new ResizeObserver(request).observe(canvas);
  request();
  return { setProgress(value) { progress = value; request(); }, request };
}
