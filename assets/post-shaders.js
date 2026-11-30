// Bloom and final composite for the home sky.
import { FULLSCREEN_VERTEX } from "./gl-core.js?v=2";

// Bright pass and 2x downsample in one step.
export const BRIGHT = [FULLSCREEN_VERTEX, `
in vec2 vUv;
uniform sampler2D uScene;
uniform vec2 uTexel;
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uScene, vUv + uTexel * vec2(-0.5, -0.5)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(0.5, -0.5)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(-0.5, 0.5)).rgb;
  c += texture(uScene, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  outColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.4, l), 1.0);
}`];

// Separable Gaussian using linear filtering (9 taps in 5 fetches).
export const BLUR = [FULLSCREEN_VERTEX, `
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uStep;
out vec4 outColor;
void main() {
  vec3 c = texture(uSource, vUv).rgb * 0.2270270;
  vec2 a = uStep * 1.3846154;
  vec2 b = uStep * 3.2307692;
  c += (texture(uSource, vUv + a).rgb + texture(uSource, vUv - a).rgb) * 0.3162162;
  c += (texture(uSource, vUv + b).rgb + texture(uSource, vUv - b).rgb) * 0.0702703;
  outColor = vec4(c, 1.0);
}`];

export const COMPOSITE = [FULLSCREEN_VERTEX, `
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uNebula;
uniform vec2 uViewport;
uniform vec2 uFocus;
uniform vec2 uParallax;
uniform float uBloomStrength;
uniform float uNebulaStrength;
uniform float uBlur;
uniform float uFade;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 aspect = vec2(uViewport.x / uViewport.y, 1.0);
  float r = length((vUv - uFocus) * aspect);
  vec3 bg = mix(vec3(0.026, 0.041, 0.087), vec3(0.009, 0.013, 0.030), smoothstep(0.03, 0.96, r));
  vec4 scene = texture(uScene, vUv);
  if (uBlur > 0.0) {
    vec2 px = uBlur / uViewport;
    vec4 sum = scene;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5235988;
      float s = (i % 2 == 0) ? 1.0 : 0.55;
      sum += texture(uScene, vUv + vec2(cos(a), sin(a)) * px * s);
    }
    scene = sum / 13.0;
  }
  vec2 drift = uParallax * vec2(0.21, -0.21) / uViewport;
  vec3 nebula = texture(uNebula, vUv - drift).rgb * uNebulaStrength;
  vec3 color = (bg + nebula) * (1.0 - scene.a) + scene.rgb;
  color += texture(uBloom, vUv).rgb * uBloomStrength;
  color *= uFade;
  color += (hash(vUv * uViewport) - 0.5) / 255.0;
  outColor = vec4(color, 1.0);
}`];
