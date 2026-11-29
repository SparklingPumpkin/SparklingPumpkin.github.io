import { createGlobePoints } from "./geometry.js";

const TAU = 2 * Math.PI;
const DEG = Math.PI / 180;
const rotationSpeed = TAU / 100000;
const releaseWindow = 100;
const resumeDelay = 1300;
const inertiaDecay = 290;
const maxVelocity = .005;
const stopVelocity = .00007;
const colors = ["#66dbe9", "#6491c6", "#d6f5ff"];
const shades = 12;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createRenderer(canvas, { ambient, interactive, reduced }) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const points = createGlobePoints(matchMedia("(max-width: 650px)").matches ? 5800 : 10200);
  const bins = Array.from({ length: colors.length * shades }, () => []);
  const stars = Array.from({ length: 93 }, (_, index) => [
    (index * .61803399 + .17) % 1,
    (index * .75487767 + .13) % 1,
    .22 + (index * .29996) % .71,
  ]);
  let width = 0;
  let height = 0;
  let radius = 0;
  let yaw = -117 * DEG;
  let pitch = 29 * DEG;
  let yawSpeed = 0;
  let pitchSpeed = 0;
  let resumeAt = 0;
  let visible = true;
  let frame = 0;
  let last = 0;
  let gesture;

  function disc(x, y, size) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, TAU);
  }

  function drawBackground(cx, cy) {
    ctx.clearRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(cx, cy, radius * .26, cx, cy, radius * 1.23);
    glow.addColorStop(0, "#172747");
    glow.addColorStop(.58, "#1725479c");
    glow.addColorStop(1, "#111b3400");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#a4bee4";
    for (const [x, y, size] of stars) {
      ctx.globalAlpha = size * .49;
      ctx.fillRect(x * width, y * height, 1 + size * .3, 1 + size * .3);
    }
    ctx.globalAlpha = 1;
  }

  function drawOrbits(cx, cy, front) {
    for (let lane = 0; lane < 3; lane++) {
      const size = radius * (1.19 + lane * .14);
      const start = front ? 0 : Math.PI;
      ctx.beginPath();
      ctx.ellipse(cx, cy, size, size * (.32 + lane * .025), -.29, start, start + Math.PI);
      ctx.strokeStyle = ["#385e9b", "#6767b0", "#3b4b7f"][lane];
      ctx.globalAlpha = front ? .53 - lane * .12 : .39 - lane * .07;
      ctx.lineWidth = .8;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawGlobe(cx, cy) {
    const haze = ctx.createRadialGradient(cx, cy, radius * .88, cx, cy, radius * 1.21);
    haze.addColorStop(0, "#439cff00");
    haze.addColorStop(.37, "#539fff67");
    haze.addColorStop(.61, "#587ef522");
    haze.addColorStop(1, "#544edd00");
    ctx.fillStyle = haze;
    disc(cx, cy, radius * 1.21);
    ctx.fill();

    const surface = ctx.createRadialGradient(cx - radius * .34, cy - radius * .42, 0, cx, cy, radius * 1.1);
    surface.addColorStop(0, "#153850");
    surface.addColorStop(.65, "#151e3c");
    surface.addColorStop(1, "#0a0e20");
    ctx.fillStyle = surface;
    disc(cx, cy, radius);
    ctx.fill();

    const rim = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    rim.addColorStop(0, "#a6faff");
    rim.addColorStop(.54, "#688fda");
    rim.addColorStop(1, "#6c5bb5");
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.35;
    ctx.stroke();
  }

  function drawPoints(cx, cy) {
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    for (const [x, y, z, color, brightness] of points) {
      const rx = x * cosYaw + z * sinYaw;
      const rz = z * cosYaw - x * sinYaw;
      const ry = y * cosPitch - rz * sinPitch;
      const depth = y * sinPitch + rz * cosPitch;
      if (depth < 0) continue;

      const light = clamp(-rx * .43 + ry * .49 + depth * .58 + .28, 0, 1);
      const underTitle = Math.max(0, 1 - Math.hypot(rx / .83, ry / .23));
      const shade = Math.round(brightness * (.25 + light * .75) * (1 - underTitle * .81) * (shades - 1));
      const size = clamp(radius * .006, .82, 1.6) * (.75 + shade * .065);
      bins[color * shades + shade].push(cx + rx * radius, cy - ry * radius, size);
    }
    for (let color = 0; color < colors.length; color++) {
      ctx.fillStyle = colors[color];
      for (let shade = 0; shade < shades; shade++) {
        const bin = bins[color * shades + shade];
        ctx.globalAlpha = .055 + shade * .076;
        ctx.beginPath();
        for (let i = 0; i < bin.length; i += 3) ctx.rect(bin[i], bin[i + 1], bin[i + 2], bin[i + 2]);
        ctx.fill();
        bin.length = 0;
      }
    }
    ctx.globalAlpha = 1;
  }

  function updateOrientation(time, delta) {
    if (!interactive() || gesture) return;
    if (!reduced() && (yawSpeed || pitchSpeed)) {
      yaw = (yaw + yawSpeed * delta) % TAU;
      pitch = clamp(pitch + pitchSpeed * delta, -1.35, 1.35);
      const decay = Math.exp(-delta / inertiaDecay);
      yawSpeed *= decay;
      pitchSpeed *= decay;
      if (Math.hypot(yawSpeed, pitchSpeed) < stopVelocity) yawSpeed = pitchSpeed = 0;
    } else if (ambient() && time >= resumeAt) {
      yaw = (yaw + rotationSpeed * delta) % TAU;
    }
  }

  function render(time) {
    frame = 0;
    if (!visible || !radius) {
      last = 0;
      return;
    }
    const delta = last ? clamp(time - last, 0, 50) : 0;
    updateOrientation(time, delta);
    last = time;

    const cx = width / 2;
    const cy = height / 2;
    drawBackground(cx, cy);
    drawOrbits(cx, cy, false);
    drawGlobe(cx, cy);
    drawPoints(cx, cy);
    drawOrbits(cx, cy, true);

    if (!gesture && (ambient() || yawSpeed || pitchSpeed)) requestFrame();
    else last = 0;
  }

  function requestFrame() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  function toLocal(event) {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  }

  function onGlobe({ x, y }) {
    return Math.hypot(x - width / 2, y - height / 2) <= radius;
  }

  function nudge(dx, dy) {
    yaw = (yaw + dx) % TAU;
    pitch = clamp(pitch + dy, -1.35, 1.35);
    requestFrame();
  }

  canvas.addEventListener("pointerdown", event => {
    if (!interactive() || !event.isPrimary || event.button !== 0) return;
    const position = toLocal(event);
    if (!onGlobe(position)) return;
    yawSpeed = pitchSpeed = 0;
    const touch = event.pointerType === "touch";
    gesture = {
      id: event.pointerId,
      start: position,
      previous: position,
      samples: [{ ...position, time: event.timeStamp }],
      dragging: !touch,
      touch,
    };
    if (!touch) {
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add("is-grabbing");
    }
  });

  canvas.addEventListener("pointermove", event => {
    if (!interactive() || !event.isPrimary) return;
    const current = toLocal(event);
    canvas.classList.toggle("is-over-globe", onGlobe(current));
    if (gesture?.id !== event.pointerId) return;

    if (!gesture.dragging) {
      const x = Math.abs(current.x - gesture.start.x);
      const y = Math.abs(current.y - gesture.start.y);
      if (y >= 8 && y > x) {
        gesture = undefined;
        requestFrame();
        return;
      }
      if (x < 8 || x <= y * 1.2) return;
      gesture.dragging = true;
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add("is-grabbing");
    }

    const speedX = .0075;
    const speedY = .006;
    nudge((current.x - gesture.previous.x) * speedX, gesture.touch ? 0 : (current.y - gesture.previous.y) * speedY);
    gesture.previous = current;
    gesture.samples.push({ ...current, time: event.timeStamp });
    gesture.samples = gesture.samples.filter(sample => event.timeStamp - sample.time <= releaseWindow);
  });

  function finishGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const first = gesture.samples.find(sample => event.timeStamp - sample.time <= releaseWindow);
    const final = gesture.samples.at(-1);
    const duration = first && final.time - first.time;
    if (event.type === "pointerup" && gesture.dragging && !reduced() && duration > 0) {
      yawSpeed = clamp((final.x - first.x) * .0075 / duration, -maxVelocity, maxVelocity);
      pitchSpeed = gesture.touch ? 0 : clamp((final.y - first.y) * .006 / duration, -maxVelocity, maxVelocity);
    }
    resumeAt = Math.hypot(yawSpeed, pitchSpeed) ? 0 : performance.now() + resumeDelay;
    gesture = undefined;
    canvas.classList.remove("is-grabbing");
    requestFrame();
  }

  canvas.addEventListener("pointerup", finishGesture);
  canvas.addEventListener("pointercancel", finishGesture);
  canvas.addEventListener("lostpointercapture", finishGesture);
  canvas.addEventListener("keydown", event => {
    if (!interactive()) return;
    const delta = {
      ArrowLeft: [-.21, 0], ArrowRight: [.21, 0], ArrowUp: [0, -.17], ArrowDown: [0, .17],
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    yawSpeed = pitchSpeed = 0;
    resumeAt = performance.now() + resumeDelay;
    nudge(...delta);
  });

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    radius = Math.min(width * .334, height * .407);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.7);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    requestFrame();
  }

  function syncMotion() {
    if (!interactive() || reduced()) {
      yawSpeed = pitchSpeed = 0;
      resumeAt = 0;
    }
    if (!interactive()) {
      if (gesture && canvas.hasPointerCapture(gesture.id)) canvas.releasePointerCapture(gesture.id);
      gesture = undefined;
      canvas.classList.remove("is-grabbing", "is-over-globe");
    }
    requestFrame();
  }

  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) last = 0;
      requestFrame();
    }).observe(canvas);
  }
  resize();
  return { resize, syncMotion };
}
