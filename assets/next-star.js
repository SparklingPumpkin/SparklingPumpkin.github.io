// Renders one home-page planet material into the next-star card. It runs
// only while the card is hovered or focused (one still frame otherwise).
import { createProgram, use } from "./gl-core.js?v=2";
import { PLANETS, SPAN } from "./planet-shaders.js?v=3";

export function attachPlanetPreview(card, index, reduced) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl || !PLANETS[index]) return;
  let program;
  try {
    program = createProgram(gl, ...PLANETS[index]);
  } catch (error) {
    console.warn(error);
    return;
  }
  card.querySelector(".next-planet")?.before(canvas);
  const vao = gl.createVertexArray();
  let frame = 0;
  let active = false;
  let clock = 0;
  let last = 0;
  let hover = 0;

  function draw(now) {
    frame = 0;
    const size = canvas.clientWidth;
    if (!size) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
    const dt = last ? Math.min(50, now - last) : 16;
    last = now;
    if (active && !reduced.matches) clock += dt / 1000;
    hover += ((active ? 1 : 0) - hover) * (reduced.matches ? 1 : 1 - Math.exp(-dt / 90));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const radius = size * .27 * (1 + .08 * hover);
    use(gl, program, { uCenter: [size / 2, size / 2], uHalf: radius * SPAN, uViewport: [size, size], uR: radius,
      uTime: clock, uHover: hover, uFlash: 0, uAlpha: .55 + .45 * hover, uToEarth: [-.7, .7] });
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (active || Math.abs(hover - (active ? 1 : 0)) > .01) frame = requestAnimationFrame(draw);
    else last = 0;
  }
  const wake = on => {
    active = on;
    if (!frame) frame = requestAnimationFrame(draw);
  };
  card.addEventListener("pointerenter", () => wake(true));
  card.addEventListener("pointerleave", () => wake(card.matches(":focus-visible")));
  card.addEventListener("focus", () => wake(true));
  card.addEventListener("blur", () => wake(false));
  new ResizeObserver(() => wake(active)).observe(canvas);
}
