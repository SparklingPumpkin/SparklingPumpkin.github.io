// Canvas 2D fallback used when WebGL2 is unavailable.
import { createGlobeSurface } from "./globe-surface.js?v=2";
import { createGlobeMotion } from "./globe-motion.js?v=1";

export function createRenderer(surfaceElement, { ambient, onGesture }) {
  const canvas = document.createElement("canvas");
  canvas.className = "field-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  surfaceElement.append(canvas);

  const surface = createGlobeSurface();
  const sky = document.createElement("canvas");
  const skyContext = sky.getContext("2d");
  let width = 0;
  let height = 0;
  let radius = 0;
  let visible = true;
  let frame = 0;
  const motion = createGlobeMotion(surfaceElement, { ambient, onGesture, request: () => requestFrame() });

  function paintSky(scale) {
    sky.width = canvas.width;
    sky.height = canvas.height;
    skyContext.setTransform(scale, 0, 0, scale, 0, 0);
    const glow = skyContext.createRadialGradient(width / 2, height / 2, radius * .55,
      width / 2, height / 2, radius * 1.57);
    glow.addColorStop(0, "#1a2948");
    glow.addColorStop(.42, "#171f39a3");
    glow.addColorStop(1, "#14162e00");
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
    surface.paint(context, width / 2, height / 2, radius, motion.state.yaw, motion.state.pitch);
  }

  function render(time) {
    frame = 0;
    if (!visible || document.hidden || !radius || !surfaceElement.isConnected) {
      motion.pause();
      return;
    }
    motion.step(time);
    paint();
    if (!motion.active && ambient()) requestFrame();
  }

  function requestFrame() {
    if (!frame && visible && !document.hidden && surfaceElement.isConnected) frame = requestAnimationFrame(render);
  }

  function resize() {
    const bounds = motion.measure();
    if (!bounds.width || !bounds.height) return;
    const scale = Math.min(devicePixelRatio || 1, 2);
    if (width === bounds.width && height === bounds.height && canvas.width === Math.round(width * scale)) return;
    width = bounds.width;
    height = bounds.height;
    radius = motion.radius;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    paintSky(scale);
    paint();
    requestFrame();
  }

  new ResizeObserver(resize).observe(surfaceElement);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    motion.pause();
    if (visible) requestFrame();
  }).observe(surfaceElement);
  document.addEventListener("visibilitychange", () => {
    motion.pause();
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else requestFrame();
  });
  return { kind: "2d", resize, syncMotion: motion.sync, motion };
}
