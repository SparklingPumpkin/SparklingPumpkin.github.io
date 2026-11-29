// Go: a 19-line board laid out like a table top in perspective (the far edge
// fades, the near edge runs past the card). The first 20 moves of an
// illustrative opening fall one by one, each with a ripple, and are logged.
const MOVES = ["pd", "dp", "pq", "dd", "fq", "cn", "jp", "qk", "oc", "qf",
  "nd", "qn", "pn", "qo", "po", "rp", "rq", "mq", "cf", "fc"];
const COLUMNS = "ABCDEFGHJKLMNOPQRST";
const STEP = 1.5, HOLD = 5, FADE = 1.2, DROP = .16;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOutBack = t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

export function createGoBoard(canvas, log, motion) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const stones = MOVES.map((move, index) => {
    const i = move.charCodeAt(0) - 97, j = move.charCodeAt(1) - 97;
    return { i, j, black: index % 2 === 0, label: `${COLUMNS[i]}${19 - j}` };
  });
  const lines = stones.map((stone, index) => {
    const line = document.createElement("li");
    line.hidden = true;
    line.textContent = `${String(index + 1).padStart(2, " ")}  ${stone.black ? "●" : "○"}  ${stone.label}`;
    log?.append(line);
    return line;
  });
  let clock = 0, last = 0, frame = 0, visible = false, shown = -1;

  function draw(now) {
    frame = 0;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const dt = last ? Math.min(50, now - last) : 0;
    last = now;
    if (motion.playing) clock += dt / 1000;
    const still = motion.reduced.matches;
    const cycle = MOVES.length * STEP + HOLD + FADE;
    const t = still ? cycle - FADE - .1 : clock % cycle;
    const fade = still ? 1 : 1 - smooth(MOVES.length * STEP + HOLD, cycle, t);
    const placed = Math.min(MOVES.length, Math.floor(t / STEP) + 1);
    if (placed !== shown && log) {
      shown = placed;
      const keep = matchMedia("(max-width: 43rem)").matches ? 6 : MOVES.length;
      lines.forEach((line, index) => {
        line.hidden = index >= placed || index < placed - keep;
        line.classList.toggle("is-latest", index === placed - 1);
        line.style.opacity = index < placed ? clamp(1 - (placed - 1 - index) * .09, .28, 1) : 0;
      });
    }
    log?.style.setProperty("opacity", fade.toFixed(2));

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const wide = width > 640;
    const size = wide ? Math.max(height * 1.25, width * .6) : Math.max(height * .78, width * 1.15);
    const cx = width * (wide ? .64 : .56), cy = height * (wide ? .64 : .62);
    const tilt = 1.0, focal = size * 1.15;
    const project = (i, j, lift = 0) => {
      const x = (i - 9) / 9 * size / 2, z = (9 - j) / 9 * size / 2;
      const k = focal / (focal + z * Math.cos(tilt));
      return [cx + x * k, cy - z * Math.sin(tilt) * k - lift, k];
    };
    // Far rows fade into the background.
    const farFade = k => smooth(.62, .95, k);

    context.lineWidth = 1;
    for (let n = 0; n < 19; n++) {
      for (let s = 0; s < 18; s++) {
        for (const [a, b] of [[project(n, s), project(n, s + 1)], [project(s, n), project(s + 1, n)]]) {
          context.strokeStyle = `rgba(111, 243, 230, ${.085 * farFade((a[2] + b[2]) / 2)})`;
          context.beginPath();
          context.moveTo(a[0], a[1]);
          context.lineTo(b[0], b[1]);
          context.stroke();
        }
      }
    }
    for (const i of [3, 9, 15]) for (const j of [3, 9, 15]) {
      const [x, y, k] = project(i, j);
      context.fillStyle = `rgba(111, 243, 230, ${.42 * farFade(k)})`;
      context.beginPath();
      context.ellipse(x, y, 2.4 * k, 2.4 * k * Math.cos(tilt), 0, 0, Math.PI * 2);
      context.fill();
    }
    const cell = size / 18;
    stones.forEach((stone, index) => {
      const age = t - index * STEP;
      if (age < 0) return;
      const drop = still ? 1 : easeOutBack(clamp(age / DROP, 0, 1));
      const [gx, gy, k] = project(stone.i, stone.j);
      const lift = (1 - drop) * 8;
      const rx = cell * .47 * k, ry = rx * Math.cos(tilt) * 1.25;
      const alpha = clamp(age / .06, 0, 1) * fade * farFade(k);
      // Ripple once the stone has landed.
      const ring = age - DROP;
      if (!still && ring > 0 && ring < 1.6) {
        const r = cell * k * (.55 + ring * 2);
        context.strokeStyle = `rgba(111, 243, 230, ${.38 * (1 - ring / 1.6) * fade})`;
        context.beginPath();
        context.ellipse(gx, gy, r, r * Math.cos(tilt), 0, 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = alpha;
      // Contact shadow, softer while the stone is still in the air.
      context.fillStyle = `rgba(0, 0, 0, ${.45 - lift * .03})`;
      context.beginPath();
      context.ellipse(gx + rx * .12, gy + ry * .35, rx * (1 + lift * .02), ry * .9, 0, 0, Math.PI * 2);
      context.fill();
      const x = gx, y = gy - lift;
      const body = context.createRadialGradient(x - rx * .3, y - ry * .55, rx * .08, x, y, rx * 1.05);
      if (stone.black) { body.addColorStop(0, "#2a2f3a"); body.addColorStop(.45, "#12151c"); body.addColorStop(1, "#0b0d12"); }
      else { body.addColorStop(0, "#fffaf0"); body.addColorStop(.55, "#e9e4da"); body.addColorStop(1, "#a9a49c"); }
      context.fillStyle = body;
      context.beginPath();
      context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
      context.lineWidth = 1;
      context.strokeStyle = stone.black ? "rgba(255, 255, 255, .18)" : "rgba(255, 248, 235, .5)";
      context.stroke();
      if (stone.black) {
        // A cool white highlight arc across the top of a black stone.
        context.strokeStyle = "rgba(225, 240, 255, .5)";
        context.lineWidth = Math.max(1, rx * .12);
        context.beginPath();
        context.ellipse(x, y, rx * .72, ry * .62, 0, Math.PI * 1.12, Math.PI * 1.62);
        context.stroke();
      }
      context.globalAlpha = 1;
    });
    if (motion.playing && visible && !document.hidden) frame = requestAnimationFrame(draw);
    else last = 0;
  }
  const request = () => { if (!frame) frame = requestAnimationFrame(draw); };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; request(); }).observe(canvas);
  new ResizeObserver(request).observe(canvas);
  motion.subscribe(() => { last = 0; request(); });
  request();
}
