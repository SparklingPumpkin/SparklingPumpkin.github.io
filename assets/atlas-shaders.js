import { GATHER } from "./gather-shader.js?v=1";
import { DOT_LIGHTING, DOT_PROFILE, GLOBE_COLORS, GLOBE_SURFACE } from "./dotted-globe.js";
import { LOD_RADII } from "./body-patterns.js?v=2";

const palette = `
  uniform vec3 uTint;
  ${GLOBE_COLORS}
  vec3 ice() { return mix(ICE, uTint, .54); }
  vec3 violet() { return mix(VIOLET, uTint, .57); }
`;

export const surfaceVertex = `
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vSight;
  void main() {
    vLocal = normalize(position);
    vec4 world = modelMatrix * vec4(position, 1.);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vSight = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const viewSurface = `
  varying vec3 vNormal, vSight;
  uniform float uEmphasis;
  ${palette}
  ${GLOBE_SURFACE}
  vec3 viewDirection(vec3 direction) { return normalize(mat3(viewMatrix) * direction); }
`;

export const cloudSurface = `
  ${viewSurface}
  void main() {
    vec3 n = viewDirection(vNormal);
    n.z = max(0., dot(n, viewDirection(vSight)));
    gl_FragColor = vec4(globeSurface(n, uTint, ice(), violet(), uEmphasis, uEmphasis), uEmphasis);
  }
`;

export const cloudVertex = `
  attribute vec3 center;
  attribute vec4 info;
  attribute float tier;
  uniform vec2 uViewport;
  uniform vec3 uPointer;
  uniform float uEmphasis, uRadius, uIntro, uSeed;
  varying vec3 vColor;
  varying float vFlare;
  varying vec2 vPoint;
  ${palette}
  ${DOT_LIGHTING}
  ${GATHER}
  void main() {
    vec4 mv = modelViewMatrix * vec4(center, 1.);
    vec3 n = normalize(mat3(modelViewMatrix) * center);
    float depth = dot(n, normalize(-mv.xyz));
    if (uIntro >= 1. && depth <= -.02) {
      gl_Position = vec4(2.,2.,2.,1.);
      return;
    }
    float lod = 1.0;
    ${LOD_RADII.slice(1).map(([start, end], i) =>
    `if (tier > ${i}.5) lod = smoothstep(${start}., ${end}., uRadius);`).join("\n    ")}
    vec4 clip = projectionMatrix * mv;
    vec2 screen = (clip.xy / clip.w * vec2(.5, -.5) + .5) * uViewport;
    float age = 1.;
    vec3 dust = vec3(0.);
    if (uIntro < 1.) {
      vec3 grain = dustSeed(fract(dot(center, vec3(.77, .39, .87)) * 27.1 + uSeed));
      screen = gatherPosition(screen, uViewport, grain, uIntro, age);
      dust = mix(ice(), uTint, grain.y) * (.38 + .47 * info.x);
    }
    float push = dustBrush(screen, uPointer);
    float visible = smoothstep(-.02, .10, depth);
    float gathered = smoothstep(.22, .78, age);
    vec3 color;
    float size = globePoint(n, depth, info, push, 1., uTint, ice(), violet(), visible, color, vFlare);
    vFlare *= gathered;
    float scale = clamp(uRadius / 154., .62, 1.);
    float projected = globePointSize(size, scale, vFlare, age);
    // Sample at floating-point centers; the padded quad and coverage keep small dots from flashing.
    float coreSize = max(projected, 2.2);
    float footprint = max(4.6, coreSize * 2.);
    float energy = smoothstep(.25, 2.55, projected);
    vColor = mix(dust * .56, color * visible * uEmphasis, gathered) * lod * mix(1., energy, gathered);
    vPoint = position.xy * footprint / coreSize;
    mv.z += clip.w * footprint / (uViewport.y * projectionMatrix[1][1]);
    vec4 padded = projectionMatrix * mv;
    clip.z = padded.z * clip.w / padded.w;
    clip.xy = ((screen / uViewport - .5) * vec2(2., -2.) + position.xy * footprint / uViewport) * clip.w;
    gl_Position = clip;
  }
`;

export const cloudFragment = `
  varying vec3 vColor;
  varying float vFlare;
  varying vec2 vPoint;
  ${DOT_PROFILE}
  void main() {
    float core = globeDot(vPoint, vFlare);
    float bloom = globeDot(vPoint * .5, 0.) * .07;
    gl_FragColor = vec4(vColor * (core + bloom), 1.);
  }
`;

export const atmosphereFragment = `
  ${viewSurface}
  uniform float uShellScale;
  void main() {
    vec3 n = viewDirection(vNormal), sight = viewDirection(vSight);
    vec3 limb = n - dot(n, sight) * sight;
    float d = length(limb) * uShellScale;
    float edge = max(fwidth(d), .002);
    float outside = smoothstep(1. - edge, 1. + edge, d);
    float cutoff = 1. - smoothstep(1.045, uShellScale, d);
    gl_FragColor = vec4(globeHalo(limb.xy * uShellScale, d, uTint, ice(), violet()) * uEmphasis * outside * cutoff, 1.);
  }
`;

export const ringsFragment = `
  varying vec3 vLocal, vNormal, vSight;
  uniform vec3 uTint;
  uniform float uOpacity;
  float band(float phase) {
    return sin(phase) * (1. - smoothstep(.65, 3.14, fwidth(phase)));
  }
  void main() {
    vec3 normal = normalize(vNormal);
    float r = length(vLocal.xy);
    float angle = atan(vLocal.y,vLocal.x);
    float phase = angle*3. + .36;
    float structure = .40 + .22 * band(r*54.) + .19 * band(r*121.) + .13 * band(r*280.+phase);
    float division = smoothstep(.012,.036,abs(r-1.47)) * smoothstep(.007,.028,abs(r-1.60));
    float edge = smoothstep(1.16,1.31,r) * (1.-smoothstep(1.63,1.75,r));
    float light = .31 + .54 * smoothstep(-.78,.74,sin(angle+.44)) + abs(dot(normal,normalize(vSight))) * .15;
    gl_FragColor = vec4(uTint, structure * light * division * edge * uOpacity);
  }
`;

export const ringVertex = surfaceVertex.replace("vLocal = normalize(position);", "vLocal = position;");
