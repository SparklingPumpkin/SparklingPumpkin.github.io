// Small ambient scenes for the two submitted-paper cards. Decorative only:
// a slowly turning surface lattice, and a road point cloud with a scan line.
import { createProgram, use } from "./gl-core.js?v=2";
import { perspective, lookAt, multiply, orbit, seeded } from "./mat4.js?v=1";

const VERTEX = `
in vec4 aPoint;
uniform mat4 uViewProjection;
uniform float uTime;
uniform float uMode;
uniform float uPx;
out vec3 vColor;
const vec3 ICE = vec3(0.541, 0.706, 1.0);
const vec3 VIOLET = vec3(0.706, 0.549, 1.0);
const vec3 CYAN = vec3(0.435, 0.953, 0.902);
void main() {
  vec3 p = aPoint.xyz;
  float seed = aPoint.w;
  float glow;
  vec3 color;
  if (uMode < 0.5) {
    // Surface: a gentle height field over a lattice.
    p.y = 0.22 * sin(p.x * 2.2 + uTime * 0.35) * cos(p.z * 1.8 - uTime * 0.25) + 0.08 * sin(p.x * 5.0 + p.z * 4.0);
    glow = 0.35 + 0.65 * smoothstep(-0.25, 0.3, p.y);
    color = mix(ICE, VIOLET, smoothstep(0.2, -0.2, p.y) * 0.6);
  } else {
    // Road: the scan line runs away from the viewer every 3 s; points it
    // passes light up and fade.
    float scan = mod(uTime / 3.0, 1.0) * 9.5 + 0.3;
    float behind = scan - (-p.z);
    float lit = behind >= 0.0 ? exp(-behind * 1.1) : exp(-behind * behind * 12.0);
    glow = (0.28 + 0.4 * min(seed, 1.0)) + lit * 2.4;
    color = mix(ICE * 0.8, CYAN, lit);
    if (seed > 1.5) {
      // The scan front itself: a bright line sweeping across the road.
      p.z = -scan;
      glow = 2.2 * (1.0 - smoothstep(2.4, 3.6, abs(p.x)));
      color = mix(CYAN, vec3(0.9, 1.0, 0.98), 0.3);
    }
  }
  vec4 clip = uViewProjection * vec4(p, 1.0);
  vColor = color * glow * smoothstep(13.0, 2.5, clip.w);
  gl_PointSize = uPx / clip.w * (uMode > 0.5 && seed > 1.5 ? 2.2 : 1.0);
  gl_Position = clip;
}`;
const FRAGMENT = `
in vec3 vColor;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  outColor = vec4(vColor * exp(-d * 3.0) * step(d, 1.0), 0.0);
}`;

function surfacePoints() {
  const points = [];
  const random = seeded(31);
  for (let i = 0; i <= 44; i++) for (let j = 0; j <= 28; j++) points.push(-2.2 + i * .1, 0, -1.4 + j * .1, random());
  return points;
}

function roadPoints() {
  const points = [];
  const random = seeded(57);
  for (let n = 0; n < 4200; n++) {
    const z = -random() * 11;
    const x = (random() - .5) * 7;
    const onRoad = Math.abs(x) < 1.6;
    if (!onRoad && random() < .45) continue;
    points.push(x, onRoad ? 0 : random() * .25, z, random());
  }
  for (const lane of [-1.6, 0, 1.6]) {
    for (let z = 0; z > -11; z -= .07) if (lane !== 0 || (Math.floor(-z / .6) % 2 === 0)) points.push(lane + (random() - .5) * .03, 0, z, 1);
  }
  for (let x = -3.6; x <= 3.6; x += .045) points.push(x, .02, 0, 2);
  // Two vehicles as boxy point clusters.
  for (const [cx, cz] of [[.8, -3.2], [-.8, -6.4]]) {
    for (let n = 0; n < 320; n++) {
      const face = random();
      const p = [cx + (random() - .5) * .8, random() * .5, cz + (random() - .5) * 1.8];
      if (face < .4) p[1] = .5; else if (face < .7) p[0] = cx + (random() < .5 ? -.4 : .4); else p[2] = cz + (random() < .5 ? -.9 : .9);
      points.push(...p, .8);
    }
  }
  return points;
}

export function createAmbientScene(canvas, mode, motion) {
  const { reduced } = motion;
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) return;
  const program = createProgram(gl, VERTEX, FRAGMENT);
  const data = new Float32Array(mode === "road" ? roadPoints() : surfacePoints());
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program.program, "aPoint");
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 16, 0);
  let frame = 0;
  let visible = false;
  let clock = 0;
  let last = 0;
  function render(now) {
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
    const t = reduced.matches ? 4 : 4 + clock;
    const eye = mode === "road" ? [0, 1.7, 1.4] : orbit([0, 0, 0], 3.6, .7 + t * .05, .55);
    const view = multiply(perspective(mode === "road" ? .75 : .55, width / height, .1, 30), lookAt(eye, mode === "road" ? [0, 0, -3.2] : [0, 0, 0]));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    use(gl, program, { uTime: t, uMode: mode === "road" ? 1 : 0, uPx: (mode === "road" ? 10 : 10) * dpr });
    gl.uniformMatrix4fv(program.uniforms.uViewProjection, false, view);
    gl.drawArrays(gl.POINTS, 0, data.length / 4);
    if (motion.playing && visible && !document.hidden) frame = requestAnimationFrame(render);
    else last = 0;
  }
  const request = () => { if (!frame) frame = requestAnimationFrame(render); };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) request(); }).observe(canvas);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && visible) request(); });
  motion.subscribe(() => { last = 0; request(); });
  new ResizeObserver(request).observe(canvas);
}
