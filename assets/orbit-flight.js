import { createProgram, use, QUAD_VERTEX } from "./gl-core.js?v=2";

const COUNT = 6200;
const VERTEX = `
layout(location=0) in vec4 aDust;
uniform vec2 uView;
uniform vec2 uOrigin;
uniform float uScale;
uniform float uProgress;
uniform float uRoll;
uniform float uPixel;
out vec3 vDust;
void main() {
  float t = uProgress;
  float peak = sin(t * 3.14159265);
  float r = .018 + .49 * pow(aDust.x, .74);
  float depth = 1.0 / (1.0 + aDust.z * .73 * peak);
  float theta = aDust.y + 9.5 * r + uRoll + 1.65 * t + peak * r * 2.2;
  vec2 disc = vec2(cos(theta) * r, sin(theta) * r * mix(.51, .92, peak));
  float part = .085 * peak * peak;
  disc *= 1.0 + part / max(dot(disc, disc), .013);
  vec2 px = uOrigin + disc * uScale * depth;
  gl_Position = vec4(px / uView * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
  float cloud = step(.885, aDust.w);
  float near = pow(1.0 - aDust.z, 7.);
  float size = mix(1.15 + aDust.w * 1.6 + 4.5 * near * peak, 9. + 55. * pow(aDust.z, 1.8) * peak, cloud);
  gl_PointSize = size * uPixel;
  float alpha = smoothstep(.015, .42, t) * (1. - smoothstep(.58, .92, t));
  vDust = vec3(alpha * (1.0 - .65 * r), aDust.w, cloud);
}`;

const FRAGMENT = `
uniform vec3 uColor;
in vec3 vDust;
out vec4 color;
void main() {
  vec2 p = (gl_PointCoord - .5) * 2.;
  float r = length(p);
  float point = exp(-8.5 * r * r) * (1. - smoothstep(.65, 1., r));
  float halo = exp(-3.2 * r * r) * (1. - smoothstep(.52, 1., r));
  float alpha = vDust.x * mix(point * (.22 + .75 * vDust.y), halo * .099, vDust.z);
  vec3 fringe = mix(uColor, uColor.zxy, smoothstep(.13, .72, r) * .32);
  vec3 tint = mix(fringe, vec3(.90, .95, 1.), vDust.y * (1. - vDust.z));
  color = vec4(tint * alpha, alpha);
}`;

const LENS = `
uniform float uProgress;
uniform float uRoll;
uniform vec3 uColor;
in vec2 vLocal;
out vec4 color;
void main() {
  float t = uProgress;
  float peak = sin(t * 3.14159265);
  float tilt = -(uRoll + 1.65 * t);
  vec2 q = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * vLocal;
  q.y /= mix(.51, .92, peak);
  float r = length(q);
  float a = atan(q.y, q.x);
  float twist = a * 3. - (r * .62 * (9.5 + peak * 2.2));
  float ripple = sin(a * 6. + r * 25.) * .45 + sin(r * 61. - a * 9.) * .18;
  float lanes = pow(.5 + .5 * cos(twist + ripple), 6.);
  float attenuation = (1. - smoothstep(.47, .98, r));
  float hollow = smoothstep(.12, .43, r);
  float sheath = exp(-24. * abs(r - .42 - .035 * cos(a * 3.))) * (.25 + .75 * pow(.5 + .5 * sin(a * 2.), 3.));
  float pulse = smoothstep(.19, .45, t) * (1. - smoothstep(.54, .77, t));
  float alpha = pulse * (lanes * .32 * hollow * attenuation + sheath * .082);
  vec3 fringe = mix(uColor, uColor.zxy, .22 + .19 * sin(r * 23. + a));
  color = vec4(fringe * alpha, alpha);
}`;

export function createFlightSky() {
  const canvas = document.createElement("canvas");
  canvas.className = "transit-sky";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const program = createProgram(gl, VERTEX, FRAGMENT);
  const lens = createProgram(gl, QUAD_VERTEX, LENS);
  let seed = 71;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const points = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const spread = (random() + random() + random() - 1.5) * 1.03;
    points.set([random(), (i % 3) * Math.PI * 2 / 3 + spread, random(), random()], i * 4);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let viewport, pixel;

  function size() {
    viewport = [innerWidth, innerHeight];
    pixel = Math.min(1.35, devicePixelRatio) * Math.min(1, 1500 / innerWidth);
    const width = Math.round(viewport[0] * pixel);
    const height = Math.round(viewport[1] * pixel);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
  }

  function draw(t, origin, scale, roll, tint) {
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (t <= 0 || t >= 1) return;
    if (t > .19 && t < .77) {
      use(gl, lens, { uViewport: viewport, uCenter: origin, uHalf: scale * .62, uProgress: t, uRoll: roll, uColor: tint });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    use(gl, program, { uView: viewport, uOrigin: origin, uScale: scale, uProgress: t,
      uRoll: roll, uColor: tint, uPixel: pixel });
    gl.drawArrays(gl.POINTS, 0, COUNT);
  }

  size();
  draw(.09, [-800, -800], 90, 0, [.4, .75, .9]); // Prime the pipeline before the first flight.
  draw(.46, [-800, -800], 90, 0, [.4, .75, .9]);
  return { canvas, size, draw, get available() { return !gl.isContextLost(); } };
}
