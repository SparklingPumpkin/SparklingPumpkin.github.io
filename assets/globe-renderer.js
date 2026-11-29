import { createGlobeSurface } from "./globe-surface.js?v=1";

const TAU = Math.PI * 2;
const rotation = TAU / 100000;
const velocityWindow = 100;
const maxVelocity = .0028;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function createRenderer(canvas, { ambient, interactive, onGesture }) {
  const context = canvas.getContext("2d");
  if (!context) return null;

  const surface = createGlobeSurface();
  const sky = document.createElement("canvas");
  const skyContext = sky.getContext("2d");
  let width = 0;
  let height = 0;
  let radius = 0;
  let yaw = 106 * Math.PI / 180;
  let pitch = 21 * Math.PI / 180;
  let yawSpeed = rotation;
  let pitchSpeed = 0;
  let resumeAt = 0;
  let visible = true;
  let frame = 0;
  let last = 0;
  let gesture;

  function wrapYaw(angle) {
    return angle % TAU;
  }

  function tilt(angle) {
    return clamp(angle, -.92, .92);
  }

  function paintSky(scale) {
    sky.width = canvas.width;
    sky.height = canvas.height;
    skyContext.setTransform(scale, 0, 0, scale, 0, 0);
    const glow = skyContext.createRadialGradient(width / 2, height / 2, radius * .55,
      width / 2, height / 2, radius * 1.57);
    glow.addColorStop(0, "#152d3c");
    glow.addColorStop(.42, "#142538a3");
    glow.addColorStop(1, "#0e172400");
    skyContext.fillStyle = glow;
    skyContext.fillRect(0, 0, width, height);
    skyContext.fillStyle = "#c6e1ee";
    for (let index = 0; index < 136; index++) {
      const x = ((index * .61803399 + .17) % 1) * width;
      const y = ((index * .75487767 + .13) % 1) * height;
      const importance = ((index * .38961 + .23) % 1);
      const fade = Math.sin(Math.PI * x / width) * Math.sin(Math.PI * y / height);
      const size = importance > .965 ? 1.55 : .55 + importance * .6;
      skyContext.globalAlpha = (.13 + importance * .53) * fade;
      skyContext.fillRect(x, y, size, size);
    }
    skyContext.globalAlpha = 1;
  }

  function paint() {
    context.clearRect(0, 0, width, height);
    context.drawImage(sky, 0, 0, width, height);
    surface.paint(context, width / 2, height / 2, radius, yaw, pitch);
  }

  function render(time) {
    frame = 0;
    if (!visible || !radius) {
      last = 0;
      return;
    }
    const delta = last ? clamp(time - last, 0, 45) : 0;
    if (!gesture && ambient() && time >= resumeAt) {
      const decay = Math.exp(-delta / 325);
      const travel = 325 * (1 - decay);
      const drift = yawSpeed - rotation;
      yaw = wrapYaw(yaw + rotation * delta + drift * travel);
      yawSpeed = rotation + drift * decay;
      const nextPitch = tilt(pitch + pitchSpeed * travel);
      pitchSpeed = Math.abs(pitchSpeed) < .000025 || nextPitch === pitch ? 0 : pitchSpeed * decay;
      pitch = nextPitch;
    }
    last = time;
    paint();
    if (!gesture && ambient()) requestFrame();
    else last = 0;
  }

  function requestFrame() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  function onGlobe(event) {
    const { left, top } = canvas.getBoundingClientRect();
    return Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2) <= radius;
  }

  function beginDrag(id) {
    canvas.setPointerCapture(id);
    canvas.classList.add("is-grabbing");
    onGesture();
  }

  canvas.addEventListener("pointerdown", event => {
    if (!interactive() || !event.isPrimary || event.button !== 0 || !onGlobe(event)) return;
    const touch = event.pointerType === "touch";
    yawSpeed = pitchSpeed = 0;
    const point = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    gesture = { id: event.pointerId, touch, dragging: !touch, samples: [point] };
    if (!touch) beginDrag(event.pointerId);
  });

  canvas.addEventListener("pointermove", event => {
    if (!interactive() || !event.isPrimary) return;
    if (event.pointerType !== "touch") canvas.classList.toggle("is-over-globe", onGlobe(event));
    if (gesture?.id !== event.pointerId) return;
    const point = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    const previous = gesture.samples.at(-1);
    if (!gesture.dragging) {
      const dx = Math.abs(point.x - previous.x);
      const dy = Math.abs(point.y - previous.y);
      if (dy > 7 && dy > dx) {
        gesture = undefined;
        requestFrame();
        return;
      }
      if (dx < 7 || dx < 1.2 * dy) return;
      gesture.dragging = true;
      beginDrag(event.pointerId);
    }
    yaw = wrapYaw(yaw - (point.x - previous.x) / radius);
    if (!gesture.touch) pitch = tilt(pitch + (point.y - previous.y) / radius);
    gesture.samples.push(point);
    gesture.samples = gesture.samples.filter(sample => point.time - sample.time <= velocityWindow);
    requestFrame();
  });

  function finishGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const previous = gesture.samples.at(-1);
    const start = gesture.samples.find(sample => event.timeStamp - sample.time <= velocityWindow);
    const duration = start && event.timeStamp - start.time;
    if (event.type === "pointerup" && gesture.dragging && ambient() && duration > 10) {
      yawSpeed = clamp((start.x - previous.x) / radius / duration, -maxVelocity, maxVelocity);
      pitchSpeed = gesture.touch ? 0 : clamp((previous.y - start.y) / radius / duration, -maxVelocity, maxVelocity);
    }
    resumeAt = performance.now();
    if (Math.hypot(yawSpeed, pitchSpeed) < .00028) {
      yawSpeed = pitchSpeed = 0;
      resumeAt += 450;
    }
    gesture = undefined;
    canvas.classList.remove("is-grabbing");
    requestFrame();
  }

  canvas.addEventListener("pointerup", finishGesture);
  canvas.addEventListener("pointercancel", finishGesture);
  canvas.addEventListener("lostpointercapture", finishGesture);
  canvas.addEventListener("pointerleave", () => canvas.classList.remove("is-over-globe"));
  canvas.addEventListener("keydown", event => {
    const nudge = { ArrowLeft: [.17, 0], ArrowRight: [-.17, 0], ArrowUp: [0, -.14], ArrowDown: [0, .14] }[event.key];
    if (!nudge || !interactive()) return;
    event.preventDefault();
    yaw = wrapYaw(yaw + nudge[0]);
    pitch = tilt(pitch + nudge[1]);
    yawSpeed = pitchSpeed = 0;
    resumeAt = performance.now() + 700;
    onGesture();
    requestFrame();
  });

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scale = Math.min(devicePixelRatio || 1, 2);
    const diameter = Math.min(bounds.width * .60, bounds.height * .741, 480);
    if (width === bounds.width && height === bounds.height && canvas.width === Math.round(width * scale)) return;
    width = bounds.width;
    height = bounds.height;
    radius = diameter / 2;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    paintSky(scale);
    surface.resize(Math.min(diameter * scale, 540));
    paint();
    requestFrame();
  }

  function syncMotion() {
    if (!ambient()) {
      yawSpeed = pitchSpeed = 0;
      resumeAt = 0;
    }
    if (!interactive() && gesture) {
      if (canvas.hasPointerCapture(gesture.id)) canvas.releasePointerCapture(gesture.id);
      gesture = undefined;
      canvas.classList.remove("is-grabbing", "is-over-globe");
    }
    last = 0;
    requestFrame();
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    if (visible) requestFrame();
  }).observe(canvas);
  document.addEventListener("visibilitychange", () => { last = 0; });
  return { resize, syncMotion };
}
