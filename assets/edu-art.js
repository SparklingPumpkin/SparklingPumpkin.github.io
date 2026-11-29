// Education drawing: mathematical symbols float, then fly along arcs into a
// strict 3-5-5-3 network as the reader moves from the first stop to the
// second. Once formed, a pulse crosses the network layer by layer every 1.6 s.
import { seeded } from "./mat4.js?v=1";

const TOKENS = ["∫", "∑", "∂", "∇", "λ", "π", "θ", "μ", "σ", "∞", "f(x)", "x²", "lim", "dx", "ℝⁿ", "≈"];
const LAYERS = [3, 5, 5, 3];
const FONT = '"Distill Math", "Cambria Math", "STIX Two Math", serif';
const PULSE = 1.6;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createMorph(canvas, motion) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const random = seeded(2020);
  // Network geometry in a unit box: equal column spacing, nodes evenly spaced
  // and centred in each column. The network fills about 70% of the box.
  const nodes = [];
  LAYERS.forEach((count, layer) => {
    for (let i = 0; i < count; i++) {
      nodes.push({ layer, bx: .15 + .7 * layer / (LAYERS.length - 1), by: .5 + (i - (count - 1) / 2) * .14 });
    }
  });
  nodes.forEach((node, index) => {
    node.ax = .08 + random() * .84;
    node.ay = .06 + random() * .88;
    node.token = TOKENS[index];
    node.tier = index % 3;                      // three sizes for depth
    node.phase = random() * Math.PI * 2;
    node.bend = (random() < .5 ? -1 : 1) * (.12 + random() * .14);
  });
  const edges = [];
  for (let a = 0; a < nodes.length; a++) {
    for (let b = 0; b < nodes.length; b++) if (nodes[b].layer === nodes[a].layer + 1) edges.push([a, b]);
  }
  let progress = 0, clock = 0, last = 0, frame = 0;
  document.fonts?.load(`italic 24px ${FONT}`, TOKENS.join("")).then(() => request());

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
    const morph = smooth(.15, .8, p);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const side = Math.min(width, height * 1.15);
    const ox = (width - side) / 2, oy = (height - side / 1.15) / 2;
    const toScreen = (x, y) => [ox + x * side, oy + y * side / 1.15];

    // Each symbol flies along a quadratic arc from its float to its node.
    const points = nodes.map(node => {
      const float = (1 - morph) * 4;
      const ax = node.ax + Math.sin(clock * .5 + node.phase) * float / side;
      const ay = node.ay + Math.cos(clock * .42 + node.phase) * float / side;
      const cx = (ax + node.bx) / 2 - (node.by - ay) * node.bend * 2;
      const cy = (ay + node.by) / 2 + (node.bx - ax) * node.bend * 2;
      const t = morph, u = 1 - t;
      return toScreen(u * u * ax + 2 * u * t * cx + t * t * node.bx, u * u * ay + 2 * u * t * cy + t * t * node.by);
    });

    const formed = smooth(.79, .95, p);   // edges only once the symbols have landed
    const cycle = (clock % PULSE) / PULSE * (LAYERS.length - 1);  // 0..3 across the three gaps
    if (formed > .01) {
      context.lineWidth = .8;
      context.strokeStyle = `rgba(138, 180, 255, ${.12 * formed})`;
      context.beginPath();
      for (const [a, b] of edges) { context.moveTo(...points[a]); context.lineTo(...points[b]); }
      context.stroke();
      // The pulse: a short bright streak runs along every edge of the active
      // gap, fading in and out so the streaks never pile up at a node.
      const gap = Math.floor(cycle), along = cycle - gap;
      const head = Math.min(1, along * 1.1), back = Math.max(0, head - .16);
      context.lineWidth = 1.2;
      context.strokeStyle = `rgba(214, 255, 250, ${.75 * formed * Math.pow(Math.sin(Math.PI * Math.min(1, along * 1.05)), .8)})`;
      context.beginPath();
      for (const [a, b] of edges) {
        if (nodes[a].layer !== gap) continue;
        const dx = points[b][0] - points[a][0], dy = points[b][1] - points[a][1];
        context.moveTo(points[a][0] + dx * back, points[a][1] + dy * back);
        context.lineTo(points[a][0] + dx * head, points[a][1] + dy * head);
      }
      context.stroke();
    }

    // Symbols keep their full shape in flight and only collapse into the
    // node in the last few percent of the journey.
    const shrink = smooth(.74, .8, p);
    const glyphs = 1 - smooth(.77, .8, p);
    const dots = smooth(.75, .82, p);
    context.textAlign = "center";
    context.textBaseline = "middle";
    nodes.forEach((node, index) => {
      const [x, y] = points[index];
      if (glyphs > .01) {
        const size = [15, 22, 32][node.tier] * (1 - .85 * shrink);
        context.font = `italic ${size.toFixed(1)}px ${FONT}`;
        context.shadowColor = "rgba(111, 243, 230, .55)";
        context.shadowBlur = 8 + node.tier * 3;
        context.fillStyle = `rgba(214, 228, 245, ${glyphs * [.45, .65, .85][node.tier]})`;
        context.fillText(node.token, x, y);
        context.shadowBlur = 0;
      }
      if (dots > .01) {
        // A node lights when the pulse reaches its layer, then fades.
        const since = (cycle - node.layer + LAYERS.length) % LAYERS.length;
        const lit = formed * Math.exp(-since * 2.4);
        const radius = 2.6 + lit * 1.6;
        const glow = context.createRadialGradient(x, y, 0, x, y, 10 + lit * 8);
        glow.addColorStop(0, `rgba(111, 243, 230, ${dots * (.25 + lit * .5)})`);
        glow.addColorStop(1, "rgba(111, 243, 230, 0)");
        context.fillStyle = glow;
        context.fillRect(x - 20, y - 20, 40, 40);
        context.fillStyle = `rgba(${Math.round(190 + 40 * lit)}, 250, 246, ${dots})`;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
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
