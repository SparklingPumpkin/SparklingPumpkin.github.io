// GLSL for the home globe. Light comes from the upper left, matching the
// original 2D renderer's shading term.
import { FULLSCREEN_VERTEX, QUAD_VERTEX, NOISE } from "./gl-core.js?v=2";

const COLORS = `
const vec3 CYAN = vec3(0.435, 0.953, 0.902);
const vec3 ICE = vec3(0.541, 0.706, 1.0);
const vec3 VIOLET = vec3(0.706, 0.549, 1.0);
const vec3 LIGHT = vec3(-0.69, 0.45, 0.54);`;

export const PARTICLES = [`
in vec3 aPos;
in vec4 aInfo;
uniform vec4 uRot;
uniform vec2 uCenter;
uniform float uRadius;
uniform vec2 uViewport;
uniform float uDpr;
uniform float uIntro;
uniform vec3 uPointer;
uniform float uAlpha;
uniform float uScale;
uniform float uTime;
uniform vec4 uTitle;
out vec3 vColor;
out float vFlare;
${COLORS}
void main() {
  float east = aPos.x * uRot.x - aPos.z * uRot.y;
  float axis = aPos.z * uRot.x + aPos.x * uRot.y;
  float north = aPos.y * uRot.z - axis * uRot.w;
  float depth = aPos.y * uRot.w + axis * uRot.z;
  float light = clamp(dot(LIGHT, vec3(east, north, depth)) + 0.16, 0.0, 1.0);
  float strength = aInfo.x, seed = aInfo.y, coast = aInfo.z, kind = aInfo.w;
  vec2 screen = uCenter + vec2(east, -north) * uRadius;

  // Entrance: stardust falls into place band by band, north first.
  float delay = (0.5 - aPos.y * 0.5) * 0.62 + seed * 0.2;
  float k = clamp((uIntro - delay) / 0.95, 0.0, 1.0);
  float ease = k >= 1.0 ? 1.0 : 1.0 - pow(2.0, -10.0 * k);
  float angle = seed * 43.98 + aPos.x * 3.1;
  vec2 scatter = screen + vec2(cos(angle), sin(angle)) * uRadius * (0.7 + 1.9 * fract(seed * 13.7));
  screen = mix(scatter, screen, ease);

  // Pointer brushes the dust aside within ~60 px.
  vec2 away = screen - uPointer.xy;
  float distance = length(away);
  float push = uPointer.z * pow(max(0.0, 1.0 - distance / 60.0), 2.0);
  screen += away / max(distance, 1.0) * push * 9.0;

  float visible = smoothstep(-0.02, 0.1, depth) * smoothstep(0.0, 0.3, k);
  float fresnel = 1.0 - depth;
  float dark = 1.0 - smoothstep(0.03, 0.22, light);
  float brightness;
  float size;
  vec3 color;
  vFlare = 0.0;
  if (kind > 2.5) {
    // 15° graticule: barely there on the lit side, gives the night side volume.
    brightness = 0.16 * (0.3 + 0.7 * fresnel) * (1.0 + 1.1 * dark);
    color = mix(ICE, VIOLET, 0.3 * dark) * brightness;
    size = 1.3;
  } else if (kind > 0.5 && kind < 1.5) {
    brightness = strength * (0.26 + 0.16 * fresnel) * (0.85 + 0.3 * light);
    color = ICE * brightness;
    size = 1.8;
  } else {
    float keep = kind > 1.5 ? 0.72 : 0.36;
    visible *= mix(1.0, step(seed, keep), dark);
    float shimmer = 0.92 + 0.08 * sin(uTime * (0.6 + seed * 1.3) + seed * 61.0);
    float grain = 0.62 + 0.76 * pow(fract(seed * 17.13), 1.6);
    brightness = strength * (0.5 + 0.9 * light) * grain * shimmer * (0.34 + 0.66 * smoothstep(0.0, 0.6, depth)) + push * 0.9;
    float hot = smoothstep(0.55, 1.0, brightness) * (0.5 + 0.5 * coast);
    color = mix(CYAN * 0.86, vec3(0.92, 1.0, 0.99), hot * 0.7);
    color = mix(color, ICE * 0.85, dark * 0.7);
    color += VIOLET * pow(fresnel, 3.0) * dark * 0.5;
    color *= brightness * 1.3;
    size = 1.2 + seed * 0.55 + brightness * 0.8 + (kind > 1.5 ? 0.25 : 0.0);
    vFlare = step(0.955, seed) * smoothstep(0.75, 0.95, brightness);
  }
  // Keep "Distill the World" legible over the brightest land.
  vec2 title = (screen - uTitle.xy) / max(uTitle.zw, vec2(1.0));
  color *= mix(1.0, 0.55, 1.0 - smoothstep(0.55, 1.0, length(title)));
  vColor = color * visible * uAlpha;
  size *= uScale * (1.0 + vFlare * 2.2);
  gl_PointSize = visible > 0.001 ? size * uDpr : 0.0;
  gl_Position = vec4(screen / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`, `
in vec3 vColor;
in float vFlare;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  float core = exp(-d * mix(2.2, 14.0, vFlare));
  float rays = (max(0.0, 1.0 - abs(c.x) * 14.0) * (1.0 - abs(c.y)) +
                max(0.0, 1.0 - abs(c.y) * 14.0) * (1.0 - abs(c.x))) * 0.55 * vFlare;
  float value = (core + rays) * step(d, 1.0);
  outColor = vec4(vColor * value, 0.0);
}`];

export const BODY = [QUAD_VERTEX, `
in vec2 vLocal;
uniform float uHalf;
uniform float uBody;
uniform float uAtmo;
out vec4 outColor;
${COLORS}
void main() {
  vec2 q = vLocal * 2.3;
  float d = length(q);
  vec3 light = normalize(LIGHT);
  float edge = 1.5 / (uHalf / 2.3);
  float inside = 1.0 - smoothstep(1.0 - edge, 1.0, d);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - d * d)));
  float diffuse = dot(n, light);
  vec3 ocean = mix(vec3(0.012, 0.018, 0.04), vec3(0.03, 0.07, 0.11), smoothstep(-0.25, 1.0, diffuse));
  float fresnel = pow(1.0 - n.z, 2.6);
  vec3 rim = CYAN * fresnel * smoothstep(-0.35, 0.8, diffuse) * 0.38 +
             mix(ICE, VIOLET, 0.55) * fresnel * smoothstep(0.25, -0.6, diffuse) * 0.4;
  vec3 body = ocean * uBody + rim * uAtmo;

  float h = max(0.0, d - 1.0);
  float side = dot(q / max(d, 1e-4), normalize(light.xy));
  vec3 tint = mix(mix(ICE, VIOLET, 0.5), CYAN, smoothstep(-0.55, 0.7, side));
  float shell = exp(-h * 15.0) * (0.2 + 0.36 * smoothstep(-0.9, 0.6, side));
  float volume = exp(-h * 3.0) * 0.075 * (1.0 - smoothstep(0.6, 1.25, h));
  shell *= 1.0 - smoothstep(0.8, 1.25, h);
  vec3 glow = tint * (shell + volume) * uAtmo * (1.0 - inside);
  float alpha = inside * uBody;
  outColor = vec4(body * inside + glow, alpha);
}`];

export const SPRITES = [`
in vec2 aPos;
in float aSize;
in vec4 aColor;
uniform vec2 uViewport;
uniform float uDpr;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_PointSize = aSize * uDpr;
  gl_Position = vec4(aPos / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`, `
in vec4 vColor;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = length(c);
  float value;
  if (vColor.a > 0.5) value = exp(-pow((d - 0.8) / 0.08, 2.0)) * step(d, 1.0);
  else {
    float rays = (max(0.0, 1.0 - abs(c.x) * 10.0) * (1.0 - abs(c.y)) +
                  max(0.0, 1.0 - abs(c.y) * 10.0) * (1.0 - abs(c.x))) * 0.4;
    value = (exp(-d * d * 12.0) + rays * (1.0 - vColor.a * 4.0)) * step(d, 1.0);
  }
  outColor = vec4(vColor.rgb * value, 0.0);
}`];

export const STARS = [`
in vec4 aStar;
uniform vec2 uViewport;
uniform vec2 uParallax;
uniform float uTime;
uniform float uDpr;
uniform float uFade;
out vec3 vColor;
out float vFlare;
${COLORS}
void main() {
  float layer = aStar.z, seed = aStar.w;
  vec2 pixel = aStar.xy * (uViewport + 40.0) - 20.0 + uParallax * (layer + 1.0) / 3.0;
  vFlare = step(0.982, fract(seed * 11.0)) * step(0.5, layer);
  float twinkle = 0.62 + 0.38 * sin(uTime * (0.5 + seed * 1.8) + seed * 40.0);
  twinkle = mix(twinkle, 0.55 + 0.45 * sin(uTime * 0.7 + seed * 9.0), vFlare);
  float brightness = (0.22 + layer * 0.2) * (0.45 + 0.55 * fract(seed * 7.7)) * twinkle * uFade * (1.0 + vFlare * 1.6);
  vColor = mix(ICE, vec3(0.9, 0.96, 1.0), fract(seed * 3.3)) * brightness;
  gl_PointSize = (0.9 + layer * 0.55) * uDpr * 1.6 * (1.0 + vFlare * 3.2);
  gl_Position = vec4(pixel / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`, `
in vec3 vColor;
in float vFlare;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float core = exp(-dot(c, c) * mix(5.0, 22.0, vFlare));
  float rays = (max(0.0, 1.0 - abs(c.x) * 9.0) * (1.0 - abs(c.y)) +
                max(0.0, 1.0 - abs(c.y) * 9.0) * (1.0 - abs(c.x))) * 0.5 * vFlare;
  outColor = vec4(vColor * (core + rays), 0.0);
}`];

// Warp streaks during the dive: each star becomes a line pointing away from
// the planet the camera is diving towards.
export const STREAKS = [`
in vec4 aStar;
in float aEnd;
uniform vec2 uViewport;
uniform vec2 uParallax;
uniform vec2 uFocus;
uniform float uWarp;
uniform float uFade;
out vec3 vColor;
${COLORS}
void main() {
  float layer = aStar.z, seed = aStar.w;
  vec2 pixel = aStar.xy * (uViewport + 40.0) - 20.0 + uParallax * (layer + 1.0) / 3.0;
  vec2 away = pixel - uFocus;
  pixel += away * uWarp * (0.18 + 0.32 * layer) * aEnd;
  float brightness = (0.3 + layer * 0.3) * (0.45 + 0.55 * fract(seed * 7.7)) * uFade * (1.0 + uWarp);
  vColor = mix(ICE, vec3(0.9, 0.97, 1.0), fract(seed * 3.3)) * brightness * (1.0 - aEnd * 0.95);
  gl_Position = vec4(pixel / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`, `
in vec3 vColor;
out vec4 outColor;
void main() { outColor = vec4(vColor, 0.0); }`];

// Two faint, directional clouds: cyan behind the globe's lit upper left,
// violet to the lower right, deep space between them.
export const NEBULA = [FULLSCREEN_VERTEX, `
in vec2 vUv;
uniform vec2 uViewport;
uniform vec2 uFocus;
uniform float uTime;
out vec4 outColor;
${NOISE}
${COLORS}
void main() {
  vec2 aspect = vec2(uViewport.x / uViewport.y, 1.0);
  vec2 p = vUv * aspect * 1.5;
  float t = uTime * 0.012;
  float a = fbm(p + vec2(t, -t * 0.6));
  float b = fbm(p * 2.1 - a * 1.3 + vec2(-t * 0.8, t));
  float density = smoothstep(0.3, 0.95, a * 0.55 + b * 0.6);
  vec2 q = (vUv - uFocus) * aspect;
  float cyan = exp(-dot(q - vec2(-0.34, 0.22), q - vec2(-0.34, 0.22)) * 3.2);
  float violet = exp(-dot(q - vec2(0.42, -0.3), q - vec2(0.42, -0.3)) * 3.0);
  vec3 color = CYAN * cyan * 0.85 + VIOLET * violet;
  outColor = vec4(color * density * 0.16, 1.0);
}`];
