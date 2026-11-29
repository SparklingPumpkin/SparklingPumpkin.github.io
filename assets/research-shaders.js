// Shaders for the Research hero: a point cloud that densifies, and a glowing
// 3D bounding box drawn as screen-space quads.
const COLORS = `
const vec3 CYAN = vec3(0.435, 0.953, 0.902);
const vec3 ICE = vec3(0.541, 0.706, 1.0);
const vec3 AMBER = vec3(1.0, 0.72, 0.45);`;

export const CLOUD = [`
in vec3 aPos;
in vec4 aInfo;
uniform mat4 uViewProjection;
uniform float uDensity;
uniform float uMatch;
uniform float uPx;
uniform float uTime;
out vec3 vColor;
${COLORS}
void main() {
  float reveal = aInfo.x, bright = aInfo.z, seed = aInfo.w;
  float cat = step(0.5, aInfo.y) * step(aInfo.y, 1.5);
  float floorPoint = step(1.5, aInfo.y);
  vec4 clip = uViewProjection * vec4(aPos, 1.0);
  float k = clamp((uDensity - reveal) / 0.07, 0.0, 1.0);
  float keypoint = step(0.99, bright);
  float height = smoothstep(-0.95, 0.6, aPos.y);
  vec3 color = mix(ICE * 0.75, CYAN, height * 0.7 + keypoint * 0.3);
  float glow = (0.32 + 0.6 * bright) * (0.85 + 0.15 * sin(uTime * 1.3 + seed * 40.0));
  // The match lights the cat warm and steps everything else back.
  color = mix(color, mix(AMBER, vec3(1.0, 0.9, 0.78), 0.25), cat * uMatch);
  glow *= mix(mix(1.0, 1.0 - 0.45 * uMatch, 1.0 - cat) * (1.0 + cat * uMatch * 0.6), 0.75, floorPoint);
  // Depth cue: far points are smaller and dimmer.
  float fog = pow(smoothstep(mix(6.8, 8.0, floorPoint), 2.4, clip.w), 1.4);
  vColor = color * glow * k * fog;
  gl_PointSize = uPx * (1.0 + bright * 0.8 + keypoint * 0.9) * mix(2.4, 1.0, k) / (clip.w * clip.w * 0.32);
  if (floorPoint > 0.5) {
    // Floor lattice: an even, faint grid that fades into the distance.
    vColor = ICE * 0.42 * k * smoothstep(9.5, 3.2, clip.w);
    gl_PointSize = uPx * 0.42 * (5.0 / clip.w);
  }
  gl_Position = clip;
}`, `
in vec3 vColor;
out vec4 outColor;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = dot(c, c);
  outColor = vec4(vColor * exp(-d * 3.0) * step(d, 1.0), 0.0);
}`];

export const BOX = [`
in vec3 aA;
in vec3 aB;
in vec2 aSide;
uniform mat4 uViewProjection;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uDraw;
out vec2 vSide;
vec2 screen(vec3 p) { vec4 c = uViewProjection * vec4(p, 1.0); return (c.xy / c.w * 0.5 + 0.5) * uViewport; }
void main() {
  vec2 a = screen(aA), b = screen(aB);
  vec2 along = normalize(b - a + 1e-5);
  vec2 normal = vec2(-along.y, along.x);
  float t = aSide.x * uDraw;
  vec2 p = mix(a, b, t) + normal * aSide.y * uWidth + along * (aSide.x * 2.0 - 1.0) * uWidth * 0.5;
  vSide = vec2(t, aSide.y);
  gl_Position = vec4(p / uViewport * 2.0 - 1.0, 0.0, 1.0);
}`, `
in vec2 vSide;
uniform float uWidth;
uniform float uGlow;
out vec4 outColor;
${COLORS}
void main() {
  float across = abs(vSide.y) * uWidth;
  float core = exp(-across * across / 1.1);
  float halo = exp(-across * across / 26.0) * 0.4;
  float corner = 1.0 + 0.9 * (1.0 - smoothstep(0.0, 0.2, min(vSide.x, 1.0 - vSide.x)));
  outColor = vec4(mix(CYAN, vec3(0.9, 1.0, 0.98), core * 0.5) * (core + halo) * corner * uGlow, 0.0);
}`];
