// GLSL for the home globe. Light comes from the upper left, matching the
// original 2D renderer's shading term.
import { FULLSCREEN_VERTEX, QUAD_VERTEX, NOISE } from "./gl-core.js?v=3";
import { GATHER } from "./gather-shader.js?v=1";
import { DOT_LIGHTING, DOT_PROFILE, GLOBE_COLORS, GLOBE_SURFACE } from "./dotted-globe.js";

export const PARTICLES = [`
in vec3 aPos;
in vec4 aInfo;
uniform mat3 uRot;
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
${GLOBE_COLORS}
${DOT_LIGHTING}
${GATHER}
void main() {
  vec3 p = uRot * aPos;
  float seed = aInfo.y;
  vec2 screen = uCenter + vec2(p.x, -p.y) * uRadius;

  float age = 1.0, dust = 0.0;
  if (uIntro < 1.0) {
    vec3 grain = dustSeed(seed);
    screen = gatherPosition(screen, uViewport, grain, uIntro, age);
    dust = step(.67, grain.z) * mix(.26, .53, grain.x);
  }

  float push = dustBrush(screen, uPointer);
  float visible = smoothstep(-0.02, 0.1, p.z);
  float gathered = smoothstep(.22, .78, age);
  float shimmer = 1.0 - .08 * smoothstep(.76, 1.0, uIntro) * (1.0 - sin(uTime * (0.6 + seed * 1.3) + seed * 61.0));
  vec3 color;
  float size = globePoint(p, p.z, aInfo, push, shimmer, CYAN, ICE, VIOLET, visible, color, vFlare);
  // Keep "Distill the World" legible over the brightest land.
  vec2 title = (screen - uTitle.xy) / max(uTitle.zw, vec2(1.0));
  color *= mix(1.0, 0.55, 1.0 - smoothstep(0.55, 1.0, length(title)));
  vec3 dustColor = mix(ICE, CYAN, fract(seed * 7.3)) * (.36 + .66 * aInfo.x);
  vColor = mix(dustColor * dust, color * visible, gathered) * uAlpha;
  vFlare *= gathered;
  gl_PointSize = globePointSize(size, uScale, vFlare, age) * uDpr;
  if (max(vColor.r, max(vColor.g, vColor.b)) < .001) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  gl_Position = vec4(screen / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`, `
in vec3 vColor;
in float vFlare;
out vec4 outColor;
${DOT_PROFILE}
void main() {
  outColor = vec4(vColor * globeDot(gl_PointCoord * 2.0 - 1.0, vFlare), 0.0);
}`];

export const BODY = [QUAD_VERTEX, `
in vec2 vLocal;
uniform float uHalf;
uniform float uBody;
uniform float uAtmo;
out vec4 outColor;
${GLOBE_COLORS}
${GLOBE_SURFACE}
void main() {
  vec2 q = vLocal * 2.3;
  float d = length(q);
  float edge = 1.5 / (uHalf / 2.3);
  float inside = 1.0 - smoothstep(1.0 - edge, 1.0, d);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - d * d)));
  vec3 body = globeSurface(n, CYAN, ICE, VIOLET, uBody, uAtmo);
  vec3 glow = globeHalo(q, d, CYAN, ICE, VIOLET) * uAtmo * (1.0 - inside);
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
${GLOBE_COLORS}
void main() {
  float layer = aStar.z, seed = aStar.w;
  vec2 pixel = aStar.xy * (uViewport + 40.0) - 20.0 + uParallax * (layer + 1.0) / 3.0;
  float near = layer * 0.5;
  float grain = pow(fract(seed * 13.7), 2.0);
  vFlare = step(0.974, fract(seed * 11.0)) * step(1.5, layer);
  float pulse = sin(uTime * (0.45 + seed * 1.4) + seed * 49.0);
  float twinkle = 1.0 + (0.05 + near * 0.21) * pulse;
  float edge = smoothstep(0.30, 0.72, length(aStar.xy - 0.5));
  float brightness = mix(0.13, 0.58, near) * (0.38 + 0.62 * grain) * twinkle * uFade;
  brightness *= (1.0 - edge * mix(0.66, 0.24, near)) * (1.0 + vFlare * 1.7);
  vec3 tint = mix(ICE, VIOLET, fract(seed * 3.3) * 0.55);
  vColor = mix(tint, vec3(1.0, 0.96, 0.89), near * fract(seed * 9.3)) * brightness;
  gl_PointSize = (0.95 + near * 2.0 + grain * 0.7) * uDpr * (1.0 + vFlare * 2.0);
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

// Bake the dusty galactic plane and its dark rift into a low-resolution texture.
export const NEBULA = [FULLSCREEN_VERTEX, `
in vec2 vUv;
uniform vec2 uViewport;
out vec4 outColor;
${NOISE}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uViewport.x / uViewport.y, 1.0);
  float warp = fbm(p * 3.4 + vec2(2.4, 8.2));
  float turbulence = fbm(p * 8.1 + warp * 1.9);
  float filament = fbm(p * vec2(9.0, 24.0) - turbulence * 2.7 + 4.0);
  float plane = p.y + p.x * 0.47 - 0.03 + (warp - 0.45) * 0.28;
  float halo = exp(-abs(plane) * 4.1);
  float band = exp(-abs(plane) * 10.5);
  float rift = exp(-abs(plane + (filament - 0.44) * 0.15) * 31.0);
  float gas = smoothstep(0.26, 0.68, turbulence * 0.64 + filament * 0.36);
  float clumps = smoothstep(0.34, 0.77, filament + (warp - 0.45) * 0.6);
  float fade = 1.0 - smoothstep(0.02, 0.92, length(p * vec2(0.73, 1.0)));
  vec3 indigo = vec3(0.059, 0.092, 0.192);
  vec3 blue = vec3(0.074, 0.219, 0.306);
  vec3 violet = vec3(0.208, 0.117, 0.282);
  vec3 cloud = mix(blue, violet, smoothstep(-0.45, 0.47, p.x + (warp - 0.45) * 0.8));
  vec3 haze = indigo * halo * (0.21 + gas * 0.32);
  vec3 dust = cloud * band * (gas * 0.64 + clumps * 0.23) * (1.0 - rift * 0.72);
  outColor = vec4((haze + dust) * fade, 1.0);
}`];
