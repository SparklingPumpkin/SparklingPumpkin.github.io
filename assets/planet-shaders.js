// One material per planet. Each quad spans SPAN planet radii; vLocal * SPAN
// gives coordinates where the planet surface is the unit disc.
import { QUAD_VERTEX, NOISE } from "./gl-core.js?v=2";

export const SPAN = 3.2;

const COMMON = `
in vec2 vLocal;
uniform float uR;
uniform float uTime;
uniform float uHover;
uniform float uFlash;
uniform float uAlpha;
uniform vec2 uToEarth;
out vec4 outColor;
float gFacing;
const float TAU = 6.2831853;
${NOISE}
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float line(float distance, float width) { return exp(-pow(distance * uR / width, 2.0)); }
// Faint dashed orbit around the planet.
float orbit(vec2 p, float d) {
  float dash = step(0.45, fract(atan(p.y, p.x) / TAU * 32.0 + uTime * 0.01));
  return line(d - 1.78, 0.55) * dash * (0.12 + uHover * 0.08);
}
vec4 finish(vec3 body, float inside, vec3 glow) {
  // The side facing the Earth catches a little more light.
  glow *= 0.72 + 0.75 * gFacing;
  body *= 0.9 + 0.25 * gFacing;
  vec3 color = body * inside + glow * (1.0 - inside * 0.6);
  color += uFlash * (inside * 0.6 + glow * 0.8);
  return vec4(color, inside) * uAlpha;
}
#define SETUP \\
  vec2 p = vLocal * ${SPAN.toFixed(1)}; \\
  float d = length(p); \\
  float inside = 1.0 - smoothstep(1.0 - 1.2 / uR, 1.0, d); \\
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d))); \\
  float fresnel = pow(1.0 - n.z, 2.2); \\
  float halo = exp(-max(0.0, d - 1.0) * 3.2); \
  gFacing = smoothstep(-0.2, 1.0, dot(p / max(d, 1e-3), uToEarth));
`;

const RESEARCH = `${COMMON}
float cloud(vec2 uv) {
  vec2 cell = floor(uv);
  float pick = step(0.42, hash(cell));
  return smoothstep(0.32, 0.05, length(fract(uv) - 0.5 + (hash(cell + 3.1) - 0.5) * 0.3)) * pick;
}
void main() {
  SETUP
  vec3 cyan = vec3(0.435, 0.953, 0.902);
  float diffuse = clamp(dot(n, normalize(vec3(-0.6, 0.55, 0.6))), 0.0, 1.0);
  // Level of detail: as the planet grows, subdivide into more, smaller points
  // (cell size stays around 10 px, so points never exceed ~6 px).
  vec2 base = vec2(atan(n.x, n.z) + uTime * 0.18, asin(clamp(n.y, -1.0, 1.0))) * vec2(3.0, 3.4);
  float level = max(0.0, log2(uR / 36.0));
  float lod = floor(level);
  float blend = smoothstep(0.0, 1.0, fract(level));
  float dots = mix(cloud(base * exp2(lod)), cloud(base * exp2(lod + 1.0)), blend);
  vec3 body = mix(vec3(0.02, 0.07, 0.09), vec3(0.12, 0.42, 0.45), diffuse);
  body += cyan * dots * (0.25 + diffuse * 0.75) * 0.9 + cyan * fresnel * 0.9;
  float a = atan(p.y, p.x) - uTime * 0.35;
  float span = smoothstep(0.0, 0.6, fract(a / TAU)) * smoothstep(0.42, 0.36, fract(a / TAU));
  float arc = line(d - 1.3, 0.6) * span;
  vec3 glow = cyan * (halo * (0.38 + uHover * 0.4) + arc * 0.9 + orbit(p, d));
  outColor = finish(body, inside, glow);
}`;

const EXPERIENCE = `${COMMON}
void main() {
  SETUP
  vec3 ice = vec3(0.541, 0.706, 1.0);
  float lit = smoothstep(-0.06, 0.1, dot(n, normalize(vec3(-0.72, 0.62, 0.3))));
  vec3 body = mix(vec3(0.02, 0.03, 0.07), vec3(0.24, 0.35, 0.55), lit);
  float y = 1.25 - fract(uTime * 0.11) * 2.5;
  float scan = line(p.y - y, 1.4);
  float rows = 0.5 + 0.5 * sin(p.y * uR * 1.3);
  body += ice * (scan * 0.85 + rows * 0.05 * lit) + ice * fresnel * 0.55;
  vec3 glow = ice * (halo * (0.3 + uHover * 0.4) + orbit(p, d)) + ice * scan * line(d - 1.0, 1.2) * 0.4;
  outColor = finish(body, inside, glow);
}`;

const EDUCATION = `${COMMON}
void main() {
  SETUP
  vec3 tone = vec3(0.66, 0.74, 0.86);
  float diffuse = clamp(dot(n, normalize(vec3(-0.55, 0.6, 0.6))), 0.0, 1.0);
  vec3 body = mix(vec3(0.05, 0.07, 0.11), tone * 0.62, diffuse) + tone * fresnel * 0.4;
  vec2 r = rot(p, 0.49);
  float tilt = 0.3;
  vec2 e = vec2(r.x, r.y / tilt);
  float ringD = (length(e) - 1.62) * tilt;
  float behind = step(0.0, r.y) * step(d, 1.0);
  float ring = line(ringD, 0.55) * (1.0 - behind) * 0.75;
  float angle = uTime * 0.8;
  vec2 dotPos = rot(vec2(cos(angle), sin(angle) * tilt) * 1.62, -0.49);
  float dotHidden = step(0.0, sin(angle)) * step(length(dotPos), 1.0);
  float spark = exp(-dot(p - dotPos, p - dotPos) * uR * uR / 5.0) * (1.0 - dotHidden);
  vec3 glow = tone * (halo * (0.24 + uHover * 0.35) + ring + orbit(p, d)) + vec3(0.85, 0.97, 1.0) * spark * 1.4;
  outColor = finish(body, max(inside, 0.0), glow);
}`;

const BEYOND = `${COMMON}
void main() {
  SETUP
  vec3 violet = vec3(0.706, 0.549, 1.0);
  float diffuse = clamp(dot(n, normalize(vec3(-0.5, 0.6, 0.62))), 0.0, 1.0);
  float ink = fbm(n.xy * 2.4 + vec2(uTime * 0.05, -uTime * 0.035) + fbm(n.yx * 1.6 - uTime * 0.02));
  vec3 body = mix(vec3(0.05, 0.03, 0.09), vec3(0.42, 0.32, 0.62), smoothstep(0.35, 0.75, ink) * (0.35 + diffuse * 0.65));
  body += violet * fresnel * 0.6;
  vec3 glow = violet * (halo * (0.3 + uHover * 0.4) + orbit(p, d));
  outColor = finish(body, inside, glow);
}`;

export const PLANETS = [RESEARCH, EXPERIENCE, EDUCATION, BEYOND].map(fragment => [QUAD_VERTEX, fragment]);
