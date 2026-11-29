// Research hero: sparse points densify into a tabletop scene, the query
// "the orange cat" is typed, and the matching cluster is boxed in 3D.
import { createProgram, use } from "./gl-core.js?v=2";
import { CLOUD, BOX } from "./research-shaders.js?v=6";
import { createTableScene, POINT_FLOATS } from "./research-data.js?v=3";
import { perspective, lookAt, multiply, orbit } from "./mat4.js?v=1";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const QUERY = "the orange cat";

export function createResearchScene(stage, motion) {
  const { reduced } = motion;
  const canvas = stage.querySelector("canvas");
  const typed = stage.querySelector(".query-text");
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  const cloud = createProgram(gl, ...CLOUD);
  const boxProgram = createProgram(gl, ...BOX);
  const compact = matchMedia("(max-width: 700px)").matches;
  const scene = createTableScene(compact ? 14000 : 30000);

  const attribute = (program, name, size, stride, offset) => {
    const location = gl.getAttribLocation(program.program, name);
    if (location < 0) return;
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
  };
  const cloudVao = gl.createVertexArray();
  gl.bindVertexArray(cloudVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, scene.data, gl.STATIC_DRAW);
  attribute(cloud, "aPos", 3, POINT_FLOATS, 0);
  attribute(cloud, "aInfo", 4, POINT_FLOATS, 3);

  // Twelve box edges, each a quad of two triangles.
  const { min, max } = scene.catBox;
  const corner = i => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const boxData = [];
  for (const [a, b] of edges) {
    for (const [t, s] of [[0, -1], [1, -1], [0, 1], [0, 1], [1, -1], [1, 1]]) boxData.push(...corner(a), ...corner(b), t, s);
  }
  const boxVao = gl.createVertexArray();
  gl.bindVertexArray(boxVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(boxData), gl.STATIC_DRAW);
  attribute(boxProgram, "aA", 3, 8, 0);
  attribute(boxProgram, "aB", 3, 8, 3);
  attribute(boxProgram, "aSide", 2, 8, 6);
  gl.bindVertexArray(null);

  let clock = 0;
  let last = 0;
  let frame = 0;
  let visible = true;
  let typedCount = -1;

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
    const t = reduced.matches ? 30 : clock;
    const density = t < .55 ? .12 * t / .55 : .12 + .88 * smooth(.55, 2.7, t);
    const chars = clamp(Math.floor((t - 2.5) / .06), 0, QUERY.length);
    if (chars !== typedCount) {
      typedCount = chars;
      typed.textContent = QUERY.slice(0, chars);
      stage.classList.toggle("is-typing", chars > 0 && chars < QUERY.length);
      stage.classList.toggle("is-typed", chars === QUERY.length);
    }
    const match = smooth(3.45, 4.05, t);
    const draw = smooth(3.55, 4.25, t);

    // A slow drift for the first seconds, then still; scrolling turns the view.
    const drift = reduced.matches ? 0 : Math.sin(t * .22) * .14 * (1 - smooth(7, 10, t));
    const rect = stage.getBoundingClientRect();
    const scroll = reduced.matches ? 0 : clamp((innerHeight / 2 - (rect.top + rect.height / 2)) / innerHeight, -1, 1) * .35;
    const yaw = (compact ? .5 : .62) + drift + scroll;
    const target = [.05, compact ? -.15 : -.28, 0];
    const eye = orbit(target, compact ? 3.4 : 3.9, yaw, .5 - scroll * .12);
    const view = multiply(perspective(.62, width / height, .1, 20), lookAt(eye, target));

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    use(gl, cloud, { uViewProjection: view, uDensity: density, uMatch: match, uPx: (compact ? 4.2 : 5.2) * dpr, uTime: reduced.matches ? 0 : t });
    gl.uniformMatrix4fv(cloud.uniforms.uViewProjection, false, view);
    gl.bindVertexArray(cloudVao);
    gl.drawArrays(gl.POINTS, 0, scene.count);
    if (draw > 0) {
      use(gl, boxProgram, { uViewport: [canvas.width, canvas.height], uWidth: 7 * dpr, uDraw: draw,
        uGlow: (.85 + .15 * Math.sin(t * 2.1)) * smooth(3.5, 3.8, t) });
      gl.uniformMatrix4fv(boxProgram.uniforms.uViewProjection, false, view);
      gl.bindVertexArray(boxVao);
      gl.drawArrays(gl.TRIANGLES, 0, edges.length * 6);
    }
    const settled = reduced.matches || t > 10.5;
    if (!settled && motion.playing) request();
    else last = 0;
  }

  function request() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(render);
  }
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; request(); }).observe(stage);
  new ResizeObserver(() => request()).observe(canvas);
  addEventListener("scroll", request, { passive: true });
  document.addEventListener("visibilitychange", request);
  motion.subscribe(() => { last = 0; request(); });
  stage.classList.add("is-live");
  request();
  return { request };
}
