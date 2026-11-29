// Experience hero: a top-down lidar view. A fan-shaped sweep turns once
// every 3 s around the sensor car; returns it passes light up, then fade.
import { createProgram, use } from "./gl-core.js?v=2";
import { perspective, lookAt, multiply } from "./mat4.js?v=1";
import { createStreet, FLOATS } from "./lidar-data.js?v=1";

const TAU = Math.PI * 2;
const PERIOD = 3;
const COMMON = `
const vec3 CYAN = vec3(0.435, 0.953, 0.902);
const vec3 ICE = vec3(0.541, 0.706, 1.0);
const float TAU = 6.2831853;
uniform float uBeam;
// Seconds-like fraction of a turn since the sweep passed this direction.
float since(vec2 p) { return mod(uBeam - atan(p.y, p.x), TAU) / TAU; }`;

const STREET = [`
in vec3 aPos;
in vec3 aInfo;
uniform mat4 uViewProjection;
uniform float uTime;
uniform float uPx;
uniform float uLines;
out vec3 vColor;
${COMMON}
void main() {
  vec3 p = aPos;
  float kind = aInfo.x, seed = aInfo.y, speed = aInfo.z;
  if (speed != 0.0) p.z = mod(p.z + speed * uTime + 45.0, 90.0) - 45.0;
  vec2 rel = vec2(p.x - 1.75, p.z);
  float range = 1.0 - smoothstep(24.0, 36.0, length(rel));
  float lit = exp(-since(rel) * 5.0) * range;
  float base = kind < 0.5 ? 0.09 : kind < 1.5 ? 0.3 : kind < 2.5 ? 0.2 : kind < 3.5 ? 0.17 : kind < 4.5 ? 0.15 : kind < 5.5 ? 0.3 : 0.75;
  float glow = base + lit * (kind < 0.5 ? 0.8 : 1.5);
  vec3 color = mix(ICE * 0.72, CYAN, clamp(lit * 1.3 + step(5.5, kind), 0.0, 1.0));
  vec4 clip = uViewProjection * vec4(p, 1.0);
  vColor = color * glow * smoothstep(95.0, 30.0, clip.w) * mix(1.0, 0.6, uLines);
  gl_PointSize = uPx * (0.75 + seed * 0.6 + step(4.5, kind) * 0.4) / clip.w;
  gl_Position = clip;
}`, `
in vec3 vColor;
out vec4 outColor;
uniform float uLines;
void main() {
  float value = 1.0;
  if (uLines < 0.5) { vec2 c = gl_PointCoord * 2.0 - 1.0; float d = dot(c, c); value = exp(-d * 3.0) * step(d, 1.0); }
  outColor = vec4(vColor * value, 0.0);
}`];

const SWEEP = [`
in vec2 aCorner;
uniform mat4 uViewProjection;
out vec2 vWorld;
void main() {
  vWorld = aCorner * 40.0;
  gl_Position = uViewProjection * vec4(vWorld.x + 1.75, 0.0, vWorld.y, 1.0);
}`, `
in vec2 vWorld;
out vec4 outColor;
${COMMON}
void main() {
  float r = length(vWorld);
  float s = since(vWorld);
  float fade = 1.0 - smoothstep(22.0, 36.0, r);
  float fan = exp(-s * 9.0) * 0.14 + exp(-s * 90.0) * 0.22 + exp(-(1.0 - s) * 60.0) * 0.08;
  // Faint range rings every 10 m.
  float rings = smoothstep(0.08, 0.0, abs(mod(r + 5.0, 10.0) - 5.0)) * 0.05;
  float core = exp(-r * r * 0.05) * 0.06;
  outColor = vec4(CYAN * ((fan + rings) * fade + core), 0.0);
}`];

export function createLidarScene(stage, motion) {
  const { reduced } = motion;
  const canvas = stage.querySelector("canvas");
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  const street = createProgram(gl, ...STREET);
  const sweep = createProgram(gl, ...SWEEP);
  const compact = matchMedia("(max-width: 700px)").matches;
  const { points, lines } = createStreet(compact ? .55 : 1);
  const vao = data => {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [name, size, offset] of [["aPos", 3, 0], ["aInfo", 3, 3]]) {
      const location = gl.getAttribLocation(street.program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
    }
    return array;
  };
  const pointVao = vao(points);
  const lineVao = vao(lines);
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(sweep.program, "aCorner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);

  let frame = 0, last = 0, clock = 0, visible = true;
  function render(now) {
    frame = 0;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio || 1, compact ? 1.5 : 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const dt = last ? Math.min(50, now - last) : 0;
    last = now;
    if (motion.playing) clock += dt / 1000;
    const t = reduced.matches ? 1.1 : clock + 1.1;
    const rect = stage.getBoundingClientRect();
    const scroll = reduced.matches ? 0 : Math.max(-1, Math.min(1, -rect.top / innerHeight));
    const portrait = height > width;
    const eye = portrait ? [1.75, 58 - scroll * 6, 22] : [1.75, 34 - scroll * 5, 27 + scroll * 4];
    const view = multiply(perspective(portrait ? .78 : .62, width / height, 1, 200), lookAt(eye, [1.75, 0, portrait ? -6 : -5]));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const beam = (t / PERIOD % 1) * TAU;
    use(gl, sweep, { uBeam: beam });
    gl.uniformMatrix4fv(sweep.uniforms.uViewProjection, false, view);
    gl.bindVertexArray(quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    use(gl, street, { uBeam: beam, uTime: t, uPx: 95 * dpr, uLines: 1 });
    gl.uniformMatrix4fv(street.uniforms.uViewProjection, false, view);
    gl.bindVertexArray(lineVao);
    gl.drawArrays(gl.LINES, 0, lines.length / FLOATS);
    use(gl, street, { uLines: 0 });
    gl.bindVertexArray(pointVao);
    gl.drawArrays(gl.POINTS, 0, points.length / FLOATS);
    if (motion.playing && visible && !document.hidden) frame = requestAnimationFrame(render);
    else last = 0;
  }
  const request = () => { if (!frame && visible) frame = requestAnimationFrame(render); };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; request(); }).observe(stage);
  new ResizeObserver(request).observe(canvas);
  addEventListener("scroll", request, { passive: true });
  document.addEventListener("visibilitychange", request);
  motion.subscribe(() => { last = 0; request(); });
  stage.classList.add("is-live");
  request();
  return { request };
}
