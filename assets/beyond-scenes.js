// Beyond Research effects. Go: a faint 19-line board in perspective where the
// first 20 moves of an opening are placed slowly, each with a ripple. Drawing:
// an ink stroke that follows the pointer, thins with speed, and dries in 2 s.

// A plausible opening (illustrative, not a specific recorded game).
const MOVES = ["pd", "dp", "pq", "dd", "fq", "cn", "jp", "qk", "oc", "qf",
  "nd", "qn", "pn", "qo", "po", "rp", "rq", "mq", "cf", "fc"];
const STEP = 1.5, HOLD = 5, FADE = 1.2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createGoBoard(canvas, motion) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const stones = MOVES.map((move, index) => ({ i: move.charCodeAt(0) - 97, j: move.charCodeAt(1) - 97, black: index % 2 === 0 }));
  let clock = 0, last = 0, frame = 0, visible = false;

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
    const t = still ? MOVES.length * STEP + 1 : clock % cycle;
    const fade = still ? 1 : 1 - smooth(MOVES.length * STEP + HOLD, cycle, t);

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const wide = width > 640;
    const size = Math.min(wide ? width * .46 : width * .86, height * .9);
    const cx = wide ? width * .66 : width * .5, cy = height * (wide ? .5 : .56);
    const tilt = 1.0, focal = size * 2.2;
    const project = (i, j, lift = 0) => {
      const x = (i - 9) / 9 * size / 2, z = (j - 9) / 9 * size / 2;
      const depth = z * Math.cos(tilt) + focal;
      const k = focal / depth;
      return [cx + x * k, cy - (z * Math.sin(tilt) + lift) * k, k];
    };

    context.lineWidth = 1;
    for (let n = 0; n < 19; n++) {
      for (const [a, b] of [[project(n, 0), project(n, 18)], [project(0, n), project(18, n)]]) {
        context.strokeStyle = `rgba(200, 190, 240, ${.05 + .035 * a[2]})`;
        context.beginPath();
        context.moveTo(a[0], a[1]);
        context.lineTo(b[0], b[1]);
        context.stroke();
      }
    }
    context.fillStyle = "rgba(200, 190, 240, .18)";
    for (const i of [3, 9, 15]) for (const j of [3, 9, 15]) {
      const [x, y, k] = project(i, j);
      context.beginPath();
      context.ellipse(x, y, 2 * k, 2 * k * Math.cos(tilt), 0, 0, Math.PI * 2);
      context.fill();
    }

    const cell = size / 18;
    stones.forEach((stone, index) => {
      const placed = t - index * STEP;
      if (placed < 0) return;
      const drop = still ? 1 : smooth(0, .45, placed);
      const [x, y, k] = project(stone.i, stone.j, (1 - drop) * cell * 1.4);
      // Ripple across the board where the stone lands.
      if (!still && placed < 1.6) {
        const r = cell * (.5 + placed * 1.8) * k;
        context.strokeStyle = `rgba(180, 160, 255, ${.4 * (1 - placed / 1.6) * fade})`;
        context.beginPath();
        context.ellipse(project(stone.i, stone.j)[0], project(stone.i, stone.j)[1], r, r * Math.cos(tilt), 0, 0, Math.PI * 2);
        context.stroke();
      }
      const rx = cell * .46 * k, ry = rx * Math.cos(tilt) * 1.15;
      const body = context.createRadialGradient(x - rx * .35, y - ry * .5, rx * .1, x, y, rx);
      if (stone.black) { body.addColorStop(0, "#3a3550"); body.addColorStop(1, "#07080f"); }
      else { body.addColorStop(0, "#f4f6fb"); body.addColorStop(1, "#9aa3b8"); }
      context.globalAlpha = drop * fade * .9;
      context.fillStyle = body;
      context.beginPath();
      context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = stone.black ? "rgba(180, 140, 255, .35)" : "rgba(255, 255, 255, .35)";
      context.stroke();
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
const LIFE = 2000;

export function createInk(area, canvas, motion) {
  const context = canvas.getContext("2d");
  if (!context || motion.reduced.matches) return null;
  const points = [];
  let frame = 0, width = 10;

  area.addEventListener("pointermove", event => {
    if (motion.reduced.matches) return;
    const rect = canvas.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top, t: performance.now() };
    const previous = points.at(-1);
    if (previous && point.t - previous.t < 400) {
      const speed = Math.hypot(point.x - previous.x, point.y - previous.y) / Math.max(1, point.t - previous.t);
      // Faster strokes thin out, like a brush lifted off the tablet; a pen's
      // real pressure takes over when it is reported.
      const pressure = event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 1 / (1 + speed * 1.6);
      width += (2 + 12 * pressure - width) * .35;
      point.w = width;
      point.joined = true;
    } else point.w = width = 6;
    points.push(point);
    if (!frame) frame = requestAnimationFrame(draw);
  }, { passive: true });
  area.addEventListener("pointerleave", () => { if (points.length) points.at(-1).end = true; });

  function draw(now) {
    frame = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    while (points.length && now - points[0].t > LIFE) points.shift();
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, w, h);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.shadowColor = "rgba(180, 140, 255, .55)";
    context.shadowBlur = 10;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (!b.joined || a.end) continue;
      const age = (now - b.t) / LIFE;
      // Ink dries: it thins and fades over two seconds.
      context.strokeStyle = `rgba(214, 200, 255, ${(1 - age) * .85})`;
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
